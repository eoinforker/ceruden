import { STUDIO_VIEWPORT_PRESETS } from './types'
import {
  buildLayoutDefectDetectorScript,
  detectLayoutDefectsFromBoxes,
  parseLayoutDefectScriptResult,
  type LayoutDefect,
  type LayoutDefectKind,
  type LayoutDefectReport,
  type LayoutDefectSeverity,
  type LayoutScanTelemetry,
  type RenderedBoxSample,
  type VerificationViewportKey
} from './layout-defects-detector'

export {
  buildLayoutDefectDetectorScript,
  detectLayoutDefectsFromBoxes,
  parseLayoutDefectScriptResult,
  type LayoutDefect,
  type LayoutDefectKind,
  type LayoutDefectReport,
  type LayoutDefectSeverity,
  type LayoutScanTelemetry,
  type RenderedBoxSample,
  type VerificationViewportKey
}

export type ViewportVerificationTarget = {
  preset: VerificationViewportKey
  label: string
  width: number
  height: number
  deviceScaleFactor: number
  mobile: boolean
}

export type MultiViewportVerificationPlan = {
  id: string
  pageUrl: string
  targets: readonly ViewportVerificationTarget[]
  createdAt: number
}

export type VisualVerificationStatus = 'unverified' | 'captured' | 'seenByModel'

export type VisualVerificationState = {
  status: VisualVerificationStatus
  capturedViewports: VerificationViewportKey[]
  seenByModelViewports: VerificationViewportKey[]
  capturedAt: number | null
  seenByModelAt: number | null
  defectCount: number
  reports: Partial<Record<VerificationViewportKey, LayoutDefectReport>>
}

const DESKTOP_DIMS = STUDIO_VIEWPORT_PRESETS.desktop ?? {
  width: 1440,
  height: 900,
  deviceScaleFactor: 1,
  mobile: false
}
const TABLET_DIMS = STUDIO_VIEWPORT_PRESETS.tablet ?? {
  width: 820,
  height: 1180,
  deviceScaleFactor: 2,
  mobile: true
}
const MOBILE_DIMS = STUDIO_VIEWPORT_PRESETS.mobile ?? {
  width: 390,
  height: 844,
  deviceScaleFactor: 2,
  mobile: true
}

export const MULTI_VIEWPORT_TARGETS: readonly ViewportVerificationTarget[] = [
  { preset: 'desktop', label: 'Desktop 1440×900', ...DESKTOP_DIMS },
  { preset: 'tablet', label: 'Tablet 820×1180', ...TABLET_DIMS },
  { preset: 'mobile', label: 'Mobile 390×844', ...MOBILE_DIMS }
] as const

export function createMultiViewportVerificationPlan(
  pageUrl: string,
  createdAt = Date.now()
): MultiViewportVerificationPlan {
  return {
    id: `mv-plan-${createdAt}`,
    pageUrl: pageUrl.trim(),
    targets: MULTI_VIEWPORT_TARGETS,
    createdAt
  }
}

export function createVisualVerificationState(): VisualVerificationState {
  return {
    status: 'unverified',
    capturedViewports: [],
    seenByModelViewports: [],
    capturedAt: null,
    seenByModelAt: null,
    defectCount: 0,
    reports: {}
  }
}

function countReportDefects(
  reports: Partial<Record<VerificationViewportKey, LayoutDefectReport>>
): number {
  let total = 0
  for (const report of Object.values(reports)) {
    if (report) {
      total += report.defects.length
    }
  }
  return total
}

function computeStatus(
  captured: readonly VerificationViewportKey[],
  seen: readonly VerificationViewportKey[]
): VisualVerificationStatus {
  if (captured.length === 0) {
    return 'unverified'
  }
  return captured.every((vp) => seen.includes(vp)) ? 'seenByModel' : 'captured'
}

/** Record a viewport sweep capture; invalidates prior model-seen confirmation for that viewport. */
export function recordViewportCapture(
  state: VisualVerificationState,
  preset: VerificationViewportKey,
  report: LayoutDefectReport,
  at = Date.now()
): VisualVerificationState {
  const capturedViewports = state.capturedViewports.includes(preset)
    ? [...state.capturedViewports]
    : [...state.capturedViewports, preset]
  const seenByModelViewports = state.seenByModelViewports.filter((item) => item !== preset)
  const reports: Partial<Record<VerificationViewportKey, LayoutDefectReport>> = {
    ...state.reports,
    [preset]: report
  }
  return {
    status: computeStatus(capturedViewports, seenByModelViewports),
    capturedViewports,
    seenByModelViewports,
    capturedAt: at,
    seenByModelAt: seenByModelViewports.length > 0 ? state.seenByModelAt : null,
    defectCount: countReportDefects(reports),
    reports
  }
}

/** Mark captured viewports as inspected by the model (distinct from merely captured). */
export function markVisualVerificationSeenByModel(
  state: VisualVerificationState,
  viewports?: readonly VerificationViewportKey[],
  at = Date.now()
): VisualVerificationState {
  if (state.capturedViewports.length === 0) {
    return state
  }
  const toMark = viewports?.length
    ? viewports.filter((vp) => state.capturedViewports.includes(vp))
    : state.capturedViewports
  const merged = Array.from(new Set([...state.seenByModelViewports, ...toMark]))
  return {
    ...state,
    status: computeStatus(state.capturedViewports, merged),
    seenByModelViewports: merged,
    seenByModelAt: merged.length > 0 ? at : state.seenByModelAt
  }
}

/** Format multi-viewport layout defect reports for agent remediation. */
export function formatLayoutDefectsForAgent(
  reports: readonly LayoutDefectReport[],
  pageUrl: string
): string {
  if (reports.length === 0) {
    return ''
  }
  const lines = [
    '## Ceruden Studio Multi-Viewport Verification',
    `Page: ${pageUrl.trim() || 'current page'}`,
    ''
  ]
  for (const report of reports) {
    lines.push(
      `### ${report.viewportPreset} (${report.width}x${report.height}) — ${report.defects.length} defect(s)`
    )
    if (report.defects.length === 0) {
      lines.push('- Clean: zero off-frame, clipped, or overlapping elements detected.')
    } else {
      for (const defect of report.defects) {
        lines.push(`- [${defect.kind}] \`${defect.selector}\`: ${defect.summary}`)
      }
    }
    lines.push('')
  }
  return lines.join('\n').trim()
}
