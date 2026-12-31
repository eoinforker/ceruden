(() => {
  const { $, $$ } = window.ceruden;

  // Old links looked like post.html?post=slug
  if ($("[data-moved]")) {
    const slug = new URLSearchParams(location.search).get("post");
    const known = ["every-agent-one-window","design-on-your-real-app","critic-never-blinks","the-den-is-the-product","a-logo-that-barks-in-pixels","the-phone-in-your-pocket","local-first-is-a-feature"];
    location.replace(known.includes(slug) ? `./${slug}.html` : "./");
    return;
  }

  const list = $("[data-posts]");
  if (!list) { return; }
  const show = (cat) => {
    $$("[data-filter]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.filter === cat)));
    $$(".post", list).forEach((p) => {
      p.hidden = cat !== "All" && p.dataset.cat !== cat;
    });
  };
  $$("[data-filter]").forEach((b) => b.addEventListener("click", () => {
    if (document.startViewTransition && !window.ceruden.still) { document.startViewTransition(() => show(b.dataset.filter)); }
    else { show(b.dataset.filter); }
  }));
})();
