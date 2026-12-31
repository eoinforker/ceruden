(() => {
  const { $, $$, still, seen } = window.ceruden;

  // The den
  const who = $("[data-who]");
  const peeps = $$(".peep");
  // What you asked, what came back, what it left you with.
  const work = {
    Builder: ["Split the billing file. Keep every test green.", "Done in four steps. The tests ran after each one.", "4 commits, 212 tests passing"],
    Shiba: ["Did my note on the login page survive the rewrite?", "Yes. It moved from line 40 to line 62, so I moved the note with it.", "1 note, right place"],
    Motion: ["Does the menu feel slow to you?", "A little. It took 400 ms to open. It takes 180 now, and people who turn motion off see none.", "menu.css, 2 lines"],
    Panda: ["Bring my old chats in.", "All 48 are here. Three were copies, so I skipped those.", "45 chats imported"],
    Critic: ["Look over the checkout change.", "One problem. The button blue is close to ours, but it isn’t ours.", "1 comment on checkout.css"],
    Frog: ["Anything broken on the pricing page?", "The last card runs off the edge on small phones. I have a one line fix.", "Fix ready to review"],
    Arctic: ["Can everyone read this form?", "The hints were too pale. I made them darker and gave the buttons more room.", "5 labels fixed"],
    Kitsune: ["Three tries at the search bug, please.", "All three work. The second is the shortest and the only one with a test.", "Attempt 2 picked"],
    Coffee: ["What happened last night?", "The build broke at 2:10 and was fixed by 2:40. Two pull requests want you.", "Morning brief, 8:00"],
    Penguin: ["I’m on the train. Is it still running?", "Yes. Two agents are working and one is asking about the date format.", "1 question for you"],
    Otter: ["Update what’s safe to update.", "Nine packages are done. I left the big one alone until you say so.", "1 pull request, tests passing"],
    Wave: ["Hi. Where do I start?", "Open a project and tell me what bugs you about it. We’ll fix that first.", "Your first workspace"],
    Bunny: ["Does this work on a tablet?", "Upright, yes. On its side the menu covers the title, so I took a picture.", "2 screenshots"],
    Beret: ["Four ideas for the home page. Be brave.", "They’re on the canvas. The third one is the brave one.", "4 sketches"],
    Capybara: ["Why does that test fail on Fridays?", "It counts days and gets stuck on weekends. It passed 50 times in a row just now.", "1 flaky test gone"],
    Explorer: ["We moved to Linear. Now what?", "I found the server for it and set it up. You only need to sign in.", "1 tool ready to connect"],
    Cat: ["Anything in here we’d regret?", "There’s a key in an old config file. Change it first, then I’ll take the line out.", "Push held back"],
    "Red Panda": ["I keep asking for shorter functions.", "Six times this month. I wrote it down as a rule for every agent to read.", "AGENTS.md, 1 new line"],
    Owl: ["Watch the site this week.", "I check every hour. Nothing to report, so you won’t hear from me.", "Next check at 14:00"],
    Beanie: ["Can we run this one on my own machine?", "It fits, with room to spare. I’d use the smaller model for quick jobs.", "Runs on your computer"]
  };
  const line = (tag, cls, text) => {
    const el = document.createElement(tag);
    el.className = cls;
    el.textContent = text;
    return el;
  };
  const show = (peep) => {
    const [ask, reply, left] = work[peep.dataset.name];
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
  show(peeps.find((p) => p.classList.contains("is-on")) ?? peeps[4]);
  peeps.forEach((peep, i) => {
    peep.addEventListener("click", () => meet(peep));
    peep.addEventListener("focus", () => meet(peep));
    peep.addEventListener("pointerenter", (e) => e.pointerType === "mouse" && meet(peep));
    // Heads pop up in a loose wave the first time only.
    const img = $("img", peep);
    if (still) { return; }
    img.style.transitionDelay = `${(i % 10) * 55 + (i > 9 ? 180 : 0)}ms`;
    img.addEventListener("transitionend", () => { img.style.transitionDelay = "0ms"; }, { once: true });
  });

  // The run: one ask, four riders, one pull request.
  const tracks = $("[data-tracks]");
  const svg = $("svg", tracks);
  const again = $("[data-again]", tracks);
  const jobs = [
    ["Q1", "Rebuild the form", "#17a0df", 1],
    ["K2", "Fix contrast", "#e2703a", 0.86],
    ["R3", "Fit it to phones", "#2f9e63", 0.94],
    ["J1", "Update the tests", "#7a68e0", 0.8],
  ];
  const NS = "http://www.w3.org/2000/svg";
  const crew = jobs.map(([id, text, color]) => {
    const rider = document.createElement("div");
    const img = document.createElement("img");
    Object.assign(img, { src: `./assets/mascots/${id}.webp`, alt: "", width: 512, height: 512, draggable: false });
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
