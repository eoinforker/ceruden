import { Laptop, Monitor, Server, type LucideIcon } from 'lucide-react-native'
import type { HostMachineKind } from '../../../../src/shared/execution-host/host-machine-line'

const MACHINE_GLYPHS: Record<HostMachineKind, LucideIcon> = {
  laptop: Laptop,
  desktop: Monitor,
  server: Server
}

/** The computer's own glyph (laptop, desktop or server); a desktop when it hasn't said. */
export function MachineGlyph({
  kind,
  ...icon
}: {
  kind: HostMachineKind | null
  size: number
  color: string
  strokeWidth?: number
}) {
  const Glyph = kind ? MACHINE_GLYPHS[kind] : Monitor
  return <Glyph {...icon} />
}
