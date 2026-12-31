import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { HTML_RAW_TEXT_ELEMENTS } from './html-text-runs'

const targetSchema = lazyZodSchema(() =>
  z.object({
    text: z.string().min(1),
    index: z.number().int().nonnegative(),
    count: z.number().int().positive(),
    before: z.array(z.string()).max(40),
    after: z.array(z.string()).max(40)
  })
)

const messageSchema = lazyZodSchema(() =>
  z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('start'), id: z.string(), target: targetSchema }),
    z.object({
      kind: z.literal('save'),
      id: z.string(),
      target: targetSchema,
      newText: z.string().max(1_000_000),
      keepSpaces: z.boolean()
    }),
    z.object({ kind: z.literal('undo') }),
    z.object({ kind: z.literal('exit') })
  ])
)

export type HtmlTextEditGuestMessage = z.infer<typeof messageSchema>

/** The page can say anything here, so only well-formed messages count. */
export function parseHtmlTextEditGuestMessage(value: unknown): HtmlTextEditGuestMessage | null {
  const parsed = messageSchema.safeParse(value)
  return parsed.success ? parsed.data : null
}

const GUEST_KEY = '__cerudenHtmlTextEdit'

export const NEXT_HTML_TEXT_EDIT_MESSAGE_SCRIPT = `window.${GUEST_KEY}?.next()`
/** Ends the mode; answers with the messages not read yet, the edit that was still open last. */
export const STOP_HTML_TEXT_EDIT_SCRIPT = `window.${GUEST_KEY}?.stop() ?? []`

export function cancelHtmlTextEditScript(id: string): string {
  return `window.${GUEST_KEY}?.cancel(${JSON.stringify(id)})`
}

/** Puts the page's own text back to what it was before an edit; false when that text is gone. */
export function revertHtmlTextEditScript(id: string): string {
  return `window.${GUEST_KEY}?.revert(${JSON.stringify(id)}) === true`
}

/**
 * Runs in the previewed page. One text node at a time is swapped for an editable copy, so
 * the elements around it are untouched, and its lead and trail whitespace never enter the edit.
 */
export const START_HTML_TEXT_EDIT_SCRIPT = `(() => {
  'use strict';
  const KEY = '${GUEST_KEY}';
  window[KEY]?.stop();
  const RAW = new Set(${JSON.stringify([...HTML_RAW_TEXT_ELEMENTS, 'template'])});
  const HTML_NS = 'http://www.w3.org/1999/xhtml';
  const MAX_NEIGHBOURS = 40;
  const normalize = (text) => text.replace(/[\\t\\n\\f\\r ]+/g, ' ').replace(/^ | $/g, '');
  const edits = window[KEY]?.edits ?? new Map();
  const queue = [];
  let waiting = null;
  let active = null;
  let stopped = false;
  const send = (message) => {
    if (waiting) {
      const resolve = waiting;
      waiting = null;
      resolve(message);
    } else {
      queue.push(message);
    }
  };

  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;inset:0;margin:0;padding:0;border:0;width:auto;height:auto;background:transparent;overflow:visible;pointer-events:none;z-index:2147483647;';
  host.popover = 'manual';
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:0;top:0;box-sizing:border-box;border:1.5px solid rgba(255,255,255,0.95);border-radius:4px;box-shadow:0 0 0 1.5px rgba(20,20,20,0.75);display:none;';
  host.attachShadow({ mode: 'closed' }).append(box);
  document.documentElement.append(host);
  try { host.showPopover(); } catch {}
  const sheet = new CSSStyleSheet();
  sheet.replaceSync('*{cursor:default!important}ceruden-text{cursor:text!important}ceruden-text::selection{background:Highlight;color:HighlightText}');
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];

  const readRuns = () => {
    const runs = [];
    const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (RAW.has(node.parentElement?.localName)) continue;
      const text = normalize(node.data);
      if (text) runs.push({ node, text });
    }
    return runs;
  };
  const describe = (node) => {
    const runs = readRuns();
    const at = runs.findIndex((run) => run.node === node);
    if (at === -1) return null;
    const counts = new Map();
    for (const run of runs) counts.set(run.text, (counts.get(run.text) ?? 0) + 1);
    const text = runs[at].text;
    let index = 0;
    for (let i = 0; i < at; i++) if (runs[i].text === text) index++;
    const neighbours = (step) => {
      const found = [];
      for (let i = at + step; runs[i] && found.length < MAX_NEIGHBOURS; i += step) {
        found.push(runs[i].text);
        if (counts.get(runs[i].text) === 1) break;
      }
      return found;
    };
    const count = counts.get(text);
    return { text, index, count, before: count > 1 ? neighbours(-1) : [], after: count > 1 ? neighbours(1) : [] };
  };

  const range = document.createRange();
  // Whitespace at either end belongs to the gap, not to the words.
  const selectWords = (node) => {
    range.setStart(node, /^[\\t\\n\\f\\r ]*/.exec(node.data)[0].length);
    range.setEnd(node, node.data.replace(/[\\t\\n\\f\\r ]+$/, '').length);
  };
  const covers = (rect, x, y) => x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
  const textAt = (x, y) => {
    for (const el of document.elementsFromPoint(x, y)) {
      if (el.namespaceURI === HTML_NS && !RAW.has(el.localName)) {
        for (const node of el.childNodes) {
          if (node.nodeType !== 3 || !normalize(node.data)) continue;
          selectWords(node);
          for (const rect of range.getClientRects()) if (covers(rect, x, y)) return node;
        }
      }
      // Text behind a picture or a filled panel is not what the reader is pointing at.
      if (/^(img|video|canvas|svg|iframe|object|embed)$/i.test(el.localName)) return null;
      const fill = getComputedStyle(el).backgroundColor;
      if (fill !== 'transparent' && !/, 0\\)$/.test(fill)) return null;
    }
    return null;
  };

  let pointer = null;
  let frame = 0;
  const drawHover = () => {
    frame = 0;
    const node = !active && pointer ? textAt(pointer.x, pointer.y) : null;
    if (!node) {
      box.style.display = 'none';
      return;
    }
    selectWords(node);
    const rect = range.getBoundingClientRect();
    box.style.transform = 'translate(' + (rect.left - 4) + 'px,' + (rect.top - 2) + 'px)';
    box.style.width = rect.width + 8 + 'px';
    box.style.height = rect.height + 4 + 'px';
    box.style.display = 'block';
  };
  const schedule = () => { frame ||= requestAnimationFrame(drawHover); };

  const caretAt = (x, y) => {
    const selection = getSelection();
    const at = x === undefined ? null : document.caretRangeFromPoint(x, y);
    if (at && active.wrapper.contains(at.startContainer)) {
      selection.collapse(at.startContainer, at.startOffset);
    } else {
      selection.selectAllChildren(active.wrapper);
      selection.collapseToEnd();
    }
  };
  const start = (node, x, y) => {
    const target = describe(node);
    const parent = node.parentElement;
    if (!target || !parent) return;
    const parentStyle = getComputedStyle(parent);
    const space = parentStyle.whiteSpaceCollapse ?? '';
    const keepSpaces = /^(preserve|preserve-breaks|break-spaces)$/.test(space);
    const [, lead, core, trail] = /^([\\t\\n\\f\\r ]*)([^]*?)([\\t\\n\\f\\r ]*)$/.exec(node.data);
    const shown = keepSpaces ? core : normalize(core);
    const wrapper = document.createElement('ceruden-text');
    const style = { all: 'unset', 'user-select': 'text', 'pointer-events': 'auto', 'border-radius': '2px',
      outline: '2px solid rgba(20,20,20,0.8)', 'outline-offset': '3px', 'box-shadow': '0 0 0 3px rgba(255,255,255,0.9)',
      '-webkit-user-modify': 'read-write-plaintext-only' };
    for (const [name, value] of Object.entries(style)) wrapper.style.setProperty(name, value, 'important');
    if (!keepSpaces) {
      wrapper.style.setProperty('white-space', parentStyle.textWrapMode === 'nowrap' ? 'pre' : 'pre-wrap', 'important');
    }
    wrapper.setAttribute('contenteditable', 'plaintext-only');
    wrapper.setAttribute('spellcheck', 'false');
    wrapper.append(shown);
    node.replaceWith(...[lead, wrapper, trail].filter(Boolean));
    const id = Math.random().toString(36).slice(2) + Date.now().toString(36);
    active = { id, node, target, wrapper, lead, trail, shown, keepSpaces, before: node.data };
    schedule();
    wrapper.focus({ preventScroll: true });
    caretAt(x, y);
    send({ kind: 'start', id, target });
  };
  /** Puts the original text node back, holding the new text when the edit is kept. */
  const finish = (keep) => {
    if (!active) return null;
    const edit = active;
    active = null;
    let text = edit.wrapper.textContent;
    if (!edit.keepSpaces) text = text.replace(/[\\t\\n\\f\\r ]+/g, ' ');
    const changed = keep && text !== edit.shown;
    const { wrapper, node } = edit;
    if (wrapper.isConnected) {
      if (edit.lead) wrapper.previousSibling?.remove();
      if (edit.trail) wrapper.nextSibling?.remove();
      wrapper.replaceWith(node);
    }
    schedule();
    if (!changed) return null;
    node.data = edit.lead + text + edit.trail;
    edits.set(edit.id, { node, before: edit.before, after: node.data });
    return { kind: 'save', id: edit.id, target: edit.target, newText: text, keepSpaces: edit.keepSpaces };
  };
  const commit = () => {
    const saved = finish(true);
    if (saved) send(saved);
  };

  const listeners = [];
  const listen = (target, type, handler, options = true) => {
    target.addEventListener(type, handler, options);
    listeners.push(() => target.removeEventListener(type, handler, options));
  };
  const inside = (event) => active !== null && event.composedPath().includes(active.wrapper);
  listen(window, 'pointermove', (event) => { pointer = { x: event.clientX, y: event.clientY }; schedule(); });
  listen(window, 'pointerout', (event) => { if (!event.relatedTarget) { pointer = null; schedule(); } });
  listen(window, 'scroll', schedule, { capture: true, passive: true });
  listen(window, 'resize', schedule);
  listen(window, 'pointerdown', (event) => {
    if (!event.isTrusted) return;
    event.stopImmediatePropagation();
    if (inside(event)) return;
    commit();
    if (event.button !== 0) return;
    const node = textAt(event.clientX, event.clientY);
    if (node) start(node, event.clientX, event.clientY);
  });
  // The page must not follow a link or press a button whose words are being changed.
  for (const type of ['mousedown', 'mouseup', 'pointerup', 'click', 'dblclick', 'auxclick', 'touchstart', 'touchend', 'dragstart', 'submit']) {
    listen(window, type, (event) => {
      if (!event.isTrusted) return;
      event.stopImmediatePropagation();
      if (type !== 'mousedown' || !inside(event)) event.preventDefault();
    }, { capture: true, passive: false });
  }
  listen(window, 'keydown', (event) => {
    if (!event.isTrusted || event.isComposing) return;
    const undo = (event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'z';
    if (!active) {
      if (event.key === 'Escape' || undo) {
        event.preventDefault();
        event.stopImmediatePropagation();
        send({ kind: undo ? 'undo' : 'exit' });
      }
      return;
    }
    event.stopImmediatePropagation();
    if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault();
      commit();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      finish(false);
    } else if (event.key === ' ' && active.wrapper.closest('button,summary')) {
      // These elements take Space as a press.
      event.preventDefault();
      document.execCommand('insertText', false, ' ');
    }
  });
  for (const type of ['keyup', 'keypress', 'beforeinput', 'input', 'paste', 'copy', 'cut']) {
    listen(window, type, (event) => {
      if (!active || !event.isTrusted) return;
      event.stopImmediatePropagation();
      if (type === 'keyup') event.preventDefault();
    });
  }
  // Switching to another window keeps the edit open; moving on within this one saves it.
  listen(window, 'focusout', (event) => {
    if (inside(event) && document.hasFocus()) queueMicrotask(commit);
  });

  window[KEY] = {
    edits,
    next: () => queue.length ? Promise.resolve(queue.shift()) : stopped ? null : new Promise((resolve) => { waiting = resolve; }),
    cancel: (id) => { if (active?.id === id) finish(false); },
    revert: (id) => {
      const edit = edits.get(id);
      edits.delete(id);
      if (edit && active?.node === edit.node) finish(false);
      if (!edit?.node.isConnected || edit.node.data !== edit.after) return false;
      edit.node.data = edit.before;
      schedule();
      return true;
    },
    stop: () => {
      if (stopped) return [];
      const left = queue.splice(0);
      const last = finish(true);
      if (last) left.push(last);
      stopped = true;
      cancelAnimationFrame(frame);
      frame = -1;
      for (const remove of listeners) remove();
      host.remove();
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((other) => other !== sheet);
      waiting?.(null);
      waiting = null;
      return left;
    }
  };
  return true;
})()`
