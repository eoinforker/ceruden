#!/usr/bin/env node

import { execFileSync } from 'node:child_process'
import { chmodSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { resolveBuildSourceCommit } from '../build-identity/build-source-commit.mjs'

// Packager restamps channel version after compilation; compiled CLI’s commit pins official skill installs.
function buildOutPackageJson(version, commit) {
  return `${JSON.stringify(
    { name: 'ceruden-compiled-output', type: 'commonjs', private: true, version, commit },
    null,
    2
  )}\n`
}

const REQUIRED_CLI_BINS = ['ceruden', 'perient']

export function verifyPackageCliBin({
  projectDir = path.resolve(import.meta.dirname, '../..', '..'),
  fixExecutable = false,
  fixPackageJson = false,
  sourceCommit,
  runHelp = false
} = {}) {
  const packageJsonPath = path.join(projectDir, 'package.json')
  const packageJson = JSON.parse(readFileSync(packageJsonPath, 'utf8'))
  const binEntries = REQUIRED_CLI_BINS.map((binName) => {
    const binTarget = packageJson.bin?.[binName]
    if (typeof binTarget !== 'string' || binTarget.length === 0) {
      throw new Error(`package.json must declare bin.${binName}`)
    }

    const binPath = path.resolve(projectDir, binTarget)
    const stats = statSync(binPath)
    if (!stats.isFile()) {
      throw new Error(`bin.${binName} target is not a file: ${binTarget}`)
    }
    if (stats.size === 0) {
      throw new Error(`bin.${binName} target is empty: ${binTarget}`)
    }

    const content = readFileSync(binPath, 'utf8')
    if (!content.startsWith('#!/usr/bin/env node\n')) {
      throw new Error(`bin.${binName} target must start with a Node shebang: ${binTarget}`)
    }
    return { binName, binTarget, binPath, stats }
  })

  const outPackageJsonPath = path.join(projectDir, 'out', 'package.json')
  if (fixPackageJson) {
    mkdirSync(path.dirname(outPackageJsonPath), { recursive: true })
    writeFileSync(
      outPackageJsonPath,
      buildOutPackageJson(packageJson.version, sourceCommit),
      'utf8'
    )
  }
  let outPackageJson
  try {
    outPackageJson = JSON.parse(readFileSync(outPackageJsonPath, 'utf8'))
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      throw new Error(
        `compiled CLI package boundary is missing: ${path.relative(projectDir, outPackageJsonPath)}`
      )
    }
    throw error
  }
  if (outPackageJson.type !== 'commonjs') {
    throw new Error(
      `compiled CLI package boundary must declare type=commonjs: ${path.relative(
        projectDir,
        outPackageJsonPath
      )}`
    )
  }

  const checkedExecutable = new Set()
  for (const { binName, binTarget, binPath, stats } of binEntries) {
    if (checkedExecutable.has(binPath)) {
      continue
    }
    checkedExecutable.add(binPath)
    if (process.platform !== 'win32' && (stats.mode & 0o111) === 0) {
      if (!fixExecutable) {
        throw new Error(`bin.${binName} target is not executable: ${binTarget}`)
      }
      chmodSync(binPath, stats.mode | 0o755)
    }
  }

  if (runHelp) {
    for (const binPath of new Set(binEntries.map((entry) => entry.binPath))) {
      execFileSync(process.execPath, [binPath, '--help'], {
        cwd: projectDir,
        stdio: 'ignore'
      })
    }
  }

  const primaryBinPath = binEntries[0].binPath
  const binPaths = Object.fromEntries(binEntries.map((entry) => [entry.binName, entry.binPath]))
  return {
    binPath: primaryBinPath,
    binPaths,
    outPackageJsonPath,
    size: statSync(primaryBinPath).size
  }
}

function main() {
  const args = new Set(process.argv.slice(2))
  const result = verifyPackageCliBin({
    fixExecutable: args.has('--fix-executable'),
    fixPackageJson: args.has('--fix-package-json'),
    sourceCommit: args.has('--fix-package-json') ? resolveBuildSourceCommit() : undefined,
    runHelp: args.has('--run-help')
  })
  const summary = REQUIRED_CLI_BINS.map(
    (name) => `bin.${name} -> ${path.relative(process.cwd(), result.binPaths[name])}`
  ).join(', ')
  console.log(`[cli-bin] verified ${summary} (${result.size} bytes)`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main()
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exit(1)
  }
}
