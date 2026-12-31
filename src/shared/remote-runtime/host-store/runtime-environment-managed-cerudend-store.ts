import type * as core from './runtime-environment-managed-cerudend-operations'
import { submitEnvironmentStoreCommand } from './runtime-environment-store-worker-client'

export async function addManagedCerudendEnvironment(
  ...args: Parameters<typeof core.addManagedCerudendEnvironment>
): Promise<ReturnType<typeof core.addManagedCerudendEnvironment>> {
  const reply = await submitEnvironmentStoreCommand({
    operation: 'addManagedCerudendEnvironment',
    args
  })
  if (reply.operation !== 'addManagedCerudendEnvironment') {
    throw new Error('Unexpected environment store response')
  }
  return reply.value
}

export async function removeManagedCerudendEnvironment(
  ...args: Parameters<typeof core.removeManagedCerudendEnvironment>
): Promise<ReturnType<typeof core.removeManagedCerudendEnvironment>> {
  const reply = await submitEnvironmentStoreCommand({
    operation: 'removeManagedCerudendEnvironment',
    args
  })
  if (reply.operation !== 'removeManagedCerudendEnvironment') {
    throw new Error('Unexpected environment store response')
  }
  return reply.value
}

export async function refreshManagedCerudendPairing(
  ...args: Parameters<typeof core.refreshManagedCerudendPairing>
): Promise<ReturnType<typeof core.refreshManagedCerudendPairing>> {
  const reply = await submitEnvironmentStoreCommand({
    operation: 'refreshManagedCerudendPairing',
    args
  })
  if (reply.operation !== 'refreshManagedCerudendPairing') {
    throw new Error('Unexpected environment store response')
  }
  return reply.value
}

export async function moveManagedCerudendLocalPort(
  ...args: Parameters<typeof core.moveManagedCerudendLocalPort>
): Promise<ReturnType<typeof core.moveManagedCerudendLocalPort>> {
  const reply = await submitEnvironmentStoreCommand({
    operation: 'moveManagedCerudendLocalPort',
    args
  })
  if (reply.operation !== 'moveManagedCerudendLocalPort') {
    throw new Error('Unexpected environment store response')
  }
  return reply.value
}

export async function recordManagedCerudendMigration(
  ...args: Parameters<typeof core.recordManagedCerudendMigration>
): Promise<ReturnType<typeof core.recordManagedCerudendMigration>> {
  const reply = await submitEnvironmentStoreCommand({
    operation: 'recordManagedCerudendMigration',
    args
  })
  if (reply.operation !== 'recordManagedCerudendMigration') {
    throw new Error('Unexpected environment store response')
  }
  return reply.value
}
