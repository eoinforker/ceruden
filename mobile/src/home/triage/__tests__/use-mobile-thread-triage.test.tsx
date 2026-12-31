import { createElement, type ReactNode } from 'react'
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createInMemoryAsyncStorage } from '../../../test-support/in-memory-async-storage'
import type { AgentListRow } from '../../../agents/agent-list-rows'
import type { AgentListRowHandlers } from '../../../agents/MobileAgentListRows'
import { MobileAgentListRows } from '../../../agents/MobileAgentListRows'
import type { HostProfile } from '../../../host-catalog/host-profile'
import {
  DEFAULT_LAPTOP_UPTIME_KEY,
  DEFAULT_TRIAGE_STATE_KEY,
  TRIAGE_UNDO_TIMEOUT_MS,
  createLaptopUptimeTracker,
  createThreadTriageStore,
  useMobileThreadTriage,
  type MobileThreadTriage,
  type UseMobileThreadTriageOptions
} from '../index'

vi.mock('react-native', async () => {
  const { createElement: h } = await import('react')
  return {
    AccessibilityInfo: {
      isReduceMotionEnabled: () => Promise.resolve(false),
      addEventListener: () => ({ remove: () => {} })
    },
    Alert: { alert: () => {} },
    AppState: { currentState: 'active', addEventListener: () => ({ remove: () => {} }) },
    Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios },
    Pressable: ({ children, ...props }: { children?: unknown }) =>
      h(
        'Pressable',
        props,
        typeof children === 'function' ? children({ pressed: false }) : children
      ),
    StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
    Text: 'Text',
    View: 'View'
  }
})

vi.mock('lucide-react-native', () => ({
  Bell: 'Bell',
  Check: 'Check',
  ChevronDown: 'ChevronDown',
  ChevronRight: 'ChevronRight',
  Eye: 'Eye',
  EyeOff: 'EyeOff',
  WifiOff: 'WifiOff',
  X: 'X'
}))

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: () => Promise.resolve(null), setItem: () => Promise.resolve() }
}))

vi.mock('../../../components/list/SwipeRowActions', () => ({
  SwipeRowActions: (props: { children: (guard: (fn: () => void) => () => void) => ReactNode }) =>
    props.children((fn) => fn)
}))
vi.mock('../../../components/icons/MobileAgentIcon', () => ({ MobileAgentIcon: () => null }))
vi.mock('../../../bots/MobileBotAvatar', () => ({ MobileBotAvatar: () => null }))
vi.mock('../../../agents/presentation/AgentSpinner', () => ({ AgentSpinner: () => null }))
vi.mock('../../../host-descriptors/use-host-display', () => ({
  useHostDisplay: (host: HostProfile | null) => ({
    title: host?.personalName ?? host?.name ?? 'Host'
  })
}))

const HOUR_MS = 60 * 60_000
const NOW = Date.UTC(2026, 5, 10, 12, 0)
const HANDLERS: AgentListRowHandlers = {
  onOpen: () => {},
  onLongPress: () => {},
  onSetRead: () => {},
  onClear: () => {}
}
const HOST: HostProfile = {
  id: 'h1',
  name: 'MacBook',
  endpoint: 'http://127.0.0.1:1',
  deviceToken: 'tok',
  publicKeyB64: 'cGs=',
  lastConnected: NOW
}

function makeRow(key: string, title: string, overrides: Partial<AgentListRow> = {}): AgentListRow {
  return {
    key,
    hostId: 'h1',
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: minimal stub for row rendering.
    entry: {
      worktreeId: 'wt-1',
      workspaceName: 'app',
      agent: {
        paneKey: key,
        agentType: 'claude',
        title,
        prompt: '',
        state: 'done',
        stateStartedAt: NOW
      }
    } as unknown as AgentListRow['entry'],
    title,
    forked: false,
    dotState: 'done',
    timeAt: NOW,
    stale: false,
    offline: false,
    clearable: false,
    depth: 0,
    workers: [],
    ...overrides
  }
}

let renderer: ReactTestRenderer | undefined

afterEach(() => {
  act(() => renderer?.unmount())
  renderer = undefined
  vi.useRealTimers()
})

const isPressable = (node: ReactTestInstance) => String(node.type) === 'Pressable'

describe('useMobileThreadTriage', () => {
  it('hydrates once, drives settle/snooze/unsnooze/undo, and clears the 5s timer on unmount', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
    const storage = createInMemoryAsyncStorage()
    const seed = createThreadTriageStore({ storage })
    seed.settle('pre-settled', NOW - 1000)
    await seed.persist()
    const getItemSpy = vi.spyOn(storage, 'getItem')

    let current: MobileThreadTriage | undefined
    function Harness(props: { options: UseMobileThreadTriageOptions }) {
      current = useMobileThreadTriage(props.options)
      return null
    }
    const now = () => Date.now()
    const options: UseMobileThreadTriageOptions = { storage, now }
    await act(async () => {
      renderer = create(createElement(Harness, { options }))
    })
    expect(current?.hydrated).toBe(true)
    expect(current?.getState('pre-settled')).toBe('settled')
    const stateReads = getItemSpy.mock.calls.filter(([k]) => k === DEFAULT_TRIAGE_STATE_KEY).length
    expect(stateReads).toBe(1)

    await act(async () => {
      renderer?.update(createElement(Harness, { options: { storage, now } }))
    })
    expect(getItemSpy.mock.calls.filter(([k]) => k === DEFAULT_TRIAGE_STATE_KEY).length).toBe(1)

    act(() => {
      current?.settle('t-1', 'Fix nav')
    })
    expect(current?.getState('t-1')).toBe('settled')
    expect(current?.undoBanner?.threadId).toBe('t-1')
    expect(vi.getTimerCount()).toBe(1)

    act(() => {
      vi.advanceTimersByTime(TRIAGE_UNDO_TIMEOUT_MS)
    })
    expect(current?.undoBanner).toBeNull()

    act(() => {
      current?.snooze('t-2', '1h', undefined, 'Review PR')
    })
    expect(current?.getState('t-2')).toBe('snoozed')
    expect(vi.getTimerCount()).toBe(1)

    act(() => {
      current?.undo()
    })
    expect(current?.getState('t-2')).toBe('active')
    expect(current?.undoBanner).toBeNull()
    expect(vi.getTimerCount()).toBe(0)

    act(() => {
      current?.settle('t-3')
    })
    expect(vi.getTimerCount()).toBe(1)
    act(() => {
      renderer?.unmount()
    })
    renderer = undefined
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('MobileAgentListRows triage integration', () => {
  it('stays clean when active, shelves settled threads with Undo, and shows laptop-quiet notice', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
    const storage = createInMemoryAsyncStorage()
    const uptime = createLaptopUptimeTracker({ storage, storageKey: DEFAULT_LAPTOP_UPTIME_KEY })
    for (let i = 24; i >= 1; i -= 1) {
      uptime.recordHeartbeat('h1', i <= 10, NOW - i * HOUR_MS)
    }
    await uptime.persist()

    const triage = createThreadTriageStore({ storage })
    triage.snooze('r-snoozed', '1h', NOW)
    triage.snooze('r-wake', '1h', NOW)
    await triage.persist()

    const rows = [
      makeRow('r-active', 'Active thread'),
      makeRow('r-snoozed', 'Snoozed thread'),
      makeRow('r-wake', 'Approval thread', { dotState: 'permission' })
    ]
    await act(async () => {
      renderer = create(
        createElement(MobileAgentListRows, {
          rows,
          footer: 'workspace',
          nameDesktop: false,
          hosts: [HOST],
          handlers: HANDLERS,
          triageOptions: { storage, now: () => Date.now() }
        })
      )
    })

    const root = renderer!.root
    const textOf = () =>
      root
        .findAll((node) => String(node.type) === 'Text')
        .map((node) => node.children.join(''))
        .join(' | ')

    expect(textOf()).toContain('Active thread')
    expect(textOf()).toContain('Approval thread')
    expect(textOf()).toContain('Snoozed')
    expect(textOf()).not.toContain('Snoozed thread')
    expect(textOf()).not.toContain('Settled')
    expect(textOf()).not.toContain('averages under')

    const settleBtn = root.find(
      (node) => isPressable(node) && node.props.accessibilityLabel === 'Settle Active thread'
    )
    act(() => settleBtn.props.onPress({ stopPropagation: () => {} }))
    expect(textOf()).toContain('Settled')
    expect(textOf()).toContain('Undo')

    const undoBtn = root.find(
      (node) => isPressable(node) && node.props.accessibilityLabel === 'Undo'
    )
    act(() => undoBtn.props.onPress())
    expect(textOf()).not.toContain('Undo')
    expect(textOf()).not.toContain('Settled')

    await act(async () => {
      renderer?.update(
        createElement(MobileAgentListRows, {
          rows: [makeRow('r-active', 'Active thread', { offline: true })],
          footer: 'workspace',
          nameDesktop: false,
          hosts: [HOST],
          handlers: HANDLERS,
          triageOptions: { storage, now: () => Date.now() }
        })
      )
    })
    expect(textOf()).toContain('MacBook averages under 22h/day')
  })
})
