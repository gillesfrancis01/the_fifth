import { vi, describe, it, expect, beforeEach } from 'vitest'
import { createHash } from 'crypto'
import { POST } from '../src/app/api/visit/route'
import { recordVisit } from '@/utils/recordVisit'

vi.mock('@/utils/recordVisit', () => ({ recordVisit: vi.fn().mockResolvedValue(undefined) }))
vi.mock('next/headers', () => ({ cookies: vi.fn() }))
vi.mock('@/utils/adminSecurity', () => ({ loadAdminSecurity: () => Promise.resolve(null) }))

const BROWSER = 'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15'
const request = (body: unknown, headers: Record<string, string> = {}) =>
  new Request('https://thefifthevent.com/api/visit', {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
    headers: { 'user-agent': BROWSER, 'x-forwarded-for': '203.0.113.7, 10.0.0.1', ...headers },
  })

describe('POST /api/visit', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    process.env.NEXT_PUBLIC_DATABASE = 'db'
    process.env.NEXT_APPWRITE_KEY = 'server-key'
    process.env.ADMIN_PASSWORD = 'admin-pass'
    delete process.env.VISITS_HASH_SECRET
  })

  it('records a visit of a public page with the client IP and browser', async () => {
    const response = await POST(request({ path: '/gallery?x=1' }))

    expect(response.status).toBe(204)
    expect(recordVisit).toHaveBeenCalledWith(
      expect.objectContaining({ path: '/gallery', ip: '203.0.113.7', userAgent: BROWSER, secret: 'server-key', databaseId: 'db' })
    )
  })

  it.each([
    ['a bot', { path: '/' }, { 'user-agent': 'Googlebot/2.1' }],
    ['Do Not Track', { path: '/' }, { dnt: '1' }],
    ['Global Privacy Control', { path: '/' }, { 'sec-gpc': '1' }],
    ['an admin page', { path: '/admin/events' }, {}],
    ['an unknown page', { path: '/wp-login.php' }, {}],
    ['an invalid body', 'not json', {}],
  ])('ignores %s', async (_label, body, headers) => {
    const response = await POST(request(body, headers as Record<string, string>))

    expect(response.status).toBe(204)
    expect(recordVisit).not.toHaveBeenCalled()
  })

  it('ignores staff signed in to the admin', async () => {
    const token = createHash('sha256').update('admin-pass').digest('hex')

    await POST(request({ path: '/' }, { cookie: `other=1; admin-token=${token}` }))

    expect(recordVisit).not.toHaveBeenCalled()
  })

  it('still answers 204 when recording fails', async () => {
    vi.mocked(recordVisit).mockRejectedValueOnce(new Error('appwrite down'))
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const response = await POST(request({ path: '/' }))

    expect(response.status).toBe(204)
  })
})
