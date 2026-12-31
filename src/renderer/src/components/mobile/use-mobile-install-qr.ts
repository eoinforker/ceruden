import { useEffect, useState } from 'react'
import { getInstallCopy } from './mobile-platform-copy'
import type { MobilePageStage } from './mobile-page-stage'

async function renderQrDataUrl(text: string): Promise<string> {
  const { default: QRCodeBrowser } = await import('qrcode/lib/browser')
  return QRCodeBrowser.toDataURL(text, {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 232
  })
}

export function useMobileInstallQr(stage: MobilePageStage | null): string | null {
  const [installQrUrl, setInstallQrUrl] = useState<string | null>(null)

  // Generate only during the flow.
  useEffect(() => {
    if (stage !== 'flow') {
      return
    }
    setInstallQrUrl(null)
    let cancelled = false
    void (async () => {
      try {
        const dataUrl = await renderQrDataUrl(getInstallCopy().url)
        if (!cancelled) {
          setInstallQrUrl(dataUrl)
        }
      } catch {
        if (!cancelled) {
          setInstallQrUrl(null)
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [stage])

  return installQrUrl
}
