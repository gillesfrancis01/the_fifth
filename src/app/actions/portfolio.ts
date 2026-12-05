'use server'

import { revalidatePath } from 'next/cache'
import { ID, Query } from 'node-appwrite'
import { createAdminClient } from '../../../config/appwrite'
import type { PortfolioItem } from '@/types'
import { requireAdminSession } from '@/utils/adminAuth'

export interface PortfolioInput {
  name_fr: string
  name_en: string
  client?: string | null
  description_fr: string
  description_en: string
  image: string
}

interface ActionResult {
  success: boolean
  error?: string
}

const MAX_NAME = 200
const MAX_CLIENT = 200
const MAX_DESCRIPTION = 2000
const MAX_IMAGE = 500

function getPortfolioConfig() {
  const databaseId = process.env.NEXT_PUBLIC_DATABASE
  const collectionId = process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_PORTFOLIO || 'portfolio'
  if (!databaseId) {
    return { error: "Configuration d'Appwrite manquante pour le portfolio." }
  }
  return { databaseId, collectionId }
}

function revalidatePortfolioPaths() {
  revalidatePath('/')
  revalidatePath('/portfolio')
  revalidatePath('/service')
  revalidatePath('/admin/portfolio')
}

/** A stored image is an Appwrite file ID unless it is a site path or a full URL. */
function isStorageFileId(image: string | null | undefined): image is string {
  return Boolean(image) && !image!.startsWith('/') && !/^https?:\/\//.test(image!)
}

async function deleteImageFile(image: string | null | undefined) {
  const bucketId = process.env.NEXT_PUBLIC_APPWRITE_BUCKETS_EVENT
  if (!bucketId || !isStorageFileId(image)) return
  try {
    const { storage } = await createAdminClient()
    await storage.deleteFile(bucketId, image)
  } catch (error) {
    // The project is already saved or deleted: a leftover file is not worth failing for.
    console.error('Failed to delete portfolio image file', error)
  }
}

function validate(input: PortfolioInput): { data: Omit<PortfolioItem, '$id' | '$createdAt'> } | { error: string } {
  const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')
  const data = {
    name_fr: text(input?.name_fr),
    name_en: text(input?.name_en),
    client: text(input?.client) || null,
    description_fr: text(input?.description_fr),
    description_en: text(input?.description_en),
    image: text(input?.image),
  }

  if (!data.name_fr || !data.name_en) return { error: 'Le titre en français et en anglais est obligatoire.' }
  if (!data.description_fr || !data.description_en) {
    return { error: 'La description en français et en anglais est obligatoire.' }
  }
  if (!data.image) return { error: 'Ajoutez une image au projet.' }
  if (data.name_fr.length > MAX_NAME || data.name_en.length > MAX_NAME) {
    return { error: `Le titre doit faire au plus ${MAX_NAME} caractères.` }
  }
  if ((data.client?.length ?? 0) > MAX_CLIENT) {
    return { error: `Le nom du client doit faire au plus ${MAX_CLIENT} caractères.` }
  }
  if (data.description_fr.length > MAX_DESCRIPTION || data.description_en.length > MAX_DESCRIPTION) {
    return { error: `La description doit faire au plus ${MAX_DESCRIPTION} caractères.` }
  }
  if (data.image.length > MAX_IMAGE) return { error: 'Image invalide.' }

  return { data }
}

/**
 * Public: the projects shown on the site, newest first.
 * Returns null when Appwrite cannot be reached (or the collection does not exist yet),
 * so the pages can fall back to the built-in projects instead of an empty section.
 */
export async function getPortfolio(): Promise<PortfolioItem[] | null> {
  const config = getPortfolioConfig()
  if ('error' in config) {
    console.error(config.error)
    return null
  }

  try {
    const { databases } = await createAdminClient()
    const { documents } = await databases.listDocuments(config.databaseId, config.collectionId, [
      Query.orderDesc('$createdAt'),
      Query.limit(100),
    ])
    return documents as unknown as PortfolioItem[]
  } catch (error) {
    console.error('Failed to fetch portfolio', error)
    return null
  }
}

export async function createPortfolioItem(input: PortfolioInput): Promise<ActionResult> {
  if (!(await requireAdminSession())) {
    return { success: false, error: 'Non autorisé.' }
  }

  const validated = validate(input)
  if ('error' in validated) return { success: false, error: validated.error }

  const config = getPortfolioConfig()
  if ('error' in config) return { success: false, error: config.error }

  try {
    const { databases } = await createAdminClient()
    await databases.createDocument(config.databaseId, config.collectionId, ID.unique(), validated.data)
    revalidatePortfolioPaths()
    return { success: true }
  } catch (error) {
    console.error('Failed to create portfolio item', error)
    return { success: false, error: "Impossible d'ajouter le projet." }
  }
}

export async function updatePortfolioItem(id: string, input: PortfolioInput): Promise<ActionResult> {
  if (!(await requireAdminSession())) {
    return { success: false, error: 'Non autorisé.' }
  }

  const validated = validate(input)
  if ('error' in validated) return { success: false, error: validated.error }

  const config = getPortfolioConfig()
  if ('error' in config) return { success: false, error: config.error }

  try {
    const { databases } = await createAdminClient()
    const current = (await databases.getDocument(config.databaseId, config.collectionId, id)) as unknown as PortfolioItem
    await databases.updateDocument(config.databaseId, config.collectionId, id, validated.data)
    if (current.image && current.image !== validated.data.image) {
      await deleteImageFile(current.image)
    }
    revalidatePortfolioPaths()
    return { success: true }
  } catch (error) {
    console.error('Failed to update portfolio item', error)
    return { success: false, error: 'Impossible de modifier le projet.' }
  }
}

export async function deletePortfolioItem(id: string): Promise<ActionResult> {
  if (!(await requireAdminSession())) {
    return { success: false, error: 'Non autorisé.' }
  }

  const config = getPortfolioConfig()
  if ('error' in config) return { success: false, error: config.error }

  try {
    const { databases } = await createAdminClient()
    const current = (await databases.getDocument(config.databaseId, config.collectionId, id)) as unknown as PortfolioItem
    await databases.deleteDocument(config.databaseId, config.collectionId, id)
    await deleteImageFile(current.image)
    revalidatePortfolioPaths()
    return { success: true }
  } catch (error) {
    console.error('Failed to delete portfolio item', error)
    return { success: false, error: 'Impossible de supprimer le projet.' }
  }
}
