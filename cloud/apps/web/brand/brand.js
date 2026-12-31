(() => {
  const { $, $$, walls } = window.ceruden;

  // Wall maker
  const box = $("[data-maker-wall]");
  const wall = walls.get(box);
  const word = $("#wall-word");
  let wait = 0;
  word.addEventListener("input", () => {
    clearTimeout(wait);
    wait = setTimeout(() => wall?.set({ text: word.value.trim().toLowerCase() || "ceruden" }), 90);
  });
  $$("[data-tone-pick]").forEach((b) => b.addEventListener("click", () => {
    $$("[data-tone-pick]").forEach((o) => o.setAttribute("aria-pressed", String(o === b)));
    wall?.set({ tone: b.dataset.tonePick });
  }));
  const save = $("[data-maker-save]");
  if (!wall) { save.hidden = true; }
  save.addEventListener("click", () => {
    const a = document.createElement("a");
    a.href = wall.png();
    a.download = `${word.value.trim().toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "") || "ceruden"}-wall.png`;
    a.click();
  });

  // Copy a color
  const said = $("[data-copied]");
  $$("[data-copy]").forEach((b) => b.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(b.dataset.copy);
      said.textContent = `${b.dataset.copy} copied`;
    } catch {
      said.textContent = `Copy ${b.dataset.copy} by hand. Your browser blocked it.`;
    }
  }));
})();
