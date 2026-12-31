import type { WebhookHostService } from '../../../webhooks/webhook-host-service'
import { CerudenRuntimeWithOrchestrationDatabaseBinding } from './orchestration-database-binding'
import { cerudenSignInServer } from '../../../bots/ceruden-sign-in-server'

export abstract class CerudenRuntimeWithWebhookOperations extends CerudenRuntimeWithOrchestrationDatabaseBinding {
  private webhooks: WebhookHostService | null = null
  /** A serve or cerudend host (session-window-graph.ts), whose signed-out copy names it. */
  abstract servesWithoutWindow: () => boolean

  /** This host's webhooks; null in `ceru serve` and in builds without cloud auth. */
  getWebhooks(): WebhookHostService | null {
    return this.webhooks
  }

  setWebhooks(webhooks: WebhookHostService | null): void {
    this.webhooks = webhooks
    this.automation.webhooks.set(webhooks)
    // A headless server's signed-out save refusal names it and how it signs in.
    this.automation.webhooks.signInServer = () => cerudenSignInServer(this)
  }
}
