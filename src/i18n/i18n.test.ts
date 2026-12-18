import { describe, expect, it } from 'vitest'
import { dictionaries, translate } from './dictionary'

describe('dictionaries', () => {
  it('Hindi and Gujarati define every English key', () => {
    const en = Object.keys(dictionaries.en)
    for (const lang of ['hi', 'gu'] as const) {
      const missing = en.filter((k) => !(k in dictionaries[lang]))
      expect(missing, `${lang} is missing keys`).toEqual([])
    }
  })
  it('falls back to English, then to the key', () => {
    expect(translate('hi', 'nav.home')).toBe('होम')
    expect(translate('gu', 'does.not.exist')).toBe('does.not.exist')
  })
})
