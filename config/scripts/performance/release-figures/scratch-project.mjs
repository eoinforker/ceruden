import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'

/** An empty git repository for the app to open. */
export function createProject(folder) {
  mkdirSync(folder, { recursive: true })
  const git = (...args) => execFileSync('git', ['-C', folder, ...args], { stdio: 'ignore' })
  git('init')
  const author = ['-c', 'user.name=figures', '-c', 'user.email=figures@localhost']
  git(...author, 'commit', '--allow-empty', '-m', 'start')
}
