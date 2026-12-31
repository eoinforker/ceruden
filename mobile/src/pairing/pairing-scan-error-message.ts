import type { Translate } from '../i18n/mobile-i18n'

function isCerudenInstallUrl(data: string): boolean {
  try {
    const url = new URL(data.trim())
    const path = url.pathname.replace(/\/$/, '')
    switch (url.origin) {
      case 'https://ceruden.com':
      case 'https://www.ceruden.com':
        return path === '/download/android' || path === '/docs/phone'
      case 'https://github.com':
        return /^\/eoinforker\/ceruden\/releases\/download\/mobile-android-v[^/]+\/app-release\.apk$/.test(
          path
        )
      default:
        return false
    }
  } catch {
    return false
  }
}

export function getPairingScanErrorMessage(data: string, t: Translate): string {
  return isCerudenInstallUrl(data)
    ? t(
        'app.pairScan.downloadCodeScanned',
        'That’s the download code. Scan the pairing code in Settings → Mobile on your computer.'
      )
    : t('app.pairScan.invalidQrCode', 'Not a valid Ceruden QR code')
}
