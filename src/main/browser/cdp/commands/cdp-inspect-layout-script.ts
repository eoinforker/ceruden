export type InspectLayoutScriptConfig = {
  selectors: string[]
  maxNodes: number
  maxProblems: number
  maxScan: number
  maxTokens: number
  maxCssVars: number
  maxText: number
  maxOverlap: number
}

export function buildInspectLayoutScript(config: InspectLayoutScriptConfig): string {
  const payload = JSON.stringify(config).replace(/[\u2028\u2029]/g, (ch) =>
    ch === '\u2028' ? '\\u2028' : '\\u2029'
  )

  return `((cfg) => {
    const doc = document;
    const win = window;
    const root = doc.documentElement;
    const body = doc.body;
    const SKIP = new Set(['SCRIPT','STYLE','NOSCRIPT','TEMPLATE','LINK','META','HEAD','BR','WBR']);
    const OUTLINE = new Set(['MAIN','HEADER','NAV','FOOTER','ASIDE','SECTION','ARTICLE','FORM','H1','H2','H3','H4','H5','H6','P','A','BUTTON','INPUT','SELECT','TEXTAREA','IMG','VIDEO','CANVAS','TABLE','DIALOG']);
    const FORM_CTRL = new Set(['INPUT','TEXTAREA','SELECT']);
    const EPS = 2;
    const esc = (s) => (typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(s) : s.replace(/[^a-zA-Z0-9_-]/g, '\\\\$&'));
    const roundRect = (r) => ({ x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) });
    const addToken = (set, val) => { if (set.size < cfg.maxTokens && val) set.add(val); };
    const compactText = (el) => {
      const raw = (el.textContent || '').replace(/\\s+/g, ' ').trim();
      if (!raw) return undefined;
      return raw.length > cfg.maxText ? raw.slice(0, cfg.maxText - 1) + '…' : raw;
    };
    const hasDirectText = (el) => {
      for (const n of el.childNodes) {
        if (n.nodeType === 3 && n.nodeValue && n.nodeValue.trim().length > 0) return true;
      }
      return false;
    };
    const segOf = (el) => {
      const tag = el.tagName.toLowerCase();
      if (el.id) return tag + '#' + esc(el.id);
      let s = tag;
      if (typeof el.className === 'string' && el.className.trim()) {
        const cls = el.className.trim().split(/\\s+/).filter((c) => c.length <= 32).slice(0, 2);
        if (cls.length) s += '.' + cls.map(esc).join('.');
      }
      const p = el.parentElement;
      if (p) {
        let same = 0, idx = 0;
        for (const c of p.children) { if (c.tagName === el.tagName) { same++; if (c === el) idx = same; } }
        if (same > 1) s += ':nth-of-type(' + idx + ')';
      }
      return s;
    };
    const selOf = (el) => {
      const parts = [];
      let cur = el;
      while (cur && cur.nodeType === 1 && parts.length < 3) {
        parts.unshift(segOf(cur));
        if (cur.id || cur === body || cur === root) break;
        cur = cur.parentElement;
      }
      return parts.join(' > ');
    };
    const styleCache = new WeakMap();
    const csOf = (el) => {
      let s = styleCache.get(el);
      if (!s) { s = win.getComputedStyle(el); styleCache.set(el, s); }
      return s;
    };
    const isVisible = (el) => {
      const s = csOf(el);
      if (s.display === 'none' || s.visibility === 'hidden' || s.visibility === 'collapse') return false;
      if (parseFloat(s.opacity) === 0) return false;
      const r = el.getBoundingClientRect();
      return r.width >= 0.5 && r.height >= 0.5;
    };
    const hasScrollableXAncestor = (el) => {
      let cur = el.parentElement;
      while (cur && cur !== root) {
        const ox = csOf(cur).overflowX;
        if ((ox === 'auto' || ox === 'scroll') && cur.scrollWidth > cur.clientWidth + EPS) return true;
        cur = cur.parentElement;
      }
      return false;
    };
    const fonts = new Set(), sizes = new Set(), colors = new Set(), bgs = new Set(), radii = new Set(), shadows = new Set();
    const scanned = [];
    const start = body || root;
    let sampledElements = 0;
    const nextOutside = (w) => {
      let sib = w.nextSibling();
      while (!sib) {
        const parent = w.parentNode();
        if (!parent || parent === start) return null;
        sib = w.nextSibling();
      }
      return sib;
    };
    if (start) {
      const walker = doc.createTreeWalker(start, 1);
      let node = walker.nextNode();
      while (node && sampledElements < cfg.maxScan) {
        const tag = String(node.tagName || '').toUpperCase();
        if (SKIP.has(tag)) { node = nextOutside(walker); continue; }
        sampledElements++;
        if (isVisible(node)) {
          const s = csOf(node);
          const r = node.getBoundingClientRect();
          addToken(fonts, s.fontFamily);
          addToken(sizes, s.fontSize);
          if (hasDirectText(node)) addToken(colors, s.color);
          if (s.backgroundColor && s.backgroundColor !== 'transparent' && s.backgroundColor !== 'rgba(0, 0, 0, 0)') addToken(bgs, s.backgroundColor);
          if (s.borderRadius && s.borderRadius !== '0px') addToken(radii, s.borderRadius);
          if (s.boxShadow && s.boxShadow !== 'none') addToken(shadows, s.boxShadow);
          scanned.push({ el: node, s, r, tag });
        }
        node = tag === 'SVG' ? nextOutside(walker) : walker.nextNode();
      }
    }
    const cssVariables = {};
    if (root) {
      try {
        const rs = csOf(root);
        let count = 0;
        const collectVars = (decl) => {
          for (let i = 0; i < decl.length && count < cfg.maxCssVars; i++) {
            const prop = decl[i];
            if (prop && prop.startsWith('--') && !(prop in cssVariables)) {
              cssVariables[prop] = (rs.getPropertyValue(prop) || decl.getPropertyValue(prop) || '').trim();
              count++;
            }
          }
        };
        collectVars(rs);
        if (root.style) collectVars(root.style);
      } catch {}
    }
    const toNode = (el) => {
      const s = csOf(el), r = el.getBoundingClientRect();
      const role = el.getAttribute('role') || undefined;
      const text = hasDirectText(el) || el.children.length === 0 ? compactText(el) : undefined;
      return {
        tag: el.tagName.toLowerCase(),
        ...(role ? { role } : {}),
        selector: selOf(el),
        ...(text ? { text } : {}),
        rect: roundRect(r),
        styles: {
          color: s.color || '',
          backgroundColor: s.backgroundColor || '',
          fontFamily: s.fontFamily || '',
          fontSize: s.fontSize || '',
          fontWeight: s.fontWeight || '',
          display: s.display || '',
          position: s.position || '',
          overflow: s.overflow || ((s.overflowX || '') + ' ' + (s.overflowY || '')).trim()
        }
      };
    };
    const unmatched = [], unmatchedDetails = [], nodes = [], matchedEls = [];
    let truncatedNodes = false;
    if (cfg.selectors.length > 0) {
      const picked = new Set();
      for (const sel of cfg.selectors) {
        let found;
        try { found = Array.from(doc.querySelectorAll(sel)); } catch {
          unmatched.push(sel); unmatchedDetails.push({ selector: sel, reason: 'invalid_selector' }); continue;
        }
        const vis = found.filter((el) => isVisible(el));
        if (vis.length === 0) { unmatched.push(sel); unmatchedDetails.push({ selector: sel, reason: 'no_match' }); continue; }
        for (const el of vis) {
          if (picked.has(el)) continue;
          picked.add(el);
          matchedEls.push(el);
          if (nodes.length < cfg.maxNodes) nodes.push(toNode(el));
          else truncatedNodes = true;
        }
      }
    } else {
      for (const item of scanned) {
        const keep = OUTLINE.has(item.tag) || item.el.hasAttribute('role') || hasDirectText(item.el);
        if (!keep) continue;
        if (nodes.length < cfg.maxNodes) nodes.push(toNode(item.el));
        else { truncatedNodes = true; break; }
      }
    }
    const vw = win.innerWidth || 0, vh = win.innerHeight || 0;
    const sx = win.scrollX || 0, sy = win.scrollY || 0;
    const problems = [];
    let truncatedProblems = false;
    const pushProblem = (p) => {
      if (problems.length >= cfg.maxProblems) { truncatedProblems = true; return false; }
      problems.push(p);
      return true;
    };
    const scope = cfg.selectors.length > 0
      ? matchedEls.map((el) => ({ el, s: csOf(el), r: el.getBoundingClientRect(), tag: String(el.tagName || '').toUpperCase() }))
      : scanned;
    for (const item of scope) {
      const { el, s, r, tag } = item;
      const docLeft = r.left + sx;
      const docRight = r.right + sx;
      if ((docLeft < -EPS || docRight > vw + EPS) && !hasScrollableXAncestor(el)) {
        const side = docLeft < -EPS ? 'left (' + Math.round(docLeft) + 'px)' : 'right (' + Math.round(docRight) + 'px > ' + Math.round(vw) + 'px)';
        if (!pushProblem({ kind: 'off-frame', selector: selOf(el), detail: 'Extends past viewport ' + side, rect: roundRect(r), candidate: true })) break;
      }
      if (!FORM_CTRL.has(tag)) {
        const ox = s.overflowX, oy = s.overflowY;
        const ellipsis = s.textOverflow === 'ellipsis' && (s.whiteSpace === 'nowrap' || (s.webkitLineClamp && s.webkitLineClamp !== 'none'));
        const clipX = (ox === 'hidden' || ox === 'clip') && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + EPS && !ellipsis;
        const clipY = (oy === 'hidden' || oy === 'clip') && el.clientHeight > 0 && el.scrollHeight > el.clientHeight + EPS;
        if (clipX || clipY) {
          const detail = 'Content ' + el.scrollWidth + 'x' + el.scrollHeight + ' clipped to ' + el.clientWidth + 'x' + el.clientHeight;
          if (!pushProblem({ kind: 'clipped', selector: selOf(el), detail, rect: roundRect(r), candidate: true })) break;
        }
      }
    }
    const isLeafLike = (item) =>
      item.el.getAttribute('aria-hidden') !== 'true' &&
      item.s.pointerEvents !== 'none' &&
      (item.el.children.length === 0 || hasDirectText(item.el) || FORM_CTRL.has(item.tag) || item.tag === 'BUTTON' || item.tag === 'A' || item.tag === 'IMG');
    const overlapPool = scope.filter(isLeafLike).slice(0, cfg.maxOverlap);
    outer: for (let i = 0; i < overlapPool.length; i++) {
      const a = overlapPool[i];
      const aArea = a.r.width * a.r.height;
      for (let j = i + 1; j < overlapPool.length; j++) {
        const b = overlapPool[j];
        if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
        const iw = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
        const ih = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        if (iw <= 4 || ih <= 4) continue;
        const ratio = (iw * ih) / Math.min(aArea, b.r.width * b.r.height);
        if (ratio < 0.15) continue;
        const other = selOf(b.el);
        const detail = 'Overlaps ' + other + ' by ' + Math.round(iw) + 'x' + Math.round(ih) + 'px (' + Math.round(ratio * 100) + '%)';
        if (!pushProblem({ kind: 'overlap', selector: selOf(a.el), otherSelector: other, detail, rect: roundRect(a.r), candidate: true })) break outer;
      }
    }
    return {
      summary: {
        viewport: { width: Math.round(vw), height: Math.round(vh), scrollX: Math.round(sx), scrollY: Math.round(sy) },
        scrollSize: {
          width: Math.round(Math.max(root ? root.scrollWidth : 0, body ? body.scrollWidth : 0)),
          height: Math.round(Math.max(root ? root.scrollHeight : 0, body ? body.scrollHeight : 0))
        },
        fontFamilies: [...fonts],
        fontSizes: [...sizes],
        textColors: [...colors],
        backgroundColors: [...bgs],
        borderRadii: [...radii],
        boxShadows: [...shadows],
        cssVariables,
        sampledElements
      },
      nodes,
      truncatedNodes,
      unmatched,
      unmatchedDetails,
      problems,
      truncatedProblems
    };
  })(${payload})`
}
