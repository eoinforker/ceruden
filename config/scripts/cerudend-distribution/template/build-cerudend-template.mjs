#!/usr/bin/env node

import { createHash } from 'node:crypto'
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import {
  CERUDEND_NODE_PTY_DIR,
  CERUDEND_NODE_RUNTIME_MARKER_FILENAME,
  CERUDEND_PROVIDER_EXEC_FILENAME,
  CERUDEND_PROVIDER_EXEC_SLOT_FILE,
  CERUDEND_SERVER_TARGET_FILENAME,
  CERUDEND_TEMPLATE_MANIFEST_FILENAME,
  CERUDEND_TEMPLATE_TARGETS_DIR,
  isCerudendExecutableArtifact,
  cerudendNodePtySlotFiles,
  cerudendTemplateCommonFilenames,
  cerudendTemplateTargetFilenames
} from '../../../../src/shared/remote-runtime/cerudend-distribution/cerudend-artifacts.ts'
import {
  isCerudendNativeBinaryArtifact,
  cerudendStandaloneTemplateCommonFilenames,
  cerudendStandaloneTemplateTargetFilenames
} from '../../../../src/shared/remote-runtime/cerudend-distribution/cerudend-standalone-artifacts.ts'
import { cerudendAgentBrowserNativeName } from '../../../../src/shared/remote-runtime/cerudend-distribution/cerudend-agent-browser-name.ts'
import {
  COMPAT_SERVER_TARGET_BASES,
  COMPAT_SERVER_TARGETS,
  CERUDEND_TEMPLATE_TARGETS,
  pinnedNodeRuntimeAsset
} from '../../../../src/shared/node-runtime/node-runtime-pin.ts'
import { CERUDEND_PREBUILDS_DIR } from '../prebuilds/build-cerudend-prebuilds.mjs'
import {
  COMPAT_SLOT_ADDONS,
  findCompatAddonGaps,
  findSlotProblems,
  readManifest
} from '../prebuilds/cerudend-prebuild-slot-contents.mjs'
import { runProcess } from '@ceruden/process-host'
import { verifyPackagedCerudendTemplate } from './verify-packaged-cerudend-template.cjs'
import { readCerudendMobileWebAssetFilenames } from '../server-bundle/cerudend-mobile-web-bundle.mjs'
import { assertNotDarkBuild, darkBuildMarkers } from '../../../dark-build-switches.cjs'
import { verifyNativeBinaryFormat } from '../../native-build/native-binary-format.mjs'
import glibcVerification from '../../native-build/linux/verify-linux-glibc-floor.cjs'

const root = resolve(import.meta.dirname, '../../../..')
const outputDir = join(root, 'out', 'cerudend-template')
const buildDir = join(root, 'out', '.cerudend-template-build')

function copy(source, destination, executable = false) {
  mkdirSync(dirname(destination), { recursive: true })
  copyFileSync(source, destination)
  if (executable && process.platform !== 'win32') {
    chmodSync(destination, 0o755)
  }
}

function sha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

const isStandaloneBunMode =
  process.argv.includes('--standalone-bun') ||
  process.env.CERUDEN_CERUDEND_STANDALONE_BUN === '1' ||
  process.env.CERUDEN_CERUDEND_STANDALONE_BUN === 'true'

function prebuiltSlotsDir() {
  const index = process.argv.indexOf('--prebuilt-slots-dir')
  if (index !== -1 && process.argv[index + 1]) {
    return resolve(process.argv[index + 1])
  }
  return process.env.CERUDEND_PREBUILT_SLOTS_DIR
    ? resolve(process.env.CERUDEND_PREBUILT_SLOTS_DIR)
    : null
}

/** One full package per target; Node mode needs out/cerudend-prebuilds, standalone Bun mode compiles via Bun or reuses prebuilt slots. */
async function buildTargetPackage(target) {
  const prebuiltRoot = prebuiltSlotsDir()
  if (isStandaloneBunMode && prebuiltRoot) {
    const prebuiltSlot = join(prebuiltRoot, target)
    if (existsSync(prebuiltSlot)) {
      return prebuiltSlot
    }
  }
  const packageDir = join(buildDir, target, 'cerudend')
  const scriptPath = isStandaloneBunMode
    ? join(root, 'config/scripts/cerudend-distribution/server-bundle/build-cerudend-bun.mjs')
    : join(root, 'config/scripts/cerudend-distribution/prebuilds/build-cerudend-node.mjs')
  const result = await runProcess({
    program: process.execPath,
    args: [
      '--disable-warning=MODULE_TYPELESS_PACKAGE_JSON',
      scriptPath,
      '--target',
      target,
      '--out-dir',
      packageDir
    ],
    cwd: root,
    // Desktop template omits optional ~10MB browsers per target; packaging references the app's own copy instead.
    // A checkout has no app copy, so CERUDEND_OMIT_AGENT_BROWSER=0 keeps drivers for local Chromium serve.
    env: {
      ...process.env,
      CERUDEND_OMIT_AGENT_BROWSER: process.env.CERUDEND_OMIT_AGENT_BROWSER ?? '1'
    },
    stdio: 'inherit',
    timeoutMs: null
  })
  if (result.code !== 0) {
    throw new Error(`cerudend ${target} package build failed with exit ${result.code ?? 'unknown'}`)
  }
  return packageDir
}

async function buildTargetPackagesInParallel(targets, concurrency = 4) {
  const packages = {}
  const queue = [...targets]
  let failure = null
  const workers = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
    // Why no early throw: exiting while siblings still write buildDir would orphan them into a retry.
    while (queue.length > 0 && !failure) {
      const target = queue.shift()
      try {
        packages[target] = await buildTargetPackage(target)
      } catch (error) {
        failure ??= error
      }
    }
  })
  await Promise.all(workers)
  if (failure) {
    throw failure
  }
  return packages
}

function stageTarget(target, packageDir) {
  const destination = join(outputDir, CERUDEND_TEMPLATE_TARGETS_DIR, target)
  const files = {}
  const [targetPlatform, targetArch, targetLibc] = target.split('-')
  const formatOptions = targetLibc ? { libc: targetLibc } : {}
  const targetFilenames = isStandaloneBunMode
    ? cerudendStandaloneTemplateTargetFilenames(target)
    : cerudendTemplateTargetFilenames(target)
  for (const filename of targetFilenames) {
    const staged = join(destination, ...filename.split('/'))
    const executable = isCerudendExecutableArtifact(filename)
    copy(join(packageDir, ...filename.split('/')), staged, executable)
    if (isCerudendNativeBinaryArtifact(filename)) {
      verifyNativeBinaryFormat(staged, targetPlatform, targetArch, formatOptions)
    }
    files[filename] = sha256(staged)
  }
  const browserName = cerudendAgentBrowserNativeName(
    targetPlatform,
    targetArch,
    target.endsWith('-musl') ? 'musl' : 'glibc'
  )
  const browserSource = join(packageDir, browserName)
  if (!existsSync(browserSource)) {
    return { files }
  }
  const browserDestination = join(destination, browserName)
  copy(browserSource, browserDestination, true)
  verifyNativeBinaryFormat(browserDestination, targetPlatform, targetArch, formatOptions)
  return { files, browserName, browserSha256: sha256(browserDestination) }
}

// Allow partial CI --targets only; shipped templates require every target.
export function requestedTemplateTargets(argv = process.argv) {
  const index = argv.indexOf('--targets')
  if (index === -1) {
    return CERUDEND_TEMPLATE_TARGETS
  }
  const targets = (argv[index + 1] ?? '').split(',').filter(Boolean)
  const unknown = targets.filter((target) => !CERUDEND_TEMPLATE_TARGETS.includes(target))
  if (targets.length === 0 || unknown.length > 0) {
    throw new Error(
      `--targets needs a comma-separated subset of ${CERUDEND_TEMPLATE_TARGETS.join(',')}; got ${argv[index + 1] ?? 'nothing'}`
    )
  }
  return [...new Set(targets)]
}

// Compat target reuses base package with slot addons/runtime marker swapped; omit missing slots so rung B reports unavailable.
function stageCompatTarget(compat, basePackageDir) {
  const problems = findSlotProblems(readManifest(CERUDEND_PREBUILDS_DIR), CERUDEND_PREBUILDS_DIR, [
    compat
  ])
  if (problems.length > 0) {
    process.stdout.write(
      `[build-cerudend-template] skipping compat target ${compat}: ${problems.join('; ')}\n`
    )
    return null
  }
  const destination = join(outputDir, CERUDEND_TEMPLATE_TARGETS_DIR, compat)
  const slotFiles = new Map([
    ...cerudendNodePtySlotFiles(compat).map((file) => [
      `${CERUDEND_NODE_PTY_DIR}/build/Release/${file}`,
      join(CERUDEND_PREBUILDS_DIR, compat, ...file.split('/'))
    ]),
    ...Object.entries(COMPAT_SLOT_ADDONS).map(([file, shipped]) => [
      shipped,
      join(CERUDEND_PREBUILDS_DIR, compat, ...file.split('/'))
    ]),
    [
      CERUDEND_PROVIDER_EXEC_FILENAME,
      join(CERUDEND_PREBUILDS_DIR, compat, ...CERUDEND_PROVIDER_EXEC_SLOT_FILE.split('/'))
    ]
  ])
  // Why fatal: the base binary would pass every check here and fail only on a compat host.
  const gaps = findCompatAddonGaps(cerudendTemplateTargetFilenames(compat), slotFiles)
  if (gaps.length > 0) {
    throw new Error(`compat target ${compat} would ship base-target addons: ${gaps.join(', ')}`)
  }
  const files = {}
  for (const filename of cerudendTemplateTargetFilenames(compat)) {
    const staged = join(destination, ...filename.split('/'))
    if (filename === CERUDEND_SERVER_TARGET_FILENAME) {
      mkdirSync(dirname(staged), { recursive: true })
      writeFileSync(staged, `${compat}\n`)
    } else if (filename === CERUDEND_NODE_RUNTIME_MARKER_FILENAME) {
      mkdirSync(dirname(staged), { recursive: true })
      writeFileSync(staged, `${pinnedNodeRuntimeAsset(compat).executableSha256}\n`)
    } else {
      const source = slotFiles.get(filename) ?? join(basePackageDir, ...filename.split('/'))
      copy(source, staged, isCerudendExecutableArtifact(filename))
    }
    files[filename] = sha256(staged)
  }
  return { files }
}

/**
 * `--dark-test-template` lets a dark switch through for test servers only; the template then
 * carries the switch's marker, which packaging refuses.
 */
export function assertTemplateBuildAllowed(argv = process.argv, env = process.env) {
  if (!argv.includes('--dark-test-template')) {
    // The template is what releases ship as the server; a dark build must never become one.
    assertNotDarkBuild([], env)
  }
}

function sameBytes(left, right) {
  return sha256(left) === sha256(right)
}

async function main() {
  assertTemplateBuildAllowed()
  const templateTargets = requestedTemplateTargets()
  rmSync(buildDir, { recursive: true, force: true })
  const packages = await buildTargetPackagesInParallel(templateTargets)
  rmSync(outputDir, { recursive: true, force: true })
  mkdirSync(outputDir, { recursive: true })
  const [firstTarget] = templateTargets
  // Every package carries the same page: its manifest is a common file, checked byte for byte below.
  const mobileWebAssets = readCerudendMobileWebAssetFilenames(packages[firstTarget])
  const commonArtifacts = isStandaloneBunMode
    ? cerudendStandaloneTemplateCommonFilenames(mobileWebAssets)
    : cerudendTemplateCommonFilenames(mobileWebAssets)
  for (const filename of commonArtifacts) {
    const source = join(packages[firstTarget], ...filename.split('/'))
    // Why check every target: the template keeps one copy, so a per-target difference would ship wrong bytes.
    for (const target of templateTargets) {
      if (!sameBytes(source, join(packages[target], ...filename.split('/')))) {
        throw new Error(`${filename} differs between ${firstTarget} and ${target} packages`)
      }
    }
    copy(source, join(outputDir, ...filename.split('/')), isCerudendExecutableArtifact(filename))
  }
  const targets = Object.fromEntries(
    templateTargets.map((target) => [target, stageTarget(target, packages[target])])
  )
  // A partial CI template stages a compat target only beside its base target (Node-only).
  if (!isStandaloneBunMode) {
    for (const compat of COMPAT_SERVER_TARGETS.filter((candidate) =>
      templateTargets.includes(COMPAT_SERVER_TARGET_BASES[candidate])
    )) {
      const staged = stageCompatTarget(compat, packages[COMPAT_SERVER_TARGET_BASES[compat]])
      if (staged) {
        targets[compat] = staged
      }
    }
  }
  let targetAliases
  if (isStandaloneBunMode) {
    if (process.platform === 'linux') {
      for (const target of Object.keys(targets)) {
        if (target.startsWith('linux-') && target.endsWith('-glibc')) {
          const [, arch] = target.split('-')
          glibcVerification.verifyLinuxGlibcFloor(
            join(outputDir, CERUDEND_TEMPLATE_TARGETS_DIR, target),
            {
              targetArch: arch,
              glibcFloor: glibcVerification.SERVER_SLOT_GLIBC_FLOOR
            }
          )
        }
      }
    }
    if (Object.hasOwn(targets, 'linux-x64-glibc')) {
      // Alias linux-x64-glibc217 -> linux-x64-glibc only when every ELF in linux-x64-glibc passes the glibc 2.17 floor.
      const linuxX64Dir = join(outputDir, CERUDEND_TEMPLATE_TARGETS_DIR, 'linux-x64-glibc')
      const compatPrebuildsPresent = existsSync(
        join(root, 'out', 'cerudend-prebuilds', 'linux-x64-glibc217')
      )
      let meetsGlibc217 = false
      try {
        glibcVerification.verifyLinuxGlibcFloor(linuxX64Dir, {
          targetArch: 'x64',
          glibcFloor: glibcVerification.COMPAT_SLOT_GLIBC_FLOOR
        })
        meetsGlibc217 = true
      } catch (error) {
        if (compatPrebuildsPresent) {
          throw new Error(
            `[build-cerudend-template] linux-x64-glibc standalone Bun slot failed glibc 2.17 floor despite compat prebuilds: ${error instanceof Error ? error.message : String(error)}`
          )
        }
        process.stdout.write(
          `[build-cerudend-template] omitting linux-x64-glibc217 alias (base slot requires newer glibc): ${error instanceof Error ? error.message : String(error)}\n`
        )
      }
      if (meetsGlibc217) {
        targetAliases = { 'linux-x64-glibc217': 'linux-x64-glibc' }
      }
    }
  }
  const commonSha256 = Object.fromEntries(
    commonArtifacts.map((filename) => [filename, sha256(join(outputDir, filename))])
  )
  const manifestPayload = isStandaloneBunMode
    ? {
        schemaVersion: 6,
        runtime: 'standalone-bun',
        commonSha256,
        targets,
        ...(targetAliases ? { targetAliases } : {})
      }
    : { schemaVersion: 3, commonSha256, targets }
  writeFileSync(
    join(outputDir, CERUDEND_TEMPLATE_MANIFEST_FILENAME),
    `${JSON.stringify(manifestPayload, null, 2)}\n`
  )
  verifyPackagedCerudendTemplate(join(root, 'out'), templateTargets)
  // Outside the manifest, so deploys never copy it; it marks the whole template as test-only.
  for (const marker of darkBuildMarkers()) {
    writeFileSync(join(outputDir, marker.fileName), marker.text)
  }
  rmSync(buildDir, { recursive: true, force: true })
  process.stdout.write(`[build-cerudend-template] ok — ${Object.keys(targets).length} targets\n`)
}

if (process.argv[1]?.endsWith('build-cerudend-template.mjs')) {
  await main()
}
