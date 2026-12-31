(() => {
  const root = document.documentElement;
  root.classList.add("js");
  const $ = (q, el = document) => el.querySelector(q);
  const $$ = (q, el = document) => Array.from(el.querySelectorAll(q));
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const seen = (el, fn, options) => new IntersectionObserver((entries) => fn(entries.at(-1).isIntersecting), options).observe(el);

  // Nav
  const nav = $("[data-nav]");
  const menu = $("[data-menu]");
  const sheet = $("#sheet");
  const stick = () => nav.classList.toggle("is-stuck", scrollY > 40);
  addEventListener("scroll", stick, { passive: true });
  stick();
  const openMenu = (open) => {
    sheet.hidden = !open;
    nav.classList.toggle("is-open", open);
    menu.setAttribute("aria-expanded", String(open));
    menu.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  };
  menu.addEventListener("click", () => openMenu(sheet.hidden));
  sheet.addEventListener("click", (e) => e.target.closest("a") && openMenu(false));
  addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !sheet.hidden) { openMenu(false); menu.focus(); }
  });
  matchMedia("(min-width: 861px)").addEventListener("change", () => openMenu(false));

  // Entrances, once
  $$("[data-in]").forEach((el) => {
    if (still) { return el.classList.add("is-in"); }
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) { return; }
      io.disconnect();
      el.classList.add("is-in");
    }, { threshold: el.matches(".card, .end-in") ? 0.35 : 0.15 });
    io.observe(el);
  });

  // Lit relief: the wordmark pressed into a cerulean wall, lit by a lamp that follows the pointer.
  const VERT = "attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}";
  const FRAG = `precision highp float;varying vec2 v;uniform sampler2D t;uniform vec2 r,l;uniform float w,q;uniform vec3 lo,mid,hi;
float h(vec2 u){return texture2D(t,u).r;}
float n(vec2 u){return fract(sin(dot(u,vec2(12.9898,78.233)))*43758.5453);}
void main(){vec2 u=vec2(v.x,1.-v.y);vec2 e=1.5/r;vec2 px=u*r;
float a=h(u);vec2 g=vec2(h(u+vec2(e.x,0.))-h(u-vec2(e.x,0.)),h(u+vec2(0.,e.y))-h(u-vec2(0.,e.y)));
float keep=mix(1.,smoothstep(.12,.5,length((u-vec2(.5,.3))*vec2(1.15,1.5))),q);
vec3 N=normalize(vec3(-g*3.2*keep,1.));
vec2 d=(l*r-px);float dist=length(d)/max(r.x,r.y);
vec3 L=normalize(vec3(d/max(r.x,r.y),.30));
float lamp=exp(-dist*dist*4.5);
float dif=max(dot(N,L),0.);float spec=pow(max(dot(N,normalize(L+vec3(0.,0.,1.))),0.),42.);
float sway=.5+.5*sin(u.x*2.6-u.y*1.7+w*.22);
vec3 c=mix(lo,mid,smoothstep(1.15,.0,u.y+.25*(sway-.5)));
c=mix(c,hi,lamp*.62);
c*=.60+.46*dif;c+=mix(hi,vec3(1.),.62)*spec*length(g)*lamp*1.5*keep;
c+=a*.035*keep;
c*=mix(1.,mix(.66,1.,smoothstep(.1,.62,length((u-vec2(.5,.36))*vec2(1.1,1.35)))),q);
c+=(n(px+fract(w))-.5)*.022;
gl_FragColor=vec4(c,1.);}`;
  const TONES = {
    sky: [[0.022, 0.3, 0.47], [0.045, 0.5, 0.74], [0.24, 0.75, 0.96]],
    ember: [[0.42, 0.12, 0.04], [0.72, 0.25, 0.08], [0.98, 0.52, 0.24]],
    dusk: [[0.16, 0.12, 0.42], [0.32, 0.26, 0.7], [0.66, 0.58, 1]],
    gold: [[0.72, 0.44, 0.05], [0.91, 0.65, 0.15], [1, 0.87, 0.48]],
    pine: [[0.03, 0.25, 0.16], [0.08, 0.42, 0.27], [0.4, 0.78, 0.54]],
    rose: [[0.36, 0.08, 0.22], [0.62, 0.16, 0.36], [0.95, 0.5, 0.66]],
    night: [[0.03, 0.06, 0.1], [0.06, 0.13, 0.21], [0.2, 0.42, 0.62]],
  };
  const relief = (box) => {
    let tone = TONES[box.dataset.tone] || TONES.sky;
    let text = box.dataset.word || "ceruden";
    const protect = "protect" in box.dataset;
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl", { antialias: false, alpha: false });
    if (!gl) { return; }
    const prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(prog, s);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { return; }
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const u = Object.fromEntries(["r", "l", "w", "q", "lo", "mid", "hi"].map((k) => [k, gl.getUniformLocation(prog, k)]));
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [k, val] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]]) { gl.texParameteri(gl.TEXTURE_2D, k, val); }

    const wall = () => {
      const W = box.clientWidth;
      const H = box.clientHeight;
      const k = Math.min(devicePixelRatio || 1, 1.5, 2400 / W);
      canvas.width = Math.round(W * k);
      canvas.height = Math.round(H * k);
      const c = document.createElement("canvas");
      c.width = canvas.width;
      c.height = canvas.height;
      const x = c.getContext("2d");
      x.fillStyle = "#000";
      x.fillRect(0, 0, c.width, c.height);
      const size = Math.max(84, Math.min(190, W * 0.125)) * k;
      x.font = `${size}px "Ani Display"`;
      x.textBaseline = "alphabetic";
      const word = x.measureText(`${text} `).width;
      // Stacked translucent strokes give the letters a rounded bevel.
      x.lineJoin = "round";
      const rows = (paint) => {
        for (let row = 0; row * size * 0.96 < c.height + size; row += 1) {
          for (let left = -((row * 0.37) % 1) * word; left < c.width; left += word) { paint(left, (row + 0.72) * size * 0.96); }
        }
      };
      for (let i = 6; i >= 0; i -= 1) {
        const shade = Math.round(255 * (1 - i / 7));
        x.strokeStyle = x.fillStyle = `rgb(${shade},${shade},${shade})`;
        x.lineWidth = i * 1.5 * k;
        rows((a, b) => { if (i) { x.strokeText(text, a, b); } else { x.fillText(text, a, b); } });
      }
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, gl.LUMINANCE, gl.UNSIGNED_BYTE, c);
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    const lamp = { x: 0.78, y: 0.3, tx: 0.78, ty: 0.3, hand: 0 };
    let on = false;
    let raf = 0;
    const draw = (now) => {
      raf = 0;
      const s = now / 1000;
      if (now - lamp.hand > 2600) {
        lamp.tx = 0.5 + 0.42 * Math.cos(s * 0.23);
        lamp.ty = 0.4 + 0.26 * Math.sin(s * 0.31);
      }
      lamp.x += (lamp.tx - lamp.x) * 0.045;
      lamp.y += (lamp.ty - lamp.y) * 0.045;
      gl.uniform2f(u.r, canvas.width, canvas.height);
      gl.uniform2f(u.l, lamp.x, lamp.y);
      gl.uniform1f(u.w, still ? 0 : s % 600);
      gl.uniform1f(u.q, protect ? 1 : 0.35);
      ["lo", "mid", "hi"].forEach((k, i) => gl.uniform3f(u[k], ...tone[i]));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (on && !still) { raf = requestAnimationFrame(draw); }
    };
    const kick = () => { if (!raf) { raf = requestAnimationFrame(draw); } };
    document.fonts.load('100px "Ani Display"').then(() => {
      wall();
      box.append(canvas);
      kick();
      requestAnimationFrame(() => canvas.classList.add("is-on"));
      let wait = 0;
      new ResizeObserver(() => { clearTimeout(wait); wait = setTimeout(() => { wall(); kick(); }, 120); }).observe(box);
      seen(box, (v) => { on = v; if (v) { kick(); } });
    });
    if (!still) {
      box.parentElement.addEventListener("pointermove", (e) => {
        if (e.pointerType === "touch") { return; }
        const b = box.getBoundingClientRect();
        lamp.tx = (e.clientX - b.left) / b.width;
        lamp.ty = (e.clientY - b.top) / b.height;
        lamp.hand = performance.now();
      });
    }
    return {
      set(next) {
        if (next.tone) { tone = TONES[next.tone]; }
        if (next.text) { text = next.text; }
        wall();
        kick();
      },
      // Drawing and reading in one task keeps the buffer intact.
      png() { draw(performance.now()); return canvas.toDataURL("image/png"); },
    };
  };
  // Hero one-line install tabs and copy buttons
  const os = /Mac|iPhone|iPad/.test(navigator.platform) ? "macos" : /Win/.test(navigator.platform) ? "windows" : "linux";
  $$("[data-install]").forEach((box) => {
    const tabs = $$("[role=tab]", box);
    const pick = (tab, focus) => {
      tabs.forEach((t) => {
        const on = t === tab;
        t.setAttribute("aria-selected", String(on));
        t.tabIndex = on ? 0 : -1;
        const panel = document.getElementById(t.getAttribute("aria-controls"));
        if (panel) { panel.hidden = !on; }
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

    $$("[data-copy-cmd]", box).forEach((btn) => btn.addEventListener("click", async () => {
      const code = $("code", btn.parentElement)?.textContent?.trim();
      if (!code) { return; }
      try {
        await navigator.clipboard.writeText(code);
      } catch {
        return;
      }
      const label = $("span", btn);
      const prev = label ? label.textContent : "";
      btn.classList.add("is-done");
      if (label) { label.textContent = "Copied"; }
      setTimeout(() => {
        btn.classList.remove("is-done");
        if (label) { label.textContent = prev || "Copy"; }
      }, 1600);
    }));
  });

  const walls = new Map($$("[data-relief]").map((box) => [box, relief(box)]));
  window.ceruden = { $, $$, still, seen, walls };
})();
