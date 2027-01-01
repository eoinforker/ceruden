(() => {
  const { $, $$, still, seen } = window.ceruden;
  const app = $("[data-app]");
  const tour = $("[data-tour]");
  if (!app || !tour) { return; }

  // Icons and colours match the desktop app.
  const ICONS = {
    more: ["0 0 24 24", "<circle cx=\"12\" cy=\"12\" r=\"1\"/><circle cx=\"19\" cy=\"12\" r=\"1\"/><circle cx=\"5\" cy=\"12\" r=\"1\"/>"],
    back: ["0 0 24 24", "<path d=\"m12 19-7-7 7-7\"/><path d=\"M19 12H5\"/>"],
    fwd: ["0 0 24 24", "<path d=\"M5 12h14\"/><path d=\"m12 5 7 7-7 7\"/>"],
    search: ["0 0 24 24", "<path d=\"m21 21-4.34-4.34\"/><circle cx=\"11\" cy=\"11\" r=\"8\"/>"],
    list: ["0 0 24 24", "<path d=\"M3 5h.01\"/><path d=\"M3 12h.01\"/><path d=\"M3 19h.01\"/><path d=\"M8 5h13\"/><path d=\"M8 12h13\"/><path d=\"M8 19h13\"/>"],
    cal: ["0 0 24 24", "<path d=\"M16 14v2.2l1.6 1\"/><path d=\"M16 2v4\"/><path d=\"M21 7.5V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.5\"/><path d=\"M3 10h5\"/><path d=\"M8 2v4\"/><circle cx=\"16\" cy=\"16\" r=\"6\"/>"],
    phone: ["0 0 24 24", "<rect width=\"14\" height=\"20\" x=\"5\" y=\"2\" rx=\"2\" ry=\"2\"/><path d=\"M12 18h.01\"/>"],
    plus: ["0 0 24 24", "<path d=\"M5 12h14\"/><path d=\"M12 5v14\"/>"],
    home: ["0 0 24 24", "<path d=\"M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8\"/><path d=\"M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z\"/>"],
    check: ["0 0 24 24", "<path d=\"M20 6 9 17l-5-5\"/>"],
    plug: ["0 0 24 24", "<path d=\"M12 22v-5\"/><path d=\"M15 8V2\"/><path d=\"M17 8a1 1 0 0 1 1 1v4a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1z\"/><path d=\"M9 8V2\"/>"],
    gear: ["0 0 24 24", "<path d=\"M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>"],
    cross: ["0 0 24 24", "<circle cx=\"12\" cy=\"12\" r=\"10\"/><line x1=\"22\" x2=\"18\" y1=\"12\" y2=\"12\"/><line x1=\"6\" x2=\"2\" y1=\"12\" y2=\"12\"/><line x1=\"12\" x2=\"12\" y1=\"6\" y2=\"2\"/><line x1=\"12\" x2=\"12\" y1=\"22\" y2=\"18\"/>"],
    up: ["0 0 24 24", "<path d=\"m5 12 7-7 7 7\"/><path d=\"M12 19V5\"/>"],
    down: ["0 0 24 24", "<path d=\"M12 5v14\"/><path d=\"m19 12-7 7-7-7\"/>"],
    hand: ["0 0 24 24", "<path d=\"M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2\"/><path d=\"M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2\"/><path d=\"M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8\"/><path d=\"M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15\"/>"],
    mic: ["0 0 24 24", "<path d=\"M12 19v3\"/><path d=\"M19 10v2a7 7 0 0 1-14 0v-2\"/><rect x=\"9\" y=\"2\" width=\"6\" height=\"13\" rx=\"3\"/>"],
    server: ["0 0 24 24", "<rect width=\"20\" height=\"8\" x=\"2\" y=\"2\" rx=\"2\" ry=\"2\"/><rect width=\"20\" height=\"8\" x=\"2\" y=\"14\" rx=\"2\" ry=\"2\"/><line x1=\"6\" x2=\"6.01\" y1=\"6\" y2=\"6\"/><line x1=\"6\" x2=\"6.01\" y1=\"18\" y2=\"18\"/>"],
    folder: ["0 0 24 24", "<path d=\"M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z\"/>"],
    chats: ["0 0 24 24", "<path d=\"M16 10a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 14.286V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z\"/><path d=\"M20 9a2 2 0 0 1 2 2v10.286a.71.71 0 0 1-1.212.502l-2.202-2.202A2 2 0 0 0 17.172 19H10a2 2 0 0 1-2-2v-1\"/>"],
    files: ["0 0 24 24", "<path d=\"M15 2h-4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V8\"/><path d=\"M16.706 2.706A2.4 2.4 0 0 0 15 2v5a1 1 0 0 0 1 1h5a2.4 2.4 0 0 0-.706-1.706z\"/><path d=\"M5 7a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h8a2 2 0 0 0 1.732-1\"/>"],
    checks: ["0 0 24 24", "<path d=\"M13 5h8\"/><path d=\"M13 12h8\"/><path d=\"M13 19h8\"/><path d=\"m3 17 2 2 4-4\"/><path d=\"m3 7 2 2 4-4\"/>"],
    moon: ["0 0 24 24", "<path d=\"M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401\"/>"],
    eye: ["0 0 24 24", "<path d=\"M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>"],
    refresh: ["0 0 24 24", "<path d=\"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8\"/><path d=\"M21 3v5h-5\"/><path d=\"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16\"/><path d=\"M8 16H3v5\"/>"],
    diff: ["0 0 24 24", "<circle cx=\"5\" cy=\"6\" r=\"3\"/><path d=\"M12 6h5a2 2 0 0 1 2 2v7\"/><path d=\"m15 9-3-3 3-3\"/><circle cx=\"19\" cy=\"18\" r=\"3\"/><path d=\"M12 18H7a2 2 0 0 1-2-2V9\"/><path d=\"m9 15 3 3-3 3\"/>"],
    filetext: ["0 0 24 24", "<path d=\"M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z\"/><path d=\"M14 2v5a1 1 0 0 0 1 1h5\"/><path d=\"M10 9H8\"/><path d=\"M16 13H8\"/><path d=\"M16 17H8\"/>"],
    cols: ["0 0 24 24", "<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\"/><path d=\"M12 3v18\"/>"],
    branch: ["0 0 24 24", "<path d=\"M15 6a9 9 0 0 0-9 9V3\"/><circle cx=\"18\" cy=\"6\" r=\"3\"/><circle cx=\"6\" cy=\"18\" r=\"3\"/>"],
    right: ["0 0 24 24", "<path d=\"m9 18 6-6-6-6\"/>"],
    chev: ["0 0 24 24", "<path d=\"m6 9 6 6 6-6\"/>"],
    filebox: ["0 0 24 24", "<path d=\"M14.5 22H18a2 2 0 0 0 2-2V8a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 14 2H6a2 2 0 0 0-2 2v3.8\"/><path d=\"M14 2v5a1 1 0 0 0 1 1h5\"/><path d=\"M11.7 14.2 7 17l-4.7-2.8\"/><path d=\"M3 13.1a2 2 0 0 0-.999 1.76v3.24a2 2 0 0 0 .969 1.78L6 21.7a2 2 0 0 0 2.03.01L11 19.9a2 2 0 0 0 1-1.76V14.9a2 2 0 0 0-.97-1.78L8 11.3a2 2 0 0 0-2.03-.01z\"/><path d=\"M7 17v5\"/>"],
    filecode: ["0 0 24 24", "<path d=\"M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z\"/><path d=\"M14 2v5a1 1 0 0 0 1 1h5\"/><path d=\"M10 12.5 8 15l2 2.5\"/><path d=\"m14 12.5 2 2.5-2 2.5\"/>"],
    globe: ["0 0 24 24", "<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20\"/><path d=\"M2 12h20\"/>"],
    point: ["0 0 24 24", "<path d=\"M12.034 12.681a.498.498 0 0 1 .647-.647l9 3.5a.5.5 0 0 1-.033.943l-3.444 1.068a1 1 0 0 0-.66.66l-1.067 3.443a.5.5 0 0 1-.943.033z\"/><path d=\"M21 11V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h6\"/>"],
    note: ["0 0 24 24", "<path d=\"M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z\"/><path d=\"M12 8v6\"/><path d=\"M9 11h6\"/>"],
    share: ["0 0 24 24", "<path d=\"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2\"/><circle cx=\"9\" cy=\"7\" r=\"4\"/><path d=\"M22 21v-2a4 4 0 0 0-3-3.87\"/><path d=\"M16 3.13a4 4 0 0 1 0 7.75\"/>"],
    coffee: ["0 0 24 24", "<path d=\"M10 2v2\"/><path d=\"M14 2v2\"/><path d=\"M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1\"/><path d=\"M6 2v2\"/>"],
    activity: ["0 0 24 24", "<path d=\"M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2\"/>"],
    codex: ["0 0 24 24", "<path fill=\"currentColor\" d=\"M9.064 3.344a4.578 4.578 0 012.285-.312c1 .115 1.891.54 2.673 1.275.01.01.024.017.037.021a.09.09 0 00.043 0 4.55 4.55 0 013.046.275l.047.022.116.057a4.581 4.581 0 012.188 2.399c.209.51.313 1.041.315 1.595a4.24 4.24 0 01-.134 1.223.123.123 0 00.03.115c.594.607.988 1.33 1.183 2.17.289 1.425-.007 2.71-.887 3.854l-.136.166a4.548 4.548 0 01-2.201 1.388.123.123 0 00-.081.076c-.191.551-.383 1.023-.74 1.494-.9 1.187-2.222 1.846-3.711 1.838-1.187-.006-2.239-.44-3.157-1.302a.107.107 0 00-.105-.024c-.388.125-.78.143-1.204.138a4.441 4.441 0 01-1.945-.466 4.544 4.544 0 01-1.61-1.335c-.152-.202-.303-.392-.414-.617a5.81 5.81 0 01-.37-.961 4.582 4.582 0 01-.014-2.298.124.124 0 00.006-.056.085.085 0 00-.027-.048 4.467 4.467 0 01-1.034-1.651 3.896 3.896 0 01-.251-1.192 5.189 5.189 0 01.141-1.6c.337-1.112.982-1.985 1.933-2.618.212-.141.413-.251.601-.33.215-.089.43-.164.646-.227a.098.098 0 00.065-.066 4.51 4.51 0 01.829-1.615 4.535 4.535 0 011.837-1.388zm3.482 10.565a.637.637 0 000 1.272h3.636a.637.637 0 100-1.272h-3.636zM8.462 9.23a.637.637 0 00-1.106.631l1.272 2.224-1.266 2.136a.636.636 0 101.095.649l1.454-2.455a.636.636 0 00.005-.64L8.462 9.23z\"/>"],
    claude: ["0 0 24 24", "<path d=\"M4.709 15.955l4.72-2.647.08-.23-.08-.128H9.2l-.79-.048-2.698-.073-2.339-.097-2.266-.122-.571-.121L0 11.784l.055-.352.48-.321.686.06 1.52.103 2.278.158 1.652.097 2.449.255h.389l.055-.157-.134-.098-.103-.097-2.358-1.596-2.552-1.688-1.336-.972-.724-.491-.364-.462-.158-1.008.656-.722.881.06.225.061.893.686 1.908 1.476 2.491 1.833.365.304.145-.103.019-.073-.164-.274-1.355-2.446-1.446-2.49-.644-1.032-.17-.619a2.97 2.97 0 01-.104-.729L6.283.134 6.696 0l.996.134.42.364.62 1.414 1.002 2.229 1.555 3.03.456.898.243.832.091.255h.158V9.01l.128-1.706.237-2.095.23-2.695.08-.76.376-.91.747-.492.584.28.48.685-.067.444-.286 1.851-.559 2.903-.364 1.942h.212l.243-.242.985-1.306 1.652-2.064.73-.82.85-.904.547-.431h1.033l.76 1.129-.34 1.166-1.064 1.347-.881 1.142-1.264 1.7-.79 1.36.073.11.188-.02 2.856-.606 1.543-.28 1.841-.315.833.388.091.395-.328.807-1.969.486-2.309.462-3.439.813-.042.03.049.061 1.549.146.662.036h1.622l3.02.225.79.522.474.638-.079.485-1.215.62-1.64-.389-3.829-.91-1.312-.329h-.182v.11l1.093 1.068 2.006 1.81 2.509 2.33.127.578-.322.455-.34-.049-2.205-1.657-.851-.747-1.926-1.62h-.128v.17l.444.649 2.345 3.521.122 1.08-.17.353-.608.213-.668-.122-1.374-1.925-1.415-2.167-1.143-1.943-.14.08-.674 7.254-.316.37-.729.28-.607-.461-.322-.747.322-1.476.389-1.924.315-1.53.286-1.9.17-.632-.012-.042-.14.018-1.434 1.967-2.18 2.945-1.726 1.845-.414.164-.717-.37.067-.662.401-.589 2.388-3.036 1.44-1.882.93-1.086-.006-.158h-.055L4.132 18.56l-1.13.146-.487-.456.061-.746.231-.243 1.908-1.312-.006.006z\" fill=\"#D97757\" fill-rule=\"nonzero\"/>"],
    grok: ["0 0 35 33", "<path d=\"M13.2371 21.0407L24.3186 12.8506C24.8619 12.4491 25.6384 12.6057 25.8973 13.2294C27.2597 16.5185 26.651 20.4712 23.9403 23.1851C21.2297 25.8989 17.4581 26.4941 14.0108 25.1386L10.2449 26.8843C15.6463 30.5806 22.2053 29.6665 26.304 25.5601C29.5551 22.3051 30.562 17.8683 29.6205 13.8673L29.629 13.8758C28.2637 7.99809 29.9647 5.64871 33.449 0.844576C33.5314 0.730667 33.6139 0.616757 33.6964 0.5L29.1113 5.09055V5.07631L13.2343 21.0436\" fill=\"currentColor\"/><path d=\"M10.9503 23.0313C7.07343 19.3235 7.74185 13.5853 11.0498 10.2763C13.4959 7.82722 17.5036 6.82767 21.0021 8.2971L24.7595 6.55998C24.0826 6.07017 23.215 5.54334 22.2195 5.17313C17.7198 3.31926 12.3326 4.24192 8.67479 7.90126C5.15635 11.4239 4.0499 16.8403 5.94992 21.4622C7.36924 24.9165 5.04257 27.3598 2.69884 29.826C1.86829 30.7002 1.0349 31.5745 0.36364 32.5L10.9474 23.0341\" fill=\"currentColor\"/>"],
    opencode: ["0 0 512 512", "<path d=\"M320 224V352H192V224H320Z\" fill=\"currentColor\" fill-opacity=\"0.28\"/><path fill-rule=\"evenodd\" clip-rule=\"evenodd\" d=\"M384 416H128V96H384V416ZM320 160H192V352H320V160Z\" fill=\"currentColor\"/>"],
    lpanel: ["0 0 16 16", "<rect x=\"1.5\" y=\"3.5\" width=\"13\" height=\"9\" rx=\"2.2\" stroke=\"currentColor\" stroke-width=\"1.4\"/><path d=\"M3.7 3.5H6V12.5H3.7A2.2 2.2 0 0 1 1.5 10.3V5.7A2.2 2.2 0 0 1 3.7 3.5Z\" fill=\"currentColor\"/>"],
    agents: ["0 0 24 24", "<path stroke=\"none\" d=\"M0 0h24v24H0z\" fill=\"none\"/><path d=\"M14 4h6v6h-6z\"/><path d=\"M4 14h6v6h-6z\"/><path d=\"M17 17m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0\"/><path d=\"M7 7m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0\"/>"],
    term: ["0 0 24 24", "<rect x=\"1.5\" y=\"3\" width=\"21\" height=\"18\" rx=\"2.5\" fill=\"#000000\"/><path d=\"M6 7.5 L11.5 12 L6 16.5\" stroke=\"#ffffff\" stroke-width=\"3.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" fill=\"none\"/><path d=\"M12.5 16.5 L18 16.5\" stroke=\"#ffffff\" stroke-width=\"2.6\" stroke-linecap=\"round\" fill=\"none\"/>"],
    fox: ["0 0 64 64", "<g fill=\"none\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M24 22 L16 10 L8 26.8 V30 L32 54 L56 30 V26.8 L48 10 L40 22\" stroke-width=\"8\"/><path d=\"M18.8 29.6 q3.2 3 6.4 0 M38.8 29.6 q3.2 3 6.4 0\" stroke-width=\"4\"/><path fill=\"currentColor\" d=\"M28.8 40.8 H35.2 L32 45 Z\" stroke-width=\"2.8\"/></g>"],
  };

  const sprite = document.createElement("div");
  sprite.hidden = true;
  sprite.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg">${Object.entries(ICONS).map(([k, [vb, d]]) => `<symbol id="i-${k}" viewBox="${vb}">${d}</symbol>`).join("")}</svg>`;
  document.body.append(sprite);
  const ic = (name, cls = "") => `<svg class="i ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const face = (id) => `<img src="./assets/marks/${id}.webp" width="256" height="256" alt="" draggable="false" />`;
  const MARKS = { login: ["M19 8h-7a4 4 0 0 0-4 4v8a4 4 0 0 0 4 4h8a4 4 0 0 0 4-4v-5", "M24 8h.01"], tax: ["M18 7l-8 9h12l-8 9", "M23 8h.01"], search: ["M11 25V7", "M11 17h6a4 4 0 0 0 4-4V7"], checkout: ["M16 25v-6a4 4 0 0 0-4-4h-1a4 4 0 0 1-4-4V8", "M20 14h1a4 4 0 0 0 4-4V8"] };
  const badge = (id) => `<svg class="a-mark k-${id}" viewBox="0 0 32 32" aria-hidden="true">${[25, 18.5, 12.5].map((w) => `<path d="${MARKS[id].join("")}" stroke-width="${w}"/>`).join("")}<path d="${MARKS[id][1]}" stroke-width="4"/><path d="${MARKS[id][0]}" stroke-width="4.2"/></svg>`;
  const DIR = `<svg class="a-dir" viewBox="1 3 30 27" aria-hidden="true"><path class="d-back" d="M2 8a4 4 0 0 1 4-4h5.6a4 4 0 0 1 2.9 1.2L16 6.8A4 4 0 0 0 18.9 8H26a4 4 0 0 1 4 4v12H2Z"/><rect class="d-page" x="5" y="9" width="22" height="12" rx="2"/><path class="d-front" d="M2 16a4 4 0 0 1 4-4h20a4 4 0 0 1 4 4v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4Z"/><text x="16" y="25" text-anchor="middle">ID</text></svg>`;

  const MODELS = [
    { agent: "claude", name: "Claude", model: "Opus 5.6" },
    { agent: "codex", name: "Codex", model: "GPT-6" },
    { agent: "grok", name: "Grok", model: "Grok 4.7" },
    { agent: "opencode", name: "Free Starter", model: "Local · $0" },
  ];
  const EFFORTS = ["Fast", "Balanced", "High", "Max"];
  const AGENT = {
    claude: { name: "Claude", model: "Opus 5.6" },
    codex: { name: "Codex", model: "GPT-6" },
    grok: { name: "Grok", model: "Grok 4.7" },
    opencode: { name: "OpenCode", model: "Local · $0" },
  };

  const SPACES = {
    login: {
      name: "login-timeout", when: "2m", agent: "claude", file: "session.ts", dir: "src/auth",
      ask: "Login hangs on slow networks. Find out why and fix it.",
      chat: [
        { tool: ["filecode", "Read session.ts and retry.ts"] },
        { tool: ["filecode", "Edited session.ts"] },
        { tool: ["term", "pnpm test auth", "14 passed"] },
        { say: "Sign in now gives up after 8 seconds and stops retrying when the code is wrong. All 14 auth tests pass.", list: ["<b>Timeout</b> on every request (8s)", "<b>Backoff</b> between tries: 200, 400, 800 ms", "A wrong code shows its own message"], end: "Ready for your approval." },
        { files: [["session.ts", "src/auth/", 10, 1], ["backoff.ts", "src/lib/", 2, 0]] },
      ],
      changes: [["errors.ts", "src/auth", 1, 0, "U"], ["session.ts", "src/auth", 10, 1, "M"], ["backoff.ts", "src/lib", 2, 0, "U"]],
      code: [
        ["", "import { api } from '../lib/api'"], ["+", "import { backoff } from '../lib/backoff'"], ["+", "import { WrongCodeError } from './errors'"], ["", ""],
        ["-", "const MAX_TRIES = 5"], ["+", "const MAX_TRIES = 3"], ["+", "const TIMEOUT_MS = 8_000"], ["", ""],
        ["", "export async function signIn(email: string, code: string) {"], ["", "  for (let attempt = 0; attempt < MAX_TRIES; attempt += 1) {"], ["", "    const res = await fetch(api('/session'), {"], ["", "      method: 'POST',"],
        ["+", "      signal: AbortSignal.timeout(TIMEOUT_MS),"], ["", "      body: JSON.stringify({ email, code })"], ["", "    })"], ["", "    if (res.ok) {"], ["", "      return res.json()"], ["", "    }"],
        ["+", "    // A wrong code will not get better with another try."], ["+", "    if (res.status === 401) {"], ["+", "      throw new WrongCodeError()"], ["+", "    }"], ["+", "    await backoff(attempt)"], ["", "  }"], ["", "  throw new Error('Could not sign in')"], ["", "}"],
      ],
      more: [["src/lib/backoff.ts", [["+", "export const backoff = (attempt: number) =>"], ["+", "  new Promise((done) => setTimeout(done, 200 * 2 ** attempt))"]]], ["src/auth/errors.ts", [["+", "export class WrongCodeError extends Error {}"]]]],
    },
    tax: {
      name: "eu-tax", when: "9m", agent: "grok", file: "tax.ts", dir: "src/checkout",
      ask: "EU totals are wrong when a promo code is used. Fix the tax.",
      chat: [
        { tool: ["filecode", "Read tax.ts"] },
        { tool: ["filecode", "Edited tax.ts"] },
        { tool: ["term", "pnpm test tax", "11 passed"] },
        { say: "The promo code came off the total, but VAT was still worked out on the full price. It now applies after the discount in every EU region." },
        { files: [["tax.ts", "src/checkout/", 1, 1]] },
      ],
      changes: [["tax.ts", "src/checkout", 1, 1, "M"]],
      code: [["", "export function total(items: Item[], promo: Promo, region: string) {"], ["", "  const subtotal = items.reduce((sum, item) => sum + item.price, 0)"], ["", "  const discounted = subtotal - promo.amount"], ["-", "  return discounted + vat(subtotal, region)"], ["+", "  return discounted + vat(discounted, region)"], ["", "}"]],
    },
    search: {
      name: "faster-search", agent: "opencode", file: "search.ts", dir: "src/search",
      ask: "Search fires a request on every key press. Make it faster.",
      chat: [
        { say: "Search sends a request on every key press. I will wait for a pause and cancel the stale ones." },
        { tool: ["filecode", "Edited search.ts"] },
        { tool: ["term", "pnpm test search"], busy: true },
      ],
      busy: true,
      changes: [["search.ts", "src/search", 5, 1, "M"]],
      code: [["", "let pending: AbortController | null = null"], ["", ""], ["-", "export const search = (q: string) => fetch(api(`/search?q=${q}`))"], ["+", "export const search = debounce((q: string) => {"], ["+", "  pending?.abort()"], ["+", "  pending = new AbortController()"], ["+", "  return fetch(api(`/search?q=${q}`), { signal: pending.signal })"], ["+", "}, 120)"]],
    },
    checkout: { name: "checkout-button", when: "1h", agent: "claude", file: "page.html", dir: "public", chat: [], web: true, changes: [["index.html", "public", 2, 2, "M"]], code: [] },
  };

  const BOTS = {
    bugs: {
      name: "Bug triage", when: "2m", face: "J1", snip: "Three new bugs overnight. One needs you.", next: "Weekdays 9 AM", job: "Go through new bugs",
      ask: "Go through the new bugs every morning. Fix the small ones and tell me about the rest.",
      chat: [{ say: "Three new bugs overnight. One needs you.", list: ["<b>Checkout button does nothing on the first tap in Safari.</b> I reproduced it and started a fix in <code>safari-tap</code>.", "Search shows old results after an edit. Linked to ENG-471.", "A typo on the pricing page. Fixed, pull request ready."], ordered: true, end: "Shall I ship the pricing fix?" }],
      reply: "Shipped. I will watch the deploy and tell you if anything looks off.",
    },
    night: {
      name: "Night watch", when: "4h", face: "N1", snip: "Quiet night. 412 tests passed.", next: "Daily 6 AM", job: "Watch the nightly build", ask: "Watch the nightly build.",
      chat: [{ say: "Quiet night. 412 tests passed, one flaked.", list: ["<b>checkout.spec</b> timed out once and passed on retry", "Build time is down 40 seconds since Friday"], end: "Nothing needs you." }],
      reply: "Will do. I only wake you if something breaks.",
    },
    docs: {
      name: "Docs keeper", when: "1h", face: "L2", snip: "Two pages were out of date.", next: "On every merge", job: "Check the docs", ask: "Keep the docs in step with the code.",
      chat: [{ say: "Two pages were out of date. Both fixed.", list: ["<b>Sign in</b> now mentions the 8 second timeout", "<b>Tax rules</b> covers promo codes"], end: "Pull request open." }],
      reply: "Noted. I will keep that in mind for every page.",
    },
    notes: {
      name: "Release notes", busy: true, face: "R3", snip: "Writing up 2.5", next: "Fridays 4 PM", job: "Write the release notes", ask: "Write the release notes every Friday.",
      chat: [{ tool: ["branch", "Read 23 merged pull requests"] }, { say: "Writing up 2.5. Three things people will notice so far.", list: ["<b>Sign in</b> gives up after 8 seconds instead of hanging", "<b>EU totals</b> are right with a promo code", "<b>Search</b> stops asking on every key"] }],
      reply: "Sure. I will send you the draft before it goes out.",
    },
  };

  const ARTIFACTS = [
    { id: "tests", title: "Auth test report", meta: "14/14 passed · 1.8s", vis: "pass" },
    { id: "diff", title: "session.ts diff", meta: "+10 −1 · 2 files", vis: "diff" },
    { id: "preview", title: "Checkout preview", meta: "Safari · 1440×900", vis: "ui" },
    { id: "trace", title: "Latency trace", meta: "p95 8.2s → 0.4s", vis: "bars" },
  ];

  const INITIAL_TASKS = [
    { id: "t-safari", title: "Approve Safari checkout fix", sub: "Bug triage · ready to ship", stage: "need" },
    { id: "t-timeout", title: "Verify 8s login timeout", sub: "login-timeout · 14 tests pass", stage: "verify" },
    { id: "t-vat", title: "Check Germany 19% VAT rule", sub: "eu-tax · 11 tests pass", stage: "verify" },
  ];

  const INITIAL_INVITES = [
    { id: "inv-1", label: "Design review", role: "Chats", active: true },
    { id: "inv-2", label: "Stakeholder preview", role: "Viewer", active: true },
    { id: "inv-3", label: "Backend pairing", role: "Collaborator", active: true },
  ];

  const ROLE_INFO = {
    viewer: {
      name: "Viewer",
      desc: "Read-only chats & live previews. Cannot message, approve or open terminals.",
      badge: "Read-only browser view",
      msg: "Bug triage fixed the Safari first-tap bug and updated the checkout button preview. All 18 checkout checks passed.",
    },
    chats: {
      name: "Chats",
      desc: "Clean chat, live previews & 1-click approvals. Zero git or terminal clutter.",
      badge: "PM & Design surface",
      msg: "Bug triage is ready to ship the Safari checkout fix (+4 −1, 18 tests green). Approve right here without opening a terminal.",
    },
    collaborator: {
      name: "Collaborator",
      desc: "Full shared worktrees, inline diffs & PTY terminals alongside engineers.",
      badge: "Engineer workbench",
      msg: "Shared worktree safari-tap is active on host review-812. Inline diff and PTY terminal are unlocked for pair debugging.",
    },
  };

  // Interactive state
  const full = (t) => [{ me: t.ask }, ...t.chat];
  const threads = Object.fromEntries([...Object.entries(SPACES), ...Object.entries(BOTS)].map(([k, v]) => [k, v.ask ? full(v) : []]));
  const status = { login: "need", bugs: "need", tax: "done", search: "busy", checkout: "idle", notes: "busy", night: "done", docs: "done" };
  const notes = { login: [], tax: [], search: [] };
  const staged = {};
  let at = { id: "bugs", tab: "chat" };
  let mode = "fast"; // fast | artifacts | invite | studio
  let shown = "threads"; // threads | projects
  let drawerTab = "artifacts"; // artifacts | tasks
  let modelIdx = 0;
  let effortIdx = 2; // High
  let citedIds = [];
  let tasks = INITIAL_TASKS.map((t) => ({ ...t }));
  let invites = INITIAL_INVITES.map((x) => ({ ...x }));
  let inviteRole = "chats";
  let inviteApproved = false;
  let gateApproved = { bugs: false, login: false };
  let cloudMode = true;
  let button = false;
  let pop = 0;

  const DARK_THEMES = new Set(["studio-dark", "midnight"]);
  const themeBar = $("[data-themes]");

  app.innerHTML = `
    <aside class="a-side">
      <div class="a-top">${ic("fox", "fox")}${ic("more")}<button type="button" data-do="side" aria-label="Close the sidebar">${ic("lpanel")}</button><span class="a-gap"></span>${ic("back", "dim")}${ic("fwd", "dim")}</div>
      <p class="a-item a-search">${ic("search")}Search</p>
      <div class="a-lists"><button type="button" data-list="threads" aria-pressed="true">Threads<i></i></button><button type="button" data-list="projects" aria-pressed="false">Projects</button></div>
      <div class="a-body" data-threads></div>
      <div class="a-body" data-projects hidden>
        <p class="a-label">Bots${ic("search")}${ic("plus")}</p>
        <div data-bots></div>
        <hr />
        <p class="a-label">Projects${ic("plus")}</p>
        <p class="a-repo">${DIR}idyll</p>
        <div data-spaces></div>
      </div>
      <div class="a-foot">${ic("list")}${ic("cal")}${ic("phone")}<span class="a-gap"></span>${ic("cross")}${ic("gear")}<img class="a-me" src="./assets/marks/M1.webp" width="256" height="256" alt="" draggable="false" /></div>
    </aside>
    <div class="a-main"><div class="a-tabs" data-tabs></div><div class="a-view" data-view></div></div>
    <div class="a-main a-side2" data-beside hidden><div class="a-tabs"><button type="button" class="is-on">${ic("diff")}<span>All changes</span></button>${ic("plus")}<span class="a-gap"></span>${ic("more")}</div><div class="a-view" data-diffs></div></div>
    <aside class="a-right" data-right></aside>
    <div class="a-bar"><button type="button" class="a-used" data-do="usage" aria-expanded="false">Used${[["claude", 42, "2h 48m", 59, "4d 6h"], ["codex", 33, "3h 12m", 22, "3d 8h"], ["grok", 12, "4h", 64, "1d 16h"]].map(([a, d, dt, w, wt]) => `<span>${ic(a, `ag ${a}`)}<s><i data-w="${d}"></i></s><b>${d}% ${dt}</b><small>· ${w}% ${wt}</small></span>`).join("")}</button>${ic("refresh")}<span class="a-gap"></span><button type="button" class="a-cloud-pill is-cloud" data-do="cloud" aria-label="Toggle local or cloud computer"><i></i><span data-cloud-label>cloud: review-812 · 4c 8GB</span></button>${ic("activity")}<span class="a-dots"><button type="button" data-do="light" aria-label="Calm Light theme" aria-pressed="false"></button><button type="button" data-do="dark" aria-label="Studio Dark theme" aria-pressed="true"></button></span></div>
    <div class="a-usage" data-usage hidden>${[["claude", "Claude", 42, "2h", 59, "4d"], ["codex", "Codex", 33, "3h", 22, "3d"], ["grok", "Grok", 12, "4h", 64, "1d"]].map(([a, n, d, dt, w, wt]) => `<p>${ic(a, `ag ${a}`)}<b>${n}</b></p>${[["5 hours", d, dt], ["Week", w, wt]].map(([l, v, t]) => `<div><span>${l}</span><s><i data-w="${v}"></i></s><b>${v}%</b><small>resets in ${t}</small></div>`).join("")}`).join("")}</div>
    <svg class="cursor" data-cursor viewBox="0 0 24 24" aria-hidden="true"><path d="M5 2.5v16.2l4.2-4.1 2.7 6.3 2.9-1.2-2.7-6.2h5.9z"/></svg>`;

  app.classList.add("is-ready");
  app.removeAttribute("aria-hidden");
  const view = $("[data-view]", app);
  $$("[data-w]", app).forEach((x) => { x.style.width = `${x.dataset.w}%`; });
  const roomy = matchMedia("(min-width: 900px)");
  const isBeside = () => mode === "studio" && roomy.matches && Boolean(SPACES[at.id]?.code.length);
  const diffs = $("[data-diffs]", app);
  const phone = $("[data-hand]");
  const cursor = $("[data-cursor]", app);
  const put = (q, html) => { $(q, app).innerHTML = html; };
  const isBot = (id) => id in BOTS;

  const applyTheme = (name) => {
    const isDark = DARK_THEMES.has(name);
    app.dataset.theme = name;
    app.classList.toggle("is-dark", isDark);
    if (themeBar) {
      $$("[data-theme-pick]", themeBar).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.themePick === name)));
    }
    $$(".a-dots button", app).forEach((b) => {
      const darkBtn = b.dataset.do === "dark";
      b.setAttribute("aria-pressed", String(darkBtn === isDark));
    });
  };
  if (themeBar) {
    themeBar.addEventListener("click", (e) => {
      const b = e.target.closest("[data-theme-pick]");
      if (b) { applyTheme(b.dataset.themePick); }
    });
  }
  applyTheme(app.dataset.theme || "studio-dark");

  const paint = (s) => esc(s)
    .replace(/(\/\/.*$)|('[^']*'|`[^`]*`)|\b(import|from|export|async|function|for|let|const|return|if|throw|new|await|null)\b|\b(\d[\d_]*)\b/g, (m, c, str, key, num) => `<span class="${c ? "c-com" : str ? "c-str" : key ? "c-key" : "c-num"}">${m}</span>`);
  const count = (a, d) => `<span class="a-count">${a ? `<b>+${a}</b>` : ""}${d ? `<i>-${d}</i>` : ""}</span>`;
  const last = (id) => threads[id].findLast((m) => m.say)?.say ?? (SPACES[id] || BOTS[id]).ask;

  const openList = (list) => {
    shown = list;
    $("[data-threads]", app).hidden = list !== "threads";
    $("[data-projects]", app).hidden = list !== "projects";
    $$("[data-list]", app).forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.list === list)));
    put("[data-threads]", "");
    put("[data-bots]", "");
    put("[data-spaces]", "");
    drawSide();
  };

  const drawSide = () => {
    app.classList.toggle("is-bots", isBot(at.id));
    app.classList.toggle("is-artifacts", mode === "artifacts");
    if (shown === "threads") { return drawThreads(); }
    put("[data-bots]", Object.entries(BOTS).map(([id, b]) => `<button type="button" class="a-bot ${at.id === id ? "is-on" : ""}" data-go="${id}">${face(b.face)}<span><b>${b.name}<em>${b.busy ? '<i class="a-spin"></i>' : b.when}</em></b><small>${esc(b.snip)}</small></span></button>`).join(""));
    const row = (id, w) => {
      const st = status[id];
      return `<button type="button" class="a-ws ${at.id === id ? "is-on" : ""} ${st === "need" ? "is-new" : ""} ${st === "idle" ? "is-idle" : ""}" data-go="${id}"><i class="a-face">${badge(id)}${st === "need" ? '<span class="a-need-dot"></span>' : st === "busy" ? "<u></u>" : ""}</i><span><b>${w.name}</b>${st === "busy" ? '<i class="a-spin"></i>' : `${w.web ? ic("plug", "a-port") : ""}<em>${w.when}</em>`}</span>${w.ask ? `<small>${ic(w.agent, `ag ${w.agent}`)}<span>${esc(last(id))}</span></small>` : ""}</button>`;
    };
    put("[data-spaces]", Object.entries(SPACES).map(([id, w]) => row(id, w)).join(""));
  };

  const drawThreads = () => {
    const talk = (id) => {
      const w = SPACES[id];
      const st = status[id];
      return `<button type="button" class="a-talk ${at.id === id ? "is-on" : ""}" data-go="${id}"><i class="a-face ${w ? "" : "is-bot"}">${w ? badge(id) : face(BOTS[id].face)}${st === "need" ? '<span class="a-need-dot"></span>' : st === "busy" ? "<u></u>" : ""}</i><span><b>${esc((w || BOTS[id]).ask)}</b><small>${esc(last(id))}</small><em>${ic(w ? w.agent : "claude", `ag ${w ? w.agent : "claude"}`)}${w ? w.name : BOTS[id].name}</em></span></button>`;
    };
    const ids = ["bugs", "login", "search", "notes", "tax", "night", "docs"];
    const need = ids.filter((id) => status[id] === "need");
    const busy = ids.filter((id) => status[id] === "busy");
    const done = ids.filter((id) => status[id] !== "need" && status[id] !== "busy");
    const sections = [
      ["Needs You", need, true],
      ["Working", busy, false],
      ["Done", done, false],
    ];
    put("[data-threads]", sections.map(([name, list, urgent]) => list.length ? `<p class="a-label ${urgent ? "is-need" : ""}">${name}<em>${list.length}</em></p>${list.map(talk).join("")}` : "").join(""));
  };

  const opener = `<button type="button" class="a-open" data-do="side" aria-label="Open the sidebar">${ic("lpanel")}</button>`;
  const drawTabs = () => {
    if (mode === "invite") {
      return put("[data-tabs]", `${opener}<button type="button" class="is-on">${ic("share")}<span>Team invite · idyll</span></button><button type="button" data-mode="fast">${ic("chats")}<span>Back to chat</span></button><span class="a-gap"></span>${ic("more")}`);
    }
    if (isBot(at.id)) {
      return put("[data-tabs]", `${opener}<button type="button" class="is-on">${face(BOTS[at.id].face)}<span>${BOTS[at.id].name}</span></button>${ic("plus")}<span class="a-gap"></span>${ic("more")}`);
    }
    const w = SPACES[at.id];
    const front = isBeside() && at.tab === "diff" ? "chat" : at.tab;
    const tab = (id, icon, label) => `<button type="button" class="${front === id ? "is-on" : ""}" data-tab="${id}">${icon}<span>${label}</span></button>`;
    put("[data-tabs]", `${opener}${tab("term", ic("term", "ag"), "Terminal") + (w.web ? tab("web", ic("globe"), "Idyll checkout") : tab("chat", ic(w.agent, `ag ${w.agent}`), esc(w.ask)) + (isBeside() ? "" : tab("diff", ic("diff"), `${w.file} (diff)`)))}${ic("plus")}<span class="a-gap"></span>${ic("more")}`);
  };

  const bubble = (m) => {
    if (m.me) { return `<p class="m-me">${esc(m.me)}</p>`; }
    if (m.tool) { return `<p class="m-tool">${ic(m.tool[0], m.tool[0] === "term" ? "ag" : "")}<span>${esc(m.tool[1])}</span>${m.busy ? "" : m.tool[2] ? `<em>${m.tool[2]}</em>` : ic("check")}</p>`; }
    if (m.files) { return `<div class="m-files"><p>${m.files.length} changed file${m.files.length > 1 ? "s" : ""}</p>${m.files.map(([n, d, a, r]) => `<button type="button" data-tab="diff">${ic("filecode")}<code>${n}</code><small>${d}</small>${count(a, r)}${ic("right")}</button>`).join("")}</div>`; }
    const tag = m.ordered ? "ol" : "ul";
    return `<div class="m-say"><p data-words>${esc(m.say)}</p>${m.list ? `<${tag}>${m.list.map((l) => `<li>${l}</li>`).join("")}</${tag}>` : ""}${m.end ? `<p>${esc(m.end)}</p>` : ""}</div>`;
  };

  const gateCard = () => {
    if (at.id !== "bugs" && at.id !== "login") { return ""; }
    const approved = gateApproved[at.id];
    const title = at.id === "bugs" ? "Approve & ship pricing fix" : "Approve push to login-timeout";
    const detail = at.id === "bugs" ? "1 file changed (+2 −2) · all checks green" : "3 files changed (+13 −1) · 14/14 auth tests pass";
    return `<div class="a-gate ${approved ? "is-approved" : ""}"><div class="a-gate-info"><b>${title}</b><small>${detail}</small></div>${approved ? `<span class="a-gate-done">${ic("check")}Approved</span>` : `<div class="a-gate-actions"><button type="button" class="a-gate-btn" data-do="approve">${at.id === "bugs" ? "Approve & ship" : "Approve"}</button></div>`}</div>`;
  };

  const composer = () => {
    const w = SPACES[at.id];
    const pick = MODELS[modelIdx];
    const chips = citedIds.length
      ? `<div class="a-cites">${citedIds.map((id) => {
          const art = ARTIFACTS.find((a) => a.id === id);
          return art ? `<span class="a-cite-chip">Cite: ${esc(art.title)}<button type="button" data-uncite="${id}" aria-label="Remove citation">×</button></span>` : "";
        }).join("")}</div>`
      : "";
    const hostLabel = cloudMode ? "cloud: review-812" : "local: This Mac";
    return `<form class="a-ask" data-form>${chips}<input type="text" name="q" autocomplete="off" placeholder="Ask anything, @cite or /" aria-label="Message ${w ? AGENT[w.agent].name : BOTS[at.id].name}" /><div>${ic("plus")}<span class="a-pickers"><button type="button" class="a-pill-btn" data-do="model" aria-label="Switch model">${ic(pick.agent, `ag ${pick.agent}`)}<span>${pick.model}</span>${ic("chev")}</button><button type="button" class="a-pill-btn" data-do="effort" aria-label="Switch effort level"><span>Effort</span><span class="a-effort-tag">${EFFORTS[effortIdx]}</span></button></span><span class="a-gap"></span>${ic("mic", "dim")}<button type="submit" aria-label="Send">${ic("up")}</button></div></form><p class="a-where">${ic("server")}${hostLabel} ${ic("folder")}${w ? "idyll" : BOTS[at.id].name}${w ? ` ${ic("branch")}<code>${w.name}</code>` : ""}</p>`;
  };

  const chatView = () => `<div class="a-chat"><div class="a-log" data-log>${threads[at.id].map(bubble).join("")}${mode === "fast" ? gateCard() : ""}</div>${composer()}</div>`;
  const working = `<p class="m-work" data-work><i class="a-spin"></i>Working...</p>`;

  const termView = () => {
    const w = SPACES[at.id];
    const body = w.code.length ? [`<b>diff --git a/${w.dir}/${w.file} b/${w.dir}/${w.file}</b>`, ...w.code.slice(0, 14).map(([s, l]) => `<span class="${s === "+" ? "t-add" : s === "-" ? "t-del" : ""}">${s || " "} ${esc(l)}</span>`)] : ["<b>$ node server.mjs</b>", "ready on http://localhost:3000"];
    return `<div class="a-term" data-term><p><i>${w.name}</i> $ <span data-cmd>${w.code.length ? "git diff" : "pnpm dev"}</span></p><div data-out>${body.map((l) => `<p>${l}</p>`).join("")}</div><p data-end><i>${w.name}</i> $ <span class="caret"></span></p></div>`;
  };

  const diffView = () => {
    const w = SPACES[at.id];
    let n = 0;
    const lines = w.code.map(([s, l], i) => {
      if (s !== "-") { n += 1; }
      const note = notes[at.id].find((x) => x.i === i);
      return `<div class="d-line ${s === "+" ? "is-add" : s === "-" ? "is-del" : ""}"><button type="button" data-line="${i}" aria-label="Add a note on line ${n}">${ic("plus")}</button><i>${s === "-" ? "" : n}</i><code>${paint(l) || " "}</code></div>${note ? `<div class="d-note">${note.text === null ? `<form data-note="${i}"><input type="text" name="q" autocomplete="off" placeholder="Add a note for the AI" aria-label="Note for the AI" /><button type="submit">Add note</button></form>` : `<p>${ic("note")}${esc(note.text)}</p>`}</div>` : ""}`;
    }).join("");
    const ready = notes[at.id].filter((x) => x.text !== null).length;
    const head = (path, code) => `<p class="d-file">${ic("chev")}<code>${path}</code>${count(code.filter(([s]) => s === "+").length, code.filter(([s]) => s === "-").length)}</p>`;
    const rest = (w.more || []).map(([path, code]) => `${head(path, code)}${code.map(([s, l], i) => `<div class="d-line ${s === "+" ? "is-add" : ""}"><i>${i + 1}</i><code>${paint(l)}</code></div>`).join("")}`).join("");
    const files = 1 + (w.more || []).length;
    return `<div class="a-diff"><p class="d-path"><code>${files} changed file${files > 1 ? "s" : ""} vs main</code>${ic("cols")}${ic("up")}${ic("down")}</p><div class="d-code">${head(`${w.dir}/${w.file}`, w.code)}${lines}${rest}</div>${ready ? `<div class="d-send"><span>${ready} note${ready > 1 ? "s" : ""}</span><button type="button" data-do="send">${ic(w.agent, `ag ${w.agent}`)}Send to ${AGENT[w.agent].name}</button></div>` : ""}</div>`;
  };

  const webView = () => `<div class="a-web"><div class="w-bar">${ic("back", "dim")}${ic("fwd", "dim")}${ic("refresh")}<span>${ic("globe")}localhost:3000</span><b class="${pop ? "is-on" : ""}">${ic("point")}</b>${ic("more")}</div>
    <div class="w-page ${pop ? "is-picking" : ""}"><p class="w-head"><b>idyll</b><span>Bag (2)</span></p><div class="w-card"><h4>Shipping address</h4><p><span>Full name</span><b>Jordan Lee</b></p><p><span>Street</span><b>Torstrasse 120</b></p><p class="w-total"><span>Total</span><b>€84.00</b></p><button type="button" data-do="pick" class="w-pay ${button ? "is-green" : ""}">${button ? "Pay €84.00" : "Continue to payment"}</button>
    ${pop === 2 ? `<form class="w-pop" data-pop><p><code>button</code>${button ? "Pay €84.00" : "Continue to payment"}</p><input type="text" name="q" autocomplete="off" placeholder="Describe what the agent should change here..." aria-label="What should change" /><div><button type="button" data-do="unpick">Cancel</button><button type="submit">${ic("note")}Add</button></div></form>` : ""}</div>
    <div class="w-tools"><span class="is-on">${ic("note")}Annotate</span><span>${ic("cross")}Grab</span></div><p class="w-toast" data-toast hidden></p></div></div>`;

  const inviteView = () => {
    const info = ROLE_INFO[inviteRole];
    const url = `https://ceruden.com/share/idyll-9k2a?role=${inviteRole}`;
    let surface = "";
    if (inviteRole === "viewer") {
      surface = `<div class="inv-pmsg"><strong>Live thread preview</strong>${esc(info.msg)}</div><div class="inv-pfoot"><span>Viewing as <b>Viewer</b> · Read-only (no send, approve, or terminal)</span></div>`;
    } else if (inviteRole === "chats") {
      surface = `<div class="inv-pmsg"><strong>Bug triage · Ready for approval</strong>${esc(info.msg)}</div><div class="inv-pfoot"><span>Clean browser chat: zero git or terminal jargon</span><button type="button" class="a-gate-btn" data-do="inv-approve">${inviteApproved ? "Approved ✓" : "Approve & deploy"}</button></div>`;
    } else {
      surface = `<div class="inv-pmsg"><strong>Shared worktree · safari-tap</strong>${esc(info.msg)}</div><div class="inv-pcode">$ pnpm test checkout: 18 passed (1.4s)<br/>+ onPointerUp={handleCheckoutTap} // Safari fix</div><div class="inv-pfoot"><span>Full Collaborator access · isolated worktree &amp; PTY terminal</span></div>`;
    }
    return `<div class="a-invite">
      <div class="inv-head"><div><h4>Share workspace with one link</h4><p>Teammates open it straight in their browser, with no signup or install required.</p></div><div class="inv-badges"><span>No account required</span><span>Host-window isolated</span><span>Instant revoke</span></div></div>
      <div class="inv-roles" role="group" aria-label="Invite role">${Object.entries(ROLE_INFO).map(([k, v]) => `<button type="button" class="inv-role" data-role="${k}" aria-pressed="${inviteRole === k}"><b>${v.name}</b><span>${v.desc}</span></button>`).join("")}</div>
      <div class="inv-link"><code>${url}</code><button type="button" class="inv-copy" data-do="copy-invite">Copy invite link</button></div>
      <div class="inv-preview">
        <div class="inv-pbar">${ic("globe")}<span>Browser view · ${info.name}</span><span class="a-gap"></span><b>${info.badge}</b></div>
        <div class="inv-pbody">${surface}</div>
      </div>
    </div>`;
  };

  const renderArtVis = (kind) => {
    if (kind === "pass") { return `<div class="r-art-vis"><div class="r-vis-pass"><span>PASS</span><span>14/14</span></div><div class="r-vis-meter"></div></div>`; }
    if (kind === "diff") { return `<div class="r-art-vis r-vis-diff"><span class="d-add"></span><span class="d-del"></span><span class="d-add2"></span></div>`; }
    if (kind === "ui") { return `<div class="r-art-vis r-vis-ui"><i></i><b></b></div>`; }
    return `<div class="r-art-vis"><div class="r-vis-bars"><span class="b1"></span><span class="b2"></span><span class="b3"></span><span class="b4"></span><span class="b5"></span></div></div>`;
  };

  const drawRight = () => {
    if (mode === "artifacts") {
      const needCount = tasks.filter((t) => t.stage === "need").length;
      const verifyCount = tasks.filter((t) => t.stage === "verify").length;
      const pending = needCount + verifyCount;
      const seg = `<div class="r-seg" role="group" aria-label="Right drawer"><button type="button" data-drawer="artifacts" aria-pressed="${drawerTab === "artifacts"}">Artifacts</button><button type="button" data-drawer="tasks" aria-pressed="${drawerTab === "tasks"}">Tasks${pending ? `<em>${pending}</em>` : ""}</button></div>`;
      const pills = `<div class="r-pipe-pills"><span class="r-pipe-pill is-need">Needs You · ${needCount}</span><span class="r-pipe-pill is-verify">To Verify · ${verifyCount}</span></div>`;
      if (drawerTab === "artifacts") {
        const cards = ARTIFACTS.map((a) => {
          const on = citedIds.includes(a.id);
          return `<div class="r-art-card">${renderArtVis(a.vis)}<h5>${a.title}</h5><small>${a.meta}</small><button type="button" class="r-cite ${on ? "is-cited" : ""}" data-cite="${a.id}">${on ? "Cited ✓" : "+ Cite"}</button></div>`;
        }).join("");
        return put("[data-right]", `${seg}${pills}<div class="r-art-grid">${cards}</div>`);
      }
      const rows = tasks.map((t) => {
        const label = t.stage === "need" ? "Needs You" : t.stage === "verify" ? "To Verify" : "Done";
        const cls = t.stage === "need" ? "is-need" : t.stage === "verify" ? "is-verify" : "is-done";
        const action = t.stage === "need" ? "Approve" : t.stage === "verify" ? "Mark verified" : "";
        return `<div class="r-task"><div class="r-task-top"><span class="r-task-badge ${cls}">${label}</span></div><b>${esc(t.title)}</b><small>${esc(t.sub)}</small>${action ? `<button type="button" class="r-task-btn" data-task-done="${t.id}">${action}</button>` : ""}</div>`;
      }).join("");
      return put("[data-right]", `${seg}${pills}<div class="r-task-list">${rows}</div>`);
    }

    if (mode === "invite") {
      const list = invites.map((x) => `<div class="r-inv-row"><div><b>${esc(x.label)}</b><small>${x.role} · ${x.active ? "Active link" : "Revoked"}</small></div>${x.active ? `<button type="button" class="r-revoke" data-revoke="${x.id}">Revoke</button>` : ""}</div>`).join("");
      return put("[data-right]", `<div class="r-tabs"><b>${ic("share")}Active links</b></div>${list}<div class="r-fast-card"><b>Host-enforced roles</b><p>Permissions are enforced on the host daemon, not hidden in the UI. Revoking cuts off access immediately.</p></div>`);
    }

    if (mode === "fast") {
      const needTotal = Object.values(status).filter((s) => s === "need").length;
      return put("[data-right]", `<div class="r-tabs"><b>${ic("home")}Workspace</b></div>
        <div class="r-fast-card"><b>Zero-subscription launch</b><p>Start free: no account or API key needed to try. Link Claude Code, Codex, Antigravity, Gemini, OpenCode, Grok or 41 more in 1 click.</p></div>
        <div class="r-fast-card"><b>Needs You first (${needTotal})</b><p>Agents pause at real approval gates and bubble straight to the top of Threads. One unified window, zero mode switching.</p></div>
        <button type="button" class="r-switch-studio" data-mode="studio">Inspect diffs &amp; terminals →</button>`);
    }

    // Workbench mode
    if (isBot(at.id)) {
      const b = BOTS[at.id];
      return put("[data-right]", `<div class="r-tabs"><b>${ic("home")}Home</b>${ic("plug")}${ic("chats")}${ic("files")}</div><div class="r-bot">${face(b.face)}<span><b>${b.name}</b><small>Runs your Claude Code</small></span></div><p class="r-label">Automations</p><p class="r-row">${ic("cal")}<span>${b.job}</span><small>${b.next}</small></p><p class="r-row">${ic("moon")}<span>Tidy memory</span><small>Nightly</small></p><p class="r-row">${ic("eye")}<span>Look around</span><small>Tue 8 AM</small></p>`);
    }
    const w = SPACES[at.id];
    const sc = at.tab === "diff" || at.tab === "term" || isBeside();
    const tabs = `<div class="r-tabs r-icons"><span class="${sc ? "" : "is-on"}">${ic("files")}</span>${ic("agents")}<span class="${sc ? "is-on" : ""}">${ic("branch")}</span>${ic("checks")}</div>`;
    if (!sc) {
      return put("[data-right]", `${tabs}<p class="r-head"><b>idyll</b>${ic("search")}${ic("refresh")}${ic("more")}</p>${["public", "src", "tests"].map((f) => `<p class="r-file ${f === "src" ? "is-mod" : ""}">${ic("right")}${ic("folder")}${f}${f === "src" ? "<em>M</em>" : ""}</p>`).join("")}${[["filebox", "package.json"], ["filetext", "README.md"], ["filecode", "server.mjs"]].map(([i, f]) => `<p class="r-file r-leaf">${ic(i)}${f}</p>`).join("")}`);
    }
    const s = staged[at.id];
    put("[data-right]", `${tabs}<p class="r-branch">${ic("branch")}<code>${w.name}</code></p><div class="r-msg ${s ? "has" : ""}">${s ? "Stop login hanging on slow networks" : "Message"}</div><button type="button" class="r-stage" data-do="stage" ${s === 2 ? "disabled" : ""}>${s === 2 ? `${ic("check")}Pull request open` : s ? "Commit and open pull request" : `${ic("plus")}Stage All`}</button><p class="r-label">${s ? "Staged" : "Changes"} ${w.changes.length}</p>${w.changes.map(([n, d, a, r, k]) => `<p class="r-file r-leaf ${n === w.file && at.tab === "diff" ? "is-on" : ""}">${ic("filecode", k === "U" ? "is-new" : "is-mod")}${n}<small>${d}</small>${count(a, r)}<em class="${k === "U" ? "is-new" : ""}">${k}</em></p>`).join("")}`);
  };

  let onPhone = "bugs";
  const drawPhone = () => {
    if (!phone) { return; }
    if (threads[at.id]?.length || SPACES[at.id]?.ask || isBot(at.id)) { onPhone = at.id; }
    const w = SPACES[onPhone] || BOTS[onPhone];
    const said = threads[onPhone].filter((m) => !m.files).slice(-5);
    phone.innerHTML = `<div class="h-in"><p class="h-top"><b>9:41</b><i></i><span></span></p><p class="h-name">${ic("back")}<span>${SPACES[onPhone] ? badge(onPhone) : face(w.face)}<b>${w.name}</b></span>${ic("more")}</p><div class="h-log">${said.map(bubble).join("")}</div><p class="h-ask">Ask anything${ic("mic")}</p></div>`;
  };

  const drawCloudPill = () => {
    const pill = $('[data-do="cloud"]', app);
    const lbl = $("[data-cloud-label]", app);
    if (!pill || !lbl) { return; }
    pill.classList.toggle("is-cloud", cloudMode);
    lbl.textContent = cloudMode ? "cloud: review-812 · 4c 8GB" : "local: This Mac";
  };

  const drawView = () => {
    const beside = isBeside();
    $("[data-beside]", app).hidden = !beside;
    app.classList.toggle("is-beside", beside);
    const held = beside ? $(".d-code", diffs)?.scrollTop ?? 0 : 0;
    diffs.innerHTML = beside ? diffView() : "";
    if (mode === "invite") {
      view.innerHTML = inviteView();
    } else {
      view.innerHTML = isBot(at.id) || at.tab === "chat" || (beside && at.tab === "diff") ? chatView() : at.tab === "term" ? termView() : at.tab === "diff" ? diffView() : webView();
    }
    if (beside && $(".d-code", diffs)) { $(".d-code", diffs).scrollTop = held; }
    drawPhone();
    drawCloudPill();
    const log = $("[data-log]", view);
    if (log) { log.scrollTop = log.scrollHeight; }
    const note = $(".d-note:last-of-type", app) || $(".d-note", app);
    const code = note && $(".d-code", app);
    if (code) { code.scrollTop = Math.max(0, note.offsetTop - code.clientHeight + 130); }
  };

  const draw = () => { drawSide(); drawTabs(); drawView(); drawRight(); };
  const go = (id, tab) => {
    pop = 0;
    at = { id, tab: tab || (SPACES[id]?.web ? "web" : "chat") };
    draw();
  };

  const setMode = (nextMode) => {
    mode = nextMode;
    if (nextMode === "fast") {
      if (shown !== "threads") { openList("threads"); }
      go("bugs", "chat");
    } else if (nextMode === "artifacts") {
      if (shown !== "threads") { openList("threads"); }
      drawerTab = "artifacts";
      go("login", "chat");
    } else if (nextMode === "invite") {
      if (shown !== "projects") { openList("projects"); }
      go("bugs", "chat");
    } else {
      if (shown !== "projects") { openList("projects"); }
      go("login", "chat");
    }
  };

  // Tour timing
  let visible = false;
  let held = false;
  let run = 0;
  let spent = 0;
  const STOP = Symbol("stop");
  const waiter = (mine) => (ms) => new Promise((done, stop) => {
    let lastTs = performance.now();
    const tick = (nowTs) => {
      if (mine !== run) { return stop(STOP); }
      const dt = Math.min(nowTs - lastTs, 60);
      lastTs = nowTs;
      if (visible && !held) { ms -= dt; spent += dt; meter(); }
      if (ms <= 0) { done(); } else { requestAnimationFrame(tick); }
    };
    requestAnimationFrame(tick);
  });

  const say = async (m, id, wait) => {
    threads[id].push(m);
    const log = $("[data-log]", view);
    if (!log) { return; }
    log.insertAdjacentHTML("beforeend", bubble(m));
    const el = log.lastElementChild;
    el.classList.add("is-in");
    log.scrollTop = log.scrollHeight;
    const words = m.say && $("[data-words]", el);
    if (!words) { return; }
    const all = m.say.split(" ");
    for (let i = 1; i <= all.length; i += 1) { words.textContent = all.slice(0, i).join(" "); await wait(22); }
  };

  const aim = async (target, wait, dx = 0.5, dy = 0.55) => {
    const el = typeof target === "string" ? $(target, app) : target;
    if (!el || !el.offsetParent) { cursor.classList.remove("is-on"); return el; }
    const a = app.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    cursor.classList.add("is-on");
    cursor.style.transform = `translate(${b.left - a.left + b.width * dx}px, ${b.top - a.top + b.height * dy}px)`;
    await wait(680);
    cursor.classList.add("is-down");
    await wait(120);
    cursor.classList.remove("is-down");
    return el;
  };

  const type = async (el, text, wait) => {
    if (!el) { return; }
    for (let i = 1; i <= text.length; i += 1) { el.value === undefined ? (el.textContent = text.slice(0, i)) : (el.value = text.slice(0, i)); await wait(26); }
  };

  const answer = async (text, wait, reply) => {
    const id = at.id;
    const box = $("[data-form] input", view);
    if (box) { box.value = ""; }
    await say({ me: text }, id, wait);
    $("[data-log]", view)?.insertAdjacentHTML("beforeend", working);
    await wait(750);
    $("[data-work]", view)?.remove();
    await say({ say: reply }, id, wait);
  };

  const sendNotes = async (wait) => {
    const id = at.id;
    const text = notes[id].map((n) => n.text).filter(Boolean).join(". ");
    notes[id] = [];
    go(id, "chat");
    await say({ me: text }, id, wait);
    $("[data-log]", view)?.insertAdjacentHTML("beforeend", working);
    await wait(800);
    $("[data-work]", view)?.remove();
    await say({ say: "Done. Updated that line and re-ran all 14 auth tests." }, id, wait);
    await wait(700);
    if (at.id === id) { go(id, "diff"); }
  };

  const repaint = async (text, wait) => {
    pop = 0; drawView();
    const toast = $("[data-toast]", view);
    toast.hidden = false;
    toast.innerHTML = `<i class="a-spin"></i>${esc(text)}`;
    await wait(1000);
    button = !button; drawView();
  };

  // 4 product scenes matching the 4 demo tabs
  const SCENES = [
    // 0: Workspace
    async (wait) => {
      gateApproved = { bugs: false, login: false };
      status.bugs = "need"; status.login = "need";
      modelIdx = 0; effortIdx = 2;
      setMode("fast");
      await wait(1200);
      await aim('[data-do="effort"]', wait);
      effortIdx = 3; drawView();
      await wait(900);
      await aim('[data-do="approve"]', wait);
      gateApproved.bugs = true; status.bugs = "done"; draw();
      await wait(1500);
      await aim('[data-go="login"]', wait, 0.4);
      go("login", "chat");
      await wait(2200);
    },
    // 1: Artifacts & Tasks
    async (wait) => {
      citedIds = [];
      tasks = INITIAL_TASKS.map((t) => ({ ...t }));
      setMode("artifacts");
      await wait(1100);
      await aim('[data-cite="tests"]', wait);
      citedIds = ["tests"]; draw();
      await wait(1000);
      await aim('[data-cite="diff"]', wait);
      citedIds = ["tests", "diff"]; draw();
      await wait(1200);
      await aim('[data-drawer="tasks"]', wait);
      drawerTab = "tasks"; drawRight();
      await wait(1400);
      await aim('[data-task-done="t-timeout"]', wait);
      tasks = tasks.map((t) => (t.id === "t-timeout" ? { ...t, stage: "done" } : t));
      drawRight();
      await wait(1400);
      drawerTab = "artifacts"; drawRight();
      await wait(900);
    },
    // 2: Team Invite
    async (wait) => {
      inviteRole = "chats";
      inviteApproved = false;
      invites = INITIAL_INVITES.map((x) => ({ ...x }));
      setMode("invite");
      await wait(1100);
      await aim('[data-role="viewer"]', wait);
      inviteRole = "viewer"; drawView();
      await wait(1500);
      await aim('[data-role="collaborator"]', wait);
      inviteRole = "collaborator"; drawView();
      await wait(1500);
      await aim('[data-role="chats"]', wait);
      inviteRole = "chats"; drawView();
      await wait(900);
      await aim('[data-do="inv-approve"]', wait);
      inviteApproved = true; drawView();
      await wait(1700);
    },
    // 3: Workbench
    async (wait) => {
      notes.login = []; delete staged.login; cloudMode = true;
      setMode("studio");
      await wait(900);
      await aim('[data-tab="term"]', wait);
      go("login", "term");
      await wait(1500);
      await aim('[data-tab="chat"]', wait);
      go("login", "chat");
      await wait(800);
      const lineBtn = $('[data-line="20"]', app);
      if (lineBtn) {
        const row = lineBtn.parentElement;
        $(".d-code", app).scrollTop = Math.max(0, row.offsetTop - $(".d-code", app).clientHeight + 60);
        await aim('[data-line="20"]', wait, 0.6);
        notes.login = [{ i: 20, text: null }]; drawView();
        await wait(300);
        await type($("[data-note] input", app), "Log remaining retry count", wait);
        notes.login = [{ i: 20, text: "Log remaining retry count" }]; drawView();
        await wait(600);
        await aim('[data-do="send"]', wait);
        await sendNotes(wait);
      }
      await aim('[data-do="stage"]', wait);
      staged.login = 1; drawRight();
      await wait(700);
      await aim('[data-do="stage"]', wait);
      staged.login = 2; drawRight();
      await wait(1700);
    },
  ];
  const LENGTH = [9500, 10500, 10000, 12500];
  const MODES = ["fast", "artifacts", "invite", "studio"];
  const openUsage = (on) => { $("[data-usage]", app).hidden = !on; $("[data-do=usage]", app).setAttribute("aria-expanded", String(on)); };

  const tabs = $$("[role=tab]", tour);
  const pause = $("[data-pause]");
  let now = 0;
  let playing = false;
  const meter = () => { if (!playing) { return; } const b = $("i", tabs[now]); if (b) { b.style.transform = `scaleX(${Math.min(1, spent / LENGTH[now])})`; } };
  const mark = (i) => {
    now = i;
    tabs.forEach((t, k) => { t.setAttribute("aria-selected", String(k === i)); t.tabIndex = k === i ? 0 : -1; $("i", t).style.transform = "scaleX(0)"; });
    const t = tabs[i];
    if (tour.scrollWidth > tour.clientWidth) { tour.scrollTo({ left: t.offsetLeft - (tour.clientWidth - t.offsetWidth) / 2, behavior: still ? "auto" : "smooth" }); }
  };
  const label = () => { $("span", pause).textContent = playing && !held ? "Pause" : "Play"; pause.classList.toggle("is-paused", !playing || held); };
  const settle = () => {
    for (const [k, v] of Object.entries({ ...SPACES, ...BOTS })) { if (v.ask && threads[k].length < v.chat.length + 1) { threads[k] = full(v); } }
    cursor.classList.remove("is-on");
  };

  const start = async (i) => {
    run += 1;
    const mine = run;
    held = false; playing = true; spent = 0;
    openUsage(false); app.classList.remove("no-side", "is-over");
    settle(); mark(i); label();
    app.classList.remove("is-mine");
    try {
      await SCENES[i](waiter(mine));
      if (mine === run) { start((i + 1) % SCENES.length); }
    } catch (e) { if (e !== STOP) { throw e; } }
  };

  const take = () => {
    if (!playing) { return; }
    run += 1; playing = false; held = false;
    const typed = $("input", view)?.value;
    settle(); draw();
    if (typed && $("input", view)) { $("input", view).value = typed; }
    app.classList.add("is-mine");
    label();
  };

  const show = (i) => {
    if (still) { mark(i); setMode(MODES[i]); }
    else { start(i); }
  };

  tabs.forEach((t, i) => {
    t.addEventListener("click", () => {
      mark(i);
      if (still) { setMode(MODES[i]); return; }
      take();
      setMode(MODES[i]);
    });
    t.addEventListener("keydown", (e) => {
      const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!d) { return; }
      e.preventDefault();
      const n = (i + d + tabs.length) % tabs.length;
      mark(n);
      take();
      setMode(MODES[n]);
      tabs[n].focus();
    });
  });

  // Everything a visitor can click inside the live workspace
  const free = () => { run += 1; return waiter(run); };
  const safe = (p) => p.catch((e) => { if (e !== STOP) { throw e; } });

  app.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || !app.contains(b) || b.type === "submit") { return; }
    const { go: to, tab, line, do: act, list, cite, uncite, drawer, taskDone, role, revoke, mode: nextMode } = b.dataset;

    if (act === "light" || act === "dark") {
      applyTheme(act === "dark" ? "studio-dark" : "calm-light");
      return;
    }
    if (act === "usage") { take(); return openUsage($("[data-usage]", app).hidden); }
    if (act === "side") { take(); app.classList.toggle(matchMedia("(max-width: 760px)").matches ? "is-over" : "no-side"); return; }
    if (list) { take(); openList(list); return; }
    if (!e.isTrusted) { return; }

    take();
    openUsage(false);

    if (nextMode) {
      const idx = MODES.indexOf(nextMode);
      if (idx !== -1) { mark(idx); }
      setMode(nextMode);
    } else if (to) {
      app.classList.remove("is-over");
      if (mode === "invite") { mode = "fast"; mark(0); }
      go(to);
    } else if (tab) {
      go(at.id, tab);
    } else if (act === "model") {
      modelIdx = (modelIdx + 1) % MODELS.length;
      drawView();
    } else if (act === "effort") {
      effortIdx = (effortIdx + 1) % EFFORTS.length;
      drawView();
    } else if (act === "approve") {
      gateApproved[at.id] = true;
      status[at.id] = "done";
      draw();
    } else if (act === "cloud") {
      cloudMode = !cloudMode;
      drawView();
    } else if (cite) {
      citedIds = citedIds.includes(cite) ? citedIds.filter((x) => x !== cite) : [...citedIds, cite];
      draw();
      $("[data-form] input", view)?.focus();
    } else if (uncite) {
      citedIds = citedIds.filter((x) => x !== uncite);
      draw();
    } else if (drawer) {
      drawerTab = drawer;
      drawRight();
    } else if (taskDone) {
      tasks = tasks.map((t) => (t.id === taskDone ? { ...t, stage: "done" } : t));
      drawRight();
    } else if (role) {
      inviteRole = role;
      drawView();
    } else if (act === "inv-approve") {
      inviteApproved = true;
      drawView();
    } else if (act === "copy-invite") {
      const url = `https://ceruden.com/share/idyll-9k2a?role=${inviteRole}`;
      navigator.clipboard?.writeText(url).catch(() => {});
      b.classList.add("is-done");
      b.textContent = "Copied ✓";
      setTimeout(() => { b.classList.remove("is-done"); b.textContent = "Copy invite link"; }, 1600);
    } else if (revoke) {
      invites = invites.map((x) => (x.id === revoke ? { ...x, active: false } : x));
      drawRight();
    } else if (line) {
      notes[at.id] = [...notes[at.id].filter((n) => n.text !== null && n.i !== Number(line)), { i: Number(line), text: null }];
      drawView();
      $("[data-note] input", app)?.focus();
    } else if (act === "send") {
      safe(sendNotes(free()));
    } else if (act === "stage") {
      staged[at.id] = (staged[at.id] || 0) + 1;
      drawRight();
    } else if (act === "pick") {
      pop = 2; drawView(); $("[data-pop] input", view)?.focus();
    } else if (act === "unpick") {
      pop = 0; drawView();
    }
  });

  app.addEventListener("focusin", (e) => { if (e.target.matches("input") && playing) { take(); $("input", view)?.focus({ preventScroll: true }); } });

  app.addEventListener("submit", (e) => {
    e.preventDefault();
    const form = e.target;
    const text = $("input", form).value.trim();
    if (!text) { return; }
    take();
    if (form.dataset.note) {
      notes[at.id] = notes[at.id].map((n) => (n.i === Number(form.dataset.note) ? { ...n, text } : n));
      drawView();
      $('[data-do="send"]', app)?.focus();
    } else if (form.matches("[data-pop]")) {
      safe(repaint(text, free()));
    } else {
      const citedNames = citedIds.map((id) => ARTIFACTS.find((a) => a.id === id)?.title).filter(Boolean);
      const sent = citedNames.length ? `[Cited: ${citedNames.join(", ")}] ${text}` : text;
      citedIds = [];
      $(".a-cites", view)?.remove();
      drawRight();
      const where = isBot(at.id) ? BOTS[at.id].name : `a real ${SPACES[at.id].name}`;
      const reply = isBot(at.id) && /^(yes|ok|sure|ship|please|go)/i.test(text)
        ? BOTS[at.id].reply
        : `This is the interactive homepage demo. Install Ceruden (free, no account needed) and ${where} would run that on your repo right away.`;
      safe(answer(sent, free(), reply));
    }
  });

  pause.hidden = still;
  pause.addEventListener("click", () => {
    if (playing) { held = !held; } else { return start(now); }
    label();
  });
  roomy.addEventListener("change", () => draw());

  setMode("fast");
  mark(0);
  seen(app, (on) => { visible = on; }, { threshold: 0.15 });
  if (still) { return; }
  let begun = false;
  seen(app, (on) => { if (on && !begun) { begun = true; start(0); } }, { threshold: 0.25 });
})();
