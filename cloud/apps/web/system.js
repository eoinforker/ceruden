// Runs before the first paint, so the visitor's own installer is on top without anything moving.
if (!matchMedia("(pointer: coarse) and (max-width: 760px)").matches) {
  document.documentElement.dataset.system = /Mac/.test(navigator.platform) ? "macos" : /Win/.test(navigator.platform) ? "windows" : "linux";
}
