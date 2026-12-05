'use server'

import { Reservation } from '@/types'
import { createAdminClient } from '../../../config/appwrite'
import { requireAdminSession } from '@/utils/adminAuth'

import { Query } from 'node-appwrite'

const PAGE_SIZE = 500

/** Every reservation, newest first. Pages through them: a single request stopped at the 100 most recent. */
export default async function getAllReservations(): Promise<Reservation[]> {
  if (!(await requireAdminSession())) {
    return []
  }

  try {
    const { databases } = await createAdminClient()
    const all: Reservation[] = []
    let cursor: string | undefined

    for (;;) {
      const queries = [Query.orderDesc('$createdAt'), Query.limit(PAGE_SIZE)]
      if (cursor) queries.push(Query.cursorAfter(cursor))

      const { documents } = await databases.listDocuments(
        process.env.NEXT_PUBLIC_DATABASE!,
        process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_RESERVATION!,
        queries
      )
      all.push(...(documents as unknown as Reservation[]))

      if (documents.length < PAGE_SIZE) return all
      cursor = documents[documents.length - 1].$id
    }
  } catch (error) {
    console.error('failed to get reservations', error)
    return []
  }
}
