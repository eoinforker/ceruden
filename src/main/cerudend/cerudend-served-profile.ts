// The Ceruden profile this cerudend opened at startup, which it serves for the process's life.

let served: string | null = null

export function recordCerudendServedProfile(profileId: string): void {
  served = profileId
}

/** Null before a profile opens: nothing is served yet. */
export function cerudendServedProfileId(): string | null {
  return served
}
