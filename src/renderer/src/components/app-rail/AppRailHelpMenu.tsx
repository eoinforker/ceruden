import React, { useEffect, useId, useRef, useState } from 'react'
import { CircleHelp } from 'lucide-react'
import { useAppStore } from '@/store/index'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { lazyWithRetry } from '@/app-shell/startup/lazy-with-retry'
import { useLatchedOpen } from '@/app-shell/root-surfaces/use-latched-open'
import { useMountedRef } from '@/hooks/useMountedRef'
import type {
  HelpMenuController,
  SetupMilestones
} from '@/components/sidebar/chrome/help-menu-controller'
import { HELP_OPEN_CRASH_REPORT_EVENT } from '@/components/sidebar/chrome/HelpMenuItems'
import type { CrashReportRecord } from '../../../../shared/crash-reporting/crash-reporting'
import { APP_RAIL_ICON_SIZE, APP_RAIL_ICON_STROKE_WIDTH, AppRailButton } from './AppRailButton'
import { useAppRailTriggerFocus } from './app-rail-menu-focus'

const LazyCrashReportDialogSurface = lazyWithRetry(
  () =>
    import('@/components/crash-report/CrashReportDialogSurface').then((module) => ({
      default: module.CrashReportDialogSurface
    })),
  { reloadKey: 'help-crash-report-dialog-surface' }
)

/** Dedicated Help (?) menu button for the app rail and sidebar footer. */
export function AppRailHelpMenu({
  help,
  milestones,
  tabStop,
  placement = 'rail'
}: {
  help: HelpMenuController
  milestones: SetupMilestones | null
  tabStop: boolean
  placement?: 'rail' | 'foot'
}): React.JSX.Element {
  const atFoot = placement === 'foot'
  const t = useTranslate()
  const mountedRef = useMountedRef()
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const viewAtOpenRef = useRef<string | null>(null)
  const menuOpenRef = useRef(false)
  const setupDescriptionId = useId()
  const [menuOpen, setMenuOpen] = useState(false)
  const [crashReportOpen, setCrashReportOpen] = useState(false)
  const [crashReport, setCrashReport] = useState<CrashReportRecord | null>(null)
  const [crashReportLoading, setCrashReportLoading] = useState(false)
  const hasOpenedCrashReport = useLatchedOpen(crashReportOpen)
  const refocusTrigger = useAppRailTriggerFocus(triggerRef)

  const helpLabel = t('menu.help', 'Help')

  useEffect(() => {
    const onOpenCrashReport = (): void => {
      if (!menuOpenRef.current) {
        return
      }
      setCrashReport(null)
      setCrashReportOpen(true)
      setCrashReportLoading(true)
      void window.api.crashReports
        ?.getLatestReport()
        .then((nextReport) => {
          if (mountedRef.current) {
            setCrashReport(nextReport ?? null)
          }
        })
        .catch(() => {})
        .finally(() => {
          if (mountedRef.current) {
            setCrashReportLoading(false)
          }
        })
    }
    window.addEventListener(HELP_OPEN_CRASH_REPORT_EVENT, onOpenCrashReport)
    return () => window.removeEventListener(HELP_OPEN_CRASH_REPORT_EVENT, onOpenCrashReport)
  }, [mountedRef])

  return (
    <>
      <DropdownMenu
        modal={false}
        open={menuOpen}
        onOpenChange={(open) => {
          if (open) {
            viewAtOpenRef.current = useAppStore.getState().activeView
          }
          menuOpenRef.current = open
          setMenuOpen(open)
          help.handleMenuOpenChange(open)
        }}
      >
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              {atFoot ? (
                <Button
                  ref={triggerRef}
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={helpLabel}
                  aria-describedby={milestones ? setupDescriptionId : undefined}
                  className="text-muted-foreground"
                  data-sidebar-help=""
                >
                  <CircleHelp className="size-3.5" aria-hidden />
                </Button>
              ) : (
                <AppRailButton
                  ref={triggerRef}
                  itemId="help"
                  label={helpLabel}
                  aria-describedby={milestones ? setupDescriptionId : undefined}
                  tabStop={tabStop}
                  icon={
                    <CircleHelp
                      size={APP_RAIL_ICON_SIZE}
                      strokeWidth={APP_RAIL_ICON_STROKE_WIDTH}
                      aria-hidden
                    />
                  }
                />
              )}
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent side={atFoot ? 'top' : 'right'} sideOffset={atFoot ? 4 : 6}>
            {helpLabel}
          </TooltipContent>
        </Tooltip>
        <DropdownMenuContent
          side={atFoot ? 'top' : 'right'}
          align="end"
          sideOffset={8}
          className="w-52"
          onCloseAutoFocus={(event) => {
            refocusTrigger(event)
            if (
              useAppStore.getState().activeView === 'settings' &&
              viewAtOpenRef.current !== 'settings'
            ) {
              event.preventDefault()
            }
          }}
        >
          {help.items}
        </DropdownMenuContent>
      </DropdownMenu>
      {milestones ? (
        <span id={setupDescriptionId} className="sr-only">
          {t(
            'auto.components.setup.guide.SetupGuideProgressRing.dac3a4724a',
            '{{value0}} of {{value1}} setup steps complete',
            { value0: milestones.done, value1: milestones.total }
          )}
        </span>
      ) : null}
      {hasOpenedCrashReport ? (
        <React.Suspense fallback={null}>
          <LazyCrashReportDialogSurface
            open={crashReportOpen}
            report={crashReport}
            loading={crashReportLoading}
            onOpenChange={setCrashReportOpen}
            onReportChange={setCrashReport}
          />
        </React.Suspense>
      ) : null}
    </>
  )
}
