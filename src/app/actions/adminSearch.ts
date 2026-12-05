'use server'

import { Query } from 'node-appwrite'
import { createAdminClient } from '../../../config/appwrite'
import { requireAdminSession } from '@/utils/adminAuth'

const PER_GROUP = 5

export interface AdminSearchResults {
  events: { id: string; name: string; date: string }[]
  customers: { id: string; name: string; email: string }[]
  tickets: { id: string; name: string; event: string }[]
}

const normalize = (value: unknown) =>
  typeof value === 'string' ? value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase() : ''

async function listAll(collection: string, queries: string[] = []) {
  const { databases } = await createAdminClient()
  const all: Record<string, unknown>[] = []
  let cursor: string | undefined
  for (let page = 0; page < 10; page++) {
    const pageQueries = [...queries, Query.limit(500)]
    if (cursor) pageQueries.push(Query.cursorAfter(cursor))
    const { documents } = await databases.listDocuments(process.env.NEXT_PUBLIC_DATABASE!, collection, pageQueries)
    all.push(...(documents as unknown as Record<string, unknown>[]))
    if (documents.length < 500) break
    cursor = documents[documents.length - 1].$id
  }
  return all
}

/** Search box of the admin header: events by name, customers by name / email / phone, ticket types by name. */
export async function searchAdmin(query: string): Promise<AdminSearchResults | null> {
  if (!(await requireAdminSession())) return null
  const needle = normalize(typeof query === 'string' ? query.trim().slice(0, 100) : '')
  if (needle.length < 2) return { events: [], customers: [], tickets: [] }

  const env = process.env
  try {
    const [events, customers, tickets] = await Promise.all([
      listAll(env.NEXT_PUBLIC_APPWRITE_COLLECTION_EVENTS!, [Query.orderDesc('date')]),
      listAll(env.NEXT_PUBLIC_APPWRITE_COLLECTION_CUSTOMERS!, [Query.orderDesc('$createdAt')]),
      listAll(env.NEXT_PUBLIC_APPWRITE_COLLECTION_TICKET!),
    ])
    const eventName = new Map(events.map((event) => [event.$id as string, String(event.name ?? '')]))
    const digits = needle.replace(/\D/g, '')

    return {
      events: events
        .filter((event) => normalize(event.name).includes(needle))
        .slice(0, PER_GROUP)
        .map((event) => ({ id: event.$id as string, name: String(event.name ?? ''), date: String(event.date ?? '') })),
      customers: customers
        .filter(
          (customer) =>
            normalize(customer.fullName).includes(needle) ||
            normalize(customer.email).includes(needle) ||
            (digits.length >= 4 && String(customer.phone ?? '').replace(/\D/g, '').includes(digits))
        )
        .slice(0, PER_GROUP)
        .map((customer) => ({
          id: customer.$id as string,
          name: String(customer.fullName ?? 'Sans nom'),
          email: String(customer.email ?? ''),
        })),
      tickets: tickets
        .filter((ticket) => normalize(ticket.name).includes(needle))
        .slice(0, PER_GROUP)
        .map((ticket) => {
          const eventRef = ticket.event as string | { $id?: string } | undefined
          const eventId = typeof eventRef === 'string' ? eventRef : eventRef?.$id
          return { id: ticket.$id as string, name: String(ticket.name ?? ''), event: eventName.get(eventId ?? '') ?? '' }
        }),
    }
  } catch (error) {
    console.error('Admin search failed', error)
    return null
  }
}
