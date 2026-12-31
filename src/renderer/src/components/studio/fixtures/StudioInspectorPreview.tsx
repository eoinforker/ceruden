import type React from 'react'
import { AlignCenterHorizontal, AlignLeft, Check, Pin, Redo2, Sparkles, Undo2 } from 'lucide-react'
import type { StudioPreviewPalette } from './studio-preview-palette'

export function StudioInspectorPreview({
  palette
}: {
  palette: StudioPreviewPalette
}): React.JSX.Element {
  const { isDarkSheet, border, panelBg, fieldBg, accentBg, guideColor } = palette
  // Docked OpenDesign ManualEditPanel direct-manipulation inspector
  return (
    <div
      className="flex w-[202px] shrink-0 flex-col border-l text-3xs"
      style={{ backgroundColor: panelBg, borderColor: border }}
    >
      <div
        className="flex h-8 shrink-0 items-center justify-between border-b px-2.5"
        style={{ borderColor: border }}
      >
        <span className="truncate font-mono text-3xs font-semibold text-foreground">
          button.cta
        </span>
        <div className="flex items-center gap-1.5 text-muted-foreground">
          <Undo2 className="size-3" />
          <Redo2 className="size-3 opacity-45" />
          <Pin className="size-3 text-foreground" />
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-2.5 overflow-hidden p-2.5">
        {/* Text */}
        <div>
          <div className="mb-1 font-medium text-muted-foreground">Text</div>
          <div
            className="truncate rounded-md border px-2 py-1 text-2xs text-foreground"
            style={{ backgroundColor: fieldBg, borderColor: border }}
          >
            Continue to payment
          </div>
        </div>

        {/* Layout */}
        <div>
          <div className="mb-1 flex items-center justify-between font-medium text-muted-foreground">
            <span>Layout</span>
            <span className="font-mono text-[9.5px]">flex · row</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <div
              className="flex items-center justify-between rounded-md border px-2 py-1"
              style={{ backgroundColor: fieldBg, borderColor: border }}
            >
              <span className="text-muted-foreground">W</span>
              <span className="font-mono font-medium">268</span>
            </div>
            <div
              className="flex items-center justify-between rounded-md border px-2 py-1"
              style={{ backgroundColor: fieldBg, borderColor: border }}
            >
              <span className="text-muted-foreground">H</span>
              <span className="font-mono font-medium">38</span>
            </div>
            <div
              className="flex items-center justify-between rounded-md border px-2 py-1"
              style={{ backgroundColor: fieldBg, borderColor: border }}
            >
              <span className="text-muted-foreground">Gap</span>
              <span className="font-mono font-medium">6px</span>
            </div>
            <div
              className="flex items-center justify-center gap-2 rounded-md border px-2 py-1"
              style={{ backgroundColor: fieldBg, borderColor: border }}
            >
              <AlignLeft className="size-3 opacity-45" />
              <AlignCenterHorizontal className="size-3 text-foreground" />
            </div>
          </div>
        </div>

        {/* Spacing */}
        <div>
          <div className="mb-1 font-medium text-muted-foreground">Spacing</div>
          <div className="grid grid-cols-2 gap-1.5">
            <div
              className="flex items-center justify-between rounded-md border px-2 py-1"
              style={{ backgroundColor: fieldBg, borderColor: border }}
            >
              <span className="text-muted-foreground">Pad</span>
              <span className="font-mono font-medium">10 / 16</span>
            </div>
            <div
              className="flex items-center justify-between rounded-md border px-2 py-1"
              style={{ backgroundColor: fieldBg, borderColor: border }}
            >
              <span className="text-muted-foreground">Top</span>
              <span className="font-mono font-medium">20px</span>
            </div>
          </div>
        </div>

        {/* Fill & Design Token */}
        <div>
          <div className="mb-1 flex items-center justify-between font-medium text-muted-foreground">
            <span>Fill · Token</span>
            <span className="font-mono text-[9.5px]" style={{ color: guideColor }}>
              AAA
            </span>
          </div>
          <div
            className="flex items-center justify-between rounded-md border px-2 py-1"
            style={{ backgroundColor: fieldBg, borderColor: border }}
          >
            <div className="flex min-w-0 items-center gap-1.5">
              <span
                className="size-3 shrink-0 rounded-[3px] border border-white/25"
                style={{ backgroundColor: accentBg }}
              />
              <span className="truncate font-mono text-[9.5px] font-medium">--primary</span>
            </div>
            <span className="font-mono text-[9.5px] text-muted-foreground">100%</span>
          </div>
          <div className="mt-1.5 grid grid-cols-2 gap-1.5">
            <div
              className="flex items-center justify-between rounded-md border px-2 py-1"
              style={{ backgroundColor: fieldBg, borderColor: border }}
            >
              <span className="text-muted-foreground">Rad</span>
              <span className="font-mono font-medium">999px</span>
            </div>
            <div
              className="flex items-center justify-between rounded-md border px-2 py-1"
              style={{ backgroundColor: fieldBg, borderColor: border }}
            >
              <span className="text-muted-foreground">Op</span>
              <span className="font-mono font-medium">100%</span>
            </div>
          </div>
        </div>

        {/* Typography */}
        <div>
          <div className="mb-1 font-medium text-muted-foreground">Typography</div>
          <div
            className="flex items-center justify-between rounded-md border px-2 py-1"
            style={{ backgroundColor: fieldBg, borderColor: border }}
          >
            <span className="font-medium">Geist</span>
            <span className="font-mono text-muted-foreground">13 / 500</span>
          </div>
        </div>
      </div>

      <div
        className="flex shrink-0 flex-col gap-1.5 border-t p-2.5"
        style={{ borderColor: border }}
      >
        <div
          className="flex h-7 items-center justify-center gap-1.5 rounded-lg text-2xs font-medium"
          style={{
            backgroundColor: isDarkSheet ? '#f4f0e6' : '#0a6496',
            color: isDarkSheet ? '#0b0f13' : '#f6f9fc'
          }}
        >
          <Check className="size-3" />
          Apply to code (2)
        </div>
        <div
          className="flex h-6.5 items-center justify-center gap-1 rounded-lg border text-3xs font-medium text-foreground/85"
          style={{ borderColor: border, backgroundColor: fieldBg }}
        >
          <Sparkles className="size-3 opacity-75" />
          Refine with agent
        </div>
      </div>
    </div>
  )
}
