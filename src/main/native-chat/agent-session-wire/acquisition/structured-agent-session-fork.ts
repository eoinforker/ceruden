import {
  admitStructuredAgentSessionFork,
  type StructuredAgentSessionForkInput
} from './structured-agent-session-fork-source'
import { agentSessionJournalProviderHandle } from '../../../../shared/agent-session/lifecycle/provider-handles/agent-session-provider-handle-encoding'
import { defaultAgentChatLabel } from '../../../../shared/agent-session/conversation-naming/agent-session-chat-label'
import { normalizeAgentSessionConversationName } from '../../../../shared/agent-session/conversation-naming/agent-session-conversation-name'
import { agentSessionRecordShownName } from '../../../runtime/agent-session/records/agent-session-record-shown-name'
import { AgentConversationCopyError } from '../../conversation-adoption/agent-conversation-copy-error'
import { AgentCliInstallationError } from '../../agent-launch/agent-cli-installation-error'
import { acpAgentName } from '../../../acp/session/acp-structured-agent-definitions'
import { readAcpForkSupport } from '../../../acp/capabilities/acp-fork-support'
import { AcpRpcError, isAcpAuthenticateFailure } from '../../../acp/transport/acp-errors'
import { AGENT_CHAT_PERMISSION_MODE_OPTION_ID } from '../../../../shared/agent-launch/permissions/agent-chat-permission-mode'
import { isAgentSessionRefusalError } from '../../../../shared/agent-session/failures/agent-session-wire-refusals'
import { requireUnownedStructuredAgentSessionAdoption } from '../../../runtime/agent-session/ownership/structured-agent-session-create-adoption'
import type { AgentSessionAttachParams } from './structured-agent-session-attach'
import type { JournalSqlForkCopy } from '../../agent-session-journal/journal-sql-fork-copy'
import { structuredAgentSessionForkBoundary } from './structured-agent-session-fork-boundary'

function isUnsupportedForkError(error: unknown): boolean {
  const candidate =
    error instanceof AcpRpcError ? error : error instanceof Error ? error.cause : null
  return (
    candidate instanceof AcpRpcError &&
    candidate.code === -32601 &&
    !isAcpAuthenticateFailure(candidate)
  )
}

export async function prepareStructuredAgentSessionFork(
  input: StructuredAgentSessionForkInput
): Promise<AgentSessionAttachParams> {
  return prepareFork(input, true)
}

async function prepareFork(
  input: StructuredAgentSessionForkInput,
  allowPortableFallback: boolean
): Promise<AgentSessionAttachParams> {
  const { host } = input
  const name = acpAgentName(input.agent)
  const {
    record,
    proof,
    metadata,
    transcriptImport,
    selected,
    sourceHead,
    providerSessionId,
    requireCurrent,
    fail,
    throughItemId
  } = await admitStructuredAgentSessionFork(input)
  // The fork mark comes from the record's forkedFrom, so the name stays the source's own.
  const title = normalizeAgentSessionConversationName(
    agentSessionRecordShownName(host.deps.store, record) || defaultAgentChatLabel(input.agent)
  )!
  const inherited = {
    location: input.location,
    provider: input.agent,
    agent: input.agent,
    accountHome: record.accountHome,
    runtimeKind: 'native' as const,
    options: {
      ...record.options,
      ...(record.permissionMode
        ? { [AGENT_CHAT_PERMISSION_MODE_OPTION_ID]: record.permissionMode }
        : {})
    },
    ...(record.launchArgs ? { launchArgs: record.launchArgs } : {})
  }
  const fork = (prepared: JournalSqlForkCopy) => ({
    sessionId: record.sessionId,
    itemId: throughItemId,
    revalidate: async () => {
      await requireCurrent()
    },
    prepared,
    withAdmission: <T>(run: () => Promise<T>) =>
      host.withForkSourceAdmission(record.sessionId, async () => {
        await requireCurrent()
        return run()
      })
  })
  const preparePortable = async (
    portableProof: typeof proof
  ): Promise<AgentSessionAttachParams> => {
    const prepared = await host.deps.journalDatabase.prepareForkCopy({ source: portableProof })
    return {
      envelope: input.envelope,
      fork: { ...fork(prepared), conversationName: title },
      ...inherited
    }
  }
  // The first message starts a fresh session and hands it the copied history.
  if (proof.capability === 'portable') {
    return preparePortable(proof)
  }
  if (!sourceHead || !metadata || !transcriptImport || !providerSessionId) {
    throw new Error('a native fork requires the source conversation')
  }
  let copy: Awaited<ReturnType<NonNullable<typeof host.deps.adapter.copyConversation>>>
  try {
    copy = await host.deps.adapter.copyConversation!({
      record,
      checkpoint: selected.checkpoint,
      title,
      identity: {
        sessionId: record.sessionId,
        workspaceId: record.location.workspaceId,
        hostId: record.location.executionHostId,
        agent: input.agent,
        providerHandle: sourceHead.handle
      },
      targetSessionId: input.envelope.sessionId,
      providerSessionId,
      accountHome: record.accountHome
    })
  } catch (error: unknown) {
    if (isAgentSessionRefusalError(error)) {
      return fail(error)
    }
    if (
      allowPortableFallback &&
      proof.capability === 'tip' &&
      host.deps.agents.capabilities(input.agent)?.portableFork &&
      isUnsupportedForkError(error)
    ) {
      if (readAcpForkSupport(input.agent) === 'unsupported') {
        return prepareFork(input, false)
      }
      if (record.sessionId === input.sessionId) {
        const current = await requireCurrent()
        const currentRecord = host.deps.store.requireWritableRecord(record.sessionId)
        const boundary = structuredAgentSessionForkBoundary(
          current.snapshot,
          currentRecord,
          throughItemId,
          'portable'
        )
        if (!boundary) {
          return fail(
            `${name} could not find this response in the current chat. Open the chat again and try again.`
          )
        }
        if (boundary.checkpoint.turnId && !boundary.checkpoint.settled) {
          return fail(
            `${name} can only fork a finished response. Wait for it to finish, then try again.`,
            'turnActive'
          )
        }
        return preparePortable({ ...proof, capability: 'portable', retained: boundary.retained })
      }
    }
    host.deps.logger.warn('native conversation copy failed', {
      scope: 'chat-fork',
      sessionId: record.sessionId,
      error
    })
    return fail(
      error instanceof AgentConversationCopyError || error instanceof AgentCliInstallationError
        ? error.message
        : error instanceof Error &&
            (error.name === 'TimeoutError' ||
              (error.cause instanceof Error && error.cause.name === 'TimeoutError'))
          ? `${name} took too long to copy this chat. Try again.`
          : `${name} could not copy this conversation. Try again.`,
      'providerRejected'
    )
  }
  await requireCurrent()
  if (!copy.sessionId.trim() || copy.sessionId === providerSessionId) {
    fail(`${name} did not save an independent chat copy. Try again.`)
  }
  requireUnownedStructuredAgentSessionAdoption({
    host,
    agent: input.agent,
    providerSessionId: copy.sessionId,
    selfSessionId: input.envelope.sessionId
  })
  const providerHandle = {
    transport: metadata.definition.handleTransport,
    agent: input.agent,
    nativeId: transcriptImport.handleNamesTranscript ? copy.filePath! : copy.sessionId,
    ...(copy.resumeCursor ? { resumeCursor: copy.resumeCursor } : {})
  }
  const prepared = await host.deps.journalDatabase.prepareForkCopy({
    source: proof,
    ...(input.agent === 'codex'
      ? { sourceThreadId: providerSessionId, childThreadId: copy.sessionId }
      : {})
  })
  return {
    envelope: input.envelope,
    fork: {
      ...fork(prepared),
      ...(copy.coverage
        ? {
            historyOrigin: {
              version: 1 as const,
              kind: 'native_copy' as const,
              providerHandle: agentSessionJournalProviderHandle({
                agent: input.agent,
                providerHandle
              }),
              agent: input.agent,
              ...copy.coverage,
              ids: [...new Set(copy.coverage.ids)]
            }
          }
        : {})
    },
    ...inherited,
    adopt: { providerHandle, conversationName: title }
  }
}
