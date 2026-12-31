import { describe, expect, it } from 'vitest'
import { decodePairingUrl, extractPairingCodeFromUrl, parsePairingCode } from './pairing'

const VALID_PUBLIC_KEY = Buffer.alloc(32, 7).toString('base64')

function encodeOffer(payload: Record<string, unknown>): string {
  return Buffer.from(JSON.stringify(payload), 'utf-8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

describe('mobile pairing URL parsing', () => {
  const offer = {
    v: 2,
    endpoint: 'ws://192.168.1.25:41000/runtime',
    deviceToken: 'tok-123',
    publicKeyB64: VALID_PUBLIC_KEY
  }
  const code = encodeOffer(offer)

  it.each([
    `ceruden://pair?code=${code}`,
    `CERUDEN://PAIR/?code=${code}`,
    `ceruden://pair#${code}`,
    `cerufox://pair?code=${code}`,
    `ceruden://pair?code=${code}`,
    `perient://pair?code=${code}`,
    `PERIENT://PAIR/?code=${code}`,
    `perient://pair#${code}`
  ])('accepts %s', (url) => {
    expect(extractPairingCodeFromUrl(url)).toBe(code)
    expect(decodePairingUrl(url)).toMatchObject(offer)
    expect(parsePairingCode(url)).toMatchObject(offer)
  })

  it('still accepts bare base64url payloads and rejects unrelated schemes or hosts', () => {
    expect(parsePairingCode(code)).toMatchObject(offer)
    expect(extractPairingCodeFromUrl(`https://pair?code=${code}`)).toBeNull()
    expect(extractPairingCodeFromUrl(`perient://pairing?code=${code}`)).toBeNull()
    expect(extractPairingCodeFromUrl(`perient://pair/extra?code=${code}`)).toBeNull()
    expect(parsePairingCode(`evil://pair?code=${code}`)).toBeNull()
  })
})
