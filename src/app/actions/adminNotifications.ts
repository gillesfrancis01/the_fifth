'use server'

import { Query } from 'node-appwrite'
import { createAdminClient } from '../../../config/appwrite'
import { requireAdminSession } from '@/utils/adminAuth'
import { loadAdminSecurity, saveAdminSecurity } from '@/utils/adminSecurity'

const FIRST_LOOK_BACK_MS = 7 * 24 * 60 * 60 * 1000
const LIST_SIZE = 8

export interface AdminNotifications {
  /** New items are those created after this date (ISO). */
  since: string
  /** Number shown on the bell: new reservations + new messages + applications waiting for a decision. */
  count: number
  reservations: {
    total: number
    items: { id: string; createdAt: string; customer: string; event: string; ticket: string }[]
  }
  messages: {
    total: number
    items: { id: string; createdAt: string; name: string; email: string; subject: string; preview: string }[]
  }
  providers: {
    total: number
    items: { id: string; createdAt: string; name: string; specialty: string }[]
  }
}

/** What happened since the admin last marked the notifications as seen (first time: the last 7 days). */
export async function getAdminNotifications(): Promise<AdminNotifications | null> {
  if (!(await requireAdminSession())) return null

  const databaseId = process.env.NEXT_PUBLIC_DATABASE!
  const env = process.env
  try {
    const security = await loadAdminSecurity()
    const since = security?.notifications_seen_at || new Date(Date.now() - FIRST_LOOK_BACK_MS).toISOString()
    const { databases } = await createAdminClient()
    const recent = [Query.greaterThan('$createdAt', since), Query.orderDesc('$createdAt'), Query.limit(LIST_SIZE)]

    const [reservations, messages, providers] = await Promise.all([
      databases.listDocuments(databaseId, env.NEXT_PUBLIC_APPWRITE_COLLECTION_RESERVATION!, recent),
      databases
        .listDocuments(databaseId, env.NEXT_PUBLIC_APPWRITE_COLLECTION_CONTACTS || 'contacts', recent)
        .catch(() => ({ total: 0, documents: [] })),
      databases
        .listDocuments(databaseId, env.NEXT_PUBLIC_APPWRITE_COLLECTION_PROVIDERS || 'providers', [
          Query.equal('status', 'pending'),
          Query.orderDesc('$createdAt'),
          Query.limit(LIST_SIZE),
        ])
        .catch(() => ({ total: 0, documents: [] })),
    ])

    // Names for the reservations shown.
    const customerIds = [...new Set(reservations.documents.map((doc) => doc.customer_ID).filter(Boolean))]
    const eventIds = [...new Set(reservations.documents.map((doc) => doc.event_ID).filter(Boolean))]
    const ticketIds = [...new Set(reservations.documents.map((doc) => doc.ticket_ID).filter(Boolean))]
    const byId = async (collection: string | undefined, ids: string[]) => {
      if (!collection || ids.length === 0) return new Map<string, Record<string, unknown>>()
      const { documents } = await databases
        .listDocuments(databaseId, collection, [Query.equal('$id', ids), Query.limit(ids.length)])
        .catch(() => ({ documents: [] }))
      return new Map<string, Record<string, unknown>>(
        documents.map((doc) => [doc.$id as string, doc as unknown as Record<string, unknown>] as const)
      )
    }
    const [customers, events, tickets] = await Promise.all([
      byId(env.NEXT_PUBLIC_APPWRITE_COLLECTION_CUSTOMERS, customerIds),
      byId(env.NEXT_PUBLIC_APPWRITE_COLLECTION_EVENTS, eventIds),
      byId(env.NEXT_PUBLIC_APPWRITE_COLLECTION_TICKET, ticketIds),
    ])

    const text = (value: unknown, fallback = '') => (typeof value === 'string' && value.trim() ? value.trim() : fallback)

    return {
      since,
      count: reservations.total + messages.total + providers.total,
      reservations: {
        total: reservations.total,
        items: reservations.documents.map((doc) => ({
          id: doc.$id,
          createdAt: doc.$createdAt,
          customer: text(customers.get(doc.customer_ID)?.fullName, 'Client inconnu'),
          event: text(events.get(doc.event_ID)?.name, 'Événement inconnu'),
          ticket: text(tickets.get(doc.ticket_ID)?.name),
        })),
      },
      messages: {
        total: messages.total,
        items: messages.documents.map((doc) => ({
          id: doc.$id,
          createdAt: doc.$createdAt,
          name: text(doc.name, 'Sans nom'),
          email: text(doc.email),
          subject: text(doc.subject),
          preview: text(doc.message).slice(0, 160),
        })),
      },
      providers: {
        total: providers.total,
        items: providers.documents.map((doc) => ({
          id: doc.$id,
          createdAt: doc.$createdAt,
          name: text(doc.name, 'Sans nom'),
          specialty: text(doc.specialty),
        })),
      },
    }
  } catch (error) {
    console.error('Failed to load admin notifications', error)
    return null
  }
}

/** New reservations and messages are no longer counted after this. Pending applications stay until handled. */
export async function markNotificationsSeen(): Promise<{ success: boolean }> {
  if (!(await requireAdminSession())) return { success: false }
  try {
    await saveAdminSecurity({ notifications_seen_at: new Date().toISOString() })
    return { success: true }
  } catch (error) {
    console.error('Failed to mark notifications as seen', error)
    return { success: false }
  }
}
