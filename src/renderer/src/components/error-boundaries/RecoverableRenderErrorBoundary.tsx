import React from 'react'
import { AlertTriangle, Check, Clipboard, ExternalLink, RotateCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import { isLazyChunkLoadError } from '@/app-shell/startup/lazy-with-retry'
import { reportReactErrorBoundaryCrash } from '@/diagnostics/crash-reporting/react-error-boundary-reporting'
import {
  buildRendererGitHubIssueUrl,
  copyRendererDiagnostics
} from '@/diagnostics/crash-reporting/renderer-diagnostics-context'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import type { ReactErrorBoundaryReportArgs } from '../../../../shared/crash-reporting/crash-reporting'
import { translate } from '@/i18n/i18n'

type BoundaryFallbackArgs = {
  error: Error | null
  reset: () => void
}

type Props = {
  boundaryId: string
  surface: ReactErrorBoundaryReportArgs['surface']
  children: React.ReactNode
  className?: string
  compact?: boolean
  reportAsCrash?: boolean
  resetKey?: string | number | boolean | null
  onReset?: () => void
  retryButtonRef?: React.Ref<HTMLButtonElement>
  title?: string
  description?: string
  fallback?: (args: BoundaryFallbackArgs) => React.ReactNode
}

type State = {
  error: Error | null
  resetKey: Props['resetKey']
  copiedDiagnostics: boolean
}

export class RecoverableRenderErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null, resetKey: this.props.resetKey, copiedDiagnostics: false }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    if (props.resetKey !== state.resetKey) {
      return { error: null, resetKey: props.resetKey, copiedDiagnostics: false }
    }
    return null
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error, copiedDiagnostics: false }
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error(`[${this.props.boundaryId}] render crash contained by boundary`, error, errorInfo)
    if (this.props.reportAsCrash === false) {
      return
    }
    if (isLazyChunkLoadError(error)) {
      // Contained by this fallback; recovery breadcrumbs live on the load path.
      return
    }
    void reportReactErrorBoundaryCrash({
      boundaryId: this.props.boundaryId,
      surface: this.props.surface,
      error,
      errorInfo
    })
  }

  handleReset = (): void => {
    this.props.onReset?.()
    this.setState({ error: null, copiedDiagnostics: false })
  }

  handleCopyDiagnostics = async (): Promise<void> => {
    const copied = await copyRendererDiagnostics({
      error: this.state.error,
      boundaryId: this.props.boundaryId,
      surface: this.props.surface
    })
    if (copied && this.state.error) {
      this.setState({ copiedDiagnostics: true })
    }
  }

  handleReportIssue = async (event: React.MouseEvent<HTMLButtonElement>): Promise<void> => {
    const url = await buildRendererGitHubIssueUrl({
      error: this.state.error,
      boundaryId: this.props.boundaryId,
      surface: this.props.surface
    })
    openAppHttpLink(url, { event })
  }

  render(): React.ReactNode {
    if (!this.state.error) {
      return this.props.children
    }

    if (this.props.fallback) {
      return this.props.fallback({ error: this.state.error, reset: this.handleReset })
    }

    return (
      <div
        className={cn(
          'flex flex-col items-center justify-center gap-3 px-6 text-center text-sm text-muted-foreground',
          this.props.compact ? 'min-h-9 py-2' : 'h-full min-h-0 py-8',
          this.props.className
        )}
        role="alert"
      >
        <div className="flex size-8 items-center justify-center rounded-full border border-destructive/25 bg-destructive/10 text-destructive">
          <AlertTriangle className="size-4" />
        </div>
        <div className="space-y-1">
          <div className="font-medium text-foreground">
            {this.props.title ??
              translate(
                'auto.components.error.boundaries.RecoverableRenderErrorBoundary.ab855c11f4',
                'This part of Ceruden hit an error.'
              )}
          </div>
          <div className="max-w-md text-xs">
            {this.props.description ??
              translate(
                'auto.components.error.boundaries.RecoverableRenderErrorBoundary.34a189ae0f',
                'The rest of the app is still running. Retry this surface or switch away and come back.'
              )}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Button
            ref={this.props.retryButtonRef}
            data-chunk-recovery={this.props.boundaryId}
            type="button"
            variant="outline"
            size="sm"
            onClick={this.handleReset}
          >
            <RotateCw className="size-3.5" />
            {translate(
              'auto.components.error.boundaries.RecoverableRenderErrorBoundary.55001880db',
              'Retry'
            )}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void this.handleCopyDiagnostics()}
          >
            {this.state.copiedDiagnostics ? (
              <Check className="size-3.5" />
            ) : (
              <Clipboard className="size-3.5" />
            )}
            {this.state.copiedDiagnostics
              ? translate('crashOps.diagnosticsCopied', 'Copied diagnostics')
              : translate('crashOps.copyDiagnostics', 'Copy diagnostics')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={(event) => void this.handleReportIssue(event)}
          >
            <ExternalLink className="size-3.5" />
            {translate('crashOps.reportIssue', 'Report issue')}
          </Button>
        </div>
      </div>
    )
  }
}
