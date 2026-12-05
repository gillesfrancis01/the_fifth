import { describe, it, expect } from 'vitest'
import { isBot, normalizeVisitPath, pageViewDocId, visitorMarkId, dailyDocId } from '../src/utils/visits'

describe('isBot', () => {
  it.each([
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    'facebookexternalhit/1.1',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/120.0',
    'curl/8.4.0',
    '',
  ])('treats %j as a bot', (ua) => {
    expect(isBot(ua)).toBe(true)
  })

  it('accepts a regular browser', () => {
    expect(isBot('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1')).toBe(false)
  })
})

describe('normalizeVisitPath', () => {
  it('keeps the path and drops the query string and hash', () => {
    expect(normalizeVisitPath('/event?id=123#tickets')).toBe('/event')
  })

  it('removes a trailing slash except for the home page', () => {
    expect(normalizeVisitPath('/gallery/')).toBe('/gallery')
    expect(normalizeVisitPath('/')).toBe('/')
  })

  it('accepts event and service detail pages', () => {
    expect(normalizeVisitPath('/event/6912ab34cd')).toBe('/event/6912ab34cd')
    expect(normalizeVisitPath('/service/3')).toBe('/service/3')
  })

  it.each([undefined, '', 'gallery', '/random-page', '/event/a/b', '//evil.example', 'https://evil.example/', '/admin', '/admin/events', '/scan', '/check-in', '/api/visit', '/' + 'a'.repeat(300)])(
    'rejects %j',
    (path) => {
      expect(normalizeVisitPath(path as string)).toBeNull()
    }
  )
})

describe('document ids', () => {
  it('builds stable, Appwrite-safe ids', () => {
    const id = pageViewDocId('2026-12-05', '/event')
    expect(id).toBe(pageViewDocId('2026-12-05', '/event'))
    expect(id).not.toBe(pageViewDocId('2026-12-05', '/gallery'))
    expect(id).not.toBe(pageViewDocId('2026-12-06', '/event'))
    expect(id).toMatch(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$/)
    expect(dailyDocId('2026-12-05')).toBe('d_20261205')
  })

  it('derives the visitor mark from day, IP and browser without exposing the IP', () => {
    const mark = visitorMarkId('secret', '2026-12-05', '203.0.113.7', 'UA')
    expect(mark).toMatch(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$/)
    expect(mark).not.toContain('203')
    expect(mark).toBe(visitorMarkId('secret', '2026-12-05', '203.0.113.7', 'UA'))
    expect(mark).not.toBe(visitorMarkId('secret', '2026-12-06', '203.0.113.7', 'UA'))
    expect(mark).not.toBe(visitorMarkId('secret', '2026-12-05', '203.0.113.8', 'UA'))
    expect(mark).not.toBe(visitorMarkId('other-secret', '2026-12-05', '203.0.113.7', 'UA'))
  })
})
