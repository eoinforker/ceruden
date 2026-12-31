import { describe, expect, it } from 'vitest'
import type { Project, ProjectHostSetup } from '../../shared/project/project-types'
import { ProjectSecretResolver } from '../credentials/project-secrets/project-secret-resolver'
import type {
  ProjectRuntimeContextStore,
  ResolveProjectRuntimeContextArgs
} from '../runtime/project-context/project-runtime-context-resolver'
import {
  resolveBotProjectRuntimeEnv,
  resolveBotSessionEnv,
  withBotTurnDeadlineEnv
} from './bot-project-runtime-env'

const sampleProject: Project = {
  id: 'proj_bot',
  displayName: 'Bot Project',
  badgeColor: '#3b82f6',
  sourceRepoIds: ['repo-api'],
  members: [
    { id: 'm1', displayName: 'api', kind: 'git', repoId: 'repo-api' },
    { id: 'm2', displayName: 'docs', kind: 'git', repoId: 'repo-docs' }
  ],
  config: {
    envVars: { APP_ENV: 'staging' },
    secretDeclarations: [
      { name: 'API_KEY', required: true },
      { name: 'UNBOUND_SECRET', required: true }
    ]
  },
  createdAt: 1,
  updatedAt: 1
}

function makeStore(): ProjectRuntimeContextStore {
  const setup: ProjectHostSetup = {
    id: 'setup-1',
    projectId: 'proj_bot',
    repoId: 'repo-api',
    hostId: 'local',
    displayName: 'api',
    path: '/tmp/api',
    setupState: 'ready',
    setupMethod: 'legacy-repo',
    createdAt: 1,
    updatedAt: 1
  }
  return {
    getRepo: () => undefined,
    getProjects: () => [sampleProject],
    getProjectHostSetups: () => [setup]
  }
}

function makeSecretResolver(): NonNullable<ResolveProjectRuntimeContextArgs['resolveSecrets']> {
  const resolver = new ProjectSecretResolver({
    readHostVaultSecret: async () => 'secret-api-value'
  })
  return (args) =>
    resolver.resolve({
      projectId: args.projectId,
      declarations: args.declarations,
      stage: args.stage,
      bindings: [
        {
          projectId: 'proj_bot',
          hostId: 'local',
          name: 'API_KEY',
          value: { kind: 'host-vault', sealedRef: 'api' },
          updatedAt: 1
        }
      ]
    })
}

describe('resolveBotProjectRuntimeEnv', () => {
  it('leaves standalone bots without projectId untouched', async () => {
    const res = await resolveBotProjectRuntimeEnv({
      bot: { id: 'bot-1', skillProjects: ['repo-local'] },
      store: makeStore(),
      isOwnerTurn: true,
      resolveSecrets: makeSecretResolver()
    })
    expect(res).toEqual({ env: {}, effectiveSkillRepoIds: ['repo-local'] })
  })

  it('injects granted secrets only on owner turns and fails closed when a granted secret is unbound', async () => {
    const store = makeStore()
    const resolveSecrets = makeSecretResolver()

    const ownerOk = await resolveBotProjectRuntimeEnv({
      bot: {
        id: 'bot-2',
        projectId: 'proj_bot',
        projectSecretGrants: ['API_KEY'],
        skillProjects: ['repo-extra']
      },
      store,
      isOwnerTurn: true,
      resolveSecrets
    })
    expect(ownerOk.env).toEqual({ APP_ENV: 'staging', API_KEY: 'secret-api-value' })
    expect(ownerOk.effectiveSkillRepoIds).toEqual(['repo-api', 'repo-docs', 'repo-extra'])

    const nonOwner = await resolveBotProjectRuntimeEnv({
      bot: {
        id: 'bot-2',
        projectId: 'proj_bot',
        projectSecretGrants: ['API_KEY', 'UNBOUND_SECRET']
      },
      store,
      isOwnerTurn: false,
      resolveSecrets
    })
    expect(nonOwner.env).toEqual({ APP_ENV: 'staging' })

    await expect(
      resolveBotProjectRuntimeEnv({
        bot: {
          id: 'bot-2',
          projectId: 'proj_bot',
          projectSecretGrants: ['UNBOUND_SECRET']
        },
        store,
        isOwnerTurn: true,
        resolveSecrets
      })
    ).rejects.toThrow(/UNBOUND_SECRET/)
  })

  it('injects CERUDEN_TURN_DEADLINE when turnTimeoutMinutes is set and omits it when unset', async () => {
    const nowMs = Date.UTC(2026, 11, 18, 22, 0, 0)
    const standalone = await resolveBotSessionEnv(null, undefined, {
      turnTimeoutMinutes: 15,
      nowMs
    })
    expect(standalone).toEqual({
      CERUDEN_TURN_DEADLINE: '2026-12-18T22:15:00.000Z',
      PERIENT_TURN_DEADLINE: '2026-12-18T22:15:00.000Z'
    })

    const unset = await resolveBotSessionEnv(null, undefined)
    expect(unset).toEqual({})

    const bound = await resolveBotSessionEnv({ id: 'bot-3', projectId: 'proj_bot' }, makeStore(), {
      turnTimeoutMinutes: 30,
      nowMs
    })
    expect(bound).toEqual({
      APP_ENV: 'staging',
      CERUDEN_TURN_DEADLINE: '2026-12-18T22:30:00.000Z',
      PERIENT_TURN_DEADLINE: '2026-12-18T22:30:00.000Z'
    })
  })

  it('strips stale CERUDEN_TURN_DEADLINE when unset or out of Date range without mutating input', async () => {
    const base = { APP_ENV: 'staging', PERIENT_TURN_DEADLINE: '2020-01-01T00:00:00.000Z' }
    expect(withBotTurnDeadlineEnv(base)).toEqual({ APP_ENV: 'staging' })
    expect(base.PERIENT_TURN_DEADLINE).toBe('2020-01-01T00:00:00.000Z')
    expect(withBotTurnDeadlineEnv(base, { turnTimeoutMinutes: Number.NaN })).toEqual({
      APP_ENV: 'staging'
    })
    expect(withBotTurnDeadlineEnv(base, { turnTimeoutMinutes: 1e12, nowMs: 0 })).toEqual({
      APP_ENV: 'staging'
    })

    const untouched = { APP_ENV: 'staging' }
    expect(withBotTurnDeadlineEnv(untouched)).toBe(untouched)

    const nowMs = Date.UTC(2026, 11, 18, 22, 0, 0)
    await expect(
      resolveBotSessionEnv(null, undefined, { turnTimeoutMinutes: Number.MAX_VALUE, nowMs })
    ).resolves.toEqual({})
    await expect(
      resolveBotSessionEnv(null, undefined, { turnTimeoutMinutes: 1, nowMs: 8.64e15 - 1000 })
    ).resolves.toEqual({})
  })
})
