(() => {
  const buttons = document.querySelectorAll("[data-copy-home]");
  const fallbackCopy = (text) => {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.className = "skip";
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  };

  buttons.forEach((btn) => {
    let resetTimer = 0;
    btn.addEventListener("click", async () => {
      const code = btn.parentElement?.querySelector("code")?.textContent?.trim();
      if (!code) { return; }
      let copied = false;
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(code);
          copied = true;
        }
      } catch {
        copied = false;
      }
      if (!copied) {
        copied = fallbackCopy(code);
      }
      if (!copied) { return; }
      const label = btn.querySelector("span");
      clearTimeout(resetTimer);
      btn.classList.add("is-copied");
      if (label) { label.textContent = "Copied"; }
      resetTimer = setTimeout(() => {
        btn.classList.remove("is-copied");
        if (label) { label.textContent = "Copy"; }
      }, 1800);
    });
  });
})();
