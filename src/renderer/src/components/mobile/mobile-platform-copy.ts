import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'

export type InstallCopy = { ctaLabel: string; url: string }

// Ceruden Mobile isn't in the App Store or Google Play yet.
export function getInstallCopy(t: Translate = translate): InstallCopy {
  return {
    ctaLabel: t('mobile.install.setupGuide', 'Open setup guide'),
    url: 'https://ceruden.com/docs/phone'
  }
}
