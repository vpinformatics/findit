import { describe, expect, it } from 'vitest'
import { formatDistance, haversineKm, sanitizeSearchTerm, timeAgo } from './utils'

describe('haversineKm', () => {
  it('is ~1.9 km between Ahmedabad centre and Navrangpura', () => {
    const d = haversineKm([23.0225, 72.5714], [23.0366, 72.5605])
    expect(d).toBeGreaterThan(1.5); expect(d).toBeLessThan(2.5)
  })
  it('is zero for identical points', () => expect(haversineKm([23, 72], [23, 72])).toBe(0))
})

describe('formatDistance', () => {
  it('uses metres under a km and km above', () => {
    expect(formatDistance(0.43)).toMatch(/m$/)
    expect(formatDistance(2.34)).toBe('2.3 km')
    expect(formatDistance(48.2)).toBe('48 km')
  })
})

describe('sanitizeSearchTerm', () => {
  it('strips characters that could alter a PostgREST filter', () => {
    expect(sanitizeSearchTerm('wallet),title.eq.x%')).not.toMatch(/[%),]/)
    expect(sanitizeSearchTerm('  black   bag ')).toBe('black bag')
  })
})

describe('timeAgo', () => {
  it('formats relative times', () => {
    const now = Date.parse('2026-01-10T12:00:00Z')
    expect(timeAgo('2026-01-10T11:59:50Z', now)).toBe('just now')
    expect(timeAgo('2026-01-10T11:30:00Z', now)).toBe('30 min ago')
    expect(timeAgo('2026-01-08T12:00:00Z', now)).toBe('2 days ago')
  })
})
