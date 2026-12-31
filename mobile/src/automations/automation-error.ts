import type { Translate } from '../i18n/mobile-i18n'
import { matchAutomationOwnerConflict } from '../../../src/shared/automations/ownership/automation-owner-conflict'
import { isRpcDeliveryUnknown } from '../transport/rpc/rpc-delivery-ambiguity'

export const AUTOMATION_OUTCOME_UNKNOWN =
  'The host may have applied this action. Refresh to check before trying again.'

export class AutomationDraftValidationError extends Error {
  constructor(readonly field: 'project' | 'workspace' | 'destination') {
    super(field)
  }
}

export function automationOutcomeUnknownMessage(t: Translate): string {
  return t(
    'automations.mobile.outcomeUnknown',
    'Your computer may have done this already. Refresh to check before you try again.'
  )
}

export const AUTOMATION_AGENT_VERIFICATION_UNAVAILABLE =
  'This host cannot verify agents for this project. Update the host and try again.'
const AGENT_DISCOVERY_UNAVAILABLE =
  'Agent discovery is unavailable for this project host. Saved agent choices are preserved.'

/**
 * A failure only a newer Ceruden fixes, read from the failure itself so it holds in any language:
 * `host` predates mobile automations, `agent-verification` can't check this project's agents.
 */
export function automationUpdateRefusal(error: unknown): 'host' | 'agent-verification' | null {
  if (
    !(error instanceof Error) ||
    error instanceof AutomationDraftValidationError ||
    isRpcDeliveryUnknown(error) ||
    matchAutomationOwnerConflict(error)
  ) {
    return null
  }
  const { message } = error
  if (message === AUTOMATION_AGENT_VERIFICATION_UNAVAILABLE) {
    return 'agent-verification'
  }
  if (message === AUTOMATION_OUTCOME_UNKNOWN || message === AGENT_DISCOVERY_UNAVAILABLE) {
    return null
  }
  return /forbidden|method_not_found/.test(message) ? 'host' : null
}

/** The project's host is too old to check which agents it can run. */
export function isAgentVerificationRefusal(error: unknown): boolean {
  return automationUpdateRefusal(error) === 'agent-verification'
}

function automationAgentVerificationUnavailableMessage(t: Translate): string {
  return t(
    'automations.mobile.agentVerificationUnavailable',
    'This computer can’t check agents for this project. Update Ceruden there and try again.'
  )
}

function automationHostUnavailableMessage(t: Translate): string {
  return t(
    'automations.mobile.hostUnavailable',
    'Automations don’t work on this computer yet. Update Ceruden there and reconnect.'
  )
}

export function automationErrorMessage(error: unknown, t: Translate): string {
  if (error instanceof AutomationDraftValidationError) {
    switch (error.field) {
      case 'project':
        return t(
          'automations.mobile.chooseAProjectSetUpOnThisHost',
          'Choose a project set up on this computer.'
        )
      case 'workspace':
        return t('automations.mobile.chooseAnExistingWorkspace', 'Choose an existing workspace.')
      case 'destination':
        return t(
          'automations.mobile.invalidDestination',
          'That host is no longer available on this authority. Pick a host and try again.'
        )
    }
  }
  if (isRpcDeliveryUnknown(error)) {
    return automationOutcomeUnknownMessage(t)
  }
  const conflict = matchAutomationOwnerConflict(error)
  if (conflict) {
    switch (conflict) {
      case 'automation_owner_changed':
        return t(
          'automations.mobile.ownerChanged',
          "This automation's computer changed. Reload it before continuing."
        )
      case 'automation_target_removed':
        return t(
          'automations.mobile.targetRemoved',
          "This automation's SSH host was removed, so it cannot run. Delete it or re-add that host."
        )
      case 'automation_owner_fencing_required':
        return t(
          'automations.mobile.fencingRequired',
          'This automation is pinned to an SSH host, so the request must name the host it expects.'
        )
      case 'automation_destination_invalid':
        return t(
          'automations.mobile.invalidDestination',
          'That host is no longer available on this authority. Pick a host and try again.'
        )
    }
  }
  const message = error instanceof Error ? error.message : ''
  if (message === AUTOMATION_OUTCOME_UNKNOWN) {
    return automationOutcomeUnknownMessage(t)
  }
  if (message === AGENT_DISCOVERY_UNAVAILABLE) {
    return t(
      'automations.mobile.agentDiscoveryUnavailable',
      'Couldn’t look for agents on this project’s computer. Your saved choices are kept.'
    )
  }
  const refusal = automationUpdateRefusal(error)
  if (refusal === 'agent-verification') {
    return automationAgentVerificationUnavailableMessage(t)
  }
  if (refusal === 'host') {
    return automationHostUnavailableMessage(t)
  }
  if (/disconnect|connection|cutover|closed|timeout/i.test(message)) {
    return t(
      'automations.mobile.hostUnreachable',
      'Couldn’t reach this computer. Reconnect, then refresh.'
    )
  }
  return t('automations.mobile.actionFailed', 'That didn’t work. Refresh and try again.')
}
