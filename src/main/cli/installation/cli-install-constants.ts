export const DEFAULT_MAC_COMMAND_PATH = '/usr/local/bin/ceru'
// The command Ceruden registers on PATH; `ceruden` remains as a bundled alias for existing scripts.
export const INSTALLED_COMMAND_NAME = 'ceru'
export const DEV_COMMAND_NAME = 'ceruden-dev'
export const LEGACY_LINUX_COMMAND_NAME = 'ceruden'
export const DEV_LAUNCHER_DIR = ['cli', 'bin'] as const
// Cold PowerShell start plus the WM_SETTINGCHANGE broadcast exceeded 5 s on low-spec machines.
export const WINDOWS_PATH_WRITE_TIMEOUT_MS = 15_000
