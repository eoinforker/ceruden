(() => {
  const { $, $$, still, seen } = window.ceruden;

  // Bots shelf: role-focused bots rendered with geometric Marks
  const who = $("[data-who]");
  const peeps = $$(".peep");
  // What you asked, what came back, what it left you with.
  const work = {
    Critic: ["Look over the checkout change.", "One problem. The button blue is close to ours, but it isn’t ours.", "1 comment on checkout.css"],
    Builder: ["Split the billing file. Keep every test green.", "Done in four steps. The tests ran after each one.", "4 commits, 212 tests passing"],
    Triage: ["Anything broken overnight?", "Three new bugs. I reproduced the Safari checkout tap issue and opened a fix.", "1 fix ready, 2 triaged"],
    "Night Watch": ["What happened last night?", "The build broke at 2:10 and was fixed by 2:40. Two pull requests want you.", "Morning brief, 8:00"],
    "Docs Keeper": ["Are the docs still in step with main?", "Two pages were out of date. Both updated to match the new 8s login timeout.", "1 pull request open"],
    "Release Notes": ["Draft notes for this week’s release.", "Read 23 merged PRs and grouped them into three user-facing highlights.", "Draft ready to review"],
    Security: ["Anything in here we’d regret?", "There’s a key in an old config file. Rotate it first, then I’ll strip the line.", "Push held back"],
    Mobile: ["Does this work on a phone and tablet?", "Portrait looks sharp. In landscape the menu covers the heading, so I attached a capture.", "2 screenshots attached"],
  };
  const line = (tag, cls, text) => {
    const el = document.createElement(tag);
    el.className = cls;
    el.textContent = text;
    return el;
  };
  const show = (peep) => {
    const entry = work[peep.dataset.name];
    if (!entry) { return; }
    const [ask, reply, left] = entry;
    const head = line("p", "w-name", "");
    head.append(line("b", "", peep.dataset.name), line("span", "", peep.dataset.role));
    who.replaceChildren(head, line("p", "w-ask", ask), line("p", "w-reply", reply), line("p", "w-left", left));
  };
  const meet = (peep) => {
    if (peep.classList.contains("is-on")) { return; }
    peeps.forEach((p) => {
      p.classList.toggle("is-on", p === peep);
      p.setAttribute("aria-pressed", String(p === peep));
    });
    show(peep);
  };
  if (peeps.length) {
    show(peeps.find((p) => p.classList.contains("is-on")) ?? peeps[0]);
  }
  peeps.forEach((peep, i) => {
    peep.addEventListener("click", () => meet(peep));
    peep.addEventListener("focus", () => meet(peep));
    peep.addEventListener("pointerenter", (e) => e.pointerType === "mouse" && meet(peep));
    const img = $("img", peep);
    if (still || !img) { return; }
    img.style.transitionDelay = `${i * 45}ms`;
    img.addEventListener("transitionend", () => { img.style.transitionDelay = "0ms"; }, { once: true });
  });

  // The run: one ask, four agents on parallel worktrees, one pull request.
  const tracks = $("[data-tracks]");
  const svg = $("svg", tracks);
  const again = $("[data-again]", tracks);
  const jobs = [
    ["claude", "Rebuild the form", "#17a0df", 1],
    ["codex", "Fix contrast", "#e2703a", 0.86],
    ["opencode", "Fit it to phones", "#2f9e63", 0.94],
    ["gemini", "Update the tests", "#7a68e0", 0.8],
  ];
  const NS = "http://www.w3.org/2000/svg";
  const crew = jobs.map(([id, text, color]) => {
    const rider = document.createElement("div");
    const img = document.createElement("img");
    Object.assign(img, { src: `./assets/agents/${id}.svg?v=2`, alt: "", width: 96, height: 96, draggable: false });
    rider.className = "rider";
    rider.append(img);
    const job = document.createElement("div");
    job.className = "job";
    job.textContent = text;
    [rider, job].forEach((el) => { el.style.setProperty("--c", color); tracks.append(el); });
    return { rider, job };
  });
  const tall = matchMedia("(max-width: 860px)");
  let geo = null;
  let t = 1;
  const lay = () => {
    const v = tall.matches;
    const W = v ? 400 : 1200;
    const H = v ? 760 : 460;
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.replaceChildren();
    const lines = jobs.map((_, i) => {
      if (v) {
        const x = 60 + i * 93.4;
        return `M200 36V90C200 165 ${x} 125 ${x} 205V520C${x} 600 200 560 200 640V722`;
      }
      const y = 44 + i * 124;
      return `M38 230H190C310 230 260 ${y} 390 ${y}H810C940 ${y} 890 230 1010 230H1162`;
    });
    const make = (d, cls) => {
      const p = document.createElementNS(NS, "path");
      p.setAttribute("d", d);
      p.setAttribute("class", cls);
      svg.append(p);
      return p;
    };
    lines.forEach((d) => make(d, "rail"));
    const lit = lines.map((d, i) => {
      const p = make(d, "lit");
      p.style.stroke = jobs[i][2];
      const len = p.getTotalLength();
      p.style.strokeDasharray = `${len} ${len}`;
      return { p, len };
    });
    geo = { W, H, lit, v };
    crew.forEach(({ job }, i) => {
      const at = v ? { x: 60 + i * 93.4, y: 300 + (i % 2) * 62 } : { x: 600, y: 44 + i * 124 };
      job.style.left = `${(at.x / W) * 100}%`;
      job.style.top = `${(at.y / H) * 100}%`;
    });
    paint();
  };
  const ease = (x) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);
  const paint = () => {
    geo.lit.forEach(({ p, len }, i) => {
      // Riders leave together, work at their own pace and regroup before the last stretch.
      const pace = jobs[i][3];
      const solo = Math.min(1, t / (0.82 * pace));
      const k = t < 0.82 ? ease(solo) * 0.86 : 0.86 + ease((t - 0.82) / 0.18) * 0.14;
      p.style.strokeDashoffset = String(len * (1 - k));
      p.style.opacity = k < 0.004 ? 0 : 1;
      const at = p.getPointAtLength(len * k);
      const { rider, job } = crew[i];
      const fan = k > 0.72 ? (k - 0.72) / 0.14 : k < 0.16 ? 1 - k / 0.16 : 0;
      // Fan out along the shared stretch so every face stays visible.
      const off = Math.min(1, fan) * i * (geo.v ? -46 : k > 0.5 ? -50 : 50);
      rider.style.left = `${((at.x + off) / geo.W) * 100}%`;
      rider.style.top = `${(at.y / geo.H) * 100}%`;
      rider.style.zIndex = String(3 + i);
      job.classList.toggle("is-hit", k > (geo.v ? 0.42 : 0.5));
    });
    tracks.classList.toggle("is-done", t >= 1);
  };
  lay();
  tall.addEventListener("change", lay);
  if (!still) {
    let start = 0;
    const roll = (now) => {
      t = Math.min(1, (now - start) / 6200);
      paint();
      if (t < 1) { requestAnimationFrame(roll); } else { again.hidden = false; }
    };
    const go = () => { again.hidden = true; start = performance.now(); requestAnimationFrame(roll); };
    t = 0;
    paint();
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) { return; }
      io.disconnect();
      go();
    }, { threshold: tall.matches ? 0.25 : 0.5 });
    io.observe(tracks);
    again.addEventListener("click", go);
  }
})();
