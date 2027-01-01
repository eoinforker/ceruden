import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseGhPrViewJson, type PrWatchSnapshot } from './pr-watch-diff'
import { PrWatchService } from './pr-watch-service'

function snapshotFromRaw(raw: Record<string, unknown>): PrWatchSnapshot {
  return parseGhPrViewJson(JSON.stringify(raw))
}

describe('PrWatchService invariants', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('deduplicates check/review/conflict wakes, enforces wake cap, and auto-stops on merge', async () => {
    vi.useFakeTimers()
    let currentSnapshot = snapshotFromRaw({
      state: 'OPEN',
      mergeable: 'MERGEABLE',
      title: 'Add autonomous goal loop',
      url: 'https://github.com/acme/app/pull/42',
      statusCheckRollup: [
        {
          name: 'old-failure',
          conclusion: 'FAILURE',
          detailsUrl: 'https://github.com/acme/app/runs/1'
        }
      ],
      reviews: [],
      comments: [{ id: 'c-old', author: { login: 'alice' }, body: 'Initial comment' }]
    })

    const wakes: { prNumber: number; summary: string }[] = []
    const service = new PrWatchService({
      pollIntervalMs: 90_000,
      maxWakes: 3,
      runGhPrView: async () => currentSnapshot,
      wakeWorkspaceAgent: async (target, summary) => {
        wakes.push({ prNumber: target.prNumber, summary })
        return true
      }
    })

    // Initial baseline poll records pre-existing items without waking.
    service.startWatch({
      worktreeId: 'wt-1',
      repoPath: '/repo',
      prNumber: 42,
      repoSlug: 'acme/app'
    })
    await Promise.resolve()
    await Promise.resolve()
    expect(wakes).toHaveLength(0)
    expect(service.getStatus('wt-1', 42)?.active).toBe(true)

    // New CI failure + new review comment + new conflict wakes once.
    currentSnapshot = snapshotFromRaw({
      state: 'OPEN',
      mergeable: 'CONFLICTING',
      title: 'Add autonomous goal loop',
      url: 'https://github.com/acme/app/pull/42',
      statusCheckRollup: [
        {
          name: 'old-failure',
          conclusion: 'FAILURE',
          detailsUrl: 'https://github.com/acme/app/runs/1'
        },
        {
          name: 'typecheck',
          conclusion: 'FAILURE',
          detailsUrl: 'https://github.com/acme/app/runs/2'
        }
      ],
      reviews: [
        {
          id: 'r-1',
          author: { login: 'bob' },
          state: 'CHANGES_REQUESTED',
          body: 'Please guard null session IDs'
        }
      ],
      comments: [{ id: 'c-old', author: { login: 'alice' }, body: 'Initial comment' }]
    })

    await service.pollNow('wt-1', 42)
    expect(wakes).toHaveLength(1)
    expect(wakes[0]?.summary).toContain('typecheck: FAILURE')
    expect(wakes[0]?.summary).toContain('bob (CHANGES_REQUESTED)')
    expect(wakes[0]?.summary).toContain('merge conflicts')
    expect(wakes[0]?.summary).not.toContain('old-failure')

    // Polling again with the exact same failures/comments/conflict is deduplicated.
    await service.pollNow('wt-1', 42)
    expect(wakes).toHaveLength(1)

    // PR merge auto-stops watching immediately and removes the active watch.
    currentSnapshot = snapshotFromRaw({
      state: 'MERGED',
      mergeable: 'UNKNOWN',
      title: 'Add autonomous goal loop',
      url: 'https://github.com/acme/app/pull/42',
      statusCheckRollup: [],
      reviews: [],
      comments: []
    })

    const mergedStatus = await service.pollNow('wt-1', 42)
    expect(mergedStatus?.active).toBe(false)
    expect(mergedStatus?.prState).toBe('MERGED')
    expect(mergedStatus?.stopReason).toBe('PR merged')
    expect(service.getStatus('wt-1', 42)).toBeNull()

    service.dispose()
  })

  it('auto-stops once safety wake cap is reached and cleans up on manual stop', async () => {
    vi.useFakeTimers()
    let counter = 0
    const wakes: string[] = []
    const service = new PrWatchService({
      pollIntervalMs: 90_000,
      maxWakes: 2,
      runGhPrView: async () => {
        counter += 1
        return snapshotFromRaw({
          state: 'OPEN',
          mergeable: 'MERGEABLE',
          statusCheckRollup:
            counter === 1
              ? []
              : [
                  {
                    name: `check-${counter}`,
                    conclusion: 'FAILURE',
                    detailsUrl: `https://github.com/acme/app/runs/${counter}`
                  }
                ],
          reviews: [],
          comments: []
        })
      },
      wakeWorkspaceAgent: async (_target, summary) => {
        wakes.push(summary)
        return true
      }
    })

    service.startWatch({ worktreeId: 'wt-cap', repoPath: '/repo', prNumber: 7 })
    await Promise.resolve()
    await Promise.resolve()
    expect(wakes).toHaveLength(0)

    await service.pollNow('wt-cap', 7)
    expect(wakes).toHaveLength(1)
    expect(service.getStatus('wt-cap', 7)?.active).toBe(true)

    const capped = await service.pollNow('wt-cap', 7)
    expect(wakes).toHaveLength(2)
    expect(capped?.active).toBe(false)
    expect(capped?.stopReason).toContain('Reached wake limit')
    expect(service.getStatus('wt-cap', 7)).toBeNull()

    // Manual toggle OFF stops immediately.
    service.startWatch({ worktreeId: 'wt-stop', repoPath: '/repo', prNumber: 9 })
    const stopped = service.stopWatch('wt-stop', 9)
    expect(stopped?.active).toBe(false)
    expect(service.getStatus('wt-stop', 9)).toBeNull()

    service.dispose()
  })
})
