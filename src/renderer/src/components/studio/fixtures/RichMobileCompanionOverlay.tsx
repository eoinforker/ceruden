import type React from 'react'
import {
  ArrowUp,
  ChevronLeft,
  FileCode2,
  GitBranch,
  Lock,
  Mic,
  MoreHorizontal,
  Plus
} from 'lucide-react'
import { DressedBotMascotTile } from '../../bots/BotMascotBitmapTile'
import type { PreviewVariantId } from './studio-preview-palette'

/**
 * Refined iOS companion preview shaped by Craft, Claude iOS, and Linear Mobile:
 * unbroken alabaster/obsidian canvas, floating translucent header pills,
 * borderless editorial transcript, tactile unboxed artboard preview, and silky composer.
 */
export function RichMobileCompanionOverlay({
  variant
}: {
  variant: PreviewVariantId
}): React.JSX.Element {
  const isLight = variant === 'daylight'
  const isNorth = variant === 'north'

  const canvas = isLight ? '#fbfaf7' : isNorth ? '#0b1418' : '#13110d'
  const surface = isLight ? '#ffffff' : isNorth ? '#122127' : '#1c1812'
  const pillBg = isLight
    ? 'rgb(255 255 255 / 0.88)'
    : isNorth
      ? 'rgb(22 40 48 / 0.85)'
      : 'rgb(34 29 22 / 0.88)'
  const softPill = isLight
    ? 'rgb(28 24 18 / 0.055)'
    : isNorth
      ? 'rgb(153 218 238 / 0.1)'
      : 'rgb(255 243 214 / 0.075)'
  const fg = isLight ? '#161410' : isNorth ? '#e8f3f8' : '#f5f0e5'
  const muted = isLight ? '#6b6457' : isNorth ? '#8eaab6' : '#a89d88'
  const hairline = isLight
    ? 'rgb(28 24 18 / 0.075)'
    : isNorth
      ? 'rgb(153 218 238 / 0.13)'
      : 'rgb(255 243 214 / 0.095)'
  const dot = isLight ? '#0a6496' : isNorth ? '#99daee' : '#67c6ff'
  const accentBg = isNorth ? '#15404d' : '#0a6496'
  const accentFg = isLight ? '#f6f9fc' : isNorth ? '#d4f3fc' : '#67c6ff'
  const sendBg = isLight ? '#161410' : isNorth ? '#e0f1fb' : '#f5f0e5'
  const sendFg = isLight ? '#fbfaf7' : isNorth ? '#091216' : '#13110d'
  const artboardStage = isLight ? '#f3f0e8' : isNorth ? '#0f1c22' : '#18140f'

  const frameStyle: React.CSSProperties & Record<`--${string}`, string> = {
    '--ceruden-mark-cutout': surface,
    background: isLight
      ? 'linear-gradient(160deg, #3c362e 0%, #1c1914 55%, #2b2620 100%)'
      : 'linear-gradient(160deg, #353027 0%, #14110c 55%, #242019 100%)',
    boxShadow: isLight
      ? '0 0 0 0.5px rgb(255 255 255 / 0.28) inset, 0 32px 72px -18px rgb(22 18 12 / 0.42), 0 12px 26px -8px rgb(22 18 12 / 0.24)'
      : '0 0 0 0.5px rgb(255 243 214 / 0.22) inset, 0 34px 74px -16px rgb(0 0 0 / 0.78), 0 12px 28px -8px rgb(0 0 0 / 0.52)'
  }

  return (
    <div
      className="pointer-events-none absolute right-5 bottom-3 z-40 flex w-[258px] flex-col overflow-hidden rounded-[40px] p-[5px]"
      style={frameStyle}
    >
      <div
        className="flex h-[504px] flex-col overflow-hidden rounded-[35px]"
        style={{ backgroundColor: canvas, color: fg }}
      >
        {/* Status bar + floating translucent iOS 26 header controls (zero slab border) */}
        <div className="flex flex-col gap-2.5 px-4 pt-2.5 pb-1.5">
          <div className="flex items-center justify-between px-1 text-[10px] font-semibold tracking-tight">
            <span>9:41</span>
            <div className="h-[15px] w-[62px] rounded-full bg-black" />
            <span className="opacity-70">5G</span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span
              className="flex size-7 shrink-0 items-center justify-center rounded-full"
              style={{
                backgroundColor: pillBg,
                border: `0.5px solid ${hairline}`,
                boxShadow: isLight ? '0 3px 10px -2px rgb(22 18 12 / 0.08)' : 'none'
              }}
            >
              <ChevronLeft className="size-3.5" strokeWidth={2.2} />
            </span>

            <div className="flex min-w-0 flex-1 flex-col items-center">
              <span className="truncate text-[11.5px] font-semibold tracking-[-0.015em] leading-tight">
                Checkout Flow
              </span>
              <span
                className="mt-0.5 flex items-center gap-1 text-[9px] font-medium"
                style={{ color: muted }}
              >
                <span className="size-1.5 rounded-full" style={{ backgroundColor: dot }} />
                Ceruden · MacBook
              </span>
            </div>

            <div
              className="flex shrink-0 items-center gap-1 rounded-full px-1.5 py-1"
              style={{
                backgroundColor: pillBg,
                border: `0.5px solid ${hairline}`,
                boxShadow: isLight ? '0 3px 10px -2px rgb(22 18 12 / 0.08)' : 'none'
              }}
            >
              <GitBranch className="size-3" strokeWidth={2} />
              <span className="mx-0.5 h-2.5 w-[0.5px]" style={{ backgroundColor: hairline }} />
              <MoreHorizontal className="size-3" strokeWidth={2} />
            </div>
          </div>
        </div>

        {/* Calm editorial thread — zero box soup */}
        <div className="flex flex-1 flex-col gap-3 px-4 pt-2 pb-2">
          <p className="text-[11px] leading-[1.52] tracking-[-0.005em]" style={{ color: fg }}>
            Rounded the checkout button to a full pill, added the lock icon, and verified all 11 VAT
            checks.
          </p>

          {/* Whisper-quiet inline edited-file row */}
          <div
            className="flex items-center justify-between py-1.5 text-[9.5px]"
            style={{
              borderTop: `0.5px solid ${hairline}`,
              borderBottom: `0.5px solid ${hairline}`
            }}
          >
            <span className="flex items-center gap-1.5 font-mono" style={{ color: muted }}>
              <FileCode2 className="size-3" strokeWidth={1.8} />
              CheckoutCard.tsx
            </span>
            <span className="font-mono font-medium" style={{ color: dot }}>
              +14 −6
            </span>
          </div>

          {/* Craft-inspired serene tactile artboard preview */}
          <div className="flex flex-col gap-1.5">
            <div
              className="overflow-hidden rounded-[20px] p-3"
              style={{
                backgroundColor: artboardStage,
                border: `0.5px solid ${hairline}`
              }}
            >
              <div
                className="rounded-[14px] p-3"
                style={{
                  backgroundColor: surface,
                  border: `0.5px solid ${hairline}`,
                  boxShadow: isLight ? '0 8px 22px -10px rgb(22 18 12 / 0.14)' : 'none'
                }}
              >
                <div
                  className="text-[7.5px] font-semibold tracking-[0.08em] uppercase"
                  style={{ color: muted }}
                >
                  Shipping address
                </div>
                <div className="mt-2 grid grid-cols-2 gap-1.5">
                  <div
                    className="flex h-5 items-center rounded-md px-2 text-[8.5px]"
                    style={{ backgroundColor: artboardStage, color: fg }}
                  >
                    Berlin
                  </div>
                  <div
                    className="flex h-5 items-center rounded-md px-2 text-[8.5px]"
                    style={{ backgroundColor: artboardStage, color: fg }}
                  >
                    10115
                  </div>
                </div>
                <div
                  className="mt-2.5 flex h-6 items-center justify-center gap-1 rounded-full text-[8.5px] font-medium"
                  style={{ backgroundColor: accentBg, color: accentFg }}
                >
                  <Lock className="size-2.5" strokeWidth={2.2} />
                  Continue to payment
                </div>
              </div>
            </div>
            <div
              className="flex items-center justify-between px-1 text-[9px]"
              style={{ color: muted }}
            >
              <span>Phone preview · Readability AAA</span>
              <span>0 issues</span>
            </div>
          </div>

          {/* Unboxed Design Critic attribution + clean single primary action */}
          <div className="mt-auto flex items-center justify-between gap-2 pt-1">
            <div className="flex min-w-0 items-center gap-1.5">
              <DressedBotMascotTile
                id="A1"
                color="#dcebf5"
                outfit="artist"
                className="size-5 shrink-0 rounded-full"
              />
              <span className="truncate text-[9.5px]" style={{ color: muted }}>
                Design Critic · 1m
              </span>
            </div>
            <span
              className="shrink-0 rounded-full px-2.5 py-1 text-[9px] font-semibold"
              style={{ backgroundColor: accentBg, color: accentFg }}
            >
              Publish
            </span>
          </div>
        </div>

        {/* Claude iOS-inspired floating bottom composer */}
        <div className="px-3 pb-2.5 pt-1">
          <div
            className="rounded-[22px] px-3 pt-2.5 pb-2"
            style={{
              backgroundColor: surface,
              border: `0.5px solid ${hairline}`,
              boxShadow: isLight
                ? '0 10px 26px -10px rgb(22 18 12 / 0.14), 0 2px 6px -2px rgb(22 18 12 / 0.05)'
                : '0 8px 24px -10px rgb(0 0 0 / 0.5)'
            }}
          >
            <div className="mb-2.5 text-[10.5px]" style={{ color: muted }}>
              Reply to Ceruden…
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span
                  className="flex size-5.5 items-center justify-center rounded-full"
                  style={{ backgroundColor: softPill, color: fg }}
                >
                  <Plus className="size-3" strokeWidth={2.2} />
                </span>
                <span
                  className="rounded-full px-2 py-0.5 text-[9px] font-medium"
                  style={{ backgroundColor: softPill, color: fg }}
                >
                  Opus 5.5
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span
                  className="flex size-5.5 items-center justify-center rounded-full"
                  style={{ color: muted }}
                >
                  <Mic className="size-3" strokeWidth={2} />
                </span>
                <span
                  className="flex size-6 items-center justify-center rounded-full"
                  style={{ backgroundColor: sendBg, color: sendFg }}
                >
                  <ArrowUp className="size-3" strokeWidth={2.4} />
                </span>
              </div>
            </div>
          </div>
          <div
            className="mx-auto mt-2 h-[3.5px] w-20 rounded-full opacity-30"
            style={{ backgroundColor: fg }}
          />
        </div>
      </div>
    </div>
  )
}
