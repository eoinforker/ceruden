import type { ManualEditRect, StudioViewportPreset } from './types'

export type VerificationViewportKey = Exclude<StudioViewportPreset, 'fluid'>
export type LayoutDefectKind = 'off-frame' | 'clipped' | 'overlap'
export type LayoutDefectSeverity = 'error' | 'warning'

export type LayoutDefect = {
  id: string
  kind: LayoutDefectKind
  severity: LayoutDefectSeverity
  selector: string
  label: string
  summary: string
  rect: ManualEditRect
  peerSelector?: string
  overflowPx?: number
}

export type RenderedBoxSample = {
  selector: string
  label: string
  tagName: string
  rect: ManualEditRect
  scrollWidth: number
  clientWidth: number
  scrollHeight: number
  clientHeight: number
  overflowX: string
  overflowY: string
  interactive: boolean
  hasText: boolean
}

export type LayoutScanTelemetry = {
  fontsReady: boolean
  settledAnimations: number
  viewportWidth: number
  viewportHeight: number
  scannedElements: number
  scannedAt: number
}

export type LayoutDefectReport = {
  viewportPreset: StudioViewportPreset
  width: number
  height: number
  defects: LayoutDefect[]
  telemetry: LayoutScanTelemetry
}

function isContainedRect(outer: ManualEditRect, inner: ManualEditRect): boolean {
  return (
    inner.x >= outer.x - 2 &&
    inner.y >= outer.y - 2 &&
    inner.x + inner.width <= outer.x + outer.width + 2 &&
    inner.y + inner.height <= outer.y + outer.height + 2
  )
}

function intersectionArea(a: ManualEditRect, b: ManualEditRect): number {
  const xOverlap = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
  const yOverlap = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
  return xOverlap > 2 && yOverlap > 2 ? xOverlap * yOverlap : 0
}

/** Pure rendered-box layout defect detector (`off-frame`, `clipped`, `overlap`). */
export function detectLayoutDefectsFromBoxes(
  boxes: readonly RenderedBoxSample[],
  viewport: { width: number; height: number }
): LayoutDefect[] {
  const defects: LayoutDefect[] = []
  const visible = boxes.filter((box) => box.rect.width >= 2 && box.rect.height >= 2)

  for (const box of visible) {
    const rightOverflow = Math.round(box.rect.x + box.rect.width - viewport.width)
    const leftOverflow = Math.round(-box.rect.x)
    if (rightOverflow > 2 || leftOverflow > 2) {
      const overflowPx = Math.max(rightOverflow, leftOverflow)
      defects.push({
        id: `off-frame:${box.selector}`,
        kind: 'off-frame',
        severity: 'error',
        selector: box.selector,
        label: box.label,
        summary: `${box.label} extends ${overflowPx}px past viewport edge`,
        rect: box.rect,
        overflowPx
      })
    }

    const clipsX = box.overflowX === 'hidden' || box.overflowX === 'clip'
    const clipsY = box.overflowY === 'hidden' || box.overflowY === 'clip'
    const clipDeltaX = Math.round(box.scrollWidth - box.clientWidth)
    const clipDeltaY = Math.round(box.scrollHeight - box.clientHeight)
    if ((clipsX && clipDeltaX > 3) || (clipsY && clipDeltaY > 3)) {
      const overflowPx = Math.max(clipsX ? clipDeltaX : 0, clipsY ? clipDeltaY : 0)
      defects.push({
        id: `clipped:${box.selector}`,
        kind: 'clipped',
        severity: 'warning',
        selector: box.selector,
        label: box.label,
        summary: `${box.label} clips content by ${overflowPx}px`,
        rect: box.rect,
        overflowPx
      })
    }
  }

  const interactiveLeafs = visible.filter((box) => box.interactive || box.hasText).slice(0, 80)
  for (let i = 0; i < interactiveLeafs.length; i += 1) {
    const a = interactiveLeafs[i]
    for (let j = i + 1; j < interactiveLeafs.length; j += 1) {
      const b = interactiveLeafs[j]
      if (isContainedRect(a.rect, b.rect) || isContainedRect(b.rect, a.rect)) {
        continue
      }
      const area = intersectionArea(a.rect, b.rect)
      const minArea = Math.min(a.rect.width * a.rect.height, b.rect.width * b.rect.height)
      if (minArea > 0 && area / minArea >= 0.25) {
        defects.push({
          id: `overlap:${a.selector}:${b.selector}`,
          kind: 'overlap',
          severity: 'error',
          selector: a.selector,
          label: a.label,
          peerSelector: b.selector,
          summary: `${a.label} overlaps ${b.label}`,
          rect: a.rect
        })
      }
    }
  }

  return defects.slice(0, 60)
}

/** Build an async webview script that waits for fonts, settles animations, and detects defects. */
export function buildLayoutDefectDetectorScript(
  options: { settleAnimations?: boolean; waitForFonts?: boolean; maxElements?: number } = {}
): string {
  const settle = options.settleAnimations !== false
  const waitFonts = options.waitForFonts !== false
  const maxEl = Math.max(20, Math.min(400, Math.round(options.maxElements ?? 180)))
  return `(async function(){
var fontsReady=true,settled=0;
if(${waitFonts}&&document.fonts&&document.fonts.ready){try{await Promise.race([document.fonts.ready,new Promise(function(r){setTimeout(r,1200);})]);}catch(_){fontsReady=false;}}
if(${settle}&&typeof document.getAnimations==="function"){try{var anims=document.getAnimations();for(var a=0;a<anims.length;a++){var an=anims[a];if(an.playState==="running"){try{var t=an.effect&&an.effect.getComputedTiming?an.effect.getComputedTiming():null;if(t&&Number.isFinite(t.endTime)){an.finish();settled++;}}catch(_){}}}}catch(_){}}
var vw=window.innerWidth||document.documentElement.clientWidth||0,vh=window.innerHeight||document.documentElement.clientHeight||0;
var nodes=document.querySelectorAll("h1,h2,h3,h4,p,a,button,input,select,textarea,label,img,nav,header,main,section,article,aside,footer,div");
var boxes=[];
for(var i=0;i<nodes.length&&boxes.length<${maxEl};i++){
var el=nodes[i];if(!el||el.closest("[data-ceruden-studio-ui]"))continue;
var cs=window.getComputedStyle(el);if(cs.display==="none"||cs.visibility==="hidden"||parseFloat(cs.opacity||"1")===0)continue;
var r=el.getBoundingClientRect();if(r.width<2||r.height<2)continue;
var tag=(el.tagName||"div").toLowerCase();var cls=typeof el.className==="string"?el.className.trim().split(/\\s+/).filter(Boolean).slice(0,2).join("."):"";
var sel=el.id?tag+"#"+el.id:(cls?tag+"."+cls:tag);
boxes.push({selector:sel,label:sel,tagName:tag,rect:{x:Math.round(r.left),y:Math.round(r.top),width:Math.round(r.width),height:Math.round(r.height)},scrollWidth:el.scrollWidth||0,clientWidth:el.clientWidth||0,scrollHeight:el.scrollHeight||0,clientHeight:el.clientHeight||0,overflowX:cs.overflowX||"",overflowY:cs.overflowY||"",interactive:tag==="a"||tag==="button"||tag==="input"||tag==="select",hasText:el.children.length===0&&((el.textContent||"").trim().length>0)});
}
return {viewportWidth:vw,viewportHeight:vh,fontsReady:fontsReady,settledAnimations:settled,scannedElements:boxes.length,boxes:boxes};
})();`
}

/** Validate and convert raw webview script output into a structured LayoutDefectReport. */
export function parseLayoutDefectScriptResult(
  raw: unknown,
  preset: StudioViewportPreset,
  scannedAt = Date.now()
): LayoutDefectReport | null {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  const obj = raw as Record<string, unknown>
  const width = typeof obj.viewportWidth === 'number' ? obj.viewportWidth : 0
  const height = typeof obj.viewportHeight === 'number' ? obj.viewportHeight : 0
  if (width <= 0 || height <= 0) {
    return null
  }
  const boxes = Array.isArray(obj.boxes) ? (obj.boxes as RenderedBoxSample[]) : []
  return {
    viewportPreset: preset,
    width,
    height,
    defects: detectLayoutDefectsFromBoxes(boxes, { width, height }),
    telemetry: {
      fontsReady: Boolean(obj.fontsReady),
      settledAnimations: typeof obj.settledAnimations === 'number' ? obj.settledAnimations : 0,
      viewportWidth: width,
      viewportHeight: height,
      scannedElements: typeof obj.scannedElements === 'number' ? obj.scannedElements : boxes.length,
      scannedAt
    }
  }
}
