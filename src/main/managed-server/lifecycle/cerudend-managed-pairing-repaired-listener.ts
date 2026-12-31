let listener: (environmentId: string) => void | Promise<void> = () => {}

export function setManagedCerudendPairingRepairedListener(
  next: (environmentId: string) => void | Promise<void>
): void {
  listener = next
}

export function notifyManagedCerudendPairingRepaired(environmentId: string): void | Promise<void> {
  return listener(environmentId)
}
