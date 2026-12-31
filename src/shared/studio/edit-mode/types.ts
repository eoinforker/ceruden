// Adapted from nexu-io/open-design (Apache-2.0). Copyright 2026 Open Design contributors.
// Modified for Ceruden (2026): adapted to Electron webview / React 19 / Tailwind v4 tokens.
// See resources/licenses/open-design/LICENSE for full license text.

export type ManualEditKind = 'text' | 'link' | 'image' | 'container'

export type StudioToolMode = 'browse' | 'select' | 'edit' | 'comment' | 'critique'

export type StudioViewportPreset = 'fluid' | 'desktop' | 'tablet' | 'mobile'

export type StudioViewportDimensions = {
  width: number
  height: number
  deviceScaleFactor: number
  mobile: boolean
}

export const STUDIO_VIEWPORT_PRESETS: Record<
  StudioViewportPreset,
  StudioViewportDimensions | null
> = {
  fluid: null,
  desktop: { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false },
  tablet: { width: 820, height: 1180, deviceScaleFactor: 2, mobile: true },
  mobile: { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }
}

export type ManualEditRect = {
  x: number
  y: number
  width: number
  height: number
}

export type ManualEditStyles = {
  display: string
  flexDirection: string
  justifyContent: string
  alignItems: string
  gap: string
  padding: string
  paddingTop: string
  paddingRight: string
  paddingBottom: string
  paddingLeft: string
  margin: string
  marginTop: string
  marginRight: string
  marginBottom: string
  marginLeft: string
  width: string
  height: string
  minHeight: string
  fontFamily: string
  fontSize: string
  fontWeight: string
  lineHeight: string
  letterSpacing: string
  textAlign: string
  color: string
  backgroundColor: string
  opacity: string
  borderTopWidth: string
  borderRightWidth: string
  borderBottomWidth: string
  borderLeftWidth: string
  borderStyle: string
  borderColor: string
  borderRadius: string
  boxShadow: string
  transform: string
}

export type ManualEditStyleProp = keyof ManualEditStyles

/** The 36 curated CSS properties exposed in Ceruden's direct-manipulation inspector. */
export const MANUAL_EDIT_STYLE_PROPS: readonly ManualEditStyleProp[] = [
  'display',
  'flexDirection',
  'justifyContent',
  'alignItems',
  'gap',
  'padding',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'margin',
  'marginTop',
  'marginRight',
  'marginBottom',
  'marginLeft',
  'width',
  'height',
  'minHeight',
  'fontFamily',
  'fontSize',
  'fontWeight',
  'lineHeight',
  'letterSpacing',
  'textAlign',
  'color',
  'backgroundColor',
  'opacity',
  'borderTopWidth',
  'borderRightWidth',
  'borderBottomWidth',
  'borderLeftWidth',
  'borderStyle',
  'borderColor',
  'borderRadius',
  'boxShadow',
  'transform'
] as const

export const MANUAL_EDIT_STYLE_GROUPS: Readonly<
  Record<
    'layout' | 'spacing' | 'size' | 'typography' | 'fillStroke' | 'radiusEffects',
    readonly ManualEditStyleProp[]
  >
> = {
  layout: ['display', 'flexDirection', 'justifyContent', 'alignItems', 'gap'],
  spacing: [
    'padding',
    'paddingTop',
    'paddingRight',
    'paddingBottom',
    'paddingLeft',
    'margin',
    'marginTop',
    'marginRight',
    'marginBottom',
    'marginLeft'
  ],
  size: ['width', 'height', 'minHeight'],
  typography: [
    'fontFamily',
    'fontSize',
    'fontWeight',
    'lineHeight',
    'letterSpacing',
    'textAlign',
    'color'
  ],
  fillStroke: [
    'backgroundColor',
    'opacity',
    'borderTopWidth',
    'borderRightWidth',
    'borderBottomWidth',
    'borderLeftWidth',
    'borderStyle',
    'borderColor'
  ],
  radiusEffects: ['borderRadius', 'boxShadow', 'transform']
}

export type SelectedElementSnapshot = {
  id: string
  selector: string
  path: string
  tagName: string
  className: string
  label: string
  kind: ManualEditKind
  text: string
  isTextLeaf: boolean
  rect: ManualEditRect
  styles: ManualEditStyles
  isLayoutContainer: boolean
}

export type ManualEditPatch =
  | {
      id: string
      kind: 'set-style'
      targetId: string
      selector: string
      label: string
      styles: Partial<ManualEditStyles>
      createdAt: number
    }
  | {
      id: string
      kind: 'set-text'
      targetId: string
      selector: string
      label: string
      previousText: string
      value: string
      createdAt: number
    }
  | {
      id: string
      kind: 'reset-element'
      targetId: string
      selector: string
      label: string
      createdAt: number
    }

export type ManualEditHistory = {
  past: ManualEditPatch[][]
  present: ManualEditPatch[]
  future: ManualEditPatch[][]
}

export type StudioBridgePinPayload = {
  elementId: string
  selector: string
  path: string
  label: string
  textQuote: string
  textPrefix: string
  textSuffix: string
  relX: number
  relY: number
  rect: ManualEditRect
}

export type StudioBridgeAnchorCandidatePayload = {
  elementId: string
  selector: string
  path: string
  textQuote: string
  textPrefix: string
  textSuffix: string
  rect: ManualEditRect
}

export type StudioBridgeMessage =
  | { nonce: string; type: 'ready' }
  | { nonce: string; type: 'select'; element: SelectedElementSnapshot }
  | { nonce: string; type: 'clear' }
  | { nonce: string; type: 'page-updated'; unmatched: string[] }
  | { nonce: string; type: 'text-commit'; targetId: string; selector: string; value: string }
  | { nonce: string; type: 'comment-pin'; pin: StudioBridgePinPayload }
  | { nonce: string; type: 'anchors'; candidates: StudioBridgeAnchorCandidatePayload[] }

export function emptyManualEditStyles(): ManualEditStyles {
  const styles = {} as ManualEditStyles
  for (const prop of MANUAL_EDIT_STYLE_PROPS) {
    styles[prop] = ''
  }
  return styles
}

export function isManualEditStyleProp(value: string): value is ManualEditStyleProp {
  return (MANUAL_EDIT_STYLE_PROPS as readonly string[]).includes(value)
}
