// usePairingLinks opens these itself. Expo Router would open them again: an Unmatched Route, or a second pairing
// page left waiting behind the first.
import { parseBotLinkTarget } from '../src/bots/bot-link-target'
import { isConnectorReturnLink } from '../src/bots/connectors/connector-return-link'
import { extractPairingCodeFromUrl } from '../src/pairing/pairing'

export function redirectSystemPath({ path }: { path: string | null }): string | null {
  return path !== null &&
    (isConnectorReturnLink(path) ||
      parseBotLinkTarget(path) !== null ||
      extractPairingCodeFromUrl(path) !== null)
    ? null
    : path
}
