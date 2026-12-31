// Desktop deployment template ships JS/addons for every target, with no Node runtime (D2); SSH/managed deployments materialize its slots.
// Reseal SignPath-modified binaries: node config/scripts/packaged-cerudend-template.cjs --reseal-signed <appDir> <signedListFile>.
const { createHash } = require('node:crypto')
const {
  closeSync,
  existsSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  writeFileSync
} = require('node:fs')
const { basename, join, relative, resolve, sep } = require('node:path')
const {
  CERUDEND_TEMPLATE_MANIFEST_FILENAME,
  CERUDEND_TEMPLATE_TARGETS_DIR
} = require('../../../../src/shared/remote-runtime/cerudend-distribution/cerudend-artifacts.ts')
const { verifyPackagedCerudendTemplate } = require('./verify-packaged-cerudend-template.cjs')
const {
  compactPackagedCerudendRipgrep,
  resealSignedDarwinPackagedRipgrep,
  resealSignedPackagedRipgrep
} = require('./compact-packaged-cerudend-ripgrep.cjs')
const { compactPackagedCerudendTemplate } = require('./compact-packaged-cerudend-template.cjs')
const {
  referencePackagedCerudendBrowser,
  resealSignedPackagedBrowser
} = require('./packaged-cerudend-browser.cjs')

const CERUDEND_TEMPLATE_RESOURCE_DIR = 'cerudend-template'
const cerudendTemplateExtraResource = {
  from: 'out/cerudend-template',
  to: CERUDEND_TEMPLATE_RESOURCE_DIR
}
// Why a second entry: electron-builder's copy filter always drops a source's root node_modules.
const cerudendTemplateNodeModulesExtraResource = {
  from: `${cerudendTemplateExtraResource.from}/node_modules`,
  to: `${CERUDEND_TEMPLATE_RESOURCE_DIR}/node_modules`
}
// Exclude whole tree from automatic codesign (ELF/PE); afterPack signs darwin files and reseals their hashes before app signing.
const cerudendTemplateMacSignIgnore = ['/cerudend-template/']

/** Only the cerudend server binary gets the app entitlements; template helpers sign with defaults. */
function cerudendTemplateMacEntitlements(binaryPath, appEntitlementsPath) {
  return basename(binaryPath) === 'cerudend' ? appEntitlementsPath : undefined
}

// Mach-O thin (both byte orders, 32/64-bit) and fat headers.
const MACH_O_MAGICS = new Set(['feedface', 'feedfacf', 'cefaedfe', 'cffaedfe', 'cafebabe'])

/** Release packaging sets it; dev and local builds may ship without the template. */
function isCerudendTemplateRequired(env = process.env) {
  return env.CERUDEN_REQUIRE_CERUDEND_TEMPLATE === '1'
}

// Why: electron-builder only warns on a missing extraResources source.
function assertCerudendTemplateBuilt(
  projectDir = join(__dirname, '../../..', '..'),
  env = process.env
) {
  const manifest = join(
    projectDir,
    cerudendTemplateExtraResource.from,
    CERUDEND_TEMPLATE_MANIFEST_FILENAME
  )
  if (isCerudendTemplateRequired(env) && !existsSync(manifest)) {
    throw new Error(
      `CERUDEN_REQUIRE_CERUDEND_TEMPLATE=1 but ${manifest} is missing; download the merged template ` +
        'from the release template job, or build it with `pnpm build:cerudend-template`.'
    )
  }
}

function sha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

function isMachO(path) {
  const fd = openSync(path, 'r')
  try {
    const header = Buffer.alloc(4)
    return readSync(fd, header, 0, 4, 0) === 4 && MACH_O_MAGICS.has(header.toString('hex'))
  } finally {
    closeSync(fd)
  }
}

/** Template-relative paths of the darwin targets' Mach-O files, which macOS signing rewrites. */
function findCerudendTemplateMachOFiles(templateDir) {
  const targetsDir = join(templateDir, CERUDEND_TEMPLATE_TARGETS_DIR)
  return readdirSync(targetsDir)
    .filter((target) => target.startsWith('darwin-'))
    .flatMap((target) =>
      readdirSync(join(targetsDir, target), { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile() && isMachO(join(entry.parentPath, entry.name)))
        .map((entry) =>
          relative(templateDir, join(entry.parentPath, entry.name)).split(sep).join('/')
        )
    )
    .sort()
}

// Reseal only signer-named files; verify all others against build hashes so resealing cannot launder unrelated changes.
function resealCerudendTemplateManifest(templateDir, signedPaths) {
  const manifestPath = join(templateDir, CERUDEND_TEMPLATE_MANIFEST_FILENAME)
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  for (const path of signedPaths) {
    const segments = path.split('/')
    const target =
      segments[0] === CERUDEND_TEMPLATE_TARGETS_DIR ? manifest.targets?.[segments[1]] : undefined
    const filename = segments.slice(2).join('/')
    const digest = () => sha256(join(templateDir, ...segments))
    if (target?.files && Object.hasOwn(target.files, filename)) {
      const newDigest = digest()
      target.files[filename] = newDigest
      // Signing mutates `cerudend` / `cerudend.exe` bytes, so refresh `.build-hash` to match the signed binary.
      if (
        (filename === 'cerudend' || filename === 'cerudend.exe') &&
        Object.hasOwn(target.files, '.build-hash')
      ) {
        const buildHashPath = join(
          templateDir,
          CERUDEND_TEMPLATE_TARGETS_DIR,
          segments[1],
          '.build-hash'
        )
        writeFileSync(buildHashPath, `${newDigest.slice(0, 16)}\n`)
        target.files['.build-hash'] = sha256(buildHashPath)
      }
    } else if (target && target.browserName === filename) {
      target.browserSha256 = digest()
    } else if (!target && Object.hasOwn(manifest.commonSha256 ?? {}, path)) {
      manifest.commonSha256[path] = digest()
    } else {
      throw new Error(`[packaged-cerudend-template] ${path} is not a template manifest entry`)
    }
  }
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
}

// Notarization requires Developer ID on nested Mach-O: afterPack signs, reseals and verifies exact shipped bytes.
async function finalizePackagedCerudendTemplate(resourcesDir, options) {
  const { platform, env = process.env, signMacBinary } = options
  const templateDir = join(resourcesDir, CERUDEND_TEMPLATE_RESOURCE_DIR)
  if (!existsSync(templateDir)) {
    if (isCerudendTemplateRequired(env)) {
      throw new Error(`Packaged app is missing the cerudend deployment template: ${templateDir}`)
    }
    console.log('[packaged-cerudend-template] skipped: this build ships no cerudend template')
    return { signedDarwinRipgrep: false }
  }
  // Deduplicate byte-identical ripgrep (including darwin-*) before macOS signing rewrites Mach-O bytes.
  compactPackagedCerudendRipgrep(resourcesDir)
  let signedDarwinRipgrep = false
  if (platform === 'darwin') {
    for (const rgArch of ['darwin-x64', 'darwin-arm64']) {
      const rgPath = join(resourcesDir, 'ripgrep', rgArch, 'rg')
      if (existsSync(rgPath)) {
        await signMacBinary(rgPath)
        signedDarwinRipgrep = true
      }
    }
    resealSignedDarwinPackagedRipgrep(resourcesDir)
    const machO = findCerudendTemplateMachOFiles(templateDir)
    for (const path of machO) {
      await signMacBinary(join(templateDir, ...path.split('/')))
    }
    resealCerudendTemplateManifest(templateDir, machO)
  }
  referencePackagedCerudendBrowser(resourcesDir)
  compactPackagedCerudendTemplate(resourcesDir)
  return { signedDarwinRipgrep }
}

/** `inner-signing-list.txt` lines are app-relative Windows paths; keep the template's. */
function resealSignedWindowsApp(appDir, signedListFile) {
  const prefix = `resources/${CERUDEND_TEMPLATE_RESOURCE_DIR}/`
  const signedAppPaths = readFileSync(signedListFile, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim().replaceAll('\\', '/'))
  const signed = signedAppPaths
    .filter((line) => line.startsWith(prefix))
    .map((line) => line.slice(prefix.length))
  const resourcesDir = join(appDir, 'resources')
  if (!existsSync(join(resourcesDir, CERUDEND_TEMPLATE_RESOURCE_DIR))) {
    if (isCerudendTemplateRequired()) {
      throw new Error(
        `Signed app is missing the cerudend deployment template under ${resourcesDir}`
      )
    }
    console.log(
      '[packaged-cerudend-template] skipped reseal: this build ships no cerudend template'
    )
    return
  }
  resealCerudendTemplateManifest(join(resourcesDir, CERUDEND_TEMPLATE_RESOURCE_DIR), signed)
  const signedResources = signedAppPaths
    .filter((path) => path.startsWith('resources/'))
    .map((path) => path.slice(10))
  resealSignedPackagedRipgrep(resourcesDir, signedResources)
  resealSignedPackagedBrowser(resourcesDir, signedResources)
  verifyPackagedCerudendTemplate(resourcesDir)
  console.log(`[packaged-cerudend-template] resealed ${signed.length} signed template file(s)`)
}

module.exports = {
  CERUDEND_TEMPLATE_RESOURCE_DIR,
  assertCerudendTemplateBuilt,
  finalizePackagedCerudendTemplate,
  findCerudendTemplateMachOFiles,
  isCerudendTemplateRequired,
  cerudendTemplateExtraResource,
  cerudendTemplateNodeModulesExtraResource,
  cerudendTemplateMacEntitlements,
  cerudendTemplateMacSignIgnore,
  resealCerudendTemplateManifest,
  resealSignedWindowsApp
}

if (require.main === module) {
  const [flag, appDir, signedListFile] = process.argv.slice(2)
  if (flag !== '--reseal-signed' || !appDir || !signedListFile) {
    console.error('usage: packaged-cerudend-template.cjs --reseal-signed <appDir> <signedListFile>')
    process.exit(2)
  }
  resealSignedWindowsApp(resolve(appDir), resolve(signedListFile))
}
