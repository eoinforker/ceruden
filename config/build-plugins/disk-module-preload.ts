import type { Plugin } from 'vite'

const DEPENDENCY_LOOKUP = ')))=>i.map(i=>d[i])'
// Styles still load ahead of the code; web browsers get this output too and keep every tag.
const DISK_AWARE_LOOKUP =
  ")))=>(location.protocol==='file:'?i.filter(i=>d[i].endsWith('.css')):i).map(i=>d[i])"

/** The desktop window reads lazy chunks off its own disk, where a preload tag per file they import costs more than it saves. */
export function createDiskModulePreloadPlugin(): Plugin {
  return {
    name: 'ceruden-disk-module-preload',
    apply: 'build',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        let changed = 0
        for (const output of Object.values(bundle)) {
          if (output.type === 'chunk' && output.code.includes(DEPENDENCY_LOOKUP)) {
            output.code = output.code.replace(DEPENDENCY_LOOKUP, () => DISK_AWARE_LOOKUP)
            changed += 1
          }
        }
        if (changed === 0) {
          this.error('No chunk lists its preloads in the shape this plugin knows')
        }
      }
    }
  }
}
