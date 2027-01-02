import { randomUUID } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runProcess } from '@ceruden/process-host'
import { windowsSystem32Binary } from '@ceruden/process-host/windows-system-binary'
import { assertWslDistroAllowed } from '@ceruden/process-host/wsl-distro-allowlist'
import type { AgentJournalMessageItem } from '../../../shared/agent-session/journal/agent-session-journal-types'
import { computeAgentSessionPayloadFingerprint } from '../../../shared/agent-session/lifecycle/operations/agent-session-mutation-envelope'
import { createStructuredAgentSessionOperationId } from '../../../shared/agent-session/lifecycle/operations/structured-agent-session-mutation'
import { agentSessionMessagePayload } from '../../../shared/agent-session/requests/structured-agent-session-send-mutation'
import { parseWslUncPath } from '../../../shared/file-access/wsl-paths'
import { gitCredentialPromptGuardEnv } from '../../../shared/git/commands/git-credential-prompt-env'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import {
  buildWslCapturedLoginShellCommand,
  buildWslExecArgs
} from '../../../shared/shell/wsl/wsl-login-shell-command'
import { splitWorktreeIdForFilesystem } from '../../../shared/worktree/id'
import {
  buildPosixRunnerScript,
  buildWindowsRunnerScript
} from '../../workspace-hooks/setup-runner-script-text'
import { decodeShellOutputTail } from '../../windows/windows-shell-output-decoding'
import { structuredAgentSessionConversationFence } from '../agent-session-wire/host/structured-agent-session-provider-child'
import type { StructuredAgentSessionHost } from '../agent-session-wire/host/structured-agent-session-host'
import {
  getStructuredAgentSessionHost,
  onStructuredAgentSessionHostChanged
} from '../agent-session-wire/host/structured-agent-session-registry'
import {
  GoalLoopCoordinator,
  type GoalLoopHostAdapter,
  type GoalLoopVerifyOutcome
} from './goal-loop-coordinator'

const GOAL_LOOP_CALLER = { callerKey: 'trusted-local:goal-loop' }
const VERIFY_COMMAND_TIMEOUT_MS = 120_000
const VERIFY_COMMAND_MAX_OUTPUT_BYTES = 256 * 1024

function combineCommandOutput(stdout: string, stderr: string): string {
  const out = stdout.trim()
  const err = stderr.trim()
  if (out && err) {
    return `${out}\n${err}`
  }
  return err || out
}

async function resolveSessionWorkspace(
  host: StructuredAgentSessionHost,
  sessionId: string
): Promise<{ cwd: string; wslDistro: string | null } | null> {
  const record = host.deps.store.getRecord(sessionId)
  if (!record) {
    return null
  }
  const { workspaceId, wslDistro } = record.location
  const resolved =
    (await host.deps.resolveWorkspacePath?.(workspaceId).catch(() => null)) ??
    splitWorktreeIdForFilesystem(workspaceId)?.worktreePath ??
    null
  if (!resolved) {
    return null
  }
  return { cwd: resolved, wslDistro: wslDistro ?? null }
}

/** Runs a goal verification command cross-platform with bounded tail capture and 120s timeout. */
export async function runGoalVerifyCommandInWorkspace(
  cwd: string,
  command: string,
  wslDistro: string | null = null
): Promise<GoalLoopVerifyOutcome> {
  const unc = parseWslUncPath(cwd)
  const effectiveDistro = wslDistro ?? unc?.distro ?? null

  if (process.platform === 'win32' && effectiveDistro) {
    const linuxCwd = unc?.linuxPath ?? cwd
    const shellCmd = `cd -- ${quotePosixShell(linuxCwd)} && ${command}`
    const captured = buildWslCapturedLoginShellCommand(shellCmd)
    const program = windowsSystem32Binary('wsl.exe')
    const wslArgs = buildWslExecArgs(effectiveDistro, ['/bin/sh', '-c', captured.command])
    assertWslDistroAllowed(program, wslArgs)
    const result = await runProcess(
      {
        program,
        args: wslArgs,
        timeoutMs: VERIFY_COMMAND_TIMEOUT_MS,
        maxOutputBytes: VERIFY_COMMAND_MAX_OUTPUT_BYTES,
        env: gitCredentialPromptGuardEnv(process.env)
      },
      'tail'
    )
    const stdout = captured.readStdout(result.stdout) ?? result.stdout
    return {
      exitCode: result.code,
      output: combineCommandOutput(stdout, result.stderr),
      timedOut: result.timedOut
    }
  }

  const tempDir = await mkdtemp(join(tmpdir(), 'ceruden-goal-verify-'))
  try {
    const isWin = process.platform === 'win32'
    const runnerPath = join(tempDir, isWin ? 'verify.cmd' : 'verify.sh')
    await writeFile(
      runnerPath,
      isWin ? buildWindowsRunnerScript(command) : buildPosixRunnerScript(command),
      'utf8'
    )
    const env = gitCredentialPromptGuardEnv(process.env)
    const result = await runProcess(
      {
        program: isWin ? runnerPath : '/bin/sh',
        args: isWin ? [] : [runnerPath],
        cwd,
        env,
        timeoutMs: VERIFY_COMMAND_TIMEOUT_MS,
        maxOutputBytes: VERIFY_COMMAND_MAX_OUTPUT_BYTES,
        ...(isWin ? { captureStdoutAsBytes: true, captureStderrAsBytes: true } : {})
      },
      'tail'
    )
    const stdout = isWin
      ? decodeShellOutputTail(
          result.stdoutBytes ?? Buffer.alloc(0),
          result.stdoutTruncated === true
        )
      : result.stdout
    const stderr = isWin
      ? decodeShellOutputTail(
          result.stderrBytes ?? Buffer.alloc(0),
          result.stderrTruncated === true
        )
      : result.stderr
    return {
      exitCode: result.code,
      output: combineCommandOutput(stdout, stderr),
      timedOut: result.timedOut
    }
  } finally {
    await rm(tempDir, { recursive: true, force: true })
  }
}

function extractAssistantMessageText(body: AgentJournalMessageItem): string {
  const parts: string[] = []
  for (const block of body.blocks) {
    if (block.type === 'text' && block.text.trim() !== '') {
      parts.push(block.text)
    }
  }
  return parts.join('\n').trim()
}

function createHostAdapter(host: StructuredAgentSessionHost): GoalLoopHostAdapter {
  return {
    subscribeTurnCompletions: (subscriber) =>
      host.subscribeTurnCompletions({
        id: subscriber.id,
        emit: (event) => {
          if (event.type === 'completion') {
            subscriber.emit({
              type: 'completion',
              completion: {
                sessionId: event.completion.sessionId,
                turnId: event.completion.turnId,
                outcome: event.completion.outcome,
                awaitingUser: event.completion.awaitingUser
              }
            })
          } else if (event.type === 'end') {
            subscriber.emit({ type: 'end' })
          }
        },
        onClosed: subscriber.onClosed
      }),
    sendFollowUp: async (sessionId, text) => {
      const fence = structuredAgentSessionConversationFence(host.deps.store, sessionId)
      const body: AgentJournalMessageItem = {
        kind: 'message',
        role: 'user',
        blocks: [{ type: 'text', text }]
      }
      const result = await host.send(GOAL_LOOP_CALLER, {
        envelope: {
          sessionId,
          clientOperationId: createStructuredAgentSessionOperationId(randomUUID, Date.now()),
          expectedRuntimeFence: fence,
          payloadFingerprint: computeAgentSessionPayloadFingerprint({
            method: 'agentSession.send',
            sessionId,
            fields: { body: agentSessionMessagePayload(body) }
          })
        },
        body
      })
      return result.ok
    },
    readLastAssistantText: async (sessionId) => {
      try {
        const reads = await host.journalReads(sessionId)
        let latestText: string | null = null
        let latestSequence = -1
        await reads.visitItems({ kinds: ['message'] }, (_itemId, sequence, body, attribution) => {
          if (
            body.kind === 'message' &&
            body.role === 'assistant' &&
            attribution.agentId === undefined &&
            sequence >= latestSequence
          ) {
            const text = extractAssistantMessageText(body)
            if (text !== '') {
              latestSequence = sequence
              latestText = text
            }
          }
        })
        return latestText
      } catch {
        return null
      }
    },
    runVerifyCommand: async (sessionId, command) => {
      const workspace = await resolveSessionWorkspace(host, sessionId)
      if (!workspace) {
        return {
          exitCode: 1,
          output: 'Could not resolve workspace directory for goal verification command.'
        }
      }
      return runGoalVerifyCommandInWorkspace(workspace.cwd, command, workspace.wslDistro)
    }
  }
}

let singleton: GoalLoopCoordinator | null = null
let stopHostWatch: (() => void) | null = null

function syncHostAttachment(coordinator: GoalLoopCoordinator): void {
  const currentHost = getStructuredAgentSessionHost()
  coordinator.attachHost(currentHost ? createHostAdapter(currentHost) : null)
}

export function getGoalLoopCoordinator(): GoalLoopCoordinator {
  if (!singleton) {
    singleton = new GoalLoopCoordinator(null)
    syncHostAttachment(singleton)
    stopHostWatch = onStructuredAgentSessionHostChanged(() => {
      if (singleton) {
        syncHostAttachment(singleton)
      }
    })
  }
  return singleton
}

export function disposeGoalLoopCoordinator(): void {
  stopHostWatch?.()
  stopHostWatch = null
  singleton?.dispose()
  singleton = null
}
