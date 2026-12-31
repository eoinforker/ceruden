/** Standalone compiled `cerudend` executable names used by zero-Node distribution slots. */
export const CERUDEND_STANDALONE_POSIX_EXECUTABLE = 'cerudend'
export const CERUDEND_STANDALONE_WINDOWS_EXECUTABLE = 'cerudend.exe'

export function cerudendStandaloneExecutable(target: string): string {
  return target === 'win32' || target.startsWith('win32-')
    ? CERUDEND_STANDALONE_WINDOWS_EXECUTABLE
    : CERUDEND_STANDALONE_POSIX_EXECUTABLE
}
