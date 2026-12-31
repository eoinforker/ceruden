import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  CERUDEND_MOBILE_WEB_MANIFEST,
  CERUDEND_VERSION,
  cerudendArtifactFilenames
} from '../../../../src/shared/remote-runtime/cerudend-distribution/cerudend-artifacts.ts'
import { cerudendStandaloneArtifactFilenames } from '../../../../src/shared/remote-runtime/cerudend-distribution/cerudend-standalone-artifacts.ts'
import { readCerudendMobileWebAssetFilenames } from './cerudend-mobile-web-bundle.mjs'

/** The runtime enters through `.runtime-node`'s executableSha256 string, never its bytes (design D2). */
export function computeCerudendFullVersion(
  artifactDir,
  { target, agentBrowserFilename, standalone = false }
) {
  const hash = createHash('sha256')
  const filenames = standalone
    ? cerudendStandaloneArtifactFilenames(
        target,
        existsSync(join(artifactDir, CERUDEND_MOBILE_WEB_MANIFEST))
          ? readCerudendMobileWebAssetFilenames(artifactDir)
          : null
      )
    : cerudendArtifactFilenames(target, readCerudendMobileWebAssetFilenames(artifactDir))
  for (const filename of filenames) {
    const artifactPath = join(artifactDir, filename)
    if (!existsSync(artifactPath)) {
      const manifestFile = standalone
        ? 'src/shared/remote-runtime/cerudend-distribution/cerudend-standalone-artifacts.ts'
        : 'src/shared/remote-runtime/cerudend-distribution/cerudend-artifacts.ts'
      throw new Error(
        `cerudend declares ${filename} in ${standalone ? 'STANDALONE_COMMON_FILES' : 'CERUDEND_ARTIFACTS'} ` +
          `but never emitted it. Add the build step, or drop it from ${manifestFile}.`
      )
    }
    hash.update(readFileSync(artifactPath))
  }
  if (agentBrowserFilename && existsSync(join(artifactDir, agentBrowserFilename))) {
    hash.update(readFileSync(join(artifactDir, agentBrowserFilename)))
  }
  return `${CERUDEND_VERSION}+${hash.digest('hex').slice(0, 12)}`
}
