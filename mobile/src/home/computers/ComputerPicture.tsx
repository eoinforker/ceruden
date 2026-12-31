import { useId } from 'react'
import Svg, {
  Circle,
  ClipPath,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  Rect,
  Stop
} from 'react-native-svg'
import { wallpaperIndex, type ComputerShape } from './computer-shape'

type Wallpaper = {
  sky: [string, string]
  sun: string
  far: string
  middle: string
  near: string
}

// A drawing's own paint, the same in every theme, as a photo's would be.
const WALLPAPERS: readonly Wallpaper[] = [
  {
    sky: ['#2b2f77', '#f08a5d'],
    sun: '#ffd9a0',
    far: '#7a4b8c',
    middle: '#4a3170',
    near: '#251a46'
  },
  {
    sky: ['#0f7c8f', '#c9f0d8'],
    sun: '#fff6cf',
    far: '#5fb8a4',
    middle: '#2c8a80',
    near: '#14575a'
  },
  {
    sky: ['#e8618c', '#ffd3a5'],
    sun: '#fff1d6',
    far: '#d1567f',
    middle: '#97386f',
    near: '#5a2257'
  },
  {
    sky: ['#0d1b3e', '#3e6fc4'],
    sun: '#dfe9ff',
    far: '#31549c',
    middle: '#1f3872',
    near: '#101f45'
  },
  {
    sky: ['#f2b134', '#fbe7a1'],
    sun: '#fffbe6',
    far: '#e08a2c',
    middle: '#b9602a',
    near: '#6f3524'
  },
  {
    sky: ['#5a3fa0', '#b9a5f0'],
    sun: '#f5efff',
    far: '#7f63c4',
    middle: '#553c96',
    near: '#2d1f5e'
  }
]

type Box = { x: number; y: number; w: number; h: number; r: number }

const METAL = {
  top: '#eef1f4',
  bottom: '#b9c0c7',
  edge: '#98a1aa',
  dark: '#2a3036',
  foot: '#8a939c'
}

/** A computer drawn as the kind it is, its screen on its own small landscape. */
export function ComputerPicture({
  shape,
  hostId,
  height,
  asleep = false
}: {
  shape: ComputerShape
  hostId: string
  height: number
  /** Not connected: its screen is dark. */
  asleep?: boolean
}) {
  // SVG ids are global on web, and colons break url(#…).
  const id = useId().replace(/[^a-zA-Z0-9]/g, '')
  const metal = `url(#${id}m)`
  const paper = WALLPAPERS[wallpaperIndex(hostId, WALLPAPERS.length)]
  const light = asleep ? '#7d8790' : '#67c6ff'
  const screen = (box: Box) => (
    <Screen id={id} box={box} paper={paper ?? WALLPAPERS[0]!} asleep={asleep} />
  )
  return (
    <Svg width={height * 1.6} height={height} viewBox="0 0 160 100">
      <Defs>
        <LinearGradient id={`${id}m`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={METAL.top} />
          <Stop offset="1" stopColor={METAL.bottom} />
        </LinearGradient>
      </Defs>
      <Ellipse cx="80" cy="93" rx={SHADOW[shape]} ry="3.5" fill="#000000" opacity="0.16" />
      {shape === 'laptop' ? (
        <>
          <Rect x="28" y="10" width="104" height="70" rx="6" fill={METAL.dark} />
          {screen({ x: 32, y: 14, w: 96, h: 61, r: 3 })}
          <Path d="M12 80H148V84C148 88 144 90 139 90H21C16 90 12 88 12 84Z" fill={metal} />
          <Path d="M66 80H94C94 82.5 92 84 89 84H71C68 84 66 82.5 66 80Z" fill={METAL.edge} />
        </>
      ) : shape === 'screen' ? (
        <>
          <Path d="M66 72H94L98 90H62Z" fill={METAL.foot} />
          <Rect x="54" y="88" width="52" height="5" rx="2.5" fill={metal} />
          <Rect x="20" y="6" width="120" height="72" rx="6" fill={metal} />
          {screen({ x: 24, y: 10, w: 112, h: 58, r: 3 })}
        </>
      ) : shape === 'mini' ? (
        <Block box={{ x: 36, y: 54, w: 88, h: 34, r: 9 }} metal={metal} light={light} />
      ) : shape === 'studio' ? (
        <Block box={{ x: 32, y: 34, w: 96, h: 54, r: 8 }} metal={metal} light={light} />
      ) : shape === 'tower' ? (
        <>
          <Rect x="106" y="12" width="36" height="79" rx="5" fill={metal} />
          <Rect x="111" y="18" width="26" height="44" rx="3" fill={METAL.dark} />
          <Circle cx="124" cy="32" r="8" fill="none" stroke={light} strokeWidth="2" />
          <Circle cx="124" cy="51" r="8" fill="none" stroke={light} strokeWidth="2" />
          <Circle cx="124" cy="74" r="3" fill={light} />
          <Path d="M48 68H66L69 88H45Z" fill={METAL.foot} />
          <Rect x="36" y="87" width="42" height="4" rx="2" fill={metal} />
          <Rect x="12" y="16" width="88" height="56" rx="5" fill={METAL.dark} />
          {screen({ x: 15, y: 19, w: 82, h: 49, r: 3 })}
        </>
      ) : (
        <>
          {[12, 39, 66].map((y, at) => (
            <G key={y}>
              <Rect x="34" y={y} width="92" height="24" rx="5" fill={metal} />
              <Rect x="40" y={y + 6} width="50" height="12" rx="2.5" fill={METAL.dark} />
              {[46, 54, 62, 70, 78].map((x) => (
                <Rect key={x} x={x} y={y + 9} width="3" height="6" rx="1" fill={METAL.foot} />
              ))}
              <Circle cx="102" cy={y + 12} r="2.6" fill={light} />
              <Circle cx="112" cy={y + 12} r="2.6" fill={at === 1 ? '#f09e65' : light} />
            </G>
          ))}
        </>
      )}
    </Svg>
  )
}

const SHADOW: Record<ComputerShape, number> = {
  laptop: 66,
  screen: 40,
  mini: 46,
  studio: 50,
  tower: 66,
  server: 48
}

function Block({ box, metal, light }: { box: Box; metal: string; light: string }) {
  const slots = box.y + box.h - 12
  return (
    <>
      <Rect
        x={box.x + 8}
        y={box.y + box.h - 2}
        width={box.w - 16}
        height="6"
        rx="3"
        fill={METAL.foot}
      />
      <Rect x={box.x} y={box.y} width={box.w} height={box.h} rx={box.r} fill={metal} />
      <Rect x={box.x} y={box.y} width={box.w} height="5" rx="2.5" fill="#ffffff" opacity="0.55" />
      <Rect x={box.x + 12} y={slots} width="4" height="7" rx="2" fill={METAL.dark} />
      <Rect x={box.x + 21} y={slots} width="4" height="7" rx="2" fill={METAL.dark} />
      <Rect x={box.x + 31} y={slots + 2} width="20" height="3" rx="1.5" fill={METAL.dark} />
      <Circle cx={box.x + box.w - 13} cy={slots + 3.5} r="2" fill={light} />
    </>
  )
}

function Screen({
  id,
  box,
  paper,
  asleep
}: {
  id: string
  box: Box
  paper: Wallpaper
  asleep: boolean
}) {
  const { x, y, w, h, r } = box
  const at = (across: number, down: number) => `${x + w * across} ${y + h * down}`
  const floor = `L${at(1, 1)}L${at(0, 1)}Z`
  if (asleep) {
    return (
      <>
        <Rect x={x} y={y} width={w} height={h} rx={r} fill="#161b20" />
        <Path d={`M${at(0.45, 0)}L${at(1, 0)}L${at(1, 0.75)}Z`} fill="#ffffff" opacity="0.05" />
      </>
    )
  }
  return (
    <>
      <Defs>
        <LinearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={paper.sky[0]} />
          <Stop offset="1" stopColor={paper.sky[1]} />
        </LinearGradient>
        <ClipPath id={`${id}c`}>
          <Rect x={x} y={y} width={w} height={h} rx={r} />
        </ClipPath>
      </Defs>
      <G clipPath={`url(#${id}c)`}>
        <Rect x={x} y={y} width={w} height={h} fill={`url(#${id}s)`} />
        <Circle cx={x + w * 0.68} cy={y + h * 0.42} r={h * 0.13} fill={paper.sun} />
        <Path
          d={`M${at(0, 0.62)}L${at(0.2, 0.4)}L${at(0.36, 0.58)}L${at(0.56, 0.36)}L${at(0.8, 0.6)}L${at(1, 0.46)}${floor}`}
          fill={paper.far}
        />
        <Path
          d={`M${at(0, 0.74)}C${at(0.25, 0.54)} ${at(0.4, 0.84)} ${at(0.62, 0.66)}S${at(0.9, 0.62)} ${at(1, 0.7)}${floor}`}
          fill={paper.middle}
        />
        <Path
          d={`M${at(0, 0.9)}C${at(0.3, 0.74)} ${at(0.55, 0.98)} ${at(1, 0.8)}${floor}`}
          fill={paper.near}
        />
      </G>
    </>
  )
}
