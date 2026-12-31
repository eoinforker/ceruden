// Hashes for the policy: argument digests for the audit log and one-call approval fingerprints.
import { createHash } from 'node:crypto'
import { canonicalJson, type ActionRequest } from './agent-action-policy'

export function sha256Hex(text: string): string {
  return createHash('sha256').update(text).digest('hex')
}

export function argsDigest(args: unknown): string {
  return sha256Hex(canonicalJson(args))
}

/** Names one exact call, so a one-time approval lets only that call through. */
export function approvalFingerprint(request: ActionRequest, args: unknown): string {
  return sha256Hex(
    [request.agentId, request.integration, request.action, canonicalJson(args)].join('\0')
  )
}
