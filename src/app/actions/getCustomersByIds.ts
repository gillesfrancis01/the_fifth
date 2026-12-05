'use server'

import { Customer } from '@/types'
import { createAdminClient } from '../../../config/appwrite'
import { requireAdminSession } from '@/utils/adminAuth'
import { Query } from 'node-appwrite'

export default async function getCustomersByIds(ids: string[]): Promise<Customer[]> {
    if (ids.length === 0) {
        return []
    }

    if (!(await requireAdminSession())) {
        return []
    }

    try {
        const { databases } = await createAdminClient()

        // De-duplicate IDs, then ask in batches of 100: the admin now loads every
        // reservation, so the list can grow past what one query should carry.
        const uniqueIds = Array.from(new Set(ids))
        const batches: string[][] = []
        for (let i = 0; i < uniqueIds.length; i += 100) batches.push(uniqueIds.slice(i, i + 100))

        const results = await Promise.all(
            batches.map((batch) =>
                databases.listDocuments(
                    process.env.NEXT_PUBLIC_DATABASE!,
                    process.env.NEXT_PUBLIC_APPWRITE_COLLECTION_CUSTOMERS!,
                    [Query.equal('$id', batch), Query.limit(batch.length)]
                )
            )
        )

        return results.flatMap(({ documents }) => documents) as unknown as Customer[]
    } catch (error) {
        console.error('failed to get customers by ids', error)
        return []
    }
}
