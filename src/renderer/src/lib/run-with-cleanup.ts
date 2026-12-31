/** Module-level try/finally: React Compiler skips components that contain one inline. */
export async function runWithCleanup<T>(task: () => Promise<T>, cleanup: () => void): Promise<T> {
  try {
    return await task()
  } finally {
    cleanup()
  }
}
