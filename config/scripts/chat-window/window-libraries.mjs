// What the fast window brings along besides itself: three keyboard libraries on Linux, and everyone's licences.
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

const crate = path.resolve(import.meta.dirname, '../../../native/chat-window')

/** Not on every Linux system, and the window cannot open on X11 without them. They share memory, so all must match. */
export function keyboardLibraries(
  beside,
  licenses,
  brought = process.env.CERUDEN_WINDOW_LIBRARIES
) {
  mkdirSync(path.join(beside, 'lib'))
  const known = brought ? [] : execFileSync('ldconfig', ['-p'], { encoding: 'utf8' }).split('\n')
  for (const [file, from] of [
    ['libxkbcommon.so.0', 'libxkbcommon0'],
    ['libxkbcommon-x11.so.0', 'libxkbcommon-x11-0'],
    ['libxcb-xkb.so.1', 'libxcb-xkb1']
  ]) {
    const found = brought
      ? path.join(brought, file)
      : known
          .find((line) => line.trim().startsWith(`${file} `) && line.includes('x86-64'))
          ?.split('=> ')[1]
          .trim()
    if (!found) {
      throw new Error(`Install ${from} to pack the window`)
    }
    copyFileSync(found, path.join(beside, 'lib', file))
    const terms = brought ? path.join(brought, `${from}.txt`) : `/usr/share/doc/${from}/copyright`
    copyFileSync(terms, path.join(licenses, `${from}.txt`))
  }
}

/** The licence of every library in the program, each text once with the names it covers. */
export function libraries(cargoFlags = []) {
  const metadata = JSON.parse(
    execFileSync('cargo', ['metadata', '--format-version', '1', ...cargoFlags], {
      cwd: crate,
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024
    })
  )
  const packages = new Map(metadata.packages.map((one) => [one.id, one]))
  const nodes = new Map(metadata.resolve.nodes.map((one) => [one.id, one]))
  const found = new Set()
  const next = [metadata.resolve.root]
  while (next.length > 0) {
    const id = next.pop()
    if (found.has(id)) {
      continue
    }
    found.add(id)
    // Build and test helpers are not in the program.
    const used = nodes.get(id).deps.filter((dep) => dep.dep_kinds.some(({ kind }) => !kind))
    next.push(...used.map((dep) => dep.pkg))
  }
  found.delete(metadata.resolve.root)
  const texts = new Map()
  for (const id of found) {
    const one = packages.get(id)
    const words = licenseText(path.dirname(one.manifest_path)) ?? `Licence: ${one.license}\n`
    texts.set(words, [...(texts.get(words) ?? []), `${one.name} ${one.version} (${one.license})`])
  }
  return [...texts]
    .map(([words, names]) => `${names.sort().join('\n')}\n\n${words}`)
    .join('\n\n----\n\n')
}

/** A library in a shared repository can leave its licence at the top. */
function licenseText(folder) {
  for (const place of [folder, path.dirname(folder), path.dirname(path.dirname(folder))]) {
    const names = readdirSync(place).filter((name) => /^(licen[cs]e|copying|notice)/i.test(name))
    const files = names
      .map((name) => path.join(place, name))
      .filter((file) => path.extname(file) !== '.toml')
    if (files.length > 0) {
      return files
        .sort()
        .map((file) => readFileSync(file, 'utf8').trim())
        .join('\n\n')
    }
    if (existsSync(path.join(place, '.cargo-ok')) && place !== folder) {
      return null
    }
  }
  return null
}
