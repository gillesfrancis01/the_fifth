'use server'

import { revalidatePath } from 'next/cache'
import { ID, Query } from 'node-appwrite'
import { createAdminClient } from '../../../config/appwrite'
import type { Provider } from '@/types'
import { sendProviderStatusEmail, sendProviderSubmissionEmails } from '@/utils/sendProviderEmail'
import { requireAdminSession } from '@/utils/adminAuth'

interface ProviderPayload {
  name: string
  email: string
  phone: string
  specialty: string
  portfolio: string
  eventId?: string | null
  message?: string | null
  // Anti-spam signals from the public form: a hidden field a human never
  // fills, and the time elapsed since the form was rendered. Bots tend to
  // fill every field and submit near-instantly.
  honeypot?: string
  formRenderedAt?: number
}

interface ActionResult {
  success: boolean
  error?: string
}

const MIN_SUBMISSION_MS = 3000

function getProvidersConfig() {
  const databaseId = process.env.NEXT_PUBLIC_DATABASE
  const collectionId = process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_PROVIDERS || 'providers'

  if (!databaseId || !collectionId) {
    return { error: "Configuration d'Appwrite manquante pour les prestataires." }
  }

  return { databaseId, collectionId }
}

function revalidateProviderPaths() {
  revalidatePath('/admin')
  revalidatePath('/admin/providers')
}

export async function createProviderApplication(payload: ProviderPayload): Promise<ActionResult> {
  const isLikelyBot =
    Boolean(payload.honeypot) ||
    (typeof payload.formRenderedAt === 'number' && Date.now() - payload.formRenderedAt < MIN_SUBMISSION_MS)

  if (isLikelyBot) {
    // Pretend success so the bot has no signal to adjust and retry.
    return { success: true }
  }

  const config = getProvidersConfig()
  if ('error' in config) {
    return { success: false, error: config.error }
  }

  try {
    const { databases } = await createAdminClient()

    await databases.createDocument(config.databaseId, config.collectionId, ID.unique(), {
      name: payload.name,
      email: payload.email,
      phone: payload.phone,
      specialty: payload.specialty,
      portfolio: payload.portfolio,
      eventId: payload.eventId || null,
      message: payload.message || null,
      status: 'pending',
    })

    // Fetch event name if eventId is provided
    let eventName = 'Candidature spontanée'
    if (payload.eventId) {
      try {
        const eventDoc = await databases.getDocument(
          config.databaseId,
          process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_EVENTS!,
          payload.eventId
        )
        if (eventDoc && eventDoc.name) {
          eventName = eventDoc.name
        }
      } catch (eventErr) {
        console.error('Failed to fetch event name for provider email', eventErr)
      }
    }

    // Send emails (confirmation to provider & notification to admin)
    try {
      await sendProviderSubmissionEmails({
        name: payload.name,
        email: payload.email,
        phone: payload.phone,
        specialty: payload.specialty,
        portfolio: payload.portfolio,
        eventName,
        message: payload.message,
      })
    } catch (emailErr) {
      console.error('Failed to send provider application submission emails', emailErr)
    }

    revalidateProviderPaths()
    return { success: true }
  } catch (error) {
    console.error('Failed to create provider application', error)
    return { success: false, error: "Impossible d'envoyer votre candidature. Veuillez réessayer." }
  }
}

export async function getProviderApplications(): Promise<Provider[]> {
  if (!(await requireAdminSession())) {
    return []
  }

  const config = getProvidersConfig()
  if ('error' in config) {
    console.error(config.error)
    return []
  }

  try {
    const { databases } = await createAdminClient()

    // Sans Query.limit explicite, Appwrite plafonne listDocuments à 25
    // résultats : au-delà, l'admin ne voyait pas les candidatures les plus
    // anciennes au-delà de la 25e (cf. searchReservationsForEvent).
    const { documents: applications } = await databases.listDocuments(
      config.databaseId,
      config.collectionId,
      [Query.orderDesc('$createdAt'), Query.limit(1000)]
    )

    return applications as unknown as Provider[]
  } catch (error) {
    console.error('Failed to fetch provider applications', error)
    return []
  }
}

export async function updateProviderApplicationStatus(
  providerId: string,
  status: 'pending' | 'accepted' | 'rejected'
): Promise<ActionResult> {
  if (!(await requireAdminSession())) {
    return { success: false, error: 'Non autorisé.' }
  }

  const config = getProvidersConfig()
  if ('error' in config) {
    return { success: false, error: config.error }
  }

  try {
    const { databases } = await createAdminClient()

    const updatedDocument = await databases.updateDocument(config.databaseId, config.collectionId, providerId, {
      status,
    })

    // Send email via Resend if accepted or rejected
    if (status === 'accepted' || status === 'rejected') {
      try {
        let eventName = 'Candidature spontanée'
        if (updatedDocument.eventId) {
          const eventDoc = await databases.getDocument(
            config.databaseId,
            process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_EVENTS!,
            updatedDocument.eventId
          )
          if (eventDoc && eventDoc.name) {
            eventName = eventDoc.name
          }
        }

        await sendProviderStatusEmail({
          name: updatedDocument.name,
          email: updatedDocument.email,
          specialty: updatedDocument.specialty,
          eventName,
          status,
        })
      } catch (emailError) {
        console.error("Failed to send status email to provider:", emailError)
        return { success: false, error: `Statut mis à jour en base, mais l'envoi de l'e-mail a échoué : ${emailError instanceof Error ? emailError.message : String(emailError)}` }
      }
    }

    revalidateProviderPaths()
    return { success: true }
  } catch (error) {
    console.error('Failed to update provider status', error)
    return { success: false, error: "Impossible de modifier le statut de la candidature." }
  }
}

export interface BulkActionResult {
  success: boolean
  /** Applications updated or deleted. */
  processed: number
  /** Applications already in the requested status (left as is, no email). */
  skipped: number
  /** Applications that could not be read, updated or deleted. */
  failed: number
  /** Applications updated whose status email could not be sent. */
  emailFailed: number
  error?: string
}

const MAX_BULK_SELECTION = 200
// Resend accepts about 2 requests per second by default: space the status
// emails out so a large selection does not get rate limited.
const BULK_EMAIL_SPACING_MS = 600

function bulkError(error: string): BulkActionResult {
  return { success: false, processed: 0, skipped: 0, failed: 0, emailFailed: 0, error }
}

function normalizeSelection(ids: unknown): string[] | { error: string } {
  if (!Array.isArray(ids)) {
    return { error: 'Sélection invalide.' }
  }
  const unique = Array.from(
    new Set(ids.filter((id): id is string => typeof id === 'string' && id.trim() !== ''))
  )
  if (unique.length === 0) {
    return { error: 'Aucune candidature sélectionnée.' }
  }
  if (unique.length > MAX_BULK_SELECTION) {
    return { error: `Sélectionnez au plus ${MAX_BULK_SELECTION} candidatures à la fois.` }
  }
  return unique
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export async function bulkUpdateProviderApplicationStatus(
  providerIds: string[],
  status: 'accepted' | 'rejected'
): Promise<BulkActionResult> {
  if (!(await requireAdminSession())) {
    return bulkError('Non autorisé.')
  }

  if (status !== 'accepted' && status !== 'rejected') {
    return bulkError('Statut invalide.')
  }

  const selection = normalizeSelection(providerIds)
  if ('error' in selection) {
    return bulkError(selection.error)
  }

  const config = getProvidersConfig()
  if ('error' in config) {
    return bulkError(config.error)
  }

  const result: BulkActionResult = { success: true, processed: 0, skipped: 0, failed: 0, emailFailed: 0 }

  try {
    const { databases } = await createAdminClient()
    const eventNames = new Map<string, string>()
    let emailsSent = 0

    const getEventName = async (eventId?: string | null) => {
      if (!eventId) return 'Candidature spontanée'
      if (!eventNames.has(eventId)) {
        let name = 'Candidature spontanée'
        try {
          const eventDoc = await databases.getDocument(
            config.databaseId,
            process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_EVENTS!,
            eventId
          )
          if (eventDoc?.name) name = eventDoc.name
        } catch (eventErr) {
          console.error('Failed to fetch event name for provider email', eventErr)
        }
        eventNames.set(eventId, name)
      }
      return eventNames.get(eventId)!
    }

    for (const providerId of selection) {
      let updated
      try {
        const current = await databases.getDocument(config.databaseId, config.collectionId, providerId)
        if (current.status === status) {
          result.skipped++
          continue
        }
        updated = await databases.updateDocument(config.databaseId, config.collectionId, providerId, { status })
        result.processed++
      } catch (error) {
        console.error(`Failed to update provider ${providerId} status`, error)
        result.failed++
        continue
      }

      try {
        if (emailsSent > 0) await wait(BULK_EMAIL_SPACING_MS)
        emailsSent++
        await sendProviderStatusEmail({
          name: updated.name,
          email: updated.email,
          specialty: updated.specialty,
          eventName: await getEventName(updated.eventId),
          status,
        })
      } catch (emailError) {
        console.error(`Failed to send status email to provider ${providerId}`, emailError)
        result.emailFailed++
      }
    }
  } catch (error) {
    console.error('Failed to bulk update provider statuses', error)
    return { ...bulkError('Impossible de modifier les candidatures.'), ...pickCounts(result) }
  }

  if (result.processed > 0) revalidateProviderPaths()
  result.success = result.failed === 0 && result.emailFailed === 0
  return result
}

function pickCounts({ processed, skipped, failed, emailFailed }: BulkActionResult) {
  return { processed, skipped, failed, emailFailed }
}

export async function bulkDeleteProviderApplications(providerIds: string[]): Promise<BulkActionResult> {
  if (!(await requireAdminSession())) {
    return bulkError('Non autorisé.')
  }

  const selection = normalizeSelection(providerIds)
  if ('error' in selection) {
    return bulkError(selection.error)
  }

  const config = getProvidersConfig()
  if ('error' in config) {
    return bulkError(config.error)
  }

  const result: BulkActionResult = { success: true, processed: 0, skipped: 0, failed: 0, emailFailed: 0 }

  try {
    const { databases } = await createAdminClient()
    for (const providerId of selection) {
      try {
        await databases.deleteDocument(config.databaseId, config.collectionId, providerId)
        result.processed++
      } catch (error) {
        console.error(`Failed to delete provider application ${providerId}`, error)
        result.failed++
      }
    }
  } catch (error) {
    console.error('Failed to bulk delete provider applications', error)
    return { ...bulkError('Impossible de supprimer les candidatures.'), ...pickCounts(result) }
  }

  if (result.processed > 0) revalidateProviderPaths()
  result.success = result.failed === 0
  return result
}

export async function deleteProviderApplication(providerId: string): Promise<ActionResult> {
  if (!(await requireAdminSession())) {
    return { success: false, error: 'Non autorisé.' }
  }

  const config = getProvidersConfig()
  if ('error' in config) {
    return { success: false, error: config.error }
  }

  try {
    const { databases } = await createAdminClient()

    await databases.deleteDocument(config.databaseId, config.collectionId, providerId)

    revalidateProviderPaths()
    return { success: true }
  } catch (error) {
    console.error('Failed to delete provider application', error)
    return { success: false, error: "Impossible de supprimer la candidature." }
  }
}
