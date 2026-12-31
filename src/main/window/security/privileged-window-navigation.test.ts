import { describe, expect, it } from 'vitest'
import { normalizePrivilegedExternalUrl } from './privileged-window-navigation'

describe('normalizePrivilegedExternalUrl', () => {
  it('allows exact Ceruden support mailto and safe http(s) URLs', () => {
    expect(normalizePrivilegedExternalUrl('mailto:help@ceruden.com')).toBe(
      'mailto:help@ceruden.com'
    )
    expect(normalizePrivilegedExternalUrl('  MAILTO:Help@Ceruden.com  ')).toBe(
      'MAILTO:Help@Ceruden.com'
    )
    expect(normalizePrivilegedExternalUrl('https://console.ceruden.com')).toBe(
      'https://console.ceruden.com/'
    )
  })

  it('rejects arbitrary mailto recipients, query headers, and non-http schemes', () => {
    expect(
      normalizePrivilegedExternalUrl('mailto:help@ceruden.com?body=hello&attach=/etc/passwd')
    ).toBeNull()
    expect(
      normalizePrivilegedExternalUrl('mailto:help@ceruden.com?bcc=attacker@example.com')
    ).toBeNull()
    expect(normalizePrivilegedExternalUrl('mailto:someone-else@example.com')).toBeNull()
    expect(
      normalizePrivilegedExternalUrl('mailto:help@ceruden.com%0Abcc:attacker@example.com')
    ).toBeNull()
    expect(normalizePrivilegedExternalUrl('javascript:alert(1)')).toBeNull()
    expect(normalizePrivilegedExternalUrl('file:///etc/passwd')).toBeNull()
  })
})
