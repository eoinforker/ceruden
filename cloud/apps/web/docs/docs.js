(() => {
  const { $, $$ } = window.ceruden;
  const apple = /Mac|iPhone|iPad/.test(navigator.platform);
  if (apple) { $$("[data-mac]").forEach((k) => { k.textContent = k.dataset.mac; }); }

  // Copy
  const copyText = async (text) => {
    try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
  };
  $$("[data-copy]").forEach((b) => b.addEventListener("click", async () => {
    if (!await copyText($("code", b.parentElement).textContent)) { return; }
    b.classList.add("is-done");
    b.setAttribute("aria-label", "Copied");
    setTimeout(() => { b.classList.remove("is-done"); b.setAttribute("aria-label", "Copy"); }, 1600);
  }));

  // Tabs open on the reader's own system
  const os = apple ? "macos" : /Win/.test(navigator.platform) ? "windows" : "linux";
  $$("[data-tabs]").forEach((box) => {
    const tabs = $$("[role=tab]", box);
    const pick = (tab, focus) => {
      tabs.forEach((t) => {
        const on = t === tab;
        t.setAttribute("aria-selected", String(on));
        t.tabIndex = on ? 0 : -1;
        document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
      });
      if (focus) { tab.focus(); }
    };
    tabs.forEach((t, i) => {
      t.addEventListener("click", () => pick(t));
      t.addEventListener("keydown", (e) => {
        const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        if (step) { e.preventDefault(); pick(tabs[(i + step + tabs.length) % tabs.length], true); }
      });
    });
    const mine = tabs.find((t) => (t.dataset.os || "").split(/\s+/).includes(os));
    if (mine) { pick(mine); }
  });

  // Menu on small screens
  const where = $("[data-tree]");
  if (!where) { return; }
  where.addEventListener("click", () => {
    const open = $("#tree").classList.toggle("is-open");
    where.setAttribute("aria-expanded", String(open));
  });
  const side = $(".side");
  const now = $(".tree [aria-current]");
  if (now && now.offsetTop > side.clientHeight - 80) { side.scrollTop = now.offsetTop - side.clientHeight / 2; }

  // Outline
  const marks = $$(".toc a").map((a) => [a, document.getElementById(decodeURIComponent(a.hash.slice(1)))]);
  if (marks.length) {
    let raf = 0;
    const trace = () => {
      raf = 0;
      let here = marks[0][0];
      for (const [a, h] of marks) { if (h.getBoundingClientRect().top < 140) { here = a; }}
      if (innerHeight + scrollY > document.body.scrollHeight - 40) { here = marks.at(-1)[0]; }
      marks.forEach(([a]) => a.classList.toggle("is-here", a === here));
    };
    addEventListener("scroll", () => { raf ||= requestAnimationFrame(trace); }, { passive: true });
    trace();
  }

  // Search. The index loads the first time it is needed.
  const box = $("[data-search]");
  const input = $("input", box);
  const hits = $(".hits", box);
  let pages = null;
  let at = 0;
  const load = () => {
    if (pages) { return; }
    pages = [];
    const s = document.createElement("script");
    s.src = "/docs/index.js";
    s.onload = () => { pages = window.cerudenDocs; show(); };
    document.head.append(s);
  };
  const score = (s, words) => {
    const title = `${s.p} ${s.h}`.toLowerCase();
    const text = s.x.toLowerCase();
    let total = 0;
    for (const w of words) {
      const t = title.includes(w) ? (title.split(/\W+/).some((x) => x.startsWith(w)) ? 12 : 5) : 0;
      const b = text.includes(w) ? 2 : 0;
      if (!t && !b) { return 0; }
      total += t + b;
    }
    return total + (s.h ? 0 : 2);
  };
  const select = (i) => {
    const rows = $$("a", hits);
    if (!rows.length) { return; }
    at = (i + rows.length) % rows.length;
    rows.forEach((r, n) => r.setAttribute("aria-selected", String(n === at)));
    rows[at].scrollIntoView({ block: "nearest" });
  };
  const show = () => {
    const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    hits.replaceChildren();
    if (!words.length) { return; }
    const found = pages.map((s) => [score(s, words), s]).filter(([n]) => n).sort((a, b) => b[0] - a[0]).slice(0, 9);
    if (!found.length) {
      const p = document.createElement("p");
      p.textContent = `Nothing about “${input.value.trim()}”.`;
      return hits.append(p);
    }
    hits.append(...found.map(([, s]) => {
      const a = document.createElement("a");
      const b = document.createElement("b");
      const line = document.createElement("span");
      const i = Math.max(0, s.x.toLowerCase().indexOf(words[0]) - 30);
      a.href = s.u;
      a.setAttribute("role", "option");
      b.textContent = s.h ? `${s.p}: ${s.h}` : s.p;
      line.textContent = (i ? "…" : "") + s.x.slice(i, i + 130);
      a.append(b, line);
      a.addEventListener("click", () => box.close());
      a.addEventListener("pointermove", () => { if (a.getAttribute("aria-selected") !== "true") { select($$("a", hits).indexOf(a)); } });
      return a;
    }));
    select(0);
  };
  const open = () => { load(); if (!box.open) { box.showModal(); } input.select(); };
  $("[data-find]").addEventListener("click", open);
  input.addEventListener("input", show);
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); select(at + 1); }
    if (e.key === "ArrowUp") { e.preventDefault(); select(at - 1); }
    if (e.key === "Enter") { e.preventDefault(); $$("a", hits)[at]?.click(); }
    // A search field keeps the first Escape for itself, to clear the text.
    if (e.key === "Escape") { e.preventDefault(); box.close(); }
  });
  box.addEventListener("click", (e) => { if (e.target === box) { box.close(); } });
  addEventListener("keydown", (e) => {
    const typing = e.target.closest?.("input, textarea, [contenteditable]");
    if ((e.key === "/" && !typing) || (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey))) { e.preventDefault(); open(); }
  });
})();
