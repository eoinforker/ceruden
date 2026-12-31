import { describe, expect, it } from 'vitest'
import { isCerudenAttributedPrompt } from './macos-tcc-prompt-watch'

describe('isCerudenAttributedPrompt', () => {
  it('matches Ceruden macOS bundle identifiers and ignores upstream Ceruden identifiers', () => {
    const base = {
      service: 'kTCCServiceSystemPolicyDocumentsFolder',
      accessingIdentifier: 'com.apple.Terminal'
    }
    expect(isCerudenAttributedPrompt({ ...base, responsibleIdentifier: 'dev.perient.app' })).toBe(
      true
    )
    expect(
      isCerudenAttributedPrompt({ ...base, responsibleIdentifier: 'dev.perient.app.helper' })
    ).toBe(true)
    expect(
      isCerudenAttributedPrompt({ ...base, responsibleIdentifier: 'dev.perient.app.dev' })
    ).toBe(true)
    expect(
      isCerudenAttributedPrompt({ ...base, responsibleIdentifier: 'com.eoinforker.ceruden' })
    ).toBe(false)
    expect(
      isCerudenAttributedPrompt({ ...base, responsibleIdentifier: 'com.eoinforker.ceruden.com' })
    ).toBe(false)
  })
})
