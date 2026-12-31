// An cerudend's browser engine is a Ceruden app it starts without pairing; cerudend is the caller on its socket.
let launchedAsBrowserEngineSidecar = false

export function markBrowserEngineSidecarLaunch(): void {
  launchedAsBrowserEngineSidecar = true
}

/** True in an cerudend's browser engine, whose runtime calls come from that cerudend, not from agents. */
export function isBrowserEngineSidecarLaunch(): boolean {
  return launchedAsBrowserEngineSidecar
}
