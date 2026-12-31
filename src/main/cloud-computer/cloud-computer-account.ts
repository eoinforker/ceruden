// What the list of cloud computers needs from a provider, so another one can take Boat's place.
import type {
  CloudComputerProvider,
  CloudComputerSize
} from '../../shared/cloud-computer/cloud-computer'

export const INSTANCE_LABEL = 'ceruden'
export const INSTALL_LABEL = 'ceruden-install'

export type ProviderComputer = {
  provider?: CloudComputerProvider
  id: string
  name: string | null
  /** The record that started it, and which Ceruden install did; read from its labels. */
  instanceId: string
  installId: string | null
  state: 'starting' | 'on' | 'stopping' | 'asleep' | 'failed'
  size: CloudComputerSize | null
  awakeSince: number | null
  sleepsAt: number | null
  filesKeptUntil: number | null
  monthDollars: number | null
  previewUrl?: string | null
}

export type CloudComputerAccount = {
  /** Only computers Ceruden started; others on the account are none of its business. */
  list: () => Promise<ProviderComputer[]>
  sleep: (id: string) => Promise<void>
  remove: (id: string) => Promise<void>
}
