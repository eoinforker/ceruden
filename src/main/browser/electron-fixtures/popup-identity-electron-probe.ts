import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build } from 'vite'

export function createPopupIdentityProbeRoot(): string {
  return mkdtempSync(join(tmpdir(), 'ceruden-popup-identity-'))
}

export async function buildPopupIdentityProbe(
  root: string,
  entry: string,
  fileName: string,
  renderer = false
): Promise<void> {
  await build({
    configFile: false,
    logLevel: 'silent',
    oxc: { jsx: { development: false } },
    resolve: { alias: { '@': join(process.cwd(), 'src/renderer/src') } },
    define: {
      CERUDEN_FEATURE_WALL_ENABLED: 'true',
      CERUDEN_BUILD_COMMIT: JSON.stringify('0'.repeat(40)),
      'import.meta.env.DEV': 'false',
      'process.env.NODE_ENV': JSON.stringify('production')
    },
    build: {
      emptyOutDir: false,
      lib: {
        entry,
        formats: [renderer ? 'iife' : 'cjs'],
        name: 'PopupIdentityProbe',
        fileName: () => fileName
      },
      outDir: root,
      target: renderer ? 'chrome140' : 'node22',
      rollupOptions: {
        external: renderer ? [] : ['electron', /^node:/],
        output: { inlineDynamicImports: true }
      }
    }
  })
}
