import { describe, expect, it } from 'vitest'
import {
  COMMUNITY_MARKETPLACE_GIT_SOURCE,
  PLUGIN_INSTALL_LINK_MAX_LENGTH,
  isPluginInstallLinkArgument,
  parsePluginInstallLink,
  pluginInstallLinkFromArguments
} from './plugin-install-link'
import { hasOfficialPluginPublisher } from './plugin-marketplace'

describe('plugin-install-link', () => {
  it.each(['ceruden', 'cerufox', 'perient'])(
    'parses %s://plugins/<publisher.id> links for official and community catalogs',
    (scheme) => {
      const officialUrl = `${scheme}://plugins/eoinforker.ceruden-excalidraw`
      expect(isPluginInstallLinkArgument(officialUrl)).toBe(true)
      expect(parsePluginInstallLink(officialUrl)).toEqual({
        pluginKey: 'eoinforker.ceruden-excalidraw',
        catalog: { kind: 'official' }
      })

      const communityUrl = `${scheme}://plugins/acme.fleet-monitor?catalog=community`
      expect(isPluginInstallLinkArgument(communityUrl)).toBe(true)
      expect(parsePluginInstallLink(communityUrl)).toEqual({
        pluginKey: 'acme.fleet-monitor',
        catalog: { kind: 'community', source: COMMUNITY_MARKETPLACE_GIT_SOURCE }
      })
    }
  )

  it('extracts plugin links from argv while preserving oversize inputs for error handling', () => {
    const link = 'ceruden://plugins/eoinforker.ceruden-ayu?catalog=official'
    expect(pluginInstallLinkFromArguments(['ceruden', '--flag', link])).toBe(link)

    const oversized = `ceruden://plugins/acme.${'a'.repeat(PLUGIN_INSTALL_LINK_MAX_LENGTH)}`
    const extracted = pluginInstallLinkFromArguments([oversized])
    expect(extracted?.length).toBe(PLUGIN_INSTALL_LINK_MAX_LENGTH + 1)
    expect(parsePluginInstallLink(extracted!)).toBeNull()
  })

  it('rejects malformed URLs, unknown schemes, and non-official reserved publisher spoofs', () => {
    expect(isPluginInstallLinkArgument('https://ceruden.eoinfr7.workers.dev/plugins.html')).toBe(
      false
    )
    expect(parsePluginInstallLink('ceruden://plugins/bad-key')).toBeNull()
    expect(parsePluginInstallLink('ceruden://plugins/acme.tool?extra=1')).toBeNull()
    expect(
      parsePluginInstallLink('ceruden://plugins/eoinforker.ceruden-ayu?catalog=community')
    ).toBeNull()
    expect(
      parsePluginInstallLink('ceruden://plugins/perient.perient-themes?catalog=community')
    ).toBeNull()
  })

  it('treats eoinforker, perient, and ceruden as official plugin publishers', () => {
    expect(hasOfficialPluginPublisher('eoinforker.ceruden-ayu')).toBe(true)
    expect(hasOfficialPluginPublisher('perient.perient-themes')).toBe(true)
    expect(hasOfficialPluginPublisher('ceruden.cerufox-pack')).toBe(true)
    expect(hasOfficialPluginPublisher('acme.community-pack')).toBe(false)
  })
})
