import { describe, expect, it } from 'vitest'
import {
  MAX_EARLY_E2EE_HEADER_BYTES,
  decodeEarlyE2eeHeader,
  decodeRelayPhoneAuthHeader
} from './control-messages.js'
import { RelayAuthSchema } from './credential-messages.js'
import {
  buildHostProofTranscript
} from './host-proof-transcript.js'

describe('relay protocol contract', () => {
  it('locks the complete host key-possession transcript', () => {
    const transcript = buildHostProofTranscript({
      relayOrigin: 'https://relay.ceruden.com',
      relayEphemeralPublicKey: new Uint8Array(32).fill(1),
      challengeNonce: new Uint8Array(24).fill(4),
      challengeId: 'challenge-1',
      issuedAt: 1_700_000_000_000,
      expiresAt: 1_700_000_010_000,
      userId: 'user-1',
      profileId: 'profile-1',
      organizationId: 'org-1',
      relayHostId: 'abcdefghijklmnop',
      hostPublicKey: new Uint8Array(32).fill(2),
      assignmentEpoch: 7,
      previousGeneration: 6,
      resumeRequested: true
    })
    expect(Buffer.from(transcript).toString('base64url')).toBe(
      'AAAACHByb3RvY29sAAAAG2NlcnVkZW4tcmVsYXktaG9zdC1wcm9vZi92MQAAAAd2ZXJzaW9uAAAAAQEAAAALcmVsYXlPcmlnaW4AAAAZaHR0cHM6Ly9yZWxheS5jZXJ1ZGVuLmNvbQAAABdyZWxheUVwaGVtZXJhbFB1YmxpY0tleQAAACABAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQAAAA5jaGFsbGVuZ2VOb25jZQAAABgEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQAAAALY2hhbGxlbmdlSWQAAAALY2hhbGxlbmdlLTEAAAAIaXNzdWVkQXQAAAAIAAABi8_laAAAAAAJZXhwaXJlc0F0AAAACAAAAYvP5Y8QAAAABnVzZXJJZAAAAAZ1c2VyLTEAAAAJcHJvZmlsZUlkAAAACXByb2ZpbGUtMQAAAA5vcmdhbml6YXRpb25JZAAAAAVvcmctMQAAAAtyZWxheUhvc3RJZAAAABBhYmNkZWZnaGlqa2xtbm9wAAAADWhvc3RQdWJsaWNLZXkAAAAgAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIAAAAPYXNzaWdubWVudEVwb2NoAAAACAAAAAAAAAAHAAAAEnByZXZpb3VzR2VuZXJhdGlvbgAAAAgAAAAAAAAABgAAAA9yZXN1bWVSZXF1ZXN0ZWQAAAABAQ'
    )
  })

  it('decodes bounded base64url early E2EE headers and rejects malformed or oversized payloads', () => {
    const json = JSON.stringify({ type: 'e2ee_hello', v: 2, context: { transport: 'relay' } })
    expect(decodeEarlyE2eeHeader(Buffer.from(json, 'utf8').toString('base64url'))).toBe(json)
    expect(decodeEarlyE2eeHeader(null)).toBeNull()
    expect(decodeEarlyE2eeHeader('')).toBeNull()
    expect(decodeEarlyE2eeHeader('not+valid/base64url=')).toBeNull()
    // Invalid UTF-8 byte sequence (0xff 0xfe) must be rejected cleanly.
    expect(decodeEarlyE2eeHeader(Buffer.from([0xff, 0xfe]).toString('base64url'))).toBeNull()
    const oversized = Buffer.alloc(MAX_EARLY_E2EE_HEADER_BYTES + 1, 0x61).toString('base64url')
    expect(decodeEarlyE2eeHeader(oversized)).toBeNull()
    expect(
      RelayAuthSchema.safeParse({ v: 1, mode: 'connect', credential: 'A'.repeat(43) }).success
    ).toBe(true)
    expect(decodeRelayPhoneAuthHeader(`Bearer ${'A'.repeat(43)}`)).toBe('A'.repeat(43))
    expect(decodeRelayPhoneAuthHeader(`bearer ${'B'.repeat(43)}`)).toBe('B'.repeat(43))
    expect(decodeRelayPhoneAuthHeader('A'.repeat(43))).toBeNull()
    expect(decodeRelayPhoneAuthHeader('Bearer ')).toBeNull()
    expect(decodeRelayPhoneAuthHeader(null)).toBeNull()
  })
})
