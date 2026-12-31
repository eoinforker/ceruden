import type { Translate } from '../../i18n/mobile-i18n'
import type { MobileConnectionPath } from './stable-logical-rpc-client'

export function mobileConnectionPathLabel(path: MobileConnectionPath, t: Translate): string {
  if (path === 'relay') {
    return t('connection.connectionPathLabel.relay', 'Relay')
  }
  return path === 'tailscale'
    ? t('connection.connectionPathLabel.directTailscale', 'Tailscale')
    : t('connection.connectionPathLabel.directLan', 'Home network')
}

export function mobileConnectionPathAccessibilityLabel(
  path: MobileConnectionPath,
  t: Translate
): string {
  if (path === 'relay') {
    return t('connection.connectionPathLabel.viaRelay', 'Connected via Relay')
  }
  return path === 'tailscale'
    ? t('connection.connectionPathLabel.directViaTailscale', 'Connected via Tailscale')
    : t('connection.connectionPathLabel.directViaLan', 'Connected on Home network')
}
