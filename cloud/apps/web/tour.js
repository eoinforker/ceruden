// Steps that open one at a time. They move on by themselves until someone picks one.
(() => {
  const { $, $$, still, seen } = window.ceruden;
  $$("[data-steps]").forEach((group) => {
    const steps = $$("[data-step]", group);
    const panes = $$("[data-pane]", group);
    const beat = Number(group.dataset.steps);
    let at = 0;
    let left = beat;
    let from = 0;
    let timer = 0;
    let shown = false;
    let held = false;
    let auto = !still;
    group.style.setProperty("--beat", `${beat}ms`);
    const open = (next) => {
      at = next;
      group.classList.add("is-live");
      steps.forEach((step, i) => {
        step.classList.toggle("is-on", i === at);
        $("button", step).setAttribute("aria-expanded", String(i === at));
      });
      panes.forEach((pane, i) => pane.classList.toggle("is-in", i === at));
      left = beat;
    };
    const stop = () => {
      if (!timer) { return; }
      clearTimeout(timer);
      timer = 0;
      left -= performance.now() - from;
      group.classList.remove("is-running");
    };
    const run = () => {
      stop();
      if (!auto || held || !shown) { return; }
      group.classList.add("is-running");
      from = performance.now();
      timer = setTimeout(() => { timer = 0; open((at + 1) % steps.length); run(); }, Math.max(300, left));
    };
    group.classList.toggle("is-auto", auto);
    steps.forEach((step, i) => {
      const pick = () => {
        auto = false;
        stop();
        group.classList.remove("is-auto");
        if (i !== at) { open(i); }
      };
      (step.matches(".leg") ? step : $("button", step)).addEventListener("click", pick);
    });
    group.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") { held = true; stop(); } });
    group.addEventListener("pointerleave", () => { held = false; run(); });
    group.addEventListener("focusin", () => { held = true; stop(); });
    group.addEventListener("focusout", () => { held = false; run(); });
    // Nothing plays until it is on screen, so the first step is seen from its start.
    group.classList.add("is-waiting");
    seen(group, (v) => {
      shown = v;
      if (v) { group.classList.remove("is-waiting"); }
      run();
    }, { threshold: 0.35 });
  });
})();
