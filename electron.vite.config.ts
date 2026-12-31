import { markdownParserAliases } from './config/build-plugins/markdown-parser-exports'
import { xtermLigaturesAlias } from './config/build-plugins/xterm-ligatures-alias'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { defineConfig, type UserConfig } from 'electron-vite'
import { Features } from 'lightningcss'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { createInheritedCerudenIdentityFirstGuardPlugin } from './config/build-plugins/inherited-ceruden-identity-banner'
import { createMainCjsEntryShimPlugin } from './config/build-plugins/main-cjs-entry-shim'
import { createMainChunkBudgetGuardPlugin } from './config/build-plugins/main-chunk-budget-guard'
import { createMainChunkGrouping } from './config/build-plugins/main-chunk-groups'
import { createRendererLaunchChunks } from './config/build-plugins/renderer-launch-chunks'
import { createMainEntryPostBanner } from './config/build-plugins/main-entry-post-banner'
import { createStartupDiagnosticsBanner } from './config/build-plugins/startup-diagnostics-banner'
import { createDarkBuildMarkerPlugin } from './config/build-plugins/dark-build-marker'
import {
  createSandboxedScriptBundlesPlugin,
  ONE_BYTE_UNMINIFIED_OUTPUT
} from './config/build-plugins/sandboxed-script-bundles'
import { createMainLocaleSubsetPlugin } from './config/build-plugins/main-locale-subset'
import { createMainEnglishSourceGuardPlugin } from './config/build-plugins/main-english-source-guard'
import { createSucraseUnusedTransformersPlugin } from './config/build-plugins/sucrase-unused-transformers'
import { createKatexWoff2OnlyPlugin } from './config/build-plugins/katex-woff2-only'
import { createRendererCssSupportedFallbacksPlugin } from './config/build-plugins/renderer-css-supported-fallbacks'
import { createMinifyLocaleJsonPlugin } from './config/build-plugins/minify-locale-json'
import { createPdfjsViewerAssetsPlugin } from './config/build-plugins/pdfjs-viewer-assets'
import { createDiskModulePreloadPlugin } from './config/build-plugins/disk-module-preload'
import { createInlinedWasmAssetsPlugin } from './config/build-plugins/inlined-wasm-assets'
import { createPierreHighlightsCoreAliasPlugin } from './config/build-plugins/pierre-highlights-core-alias'
import { createPierreDiffsShikiStubPlugin } from './config/build-plugins/pierre-diffs-shiki-stub'
import { createProcessHostDevRebuildPlugin } from './config/build-plugins/process-host-dev-rebuild'
import { createViteCacheRetentionPlugin } from './config/build-plugins/vite-cache-retention'
import { MAIN_BUILD_ENTRY_POINTS } from './config/build-plugins/main-build-entry-points'
import { createPlainNodeEntryGuardPlugin } from './config/build-plugins/plain-node-entry-guard'
import { createDevServeConfig } from './config/build-plugins/dev-serve-config'
import {
  ignoreIneffectiveDynamicImport,
  RENDERER_CHUNK_SIZE_WARNING_LIMIT_KB
} from './config/build-plugins/rollup-warning-filter'
import { reactPluginOptions } from './config/build-plugins/react-compiler'
import { BUNDLED_MAIN_DEPENDENCIES } from './config/build-plugins/bundled-main-dependencies'
import { resolveBuildSourceCommit } from './config/scripts/build-identity/build-source-commit.mjs'

// Official CI alone injects CERUDEN_BUILD_IDENTITY (stable|rc) and CERUDEN_POSTHOG_WRITE_KEY secrets; other builds substitute literal null.
// Compile-time substitution gates telemetry at module load without runtime env fallback; declarations live in src/types/build-constants.d.ts.
const cerudenBuildIdentity = process.env.CERUDEN_BUILD_IDENTITY
const CERUDEN_BUILD_IDENTITY_LITERAL =
  cerudenBuildIdentity === 'stable' || cerudenBuildIdentity === 'rc'
    ? JSON.stringify(cerudenBuildIdentity)
    : 'null'
const cerudenPostHogWriteKey = process.env.CERUDEN_POSTHOG_WRITE_KEY
const CERUDEN_POSTHOG_WRITE_KEY_LITERAL =
  typeof cerudenPostHogWriteKey === 'string' && cerudenPostHogWriteKey.length > 0
    ? JSON.stringify(cerudenPostHogWriteKey)
    : 'null'
const cerudenDiagnosticsTokenUrl = process.env.CERUDEN_DIAGNOSTICS_TOKEN_URL
const CERUDEN_DIAGNOSTICS_TOKEN_URL_LITERAL =
  typeof cerudenDiagnosticsTokenUrl === 'string' && cerudenDiagnosticsTokenUrl.length > 0
    ? JSON.stringify(cerudenDiagnosticsTokenUrl)
    : 'null'
const allowUnsigned = process.env.CERUDEN_ALLOW_UNSIGNED ?? process.env.PERIENT_ALLOW_UNSIGNED

const { darkBuildDefines }: { darkBuildDefines: () => Record<string, string> } = createRequire(
  import.meta.url
)('./config/dark-build-switches.cjs')
const DARK_BUILD_DEFINES = darkBuildDefines()

// Pin official skill installs to the bundled commit on every channel; main installs, renderer prints the command.
const CERUDEN_BUILD_COMMIT_LITERAL = JSON.stringify(resolveBuildSourceCommit())

// Dev-only unminified main bundle exposes function names in V8 profiles; releases and pnpm build never read this flag.
const MAIN_MINIFY: 'oxc' | false = process.env.CERUDEN_UNMINIFIED_MAIN === '1' ? false : 'oxc'
const mainChunkGrouping = createMainChunkGrouping()
const rendererLaunchChunks = createRendererLaunchChunks()

export const electronViteConfig: UserConfig = {
  main: {
    // A Vite `pre` plugin: Rollup-level plugins only see ids Vite's resolver leaves unresolved.
    plugins: [createSucraseUnusedTransformersPlugin()],
    build: {
      // Use Rolldown’s in-process oxc minifier; esbuild mode depends on an undeclared hoisted package.
      minify: MAIN_MINIFY,
      // Hidden maps omit sourceMappingURL because packaging strips them; release CI uploads maps for crash decoding.
      sourcemap: 'hidden',
      // Local builds and PR fixtures skip hidden maps unless opted in; official releases always retain them.
      ...(cerudenBuildIdentity !== 'stable' &&
      cerudenBuildIdentity !== 'rc' &&
      process.env.CERUDEN_MAIN_SOURCEMAPS !== '1'
        ? { sourcemap: false }
        : {}),
      // Forked daemon-entry.js must be unpacked; its Node resolver cannot reach app.asar, and startup-critical JS must survive partial Windows resource copies.
      externalizeDeps: {
        exclude: [...BUNDLED_MAIN_DEPENDENCIES]
      },
      rollupOptions: {
        input: MAIN_BUILD_ENTRY_POINTS,
        onwarn: ignoreIneffectiveDynamicImport,
        // CLI builds replace exported entries; keep their internals separate without moving startup paths.
        preserveEntrySignatures: 'exports-only',
        // Electron and sidecar launchers require stable CommonJS paths despite Rolldown’s SSR ESM default.
        output: {
          // V8 stores a whole script as UTF-16 when any char is above U+00FF; escaping keeps sources one-byte (half the memory).
          charset: 'ascii',
          format: 'cjs',
          entryFileNames: '[name].js',
          chunkFileNames: mainChunkGrouping.chunkFileNames,
          codeSplitting: mainChunkGrouping.codeSplitting,
          postBanner: (chunk) => createMainEntryPostBanner(chunk, createStartupDiagnosticsBanner)
        },
        plugins: [
          mainChunkGrouping.plugin,
          createMainChunkBudgetGuardPlugin(),
          createPlainNodeEntryGuardPlugin(),
          createInheritedCerudenIdentityFirstGuardPlugin(),
          createMainCjsEntryShimPlugin(),
          createProcessHostDevRebuildPlugin(),
          createDarkBuildMarkerPlugin(),
          createSandboxedScriptBundlesPlugin(),
          createMainLocaleSubsetPlugin(),
          createMainEnglishSourceGuardPlugin()
        ]
      }
    },
    define: {
      CERUDEN_BUILD_IDENTITY: CERUDEN_BUILD_IDENTITY_LITERAL,
      CERUDEN_POSTHOG_WRITE_KEY: CERUDEN_POSTHOG_WRITE_KEY_LITERAL,
      CERUDEN_DIAGNOSTICS_TOKEN_URL: CERUDEN_DIAGNOSTICS_TOKEN_URL_LITERAL,
      CERUDEN_BUILD_COMMIT: CERUDEN_BUILD_COMMIT_LITERAL,
      CERUDEN_UNSIGNED_BUILD: JSON.stringify(allowUnsigned === '1'),
      ...DARK_BUILD_DEFINES
    },
    resolve: {
      // Cloud contracts can resolve Zod from a separate install; bundle only the root copy.
      dedupe: ['zod'],
      // @xterm/headless declares exports:null; point Vite directly at its published CJS main to permit inlining.
      alias: {
        '@xterm/headless': resolve('node_modules/@xterm/headless/lib-headless/xterm-headless.js'),
        '@xterm/addon-serialize': resolve(
          'node_modules/@xterm/addon-serialize/lib/addon-serialize.js'
        )
      }
    }
  },
  preload: {
    define: DARK_BUILD_DEFINES,
    build: {
      minify: MAIN_MINIFY,
      externalizeDeps: false,
      rollupOptions: { output: ONE_BYTE_UNMINIFIED_OUTPUT }
    }
  },
  renderer: {
    // Lowering :dir() to :lang() breaks direction set by markup in Markdown previews.
    css: { lightningcss: { exclude: Features.DirSelector } },
    // Shared node_modules installs must not share dependency optimization state across worktrees.
    cacheDir: resolve('.cache/vite/renderer'),
    define: {
      CERUDEN_BUILD_COMMIT: CERUDEN_BUILD_COMMIT_LITERAL,
      ...DARK_BUILD_DEFINES
    },
    resolve: {
      // A second React copy, linked from an undeclared dependency, crashes the first hook that uses it.
      dedupe: ['react', 'react-dom'],
      alias: {
        ...markdownParserAliases,
        ...xtermLigaturesAlias,
        '@renderer': resolve('src/renderer/src'),
        '@': resolve('src/renderer/src')
      }
    },
    plugins: [
      react(reactPluginOptions()),
      tailwindcss(),
      createRendererCssSupportedFallbacksPlugin(),
      createKatexWoff2OnlyPlugin(),
      createMinifyLocaleJsonPlugin(),
      createPdfjsViewerAssetsPlugin(),
      // The 6.5 KB emitter stays inlined: a .wasm loader needs a top-level await, which splits every renderer chunk.
      createInlinedWasmAssetsPlugin({ keepInlined: ['pierre-highlights-emitter'] }),
      createPierreHighlightsCoreAliasPlugin(),
      createPierreDiffsShikiStubPlugin(),
      createDiskModulePreloadPlugin(),
      rendererLaunchChunks.plugin,
      createViteCacheRetentionPlugin()
    ],
    worker: {
      format: 'es',
      plugins: () => [createInlinedWasmAssetsPlugin(), createPierreDiffsShikiStubPlugin()],
      rollupOptions: { output: { charset: 'ascii' } }
    },
    build: {
      manifest: true,
      reportCompressedSize: false,
      chunkSizeWarningLimit: RENDERER_CHUNK_SIZE_WARNING_LIMIT_KB,
      modulePreload: { polyfill: true },
      minify: 'oxc',
      target: 'es2022',
      // Match Tailwind CSS v4's browser floor so Lightning CSS minify does not re-emit lab() fallbacks.
      cssTarget: ['chrome111', 'safari16.4', 'firefox128'],
      // Give pop-out dashboard its own HTML/React root with shared preload API; retain index or overriding input drops electron-vite’s default entry.
      rollupOptions: {
        // Shared chunks must not import HTML entries that mount another React root.
        preserveEntrySignatures: 'strict',
        onwarn: ignoreIneffectiveDynamicImport,
        output: { charset: 'ascii', codeSplitting: rendererLaunchChunks.codeSplitting },
        input: {
          index: resolve('src/renderer/index.html'),
          popout: resolve('src/renderer/popout.html'),
          space: resolve('src/renderer/space.html'),
          web: resolve('src/renderer/web-index.html')
        }
      }
    }
  }
}

export default defineConfig(({ command }) =>
  command === 'serve' ? createDevServeConfig(electronViteConfig) : electronViteConfig
)
