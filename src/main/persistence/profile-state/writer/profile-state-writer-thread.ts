import type { Worker } from 'node:worker_threads'
import { spawnWorkerThread } from '../../../worker-threads/worker-thread-spawn'
import { AWAIT_PROFILE_STATE_INITIALIZATION } from './profile-state-writer-protocol'

let early: { worker: Worker; workerPath: string } | undefined

function spawnWriter(workerPath: string, workerData: unknown): Worker {
  return spawnWorkerThread(workerPath, {
    name: 'ceruden-profile-state-writer',
    workerData,
    execArgv: []
  })
}

/** Boots the first writer beside Electron's own start, so loading the profile does not wait for a thread. */
export function startProfileStateWriterEarly(workerPath: string): Worker | undefined {
  if (early) {
    return early.worker
  }
  try {
    const worker = spawnWriter(workerPath, AWAIT_PROFILE_STATE_INITIALIZATION)
    worker.unref()
    const started = { worker, workerPath }
    early = started
    const forget = (): void => {
      if (early === started) {
        early = undefined
      }
    }
    // Unclaimed, a thread that dies costs nothing: the connection spawns its own and reports for itself.
    worker.on('error', forget)
    worker.once('exit', forget)
    return worker
  } catch {
    return undefined
  }
}

function claimEarlyWriter(workerPath: string, initialization: unknown): Worker | undefined {
  const claimed = early?.workerPath === workerPath ? early.worker : undefined
  if (claimed) {
    early = undefined
    claimed.ref()
    claimed.postMessage(initialization)
  }
  return claimed
}

/** Recovery must observe thread exit before replacing its owner. */
export class ProfileStateWriterThread {
  private readonly worker: Worker
  private readonly exit = Promise.withResolvers<void>()
  private exitedFlag = false

  constructor(
    workerPath: string,
    workerData: unknown,
    handlers: {
      message: (value: unknown) => void
      error: (cause: Error) => void
      exit: (code: number) => void
    }
  ) {
    this.worker = claimEarlyWriter(workerPath, workerData) ?? spawnWriter(workerPath, workerData)
    this.worker.on('message', handlers.message)
    this.worker.on('error', handlers.error)
    this.worker.once('exit', (code) => {
      this.exitedFlag = true
      this.exit.resolve()
      handlers.exit(code)
    })
  }

  get exited(): boolean {
    return this.exitedFlag
  }

  get exitPromise(): Promise<void> {
    return this.exit.promise
  }

  post(message: unknown): void {
    this.worker.postMessage(message)
  }

  terminate(): void {
    if (!this.exitedFlag) {
      void this.worker.terminate().catch(() => {})
    }
  }
}
