import { describe, expect, it } from 'vitest'
import { classifyRemotePairingHostname } from '../../../../../../shared/remote-runtime/pairing/remote-pairing-address'
import {
  getPairingOfferEndpoints,
  PAIRING_OFFER_VERSION
} from '../../../../../../shared/remote-runtime/pairing/mobile-relay-pairing-offer'
import {
  encodePairingOffer,
  parsePairingCode
} from '../../../../../../shared/remote-runtime/pairing/pairing'
import { discoverPairingOfferAddresses } from './pairing-network-interfaces'

describe('multi-address Tailscale/LAN pairing discovery', () => {
  it('classifies *.ts.net MagicDNS hostnames as tailscale', () => {
    expect(classifyRemotePairingHostname('studio-mac.tail1234.ts.net')).toBe('tailscale')
    expect(classifyRemotePairingHostname('STUDIO-MAC.TAIL1234.TS.NET.')).toBe('tailscale')
    expect(classifyRemotePairingHostname('fd7a:115c:a1e0::1')).toBe('tailscale')
    expect(classifyRemotePairingHostname('100.100.10.5')).toBe('vpn')
  })

  it('orders LAN before Tailscale IPv4, MagicDNS, and Tailscale IPv6', async () => {
    const addresses = await discoverPairingOfferAddresses('::', {
      readInterfaces: async () => [
        { name: 'utun4', address: '100.90.12.34', tailscale: true },
        { name: 'utun4', address: 'fd7a:115c:a1e0::ab12', tailscale: true },
        { name: 'en0', address: '192.168.1.42', hasDefaultRoute: true }
      ],
      readMagicDnsName: async () => 'macbook.tail9999.ts.net'
    })
    expect(addresses).toEqual([
      '192.168.1.42',
      '100.90.12.34',
      'macbook.tail9999.ts.net',
      'fd7a:115c:a1e0::ab12'
    ])
  })

  it('round-trips multi-address endpoints in PairingOffer QR URLs', () => {
    const url = encodePairingOffer({
      v: PAIRING_OFFER_VERSION,
      endpoint: 'ws://192.168.1.42:6768',
      endpoints: [
        'ws://192.168.1.42:6768',
        'ws://100.90.12.34:6768',
        'ws://macbook.tail9999.ts.net:6768'
      ],
      deviceToken: 'tok_test_123',
      publicKeyB64: Buffer.alloc(32, 1).toString('base64'),
      scope: 'mobile'
    })
    const parsed = parsePairingCode(url)
    expect(parsed).not.toBeNull()
    expect(getPairingOfferEndpoints(parsed!)).toEqual([
      'ws://192.168.1.42:6768',
      'ws://100.90.12.34:6768',
      'ws://macbook.tail9999.ts.net:6768'
    ])
  })
})
