// Stage pinned Node and a content-addressed host script so Windows operations share verified bytes without replacing running clients' code.
import { join } from 'node:path'
import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import type { NodeRuntimeTarget } from '../../../shared/node-runtime/node-runtime-pin'
import { ensureRemoteCerudendNodeRuntime } from '../install/cerudend-remote-node-runtime'
import {
  installCerudendWindowsHostScript,
  cerudendRemoteBaseDir
} from '../install/cerudend-remote-windows-node'
import { materializeNodeRuntimeArchive } from '../../node-runtime/pinned-runtime-materializer'
import type { CerudendHostTransport } from '../install/cerudend-host-transport'
import { joinRemotePath, type RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'

export async function prepareWindowsCerudendHost(options: {
  conn: CerudendHostTransport
  host: RemoteHostPlatform
  remoteHome: string
  serverTarget: NodeRuntimeTarget
  signal?: AbortSignal
}): Promise<void> {
  const baseDir = cerudendRemoteBaseDir(options.host, options.remoteHome)
  await ensureRemoteCerudendNodeRuntime({
    conn: options.conn,
    host: options.host,
    // The runtime store is a sibling of slots; only this synthetic slot's parent is used.
    slotDir: joinRemotePath(options.host, baseDir, 'cerudend-host'),
    target: options.serverTarget,
    archivePath: () =>
      materializeNodeRuntimeArchive(
        options.serverTarget,
        join(getAppEnvironment().getPath('userData'), 'cerudend-artifacts'),
        { signal: options.signal }
      ),
    signal: options.signal
  })
  await installCerudendWindowsHostScript(options, baseDir)
}
