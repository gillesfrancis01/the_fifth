// One-time setup of the Appwrite collections behind the visit counter of /admin/statistics.
//
//   node --env-file=.env scripts/setup-stats-collections.mjs
//
// Safe to run again: it only creates what is missing and never modifies or deletes anything.
// No client permissions: only the server (API key) reads and writes these collections.

import { Client, Databases, IndexType } from 'node-appwrite'

const env = (name) => {
  const value = process.env[name]
  if (!value) throw new Error(`Missing ${name} in the environment`)
  return value
}

const client = new Client()
  .setEndpoint(env('NEXT_PUBLIC_ENDPOINT'))
  .setProject(env('NEXT_PUBLIC_APPWRITE_PROJECT'))
  .setKey(env('NEXT_APPWRITE_KEY'))
const databases = new Databases(client)
const databaseId = env('NEXT_PUBLIC_DATABASE')

const day = { key: 'day', type: 'string', size: 10, required: true }
const COLLECTIONS = [
  {
    id: 'site_page_views',
    name: 'Visites : pages vues par jour',
    attributes: [day, { key: 'path', type: 'string', size: 200, required: true }, { key: 'views', type: 'integer', required: true }],
  },
  {
    id: 'site_visits_daily',
    name: 'Visites : total par jour',
    attributes: [day, { key: 'views', type: 'integer', required: true }, { key: 'visitors', type: 'integer', required: true }],
  },
  {
    // Keyed hash of day + IP + browser (no IP stored), deleted after about 48 hours.
    id: 'site_visitor_marks',
    name: 'Visites : repères du jour (effacés après 48 h)',
    attributes: [day],
  },
]

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function waitForAttributes(collectionId, count) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const { attributes } = await databases.listAttributes(databaseId, collectionId)
    const failed = attributes.filter((a) => a.status === 'failed')
    if (failed.length) throw new Error(`${collectionId}: attribute(s) failed: ${failed.map((a) => a.key).join(', ')}`)
    if (attributes.length >= count && attributes.every((a) => a.status === 'available')) return
    await sleep(1000)
  }
  throw new Error(`${collectionId}: attributes still not available after 60 seconds`)
}

for (const collection of COLLECTIONS) {
  try {
    await databases.getCollection(databaseId, collection.id)
    console.log(`Collection "${collection.id}" already exists.`)
  } catch (error) {
    if (error.code !== 404) throw error
    await databases.createCollection(databaseId, collection.id, collection.name, [], false, true)
    console.log(`Created collection "${collection.id}".`)
  }

  const { attributes } = await databases.listAttributes(databaseId, collection.id)
  const existing = new Set(attributes.map((a) => a.key))
  for (const attribute of collection.attributes) {
    if (existing.has(attribute.key)) continue
    if (attribute.type === 'integer') {
      await databases.createIntegerAttribute(databaseId, collection.id, attribute.key, attribute.required, 0)
    } else {
      await databases.createStringAttribute(databaseId, collection.id, attribute.key, attribute.size, attribute.required)
    }
    console.log(`  created attribute "${attribute.key}"`)
  }
  await waitForAttributes(collection.id, collection.attributes.length)

  // The statistics page and the cleanup query by day.
  const { indexes } = await databases.listIndexes(databaseId, collection.id)
  if (!indexes.some((index) => index.key === 'by_day')) {
    await databases.createIndex(databaseId, collection.id, 'by_day', IndexType.Key, ['day'])
    console.log('  created index "by_day"')
  }
}

console.log('Visit counter collections ready.')
