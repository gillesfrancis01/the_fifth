import { vi, describe, it, expect, beforeEach } from 'vitest'
import { safeEqual } from '../src/utils/safeCompare'
import { clearLoginFailures, isLoginBlocked, recordLoginFailure } from '../src/utils/loginThrottle'
import { POST } from '../src/app/api/admin/login/route'

vi.mock('next/headers', () => ({ cookies: vi.fn() }))
vi.mock('@/utils/adminSecurity', () => ({ loadAdminSecurity: () => Promise.resolve(null) }))

describe('safeEqual', () => {
  it('matches identical secrets and rejects different ones, whatever their length', () => {
    expect(safeEqual('s3cret', 's3cret')).toBe(true)
    expect(safeEqual('s3cret', 's3creT')).toBe(false)
    expect(safeEqual('s3cret', 's3cret-longer')).toBe(false)
    expect(safeEqual('', 's3cret')).toBe(false)
  })
})

describe('login throttle', () => {
  beforeEach(() => clearLoginFailures('k'))

  it('blocks after 5 failures and unblocks after the window', () => {
    const start = 1_000_000
    for (let i = 0; i < 4; i += 1) recordLoginFailure('k', start)
    expect(isLoginBlocked('k', start)).toBe(false)

    recordLoginFailure('k', start)
    expect(isLoginBlocked('k', start)).toBe(true)
    expect(isLoginBlocked('k', start + 16 * 60 * 1000)).toBe(false)
  })
})

describe('admin login route', () => {
  const login = (password: unknown, ip = '203.0.113.7') =>
    POST(
      new Request('http://localhost/api/admin/login', {
        method: 'POST',
        headers: { 'x-forwarded-for': ip, 'content-type': 'application/json' },
        body: JSON.stringify({ password }),
      })
    )

  beforeEach(() => {
    process.env.ADMIN_PASSWORD = 'correct-horse'
    clearLoginFailures('admin:203.0.113.7')
  })

  it('accepts the right password and rejects a wrong or non-string one', async () => {
    expect((await login('correct-horse')).status).toBe(200)
    expect((await login('wrong')).status).toBe(401)
    expect((await login({ $ne: '' })).status).toBe(400)
  })

  it('answers 429 after 5 wrong passwords, even if the next one is right', async () => {
    for (let i = 0; i < 5; i += 1) expect((await login('wrong')).status).toBe(401)

    expect((await login('correct-horse')).status).toBe(429)
    expect((await login('correct-horse', '198.51.100.9')).status).toBe(200)
  })
})
