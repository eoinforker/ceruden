export type BrowserScreenshotCropReason = 'pixel_budget' | 'edge_budget' | 'tile_budget'

export type BrowserScreenshotCropInfo = {
  reason: BrowserScreenshotCropReason
  note: string
  originalWidth: number
  originalHeight: number
  capturedWidth: number
  capturedHeight: number
  outputWidth: number
  outputHeight: number
}

export type BrowserInspectRect = {
  x: number
  y: number
  width: number
  height: number
}

export type BrowserInspectDesignSummary = {
  viewport: { width: number; height: number; scrollX: number; scrollY: number }
  scrollSize: { width: number; height: number }
  fontFamilies: string[]
  fontSizes: string[]
  textColors: string[]
  backgroundColors: string[]
  borderRadii: string[]
  boxShadows: string[]
  cssVariables: Record<string, string>
  sampledElements: number
}

export type BrowserInspectNode = {
  tag: string
  role?: string
  selector: string
  text?: string
  rect: BrowserInspectRect
  styles: {
    color: string
    backgroundColor: string
    fontFamily: string
    fontSize: string
    fontWeight: string
    display: string
    position: string
    overflow: string
  }
}

export type BrowserInspectUnmatched = {
  selector: string
  reason: 'no_match' | 'invalid_selector'
}

export type BrowserInspectProblemKind = 'off-frame' | 'clipped' | 'overlap'

export type BrowserInspectProblem = {
  kind: BrowserInspectProblemKind
  selector: string
  otherSelector?: string
  detail: string
  rect: BrowserInspectRect
  /** Heuristic candidate meant to be verified visually rather than treated as proof. */
  candidate: true
}

export type BrowserFrameAnimation = {
  target: string
  name: string
  properties: string[]
  startMs: number
  durationMs: number
  easing: string
  loops: boolean
}

export type BrowserFramesResult = {
  origin: string
  animations: BrowserFrameAnimation[]
  total: number
  spanMs: number
  /** The moment each picture shows, in reading order. */
  frames: number[]
  sheet?: { data: string; width: number; height: number; columns: number }
}

export type BrowserInspectResult = {
  origin: string
  summary: BrowserInspectDesignSummary
  nodes: BrowserInspectNode[]
  truncatedNodes: boolean
  unmatched: string[]
  unmatchedDetails: BrowserInspectUnmatched[]
  problems: BrowserInspectProblem[]
  truncatedProblems: boolean
}
