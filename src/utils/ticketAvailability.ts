import { Query } from 'node-appwrite'
import type { Databases } from 'node-appwrite'

const PAGE_SIZE = 500

/**
 * Number of reservations per ticket for an event.
 *
 * Appwrite returns at most 25 documents when no limit is given, so a plain
 * listDocuments silently undercounts sold tickets once an event has more than
 * 25 reservations (and lets more tickets be sold than exist). Page through
 * every reservation instead.
 */
export async function countSoldByTicket(databases: Databases, eventId: string): Promise<Map<string, number>> {
  const sold = new Map<string, number>()
  let cursor: string | undefined

  for (;;) {
    const queries = [Query.equal('event_ID', [eventId]), Query.limit(PAGE_SIZE)]
    if (cursor) queries.push(Query.cursorAfter(cursor))

    const { documents } = await databases.listDocuments(
      process.env.NEXT_PUBLIC_DATABASE!,
      process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_RESERVATION!,
      queries
    )

    for (const reservation of documents as unknown as { ticket_ID: string }[]) {
      sold.set(reservation.ticket_ID, (sold.get(reservation.ticket_ID) ?? 0) + 1)
    }

    if (documents.length < PAGE_SIZE) return sold
    cursor = documents[documents.length - 1].$id
  }
}
