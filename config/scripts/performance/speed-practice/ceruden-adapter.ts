import { profileAdapter } from './profile.ts'

export const ceruden = profileAdapter({
  id: 'ceruden',
  name: 'Ceruden',
  family: 'EL-SDK',
  agents: ['claude', 'codex'],
  appName: 'Ceruden',
  bundleId: 'com.ceruden.app',
  drive: 'cli',
  dataDirs: ['~/Library/Application Support/ceruden', '~/.ceruden'],
  launchAgents: [],
  vendorDirs: ['~/Library/Application Support/ceruden', '~/.ceruden']
})
