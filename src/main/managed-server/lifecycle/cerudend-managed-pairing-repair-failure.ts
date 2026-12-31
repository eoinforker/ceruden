export const CERUDEND_PAIRING_REPAIR_FAILED_CODE = 'cerudend_pairing_repair_failed'

export class CerudendManagedPairingRepairFailedError extends Error {
  readonly code = CERUDEND_PAIRING_REPAIR_FAILED_CODE
  constructor(reason: string) {
    super(
      `${CERUDEND_PAIRING_REPAIR_FAILED_CODE}: the Ceruden server on this host no longer accepts this ` +
        `computer, and Ceruden couldn't pair with it again over SSH: ${reason}. Nothing on the host ` +
        `was stopped; its terminals can't be verified until Ceruden pairs again. Connect again to retry.`
    )
    this.name = 'CerudendManagedPairingRepairFailedError'
  }
}
