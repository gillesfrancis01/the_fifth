// One-time setup of the Appwrite collections behind /admin/settings and /admin/profile.
//
//   node --env-file=.env scripts/setup-admin-collections.mjs
//
// Safe to run again: it only creates what is missing and never modifies or deletes anything.
// No client permissions: only the server (API key) reads and writes these collections.
// - site_settings: one document "main" (contact details, newsletter pop-up, alert email).
//   Until it is saved once from the admin, the site uses the built-in defaults.
// - admin_security: one document "admin" (hashed admin password, notifications read date).
//   Until the password is changed from the admin, ADMIN_PASSWORD is used.

import { Client, Databases } from 'node-appwrite'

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

const string = (key, size) => ({ key, type: 'string', size })
const COLLECTIONS = [
  {
    id: 'site_settings',
    name: 'Réglages du site',
    attributes: [
      string('alert_email', 320),
      { key: 'newsletter_enabled', type: 'boolean' },
      { key: 'newsletter_delay_seconds', type: 'integer', min: 0, max: 600 },
      string('contact_email', 320),
      string('contact_phone', 40),
      string('contact_address', 300),
      string('facebook_url', 500),
      string('instagram_url', 500),
      string('youtube_url', 500),
      string('tiktok_url', 500),
    ],
  },
  {
    id: 'admin_security',
    name: 'Sécurité de l’admin',
    attributes: [string('password_hash', 256), string('password_salt', 64), string('notifications_seen_at', 40)],
  },
]

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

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
    // Every attribute is optional: missing values fall back to the defaults in the code.
    if (attribute.type === 'boolean') {
      await databases.createBooleanAttribute(databaseId, collection.id, attribute.key, false)
    } else if (attribute.type === 'integer') {
      await databases.createIntegerAttribute(databaseId, collection.id, attribute.key, false, attribute.min, attribute.max)
    } else {
      await databases.createStringAttribute(databaseId, collection.id, attribute.key, attribute.size, false)
    }
    console.log(`  created attribute "${attribute.key}"`)
  }

  for (let attempt = 0; attempt < 60; attempt++) {
    const { attributes: current } = await databases.listAttributes(databaseId, collection.id)
    const failed = current.filter((a) => a.status === 'failed')
    if (failed.length) throw new Error(`${collection.id}: attribute(s) failed: ${failed.map((a) => a.key).join(', ')}`)
    if (current.length >= collection.attributes.length && current.every((a) => a.status === 'available')) break
    if (attempt === 59) throw new Error(`${collection.id}: attributes still not available after 60 seconds`)
    await sleep(1000)
  }
}

console.log('Admin collections ready.')
