import type { Walkthrough, WalkthroughStep } from './walkthrough-files'

const STEP_SECONDS = 2.2

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function clock(seconds: number): string {
  const whole = Math.floor(seconds)
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

export function walkthroughSummary(steps: readonly WalkthroughStep[]): string {
  const count = (result: WalkthroughStep['result']) =>
    steps.filter((step) => step.result === result).length
  const [passed, failed] = [count('passed'), count('failed')]
  return [
    `${steps.length} ${steps.length === 1 ? 'step' : 'steps'}`,
    ...(passed > 0 ? [`${passed} passed`] : []),
    ...(failed > 0 ? [`${failed} failed`] : [])
  ].join(', ')
}

/** The pointer reaches each spot just before the picture that shows what the press did. */
function pointerKeyframes(steps: readonly WalkthroughStep[], name: string): string {
  const at = (step: number) => ((step / steps.length) * 100).toFixed(2)
  const spot = ({ x, y }: { x: number; y: number }) =>
    `left:${(x * 100).toFixed(2)}%;top:${(y * 100).toFixed(2)}%`
  let last = { x: 0.5, y: 0.6 }
  const frames = [`0%{${spot(last)};transform:scale(1)}`]
  steps.forEach((step, index) => {
    if (!step.point || index === 0) {
      return
    }
    frames.push(`${at(index - 0.45)}%{${spot(last)};transform:scale(1)}`)
    last = step.point
    frames.push(`${at(index - 0.12)}%{${spot(last)};transform:scale(1)}`)
    frames.push(`${at(index - 0.06)}%{${spot(last)};transform:scale(.8)}`)
    frames.push(`${at(index)}%{${spot(last)};transform:scale(1)}`)
  })
  frames.push(`100%{${spot(last)};transform:scale(1)}`)
  return `@keyframes ${name}{${frames.join('')}}`
}

/** Two copies of every animation: moving between them is how "Play again" restarts without a script. */
function playbackCss(steps: readonly WalkthroughStep[], run: 'a' | 'b'): string {
  const playing = `#play-${run}:checked~.walk`
  const total = steps.length * STEP_SECONDS
  const pointer = steps.some((step, index) => index > 0 && step.point)
  return `
@keyframes show-${run}{from{opacity:0}to{opacity:1}}
@keyframes fill-${run}{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@keyframes now-${run}{from,to{background:var(--accent,#f0f0f0);color:var(--accent-foreground,#171717)}}
${pointerKeyframes(steps, `move-${run}`)}
${playing} .shot{animation:show-${run} .18s linear calc(var(--i)*${STEP_SECONDS}s) both}
${playing} .shot:first-child{animation:none;opacity:1}
${playing} .bar i{animation:fill-${run} ${STEP_SECONDS}s linear calc(var(--i)*${STEP_SECONDS}s) both}
${playing} .chapters label{animation:now-${run} ${STEP_SECONDS}s linear calc(var(--i)*${STEP_SECONDS}s)}
${pointer ? `${playing} .pointer{opacity:1;animation:move-${run} ${total.toFixed(1)}s ease-in-out both}` : ''}
${playing} .play-${run === 'a' ? 'b' : 'a'}{display:inline-flex}`
}

function stepCss(step: WalkthroughStep, index: number): string {
  const chosen = `#step-${index}:checked~.walk`
  return `
${chosen} .shot:nth-child(${index + 1}){opacity:1}
${chosen} .chapters li:nth-child(${index + 1}) label{background:var(--accent,#f0f0f0);color:var(--accent-foreground,#171717)}
${chosen} .bar span:nth-child(-n+${index + 1}) i{transform:none}
${chosen} .play-a{display:inline-flex}
#step-${index}:focus-visible~.walk .chapters li:nth-child(${index + 1}) label{outline:2px solid var(--ring,#737373);outline-offset:-2px}
${step.point ? `${chosen} .pointer{opacity:1;left:${(step.point.x * 100).toFixed(2)}%;top:${(step.point.y * 100).toFixed(2)}%}` : ''}`
}

const RESULT_MARKS = {
  passed: '<span class="mark" role="img" aria-label="Passed">✓</span>',
  failed: '<span class="mark failed" role="img" aria-label="Failed">✕</span>'
}

const PAGE_CSS = `
.sr{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}
.walk{container-type:inline-size;font:13px/1.45 var(--font-sans,system-ui,sans-serif);color:var(--foreground,#171717)}
.top{display:flex;align-items:baseline;gap:12px;margin:0 0 10px}
.top h1{margin:0;font-size:14px;font-weight:600;flex:1;min-width:0;overflow-wrap:anywhere}
.top p{margin:0;color:var(--muted-foreground,#6b6b6b);white-space:nowrap}
.body{display:grid;grid-template-columns:minmax(0,1fr) 220px;gap:12px;align-items:start}
.stage{position:relative;overflow:hidden;border:1px solid var(--border,#e5e5e5);border-radius:var(--radius,8px);background:var(--muted,#f5f5f5)}
.shot{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;opacity:0}
.pointer{position:absolute;left:50%;top:60%;width:22px;height:22px;margin:-2px 0 0 -4px;opacity:0;transform-origin:4px 2px;pointer-events:none}
.foot{display:flex;align-items:center;gap:10px;margin-top:8px}
.play{display:none;align-items:center;height:28px;padding:0 12px;border-radius:calc(var(--radius,8px) - 2px);background:var(--primary,#171717);color:var(--primary-foreground,#fff);font-weight:500;cursor:pointer;white-space:nowrap}
.bar{display:flex;gap:3px;flex:1}
.bar span{flex:1;height:3px;border-radius:2px;overflow:hidden;background:var(--border,#e5e5e5)}
.bar i{display:block;height:100%;background:var(--foreground,#171717);transform:scaleX(0);transform-origin:left}
.chapters{list-style:none;margin:0;padding:0;display:grid;gap:2px}
.chapters label{display:grid;grid-template-columns:18px minmax(0,1fr) auto;gap:8px;padding:7px 8px;border-radius:calc(var(--radius,8px) - 2px);cursor:pointer}
.chapters label:hover{background:var(--accent,#f0f0f0);color:var(--accent-foreground,#171717)}
.chapters small{display:block;font-size:12px;color:var(--muted-foreground,#6b6b6b)}
.chapters time,.number{color:var(--muted-foreground,#6b6b6b);font-variant-numeric:tabular-nums}
.text{overflow-wrap:anywhere}
.mark{font-weight:600}.mark.failed{color:var(--destructive,#dc2626)}
#play-a:focus-visible~.walk .play,#play-b:focus-visible~.walk .play{outline:2px solid var(--ring,#737373);outline-offset:2px}
@container (max-width:560px){.body{grid-template-columns:minmax(0,1fr)}}
@media (prefers-reduced-motion:reduce){.pointer{display:none}}`

/** Plays without a script, because a chat runs none on a page that shows local pictures. */
export function walkthroughPage(
  { title, steps }: Walkthrough,
  imageSource: (image: string) => string
): string {
  const { width, height } = steps[0] ?? { width: 16, height: 9 }
  const choices = steps.map(
    (step, index) =>
      `<input class="sr" type="radio" name="moment" id="step-${index}" aria-label="${escapeHtml(`Step ${index + 1}: ${step.text}`)}"${index === 0 ? ' checked' : ''}>`
  )
  const shots = steps.map(
    (step, index) =>
      `<img class="shot" style="--i:${index}" src="${escapeHtml(imageSource(step.image))}" alt="${escapeHtml(step.text)}">`
  )
  const chapters = steps.map((step, index) => {
    const lead = step.result
      ? RESULT_MARKS[step.result]
      : `<span class="number">${index + 1}</span>`
    const note = step.note ? `<small>${escapeHtml(step.note)}</small>` : ''
    return `<li><label for="step-${index}" style="--i:${index}">${lead}<span class="text">${escapeHtml(step.text)}${note}</span><time>${clock(index * STEP_SECONDS)}</time></label></li>`
  })
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>${PAGE_CSS}${steps.map(stepCss).join('')}${playbackCss(steps, 'a')}${playbackCss(steps, 'b')}
</style>
</head>
<body>
<input class="sr" type="radio" name="moment" id="play-a" aria-label="Play">
<input class="sr" type="radio" name="moment" id="play-b" aria-label="Play again">
${choices.join('\n')}
<main class="walk">
<header class="top"><h1>${escapeHtml(title)}</h1><p>${walkthroughSummary(steps)}</p></header>
<div class="body">
<div>
<div class="stage" style="aspect-ratio:${width}/${height}">${shots.join('')}<svg class="pointer" viewBox="0 0 22 22" aria-hidden="true"><path d="M4 2l13.5 8.2-6 1.4-3.2 5.6z" fill="#171717" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg></div>
<div class="foot"><label class="play play-a" for="play-a">Play</label><label class="play play-b" for="play-b">Play again</label><div class="bar" aria-hidden="true">${steps.map((_, index) => `<span style="--i:${index}"><i></i></span>`).join('')}</div></div>
</div>
<ol class="chapters">${chapters.join('')}</ol>
</div>
</main>
</body>
</html>
`
}
