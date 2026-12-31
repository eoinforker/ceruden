// Has a packed Mac Ceruden load native/start-without-dock-icon-macos before it starts. Signing comes after.
import { execFileSync } from 'node:child_process'
import { closeSync, openSync, readSync, writeSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const LIBRARY = 'libceruden-start-without-dock-icon.dylib'
const SOURCE = fileURLToPath(
  new URL(
    '../../../native/start-without-dock-icon-macos/start-without-dock-icon.m',
    import.meta.url
  )
)
const MACH_O_64 = 0xfeedfacf
const HEADER_SIZE = 32
const HEADER_ROOM = 65_536
const SEGMENT_64 = 0x19
const SEGMENT_SIZE = 72
const SECTION_SIZE = 80
// Weak, so Ceruden still opens if the library is ever missing.
const LOAD_WEAK_LIBRARY = 0x80000018
const LIBRARY_COMMAND_SIZE = 24

function firstSectionOffset(program, commands) {
  let first = Infinity
  let at = HEADER_SIZE
  for (let read = 0; read < commands; read += 1) {
    if (program.readUInt32LE(at) === SEGMENT_64) {
      const sections = program.readUInt32LE(at + 64)
      for (let section = 0; section < sections; section += 1) {
        const offset = program.readUInt32LE(at + SEGMENT_SIZE + section * SECTION_SIZE + 48)
        first = offset === 0 ? first : Math.min(first, offset)
      }
    }
    at += program.readUInt32LE(at + 4)
  }
  return first
}

/** Adds one weak library to a single-architecture program, in the empty space after its load commands. */
export function withWeakLibrary(original, library) {
  const program = Buffer.from(original)
  if (program.readUInt32LE(0) !== MACH_O_64) {
    throw new Error('Not a single-architecture 64-bit Mac program')
  }
  const commands = program.readUInt32LE(16)
  const used = program.readUInt32LE(20)
  const name = Buffer.from(`${library}\0`)
  const size = Math.ceil((LIBRARY_COMMAND_SIZE + name.length) / 8) * 8
  const at = HEADER_SIZE + used
  const room = program.subarray(at, at + size)
  if (at + size > firstSectionOffset(program, commands) || room.some((byte) => byte !== 0)) {
    throw new Error('No room for another library in this program')
  }
  program.writeUInt32LE(LOAD_WEAK_LIBRARY, at)
  program.writeUInt32LE(size, at + 4)
  program.writeUInt32LE(LIBRARY_COMMAND_SIZE, at + 8)
  program.writeUInt32LE(0, at + 12)
  program.writeUInt32LE(0x10000, at + 16)
  program.writeUInt32LE(0x10000, at + 20)
  name.copy(program, at + LIBRARY_COMMAND_SIZE)
  program.writeUInt32LE(commands + 1, 16)
  program.writeUInt32LE(used + size, 20)
  return program
}

export function startBehindWithoutDockIcon(app) {
  const frameworks = path.join(app, 'Contents/Frameworks')
  const load = `@rpath/${LIBRARY}`
  const build = ['-dynamiclib', '-Os', '-Wall', '-Werror', '-fobjc-arc', '-framework', 'Foundation']
  build.push('-arch', 'arm64', '-arch', 'x86_64', '-mmacosx-version-min=13.0')
  build.push('-install_name', load, '-o', path.join(frameworks, LIBRARY), SOURCE)
  execFileSync('xcrun', ['clang', ...build], { stdio: 'inherit' })
  // The program itself has no room for another library, and its framework loads as early.
  const framework = path.join(
    frameworks,
    'Electron Framework.framework/Versions/A/Electron Framework'
  )
  const file = openSync(framework, 'r+')
  try {
    const start = Buffer.alloc(HEADER_ROOM)
    readSync(file, start, 0, start.length, 0)
    writeSync(file, withWeakLibrary(start, load), 0, start.length, 0)
  } finally {
    closeSync(file)
  }
}

if (process.argv[1] === import.meta.filename) {
  startBehindWithoutDockIcon(process.argv[2])
}
