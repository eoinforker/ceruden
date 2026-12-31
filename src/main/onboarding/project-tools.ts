import { readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'

const MAX_MANIFEST_BYTES = 1_000_000
const MAX_PACKAGES = 40

/** Catalog ids of hosted tools, by the packages that talk to them. */
const PACKAGE_TOOLS: readonly (readonly [RegExp, string])[] = [
  [/^(@sentry\/.+|sentry-(sdk|ruby|rails))$/, 'sentry'],
  [/^(stripe|@stripe\/.+)$/, 'stripe'],
  [/^(supabase|@supabase\/.+)$/, 'supabase'],
  [/^@neondatabase\/.+$/, 'neon'],
  [/^(posthog(-.+)?|@posthog\/.+)$/, 'posthog'],
  [/^(vercel|@vercel\/.+)$/, 'vercel'],
  [/^(netlify-cli|@netlify\/.+)$/, 'netlify'],
  [/^(wrangler|@cloudflare\/.+)$/, 'cloudflare'],
  [/^@notionhq\/.+$/, 'notion'],
  [/^@linear\/.+$/, 'linear']
]

const FILE_TOOLS: Readonly<Record<string, string>> = {
  'vercel.json': 'vercel',
  '.vercel': 'vercel',
  'netlify.toml': 'netlify',
  'wrangler.toml': 'cloudflare',
  'wrangler.json': 'cloudflare',
  'wrangler.jsonc': 'cloudflare',
  supabase: 'supabase'
}

/** Which hosted tools the project already uses, from its manifests. Nothing is run or sent. */
export async function findProjectTools(folder: unknown): Promise<string[]> {
  // Reading a network or WSL share can hang, or start a stopped distro.
  if (typeof folder !== 'string' || !path.isAbsolute(folder) || /^[\\/]{2}/.test(folder)) {
    return []
  }
  const packages = [folder, ...(await workspacePackages(folder))]
  const found = await Promise.all(packages.map(toolsIn))
  return [...new Set(found.flat())]
}

async function workspacePackages(folder: string): Promise<string[]> {
  const nested = await Promise.all(
    ['apps', 'packages'].map(async (group) =>
      (await entries(path.join(folder, group))).map((name) => path.join(folder, group, name))
    )
  )
  return nested.flat().slice(0, MAX_PACKAGES)
}

async function toolsIn(folder: string): Promise<string[]> {
  const names = await entries(folder)
  const dependencies = await Promise.all([
    names.includes('package.json') ? packageJsonNames(path.join(folder, 'package.json')) : [],
    ...['requirements.txt', 'pyproject.toml', 'Gemfile']
      .filter((name) => names.includes(name))
      .map((name) => quotedOrLeadingNames(path.join(folder, name)))
  ])
  return [
    ...names.flatMap((name) => (Object.hasOwn(FILE_TOOLS, name) ? [FILE_TOOLS[name]] : [])),
    ...dependencies
      .flat()
      .flatMap((name) => PACKAGE_TOOLS.filter(([uses]) => uses.test(name)).map(([, tool]) => tool))
  ]
}

async function entries(folder: string): Promise<string[]> {
  return readdir(folder).catch(() => [])
}

async function readManifest(file: string): Promise<string> {
  try {
    return (await stat(file)).size > MAX_MANIFEST_BYTES ? '' : await readFile(file, 'utf8')
  } catch {
    return ''
  }
}

async function packageJsonNames(file: string): Promise<string[]> {
  try {
    const manifest: unknown = JSON.parse(await readManifest(file))
    if (!manifest || typeof manifest !== 'object') {
      return []
    }
    return Object.entries(manifest).flatMap(([key, value]) =>
      (key === 'dependencies' || key === 'devDependencies') && value && typeof value === 'object'
        ? Object.keys(value)
        : []
    )
  } catch {
    return []
  }
}

/** Python and Ruby manifests name a package at the start of a line or in quotes. */
async function quotedOrLeadingNames(file: string): Promise<string[]> {
  const text = await readManifest(file)
  return [...text.matchAll(/(?:^|["'])\s*([a-z][\w.-]*)/gim)].map((match) => match[1].toLowerCase())
}
