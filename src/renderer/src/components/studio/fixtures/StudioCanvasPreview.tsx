import type React from 'react'
import { Lock, Send } from 'lucide-react'
import type { StudioPreviewPalette } from './studio-preview-palette'

export function StudioCanvasPreview({
  palette
}: {
  palette: StudioPreviewPalette
}): React.JSX.Element {
  const { isDarkSheet, border, fieldBg, cardBg, accentBg, accentFg, guideColor, pinColor, pinFg } =
    palette
  return (
    <>
      {/* Floating anchored comment popover #2 (OpenDesign comments/anchor.ts) */}
      <div
        className="absolute top-3.5 right-3.5 z-20 w-[206px] rounded-xl border p-2.5 text-2xs"
        style={{
          backgroundColor: isDarkSheet ? 'rgb(30 25 17 / 0.94)' : 'rgb(255 255 255 / 0.96)',
          borderColor: border,
          boxShadow: isDarkSheet
            ? '0 12px 28px -8px rgb(0 0 0 / 0.65)'
            : '0 10px 26px -8px rgb(0 0 0 / 0.14)',
          backdropFilter: 'blur(14px)'
        }}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <span
              className="flex size-4 items-center justify-center rounded-full text-[9px] font-bold"
              style={{ backgroundColor: pinColor, color: pinFg }}
            >
              2
            </span>
            <span className="font-semibold">Maya · Design</span>
          </div>
          <span className="text-3xs opacity-75">2m</span>
        </div>
        <p className="mt-1.5 mb-2 text-[10.5px] leading-snug opacity-85">
          Make the CTA a full pill with a lock icon and confirm contrast in Hazel.
        </p>
        <div className="flex items-center gap-1">
          <span
            className="flex-1 rounded-md border px-1.5 py-0.5 text-3xs opacity-75"
            style={{ borderColor: border, backgroundColor: fieldBg }}
          >
            Reply…
          </span>
          <span
            className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-3xs font-medium"
            style={{ backgroundColor: accentBg, color: accentFg }}
          >
            <Send className="size-2.5" />
            Fix
          </span>
        </div>
      </div>

      <div className="flex flex-1 flex-col items-center justify-center px-5 pt-16 pb-16">
        <div
          className="relative w-full max-w-[310px] rounded-2xl border p-5"
          style={{
            backgroundColor: cardBg,
            borderColor: border,
            boxShadow: isDarkSheet
              ? '0 14px 36px -14px rgb(0 0 0 / 0.6)'
              : '0 10px 28px -12px rgb(38 32 20 / 0.12)'
          }}
        >
          {/* Anchor pin #2 right on the card corner */}
          <span
            className="absolute -top-2.5 -right-2.5 flex size-5 items-center justify-center rounded-full rounded-bl-[4px] text-[10px] font-bold shadow-sm"
            style={{
              backgroundColor: pinColor,
              color: pinFg,
              boxShadow: '0 0 0 2px var(--background)'
            }}
          >
            2
          </span>

          <div className="flex items-center justify-between">
            <span className="text-3xs font-medium tracking-[0.08em] uppercase opacity-75">
              Acme Checkout
            </span>
            <span
              className="rounded-full border px-1.5 py-0.5 font-mono text-[9.5px] opacity-75"
              style={{ borderColor: border }}
            >
              EU · EUR
            </span>
          </div>
          <div className="mt-1 text-base font-semibold tracking-tight">Shipping address</div>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <div>
              <div className="mb-1 text-3xs opacity-75">City</div>
              <div
                className="rounded-lg border px-2.5 py-1.5 text-2xs"
                style={{ borderColor: border }}
              >
                Berlin
              </div>
            </div>
            <div>
              <div className="mb-1 text-3xs opacity-75">Postal</div>
              <div
                className="rounded-lg border px-2.5 py-1.5 text-2xs"
                style={{ borderColor: border }}
              >
                10115
              </div>
            </div>
          </div>

          <div
            className="mt-2.5 flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-3xs"
            style={{
              borderColor: border,
              backgroundColor: isDarkSheet ? 'rgb(255 255 255 / 0.03)' : 'rgb(38 32 20 / 0.025)'
            }}
          >
            <span className="opacity-70">Promo EU20 (post-VAT)</span>
            <span className="font-mono font-medium">−€24.00</span>
          </div>

          {/* Alt-hover distance measurement guide (20px) */}
          <div className="relative flex h-5 items-center justify-center">
            <div
              className="h-full border-l border-dashed"
              style={{ borderColor: guideColor, opacity: 0.75 }}
            />
            <span
              className="absolute ml-8 rounded px-1 font-mono text-[9px] font-semibold"
              style={{ backgroundColor: guideColor, color: isDarkSheet ? '#12100a' : '#ffffff' }}
            >
              20px
            </span>
          </div>

          {/* Selected element with resize handles + bounding label */}
          <div className="relative">
            <span
              className="absolute -top-4.5 left-0 inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] font-semibold"
              style={{ backgroundColor: accentBg, color: accentFg }}
            >
              <span>button</span>
              <span className="font-mono font-normal opacity-90">268×38</span>
            </span>
            <div
              className="relative rounded-full border-2 p-0.5"
              style={{ borderColor: guideColor }}
            >
              {/* 4 corner resize handles */}
              {['-top-1 -left-1', '-top-1 -right-1', '-bottom-1 -left-1', '-bottom-1 -right-1'].map(
                (pos) => (
                  <span
                    key={pos}
                    className={`absolute ${pos} size-2 rounded-[2px] border`}
                    style={{ backgroundColor: '#ffffff', borderColor: guideColor }}
                  />
                )
              )}
              <div
                className="flex h-8.5 items-center justify-center gap-1.5 rounded-full text-2xs font-medium"
                style={{ backgroundColor: accentBg, color: accentFg }}
              >
                <Lock className="size-3" />
                Continue to payment
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}
