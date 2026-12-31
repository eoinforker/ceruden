const CERUDEN_JOURNAL_SESSION_MARKER = '#ceruden-journal:'

export function buildCerudenJournalSessionPath(dbPath: string, cerudenSessionId: string): string {
  return `${dbPath}${CERUDEN_JOURNAL_SESSION_MARKER}${cerudenSessionId}`
}

export function splitCerudenJournalSessionPath(
  filePath: string
): { dbPath: string; cerudenSessionId: string } | null {
  const index = filePath.lastIndexOf(CERUDEN_JOURNAL_SESSION_MARKER)
  if (index <= 0) {
    return null
  }
  const dbPath = filePath.slice(0, index)
  const cerudenSessionId = filePath.slice(index + CERUDEN_JOURNAL_SESSION_MARKER.length)
  if (
    !cerudenSessionId ||
    cerudenSessionId.includes('/') ||
    cerudenSessionId.includes('\\') ||
    cerudenSessionId.includes('#')
  ) {
    return null
  }
  return { dbPath, cerudenSessionId }
}

export function isCerudenJournalSessionPath(filePath: string): boolean {
  return splitCerudenJournalSessionPath(filePath) !== null
}
