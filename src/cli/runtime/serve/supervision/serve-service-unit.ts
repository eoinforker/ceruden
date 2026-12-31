import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { SERVE_LAUNCHD_LABEL_PREFIX } from '../../../../shared/remote-runtime/serve-supervisor/serve-bundle-coordination'

export type ServeServiceManager = 'launchd' | 'systemd' | 'task-scheduler'

export type ServeServiceSpec = {
  manager: ServeServiceManager
  /** launchd label, systemd unit name (with `.service`), or Windows Task Scheduler task name. */
  name: string
  unitPath: string
  logPath: string | null
  content: string
}

export type ServeServiceInput = {
  platform: NodeJS.Platform
  homeDir: string
  systemdUnitDir: string
  /** Absolute path of the stable `ceruden` launcher, never a version-specific executable. */
  command: string
  userDataPath: string
  /** The profile's userData when no override is set; that profile gets the plain name. */
  defaultUserDataPath: string
  path: string
  port?: string | null
  bind?: string | null
  pairingAddress?: string | null
  allowPublic?: boolean
  refusePublic?: boolean
}

/** Service logs must never contain a live pairing offer. */
export function serveServiceArgs(
  input: Pick<
    ServeServiceInput,
    'port' | 'bind' | 'pairingAddress' | 'allowPublic' | 'refusePublic'
  >,
  options: { supervise?: boolean } = {}
): string[] {
  return [
    'serve',
    ...(options.supervise === false ? [] : ['--supervise']),
    '--no-pairing',
    ...(input.port ? ['--port', input.port] : []),
    ...(input.bind ? ['--bind', input.bind] : []),
    ...(input.pairingAddress ? ['--pairing-address', input.pairingAddress] : []),
    ...(input.allowPublic ? ['--allow-public'] : []),
    ...(input.refusePublic ? ['--refuse-public'] : [])
  ]
}

function profileSuffix(input: ServeServiceInput): string {
  return input.userDataPath === input.defaultUserDataPath
    ? ''
    : createHash('sha256').update(input.userDataPath).digest('hex').slice(0, 8)
}

export function resolveServeServiceManager(platform: NodeJS.Platform): ServeServiceManager | null {
  if (platform === 'darwin') {
    return 'launchd'
  }
  if (platform === 'linux') {
    return 'systemd'
  }
  if (platform === 'win32') {
    return 'task-scheduler'
  }
  return null
}

export function renderServeService(input: ServeServiceInput): ServeServiceSpec {
  const manager = resolveServeServiceManager(input.platform)
  if (!manager) {
    throw new Error(`No service manager support on ${input.platform}`)
  }
  const suffix = profileSuffix(input)
  // The manager’s environment may resolve a different default profile.
  const env: Record<string, string> = {
    PATH: input.path,
    CERUDEN_USER_DATA_PATH: input.userDataPath
  }
  const argv = [
    input.command,
    ...serveServiceArgs(input, { supervise: manager !== 'task-scheduler' })
  ]
  if (manager === 'launchd') {
    const name = suffix ? `${SERVE_LAUNCHD_LABEL_PREFIX}.${suffix}` : SERVE_LAUNCHD_LABEL_PREFIX
    const logPath = join(input.homeDir, 'Library', 'Logs', 'Ceruden', `${name}.log`)
    return {
      manager,
      name,
      unitPath: join(input.homeDir, 'Library', 'LaunchAgents', `${name}.plist`),
      logPath,
      content: renderLaunchAgent(name, argv, env, logPath)
    }
  }
  if (manager === 'task-scheduler') {
    const name = suffix ? `CerudenServe-${suffix}` : 'CerudenServe'
    const unitPath = join(input.homeDir, 'AppData', 'Roaming', 'Ceruden', 'services', `${name}.xml`)
    return {
      manager,
      name,
      unitPath,
      logPath: null,
      content: renderWindowsTaskSchedulerXml(name, input.command, argv.slice(1))
    }
  }
  const name = suffix ? `ceruden-serve-${suffix}.service` : 'ceruden-serve.service'
  return {
    manager,
    name,
    unitPath: join(input.systemdUnitDir, name),
    logPath: null,
    content: renderSystemdUnit(argv, env)
  }
}

function xml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function renderLaunchAgent(
  label: string,
  argv: string[],
  env: Record<string, string>,
  logPath: string
): string {
  const strings = (values: string[]): string =>
    values.map((value) => `    <string>${xml(value)}</string>`).join('\n')
  const envEntries = Object.entries(env)
    .map(([key, value]) => `    <key>${xml(key)}</key>\n    <string>${xml(value)}</string>`)
    .join('\n')
  // launchd has no start limit; a clean crash-brake exit must stop restarts.
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${xml(label)}</string>
  <key>ProgramArguments</key>
  <array>
${strings(argv)}
  </array>
  <key>EnvironmentVariables</key>
  <dict>
${envEntries}
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <dict>
    <key>SuccessfulExit</key>
    <false/>
  </dict>
  <key>ThrottleInterval</key>
  <integer>10</integer>
  <key>ExitTimeOut</key>
  <integer>90</integer>
  <key>StandardOutPath</key>
  <string>${xml(logPath)}</string>
  <key>StandardErrorPath</key>
  <string>${xml(logPath)}</string>
</dict>
</plist>
`
}

/** systemd's own quoting: double quotes, backslash escapes, and `%` doubled against specifiers. */
export function systemdQuote(value: string): string {
  const escaped = value.replace(/%/g, '%%')
  return /[\s"'\\;$]/.test(escaped)
    ? `"${escaped.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
    : escaped
}

function renderSystemdUnit(argv: string[], env: Record<string, string>): string {
  const environment = Object.entries(env)
    .map(([key, value]) => `Environment=${systemdQuote(`${key}=${value}`)}`)
    .join('\n')
  // Kill only the supervisor: it stops its server while the terminal daemon survives.
  return `[Unit]
Description=Ceruden server (ceru serve --supervise)
StartLimitIntervalSec=900
StartLimitBurst=5

[Service]
Type=simple
ExecStart=${argv.map(systemdQuote).join(' ')}
${environment}
Restart=on-failure
RestartSec=10
TimeoutStopSec=90
KillMode=process
TasksMax=infinity

[Install]
WantedBy=default.target
`
}

function windowsQuoteArg(value: string): string {
  return /[\s"]/u.test(value) ? `"${value.replace(/"/g, '\\"')}"` : value
}

function renderWindowsTaskSchedulerXml(taskName: string, command: string, args: string[]): string {
  const argumentsLine = args.map(windowsQuoteArg).join(' ')
  return `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
    <Description>Ceruden background runtime server (${xml(taskName)})</Description>
  </RegistrationInfo>
  <Triggers>
    <LogonTrigger>
      <Enabled>true</Enabled>
    </LogonTrigger>
  </Triggers>
  <Principals>
    <Principal id="Author">
      <LogonType>InteractiveToken</LogonType>
      <RunLevel>LeastPrivilege</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <AllowHardTerminate>true</AllowHardTerminate>
    <StartWhenAvailable>true</StartWhenAvailable>
    <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>
    <RestartOnFailure>
      <Interval>PT1M</Interval>
      <Count>3</Count>
    </RestartOnFailure>
    <Enabled>true</Enabled>
    <Hidden>true</Hidden>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>${xml(command)}</Command>
      <Arguments>${xml(argumentsLine)}</Arguments>
    </Exec>
  </Actions>
</Task>
`
}
