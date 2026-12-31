// Clean-room MIT IPC handler for Ceruden Blank Canvas promotion to a standalone Vite project.
import { mkdir, realpath } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'
import {
  assertAncestorsContained,
  atomicWriteContainedFile,
  isStrictlyWithin,
  resolveContainedFile,
  resolveValidatedWorkspaceDir,
  type WorkspacePathAuthorizer
} from './ceruden-studio-fs-handlers'

const PROJECT_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,63}$/

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

function sanitizeViteProjectSlug(rawName: string): string {
  const slug = rawName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
  if (!PROJECT_SLUG_RE.test(slug)) {
    throw new Error('Project name must contain alphanumeric characters.')
  }
  return slug
}

function buildViteHtml(projectName: string, html: string): string {
  const trimmed = html.trim()
  if (/<!doctype html>/i.test(trimmed) || /<html[\s>]/i.test(trimmed)) {
    return `${trimmed}\n`
  }
  const safeTitle = projectName.replace(/[<>&"]/g, '')
  return `<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <title>${safeTitle}</title>\n    <link rel="stylesheet" href="/src/styles.css" />\n  </head>\n  <body>\n    ${trimmed || '<main id="app"></main>'}\n    <script type="module" src="/src/main.ts"></script>\n  </body>\n</html>\n`
}

export function registerCerudenCanvasFsHandlers(
  ipc: IpcHandleRegistrar,
  authorizeWorkspacePath: WorkspacePathAuthorizer
): void {
  ipc.handle('ceruden-tools:canvas:promoteToVite', async (_event, rawArgs?: unknown) => {
    if (
      !isRecord(rawArgs) ||
      typeof rawArgs.targetDir !== 'string' ||
      typeof rawArgs.projectName !== 'string' ||
      typeof rawArgs.html !== 'string'
    ) {
      throw new Error('promoteToVite requires targetDir, projectName, and html strings.')
    }
    if (rawArgs.css !== undefined && typeof rawArgs.css !== 'string') {
      throw new TypeError('promoteToVite css must be a string when provided.')
    }
    const baseDir = await resolveValidatedWorkspaceDir(rawArgs.targetDir, authorizeWorkspacePath)
    const slug = sanitizeViteProjectSlug(rawArgs.projectName)
    const projectDir = resolve(baseDir, slug)
    if (!isStrictlyWithin(projectDir, baseDir)) {
      throw new Error('Access denied: project directory escapes targetDir.')
    }
    await assertAncestorsContained(baseDir, join(projectDir, 'index.html'))
    await mkdir(join(projectDir, 'src'), { recursive: true })
    const canonicalProjectDir = await realpath(projectDir)
    if (!isStrictlyWithin(canonicalProjectDir, baseDir)) {
      throw new Error('Access denied: resolved project directory escapes targetDir.')
    }
    const files: Record<string, string> = {
      'package.json': `${JSON.stringify({ name: slug, private: true, version: '0.1.0', type: 'module', scripts: { dev: 'vite', build: 'vite build', preview: 'vite preview' }, devDependencies: { vite: '^6.0.0' } }, null, 2)}\n`,
      'vite.config.ts': "import { defineConfig } from 'vite'\n\nexport default defineConfig({})\n",
      'index.html': buildViteHtml(rawArgs.projectName, rawArgs.html),
      'src/styles.css': `${(rawArgs.css ?? 'body { margin: 0; font-family: system-ui, sans-serif; }').trimEnd()}\n`,
      'src/main.ts': "console.info('Ceruden Canvas promoted to Vite.')\n"
    }
    const written: string[] = []
    for (const [relPath, content] of Object.entries(files)) {
      const dest = await resolveContainedFile(canonicalProjectDir, relPath, false)
      await atomicWriteContainedFile(canonicalProjectDir, dest, content)
      written.push(relPath)
    }
    return { projectDir: canonicalProjectDir, filesWritten: written.sort() }
  })
}
