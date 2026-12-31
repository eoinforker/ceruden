export const FRAMES_PAGE_KEY = '__cerudenFrames'

/** Pauses each animation as it starts and remembers when it started. */
export function buildHoldAnimationsScript(includeCurrent: boolean): string {
  return `(() => {
    if (window.${FRAMES_PAGE_KEY} || window !== window.top) return;
    const held = new Map();
    const paused = [];
    const before = new Set();
    const stepped = (animation) =>
      animation.currentTime === null || typeof animation.currentTime === 'number';
    const list = () => document.getAnimations().filter(stepped);
    let on = true;
    const hold = (animation, startedAt) => {
      try {
        animation.pause();
        held.set(animation, startedAt);
      } catch {}
    };
    for (const animation of list()) {
      if (${includeCurrent}) {
        hold(animation, 0);
      } else {
        before.add(animation);
        if (animation.playState === 'running') {
          animation.pause();
          paused.push(animation);
        }
      }
    }
    const tick = () => {
      if (!on) return;
      const now = performance.now();
      for (const animation of list()) {
        if (held.has(animation) || before.has(animation)) continue;
        hold(animation, now - (animation.currentTime ?? 0));
      }
      requestAnimationFrame(tick);
    };
    window.${FRAMES_PAGE_KEY} = { held, paused, stop: () => { on = false; } };
    ${includeCurrent ? '' : 'tick();'}
  })()`
}

/** Lists what was held and works out how long the whole motion lasts. */
export function buildMeasureAnimationsScript(config: {
  selector?: string
  durationMs?: number
  steps: number
  maxAnimations: number
  maxDurationMs: number
}): string {
  return `(() => {
    const config = ${JSON.stringify(config)};
    const state = window.${FRAMES_PAGE_KEY};
    if (!state) return { missing: 'state' };
    state.stop();
    const scope = config.selector ? document.querySelector(config.selector) : null;
    if (config.selector && !scope) return { missing: 'selector' };
    const label = (element, pseudo) => {
      if (!element) return 'unknown';
      const id = element.id ? '#' + element.id : '';
      const classes = [...element.classList].slice(0, 2).map((name) => '.' + name).join('');
      return (element.tagName.toLowerCase() + id + classes + (pseudo || '')).slice(0, 120);
    };
    const entries = [...state.held].filter(([animation]) => {
      const target = animation.effect && animation.effect.target;
      return target && target.isConnected && (!scope || scope.contains(target));
    });
    const first = Math.min(...entries.map(([, startedAt]) => startedAt));
    state.steps = entries.map(([animation, startedAt]) => ({ animation, offset: startedAt - first }));
    const animations = state.steps.map(({ animation, offset }) => {
      const timing = animation.effect.getComputedTiming();
      const duration = typeof timing.duration === 'number' ? timing.duration : 0;
      const loops = !Number.isFinite(timing.iterations);
      const keyframes = animation.effect.getKeyframes();
      const skip = new Set(['offset', 'computedOffset', 'easing', 'composite']);
      return {
        target: label(animation.effect.target, animation.effect.pseudoElement),
        name: String(animation.animationName || animation.id || (animation.transitionProperty ? 'transition' : 'animation')).slice(0, 80),
        properties: [...new Set(keyframes.flatMap(Object.keys))].filter((key) => !skip.has(key)).slice(0, 12),
        startMs: Math.round(offset + timing.delay),
        durationMs: Math.round(duration),
        easing: String(timing.easing !== 'linear' || !keyframes[0] ? timing.easing : keyframes[0].easing).slice(0, 80),
        loops,
        endMs: offset + (loops ? timing.delay + duration : timing.endTime)
      };
    });
    const natural = Math.max(0, ...animations.map(({ endMs }) => endMs));
    const spanMs = Math.min(config.maxDurationMs, config.durationMs ?? natural);
    state.seek = (time) => {
      for (const { animation, offset } of state.steps) {
        try { animation.currentTime = time - offset; } catch {}
      }
    };
    const rows = new Map();
    for (const { endMs, ...row } of animations) {
      const key = JSON.stringify({ ...row, properties: null });
      const same = rows.get(key);
      if (same) same.properties = [...new Set([...same.properties, ...row.properties])].slice(0, 12);
      else rows.set(key, row);
    }
    let region = null;
    if (scope) {
      let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
      for (let step = 0; step < config.steps; step++) {
        state.seek((spanMs * step) / (config.steps - 1));
        const rect = scope.getBoundingClientRect();
        left = Math.min(left, rect.left); top = Math.min(top, rect.top);
        right = Math.max(right, rect.right); bottom = Math.max(bottom, rect.bottom);
      }
      region = { x: left, y: top, width: right - left, height: bottom - top };
    }
    return {
      animations: [...rows.values()].slice(0, config.maxAnimations),
      total: rows.size,
      spanMs,
      region
    };
  })()`
}

export function buildSeekAnimationsScript(timeMs: number): string {
  return `window.${FRAMES_PAGE_KEY} && window.${FRAMES_PAGE_KEY}.seek && window.${FRAMES_PAGE_KEY}.seek(${timeMs})`
}

/** Ends what can end and restarts what loops, so the page is left as if nothing had been held. */
export function buildReleaseAnimationsScript(): string {
  return `(() => {
    const state = window.${FRAMES_PAGE_KEY};
    if (!state) return;
    state.stop();
    for (const animation of state.held.keys()) {
      try { animation.finish(); } catch { try { animation.play(); } catch {} }
    }
    for (const animation of state.paused) { try { animation.play(); } catch {} }
    delete window.${FRAMES_PAGE_KEY};
  })()`
}

/** The middle of an element, scrolled into view, for a pointer to land on. */
export function buildElementCenterScript(selector: string): string {
  return `(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element) return null;
    element.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const rect = element.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  })()`
}

export function buildElementHoveredScript(selector: string): string {
  return `Boolean(document.querySelector(${JSON.stringify(selector)})?.matches(':hover'))`
}
