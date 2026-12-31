import { constants } from 'node:fs'
import { access } from 'node:fs/promises'
import { homedir } from 'node:os'
import { posix, win32 } from 'node:path'

const LINUX_NAMES = [
  'google-chrome-stable',
  'google-chrome',
  'chromium',
  'chromium-browser',
  'microsoft-edge-stable',
  'microsoft-edge',
  'brave-browser'
]
const LINUX_FOLDERS = ['/usr/bin', '/usr/local/bin', '/opt/google/chrome', '/snap/bin']

export function installedChromiumCandidates(
  platform: NodeJS.Platform,
  homePath: string,
  environment: NodeJS.ProcessEnv
): string[] {
  if (platform === 'darwin') {
    const apps = ['Google Chrome', 'Chromium', 'Microsoft Edge', 'Brave Browser']
    return apps.flatMap((app) =>
      ['/Applications', posix.join(homePath, 'Applications')].map((folder) =>
        posix.join(folder, `${app}.app`, 'Contents', 'MacOS', app)
      )
    )
  }
  if (platform === 'win32') {
    const folders = [
      environment.ProgramFiles,
      environment['ProgramFiles(x86)'],
      environment.LOCALAPPDATA
    ].flatMap((folder) => (folder ? [folder] : []))
    const apps = [
      ['Google', 'Chrome', 'Application', 'chrome.exe'],
      ['Microsoft', 'Edge', 'Application', 'msedge.exe'],
      ['Chromium', 'Application', 'chrome.exe'],
      ['BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe']
    ]
    return apps.flatMap((app) => folders.map((folder) => win32.join(folder, ...app)))
  }
  return LINUX_NAMES.flatMap((name) => LINUX_FOLDERS.map((folder) => posix.join(folder, name)))
}

export async function findInstalledChromium(
  candidates = installedChromiumCandidates(process.platform, homedir(), process.env)
): Promise<string | null> {
  for (const candidate of candidates) {
    try {
      await access(candidate, process.platform === 'win32' ? constants.F_OK : constants.X_OK)
      return candidate
    } catch {
      // Not installed there.
    }
  }
  return null
}
