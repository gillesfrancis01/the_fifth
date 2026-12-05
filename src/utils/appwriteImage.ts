/**
 * Turns a stored image reference into a URL the browser can load:
 * - a site path (/portfolio/event1.jpg) or a full URL is returned as is;
 * - anything else is an Appwrite file ID in the events bucket.
 */
export function appwriteImageUrl(ref: string | null | undefined): string {
  if (!ref) return ''
  if (ref.startsWith('/') || /^https?:\/\//.test(ref)) return ref

  const endpoint = process.env.NEXT_PUBLIC_ENDPOINT
  const bucketId = process.env.NEXT_PUBLIC_APPWRITE_BUCKETS_EVENT
  const projectId = process.env.NEXT_PUBLIC_APPWRITE_PROJECT
  if (!endpoint || !bucketId || !projectId) return ref

  return `${endpoint}/storage/buckets/${bucketId}/files/${ref}/view?project=${projectId}&mode=admin`
}
