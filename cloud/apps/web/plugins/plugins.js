(() => {
  const { $$ } = window.ceruden;
  $$("[data-shots]").forEach((box) => {
    const shots = $$("figure", box);
    const tabs = $$("button", box);
    tabs.forEach((b, i) => b.addEventListener("click", () => {
      tabs.forEach((t, n) => { t.setAttribute("aria-pressed", String(n === i)); shots[n].hidden = n !== i; });
    }));
  });
  $$("[data-copy-url]").forEach((b) => b.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(b.dataset.copyUrl); } catch { return; }
    b.textContent = "Copied";
    setTimeout(() => { b.textContent = "Copy"; }, 1600);
  }));
})();
