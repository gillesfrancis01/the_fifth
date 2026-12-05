// One-time setup of the Appwrite `portfolio` collection used by /admin/portfolio.
//
//   node --env-file=.env scripts/setup-portfolio-collection.mjs
//
// Safe to run again: it only creates what is missing. When the collection is empty,
// it imports the 3 projects that used to be hard-coded in src/constants (with their
// images from public/), so the site looks the same after the switch.
// It never modifies or deletes anything that already exists.

import path from 'node:path'
import { Client, Databases, Storage, ID, Query } from 'node-appwrite'
import { InputFile } from 'node-appwrite/file'

const env = (name, fallback) => {
  const value = process.env[name] || fallback
  if (!value) throw new Error(`Missing ${name} in the environment`)
  return value
}

const client = new Client()
  .setEndpoint(env('NEXT_PUBLIC_ENDPOINT'))
  .setProject(env('NEXT_PUBLIC_APPWRITE_PROJECT'))
  .setKey(env('NEXT_APPWRITE_KEY'))
const databases = new Databases(client)
const storage = new Storage(client)

const databaseId = env('NEXT_PUBLIC_DATABASE')
const bucketId = env('NEXT_PUBLIC_APPWRITE_BUCKETS_EVENT')
const collectionId = env('NEXT_PUBLIC_APPWRITE_COLLECTION_PORTFOLIO', 'portfolio')

const ATTRIBUTES = [
  { key: 'name_fr', size: 200, required: true },
  { key: 'name_en', size: 200, required: true },
  { key: 'client', size: 200, required: false },
  { key: 'description_fr', size: 2000, required: true },
  { key: 'description_en', size: 2000, required: true },
  { key: 'image', size: 500, required: true },
]

// Oldest first: the site lists newest first, so project 1 must be created last.
const INITIAL_PROJECTS = [
  {
    file: 'event3.jpg',
    name_fr: 'Cérémonie de Mariage',
    name_en: 'Wedding Party',
    client: null,
    description_fr:
      'Un moment de pure émotion sous une arche florale romantique, suivi d’un dîner raffiné et de danses jusqu’au bout de la nuit.',
    description_en:
      'A timeless celebration of love, filled with elegance, joy, and unforgettable moments. Surrounded by family and friends, the couple said "I do" under a romantic floral arch, followed by an enchanting evening of fine dining, dancing, and heartfelt toasts.',
  },
  {
    file: 'event2.jpg',
    name_fr: 'Soirée d’Anniversaire Privée',
    name_en: 'Birthday Party',
    client: null,
    description_fr:
      'Lumières étincelantes, DJ live, gourmandises, et une ambiance électrisante. Une fête inoubliable pour célébrer la vie en grand.',
    description_en:
      'A night to remember! This exclusive private party featured dazzling lights, live DJ sets, gourmet treats, and a vibrant crowd. Laughter, dancing, and unforgettable vibes made it the ultimate celebration for our special guests',
  },
  {
    file: 'event1.jpg',
    name_fr: 'Conférence Annuelle des Ventes',
    name_en: 'Annual Sales Conference',
    client: 'Lashes By Laura',
    description_fr:
      'Des ateliers interactifs, des conférences inspirantes et du réseautage stratégique pour une journée dédiée à l’innovation et à la réussite collective.',
    description_en:
      'The Annual Sales Conference brought together experts and professionals for interactive workshops, inspiring talks, and powerful networking moments—an unforgettable gathering focused on innovation, strategy, and shared success.',
  },
]

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function ensureCollection() {
  try {
    await databases.getCollection(databaseId, collectionId)
    console.log(`Collection "${collectionId}" already exists.`)
  } catch (error) {
    if (error.code !== 404) throw error
    // No client permissions: the site reads it server-side with the API key, like the other collections.
    await databases.createCollection(databaseId, collectionId, 'Portfolio', [], false, true)
    console.log(`Created collection "${collectionId}".`)
  }
}

async function ensureAttributes() {
  const { attributes } = await databases.listAttributes(databaseId, collectionId)
  const existing = new Set(attributes.map((attribute) => attribute.key))
  for (const { key, size, required } of ATTRIBUTES) {
    if (existing.has(key)) continue
    await databases.createStringAttribute(databaseId, collectionId, key, size, required)
    console.log(`Created attribute "${key}".`)
  }

  // Attributes are created asynchronously; documents can only be written once they are available.
  for (let attempt = 0; attempt < 60; attempt++) {
    const { attributes: current } = await databases.listAttributes(databaseId, collectionId)
    const pending = current.filter((attribute) => attribute.status !== 'available')
    const failed = current.filter((attribute) => attribute.status === 'failed')
    if (failed.length) throw new Error(`Attribute(s) failed: ${failed.map((a) => a.key).join(', ')}`)
    if (!pending.length && current.length >= ATTRIBUTES.length) return
    await sleep(1000)
  }
  throw new Error('Attributes still not available after 60 seconds')
}

async function importInitialProjects() {
  const { total } = await databases.listDocuments(databaseId, collectionId, [Query.limit(1)])
  if (total > 0) {
    console.log(`Collection already has ${total} project(s): nothing imported.`)
    return
  }

  for (const { file, ...project } of INITIAL_PROJECTS) {
    const upload = await storage.createFile(
      bucketId,
      ID.unique(),
      InputFile.fromPath(path.join(process.cwd(), 'public', 'portfolio', file), `portfolio-${file}`)
    )
    await databases.createDocument(databaseId, collectionId, ID.unique(), { ...project, image: upload.$id })
    console.log(`Imported "${project.name_fr}" (image ${upload.$id}).`)
    await sleep(1100) // distinct $createdAt, so the order on the site is kept
  }
}

await ensureCollection()
await ensureAttributes()
await importInitialProjects()
console.log('Portfolio collection ready.')
