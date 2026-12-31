#!/usr/bin/env node
// Puts the chat window, the engine it starts and everyone's licences into one download for this computer:
//   node config/scripts/chat-window/package-chat-window.mjs --binary <release build> --engine out/cerudend --out <folder> [-- <cargo flags>]
import { execFileSync } from 'node:child_process'
import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { getTarProgram } from '../../../src/shared/archives/zip-extractor-command.ts'
import { cerudendNodeRuntimeRelativePath } from '../../../src/shared/remote-runtime/cerudend-distribution/cerudend-artifacts.ts'
import { nodeRuntimeAsset } from '../../../src/shared/node-runtime/node-runtime-pin.ts'
import { ensurePinnedNodeExecutable } from '../cerudend-distribution/prebuilds/pinned-node-downloads.mjs'
import { copyNodeLicense } from '../cerudend-distribution/server-artifact/pack-cerudend-server-artifact.mjs'
import { keyboardLibraries, libraries } from './window-libraries.mjs'

const root = path.resolve(import.meta.dirname, '../../..')
const crate = path.join(root, 'native/chat-window')
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { binary: { type: 'string' }, engine: { type: 'string' }, out: { type: 'string' } }
})
if (!values.binary || !values.engine || !values.out) {
  throw new Error('Name the --binary, the --engine folder and the --out folder')
}
const system = { darwin: 'mac', linux: 'linux', win32: 'windows' }[process.platform]
if (!system) {
  throw new Error('The chat window runs on macOS, Linux and Windows')
}
const mac = system === 'mac'
const windows = system === 'windows'
const { version } = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
const target = `${process.platform}-${process.arch}${system === 'linux' ? '-glibc' : ''}`
const top = path.resolve(
  values.out,
  mac ? 'Ceruden Chats.app' : windows ? 'Ceruden Chats' : 'ceruden-chats'
)
if (existsSync(top)) {
  throw new Error(`${top} is already there`)
}
const inside = mac ? path.join(top, 'Contents/Resources') : top
const program = mac
  ? path.join(top, 'Contents/MacOS/ceruden-chat-window')
  : path.join(top, windows ? 'Ceruden Chats.exe' : 'ceruden-chats')
const licenses = path.join(inside, 'licenses')
mkdirSync(path.dirname(program), { recursive: true })
mkdirSync(licenses, { recursive: true })

copyFileSync(values.binary, program)
chmodSync(program, 0o755)
cpSync(values.engine, path.join(inside, 'engine/cerudend'), { recursive: true, dereference: true })
// The engine looks for its Node by this path, and the window by `engine/node`.
const engine = path.join(inside, 'engine')
const node = path.join(
  engine,
  'cerudend',
  ...cerudendNodeRuntimeRelativePath(target, nodeRuntimeAsset(target).executableSha256)
)
mkdirSync(path.dirname(node), { recursive: true })
copyFileSync(await ensurePinnedNodeExecutable({ target }), node)
// A zip keeps no links, so on Windows the window looks by that path too.
if (!windows) {
  chmodSync(node, 0o755)
  symlinkSync(path.relative(engine, node), path.join(engine, 'node'))
}

if (system === 'linux') {
  keyboardLibraries(top, licenses)
}
copyFileSync(path.join(root, 'LICENSE'), path.join(licenses, 'LICENSE'))
cpSync(path.join(root, 'resources/licenses'), licenses, { recursive: true })
await copyNodeLicense(target, path.join(licenses, 'NODE-LICENSE'))
writeFileSync(path.join(licenses, 'LIBRARIES.txt'), libraries(positionals))

if (mac) {
  const about = readFileSync(path.join(crate, 'macos/Info.plist'), 'utf8')
  writeFileSync(path.join(top, 'Contents/Info.plist'), about.replaceAll('0.1.0', version))
  copyFileSync(path.join(root, 'resources/build/icon.icns'), path.join(inside, 'icon.icns'))
  execFileSync('codesign', ['--force', '--sign', '-', top], { stdio: 'inherit' })
}
const archive = path.resolve(
  values.out,
  `ceruden-chats-${system}-${process.arch}.${system === 'linux' ? 'tar.gz' : 'zip'}`
)
if (mac) {
  execFileSync('ditto', ['-c', '-k', '--keepParent', top, archive])
} else if (windows) {
  // Windows' own tar writes zips; another one first on the path may not.
  execFileSync(getTarProgram(), ['-a', '-cf', archive, '-C', path.dirname(top), path.basename(top)])
} else {
  execFileSync('tar', ['-czf', archive, '-C', path.dirname(top), path.basename(top)])
}
console.log(archive)
