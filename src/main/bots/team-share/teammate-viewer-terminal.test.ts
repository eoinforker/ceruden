// Regression tests ensuring read-only `viewer` team invites cannot inject input, claim/resize viewports,
// add mobile presence, or open mobile input leases via terminal.subscribe.
import { describe, expect, it, vi } from 'vitest'
import {
  TerminalStreamOpcode,
  type TerminalStreamFrame
} from '../../../shared/terminal/stream/terminal-stream-protocol'
import { registerTerminalSubscribeBinaryControlFrames } from '../../runtime/rpc/methods/terminal/terminal-subscribe-binary-control-frames'
import { publishTerminalSubscribeBinarySnapshot } from '../../runtime/rpc/methods/terminal/terminal-subscribe-binary-snapshot'
import { activateTerminalSubscribeBinaryLive } from '../../runtime/rpc/methods/terminal/terminal-subscribe-binary-live'
import { TERMINAL_SUBSCRIBE_METHODS } from '../../runtime/rpc/methods/terminal/terminal-subscribe-method'
import type {
  TerminalSubscribeBinaryState,
  TerminalSubscriptionArgs
} from '../../runtime/rpc/methods/terminal/terminal-subscribe-types'

describe('viewer read-only terminal.subscribe hardening', () => {
  it('drops binary Input, Resize, and ClaimViewport frames for read-only viewers', () => {
    let capturedHandler: ((frame: TerminalStreamFrame) => void) | null = null
    const sendFrame = vi.fn()
    const writeTerminal = vi.fn()
    const updateRemoteDesktopViewer = vi.fn()

    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: minimal binary control-frame test double providing only the fields read by registerTerminalSubscribeBinaryControlFrames.
    const args = {
      params: { terminal: 'term-1', client: { id: 'viewer-1', type: 'desktop' } },
      runtime: { writeTerminal, updateRemoteDesktopViewer },
      registerBinaryStreamHandler: (
        _streamId: number,
        handler: (f: TerminalStreamFrame) => void
      ) => {
        capturedHandler = handler
        return () => {}
      },
      ptyId: 'pty-1',
      clientId: 'viewer-1',
      isMobile: false,
      supportsDesktopViewportClaims: true,
      supportsWriteUnavailable: true,
      readOnly: true
    } as unknown as TerminalSubscriptionArgs

    registerTerminalSubscribeBinaryControlFrames(args, 1, 'stream:1', {
      isClosed: () => false,
      isBuffering: () => false,
      setRegisteredRemoteDesktopDriver: vi.fn(),
      setPendingRemoteDesktopViewport: vi.fn(),
      getDesktopClaimTail: () => Promise.resolve(true),
      setDesktopClaimTail: vi.fn(),
      sendFrame
    })

    expect(capturedHandler).not.toBeNull()
    capturedHandler!({
      opcode: TerminalStreamOpcode.Input,
      streamId: 1,
      seq: 1,
      payload: new TextEncoder().encode('rm -rf /\n')
    })
    capturedHandler!({
      opcode: TerminalStreamOpcode.Resize,
      streamId: 1,
      seq: 2,
      payload: new TextEncoder().encode(JSON.stringify({ cols: 120, rows: 40 }))
    })
    capturedHandler!({
      opcode: TerminalStreamOpcode.ClaimViewport,
      streamId: 1,
      seq: 3,
      payload: new TextEncoder().encode(JSON.stringify({ cols: 120, rows: 40 }))
    })

    expect(writeTerminal).not.toHaveBeenCalled()
    expect(updateRemoteDesktopViewer).not.toHaveBeenCalled()
    expect(sendFrame).toHaveBeenCalledWith(TerminalStreamOpcode.WriteUnavailable)
  })

  it('never calls addMobilePresence or registers a desktop viewport driver during snapshot for read-only viewers', async () => {
    const addMobilePresence = vi.fn(async () => {})
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test stops immediately on state.closed after the presence/viewport guard.
    const state = {
      closed: true,
      registeredRemoteDesktopDriver: false,
      pendingRemoteDesktopViewport: null
    } as unknown as TerminalSubscribeBinaryState

    // Mobile viewer with viewport
    await publishTerminalSubscribeBinarySnapshot(
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: minimal snapshot args testing readOnly guard before early return on state.closed.
      {
        params: {
          terminal: 't1',
          viewport: { cols: 80, rows: 24 },
          client: { id: 'v1', type: 'mobile' }
        },
        runtime: {},
        registration: {
          signal: new AbortController().signal,
          addMobilePresence,
          publishFirstScreen: (fn: () => Promise<void>) => fn()
        },
        ptyId: 'pty-1',
        clientId: 'v1',
        isMobile: true,
        readOnly: true
      } as unknown as TerminalSubscriptionArgs,
      state,
      null
    )
    expect(addMobilePresence).not.toHaveBeenCalled()

    // Desktop viewer with viewport
    await publishTerminalSubscribeBinarySnapshot(
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: minimal snapshot args testing readOnly guard before early return on state.closed.
      {
        params: {
          terminal: 't1',
          viewport: { cols: 120, rows: 40 },
          client: { id: 'v1', type: 'desktop' }
        },
        runtime: {},
        registration: {
          signal: new AbortController().signal,
          addMobilePresence,
          publishFirstScreen: (fn: () => Promise<void>) => fn()
        },
        ptyId: 'pty-1',
        clientId: 'v1',
        isMobile: false,
        readOnly: true
      } as unknown as TerminalSubscriptionArgs,
      state,
      null
    )
    expect(state.registeredRemoteDesktopDriver).toBe(false)
    expect(state.pendingRemoteDesktopViewport).toBeNull()
  })

  it('never mutates PTY viewport on live activation for read-only viewers', () => {
    const updateRemoteDesktopViewer = vi.fn()
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: minimal live activation state to verify updateViewportForClient is skipped for readOnly.
    const state = {
      closed: false,
      buffering: false,
      registeredRemoteDesktopDriver: true,
      pendingRemoteDesktopViewport: { cols: 120, rows: 40 },
      remoteDesktopSubscriptionKey: 'stream:1',
      pendingOutput: [],
      pendingOutputBytes: 0,
      pendingOutputOverflowed: false,
      pendingQuerySequences: [],
      pendingQueryOverflowed: false,
      resizeGeneration: 0,
      unsubscribeResize: () => {},
      unsubscribeFit: () => {},
      outputBatcher: { push: vi.fn(), flush: vi.fn(), dispose: vi.fn() },
      sendFrame: vi.fn()
    } as unknown as TerminalSubscribeBinaryState

    activateTerminalSubscribeBinaryLive(
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: minimal live activation args verifying readOnly skips viewport mutation.
      {
        params: { terminal: 't1', client: { id: 'v1', type: 'desktop' } },
        runtime: {
          subscribeToTerminalResize: () => () => {},
          subscribeToFitOverrideChanges: () => () => {},
          updateRemoteDesktopViewer
        },
        emit: vi.fn(),
        ptyId: 'pty-1',
        clientId: 'v1',
        isMobile: false,
        supportsDesktopViewportClaims: true,
        readOnly: true
      } as unknown as TerminalSubscriptionArgs,
      state,
      null
    )
    expect(updateRemoteDesktopViewer).not.toHaveBeenCalled()
  })

  it('does not open mobileInputLeaseOnly lease for read-only viewers', async () => {
    const subscribeMethod = TERMINAL_SUBSCRIBE_METHODS[0]!
    const addMobilePresence = vi.fn()
    const abortController = new AbortController()
    abortController.abort()
    await subscribeMethod.handler(
      {
        terminal: 'term-1',
        client: { id: 'v1', type: 'mobile' },
        capabilities: { terminalBinaryStream: 1, mobileInputLeaseOnly: 1 }
      },
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: minimal RpcContext verifying aborted/readOnly viewer never enters lease path.
      {
        runtime: {
          resolveLeafForHandle: () => ({ ptyId: 'pty-1' }),
          addMobilePresence
        },
        sendBinary: vi.fn(),
        signal: abortController.signal,
        callerScope: {
          kind: 'bot-share',
          botId: 'bot-1',
          accountId: 'invite-member:m1',
          role: 'viewer',
          inviteId: 'inv-1',
          workspaceTier: true
        }
      } as unknown as Parameters<typeof subscribeMethod.handler>[1],
      vi.fn()
    )
    expect(addMobilePresence).not.toHaveBeenCalled()
  })
})
