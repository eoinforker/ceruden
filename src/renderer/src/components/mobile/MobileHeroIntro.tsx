import { ArrowRight } from 'lucide-react'
import { AndroidLogo, IosBrandIcon } from './MobileBrandIcons'
import { useTranslate } from '@/i18n/use-translate'

export function HeroIntro({ onStart }: { onStart: () => void }): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="mp-intro-shell">
      <h2 className="mp-h1">
        {t('auto.components.mobile.MobileHero.cd4e5e816f', 'Your workspaces, in your pocket.')}
      </h2>
      <p className="mp-lead">
        {t(
          'auto.components.mobile.MobileHero.b4ccce5cb7',
          "Control Ceruden from your phone. Check on agents, review changes, and kick off tasks while you're away from your desk."
        )}
      </p>
      <div
        className="mp-platform-badges"
        aria-label={t('auto.components.mobile.MobileHero.ec0607bf66', 'Supported mobile platforms')}
      >
        <span className="mp-platform-label">{t('mobile.install.worksOn', 'In beta for')}</span>
        <span className="mp-platform-badge">
          <IosBrandIcon />
          {t('auto.components.mobile.MobileHero.711e6f4b47', 'iOS')}
        </span>
        <span className="mp-platform-badge">
          <AndroidLogo />
          {t('auto.components.mobile.MobileHero.ac1eb64952', 'Android')}
        </span>
      </div>
      <div className="mp-cta-row">
        <button
          type="button"
          className="mp-primary-action mp-flow-primary-action"
          onClick={onStart}
        >
          {t('auto.components.mobile.MobileHero.10d27b4cba', 'Get started')}
          <ArrowRight className="size-3.5" />
        </button>
      </div>
    </div>
  )
}
