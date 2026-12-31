import type { AutomationRun } from '../../../shared/automations/history/automation-run'
import type { AutomationRunEvent } from '../../../shared/automation-event-triggers'

/** Every event run names its source, even with no actor: a bot request it sends is marked as started by it. */
export function automationRunEventFields(
  event: AutomationRunEvent | undefined
): Pick<AutomationRun, 'event' | 'triggeredBy'> {
  if (!event) {
    return {}
  }
  return {
    event,
    triggeredBy: {
      source: event.source,
      event: event.event,
      ...(event.actor && { actor: event.actor }),
      ...(event.actorId && { actorId: event.actorId }),
      ...(event.place && { place: event.place })
    }
  }
}
