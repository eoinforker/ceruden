// No `node:module` import here: `ceru plugin test` loads this on Node 20.6, which has no registerHooks.

export const isCerudenSpecifier = (specifier: string): boolean =>
  specifier === 'ceruden' || specifier.startsWith('ceruden/')

/** Why a worker cannot import `ceruden` at run time; `ceru plugin test` says the same. */
export function pluginWorkerCerudenImportMessage(specifier: string): string {
  return `cannot import "${specifier}" at run time: it only provides types. Write \`import type { CerudenWorkerApi } from 'ceruden/worker'\` and use the \`ceruden\` object passed to activate(ceruden).`
}
