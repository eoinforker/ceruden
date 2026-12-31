// Pictures made of dots: each shape is drawn small in grey, then every pixel becomes a lit dot.
(() => {
  const { $$, still, seen } = window.ceruden;
  const face = (x, pts, v) => {
    x.fillStyle = `rgb(${v},${v},${v})`;
    x.beginPath();
    pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b)));
    x.closePath();
    x.fill();
  };
  // Isometric box: centre of the top face, half width, half depth, height.
  const box = (x, cx, cy, w, d, h, top = 215) => {
    face(x, [[cx - w, cy], [cx, cy + d], [cx, cy + d + h], [cx - w, cy + h]], 78);
    face(x, [[cx + w, cy], [cx, cy + d], [cx, cy + d + h], [cx + w, cy + h]], 130);
    face(x, [[cx, cy - d], [cx + w, cy], [cx, cy + d], [cx - w, cy]], top);
  };
  const SHAPES = {
    laptop(x) {
      face(x, [[17, 35], [44, 47], [71, 35], [44, 23]], 120);
      face(x, [[17, 35], [44, 47], [44, 50], [17, 38]], 70);
      face(x, [[71, 35], [44, 47], [44, 50], [71, 38]], 92);
      face(x, [[27, 34], [44, 41.5], [57, 35.5], [40, 28]], 60);
      face(x, [[44, 22], [71, 34], [73, 13], [46, 2]], 100);
      face(x, [[47, 21], [69, 30.6], [70.6, 15], [48.6, 6]], 235);
    },
    server(x) {
      for (let i = 2; i >= 0; i -= 1) {
        const y = 13 + i * 11;
        box(x, 44, y, 23, 10, 8, 200 - i * 30);
        x.fillStyle = "#fff";
        [0, 4, 8].forEach((k) => x.fillRect(49 + k, y + 11 - k * 0.43, 2, 2));
      }
    },
    cloud(x) {
      const puff = (a, b, r, v) => {
        const g = x.createRadialGradient(a - r * 0.35, b - r * 0.45, r * 0.1, a, b, r);
        g.addColorStop(0, `rgb(${v},${v},${v})`);
        g.addColorStop(1, `rgb(${v * 0.36},${v * 0.36},${v * 0.36})`);
        x.fillStyle = g;
        x.beginPath();
        x.arc(a, b, r, 0, 7);
        x.fill();
      };
      puff(63, 32, 11, 190);
      puff(25, 33, 11, 200);
      puff(51, 22, 14, 235);
      puff(35, 27, 14, 225);
      puff(45, 35, 11, 170);
      x.clearRect(0, 43, 88, 20);
    },
  };
  const draw = (canvas) => {
    const kind = canvas.dataset.dots;
    const c = canvas.getContext("2d");
    const src = document.createElement("canvas");
    let cells = [];
    let W = 0;
    let H = 0;
    let gap = 0;
    const plot = () => {
      const k = Math.min(devicePixelRatio || 1, 2);
      W = canvas.clientWidth;
      H = canvas.clientHeight;
      canvas.width = W * k;
      canvas.height = H * k;
      c.setTransform(k, 0, 0, k, 0, 0);
      const word = kind === "word";
      const cols = word ? Math.round(Math.max(90, Math.min(240, W / 5))) : 88;
      gap = word ? W / cols : Math.min(W / 88, H / 54);
      const rows = word ? Math.floor(H / gap) : 54;
      src.width = cols;
      src.height = rows;
      const x = src.getContext("2d", { willReadFrequently: true });
      if (word) {
        x.font = '100px "Ani Display"';
        const m = x.measureText("ceruden");
        const size = 100 * (cols / m.width);
        x.font = `${size}px "Ani Display"`;
        const fade = x.createLinearGradient(0, 0, 0, rows);
        fade.addColorStop(0, "#c8c8c8");
        fade.addColorStop(1, "#4b4b4b");
        x.fillStyle = fade;
        x.fillText("ceruden", 0, x.measureText("ceruden").actualBoundingBoxAscent);
      } else { SHAPES[kind](x); }
      const px = x.getImageData(0, 0, cols, rows).data;
      const left = (W - cols * gap) / 2;
      cells = [];
      for (let j = 0; j < rows; j += 1) {
        for (let i = 0; i < cols; i += 1) {
          const a = px[(j * cols + i) * 4 + 3];
          if (a < 110) { continue; }
          cells.push([left + (i + 0.5) * gap, (j + 0.5) * gap, px[(j * cols + i) * 4] / 255, ((i * 37 + j * 91) % 61) / 61]);
        }
      }
    };
    const lamp = { x: -1, y: 0, on: 0, to: 0 };
    let raf = 0;
    let live = false;
    let last = 0;
    const paint = (now) => {
      raf = 0;
      if (now - last > 30 || still) {
        last = now;
        c.clearRect(0, 0, W, H);
        const s = now / 1000;
        lamp.on += (lamp.to - lamp.on) * 0.12;
        const reach = kind === "word" ? 190 : 90;
        const sweep = ((s * 0.16) % 1.6) * (W + H) - H * 0.3;
        for (const [x, y, v, r] of cells) {
          const near = lamp.on * Math.max(0, 1 - Math.hypot(x - lamp.x, y - lamp.y) / reach);
          const band = still ? 0 : Math.max(0, 1 - Math.abs(x + y * 0.6 - sweep) / 90);
          const twinkle = still ? 0 : 0.06 * Math.sin(s * 1.7 + r * 40);
          const b = Math.min(1, 0.08 + v * 0.92 + twinkle + near * 0.45 + band * 0.24);
          const size = gap * (0.3 + 0.56 * b);
          c.fillStyle = `rgb(${10 + 215 * b ** 3.2 | 0},${74 + 170 * b ** 1.25 | 0},${112 + 143 * b ** 0.8 | 0})`;
          c.fillRect(x - size / 2, y - size / 2, size, size);
        }
      }
      if (live && !still) { raf = requestAnimationFrame(paint); }
    };
    const kick = () => { if (!raf) { raf = requestAnimationFrame(paint); } };
    const start = () => {
      plot();
      kick();
      let wait = 0;
      new ResizeObserver(() => { clearTimeout(wait); wait = setTimeout(() => { plot(); last = 0; kick(); }, 100); }).observe(canvas);
      seen(canvas, (v) => { live = v; if (v) { kick(); } });
    };
    document.fonts.load('100px "Ani Display"').then(start, start);
    if (still) { return; }
    canvas.addEventListener("pointermove", (e) => {
      const b = canvas.getBoundingClientRect();
      lamp.x = e.clientX - b.left;
      lamp.y = e.clientY - b.top;
      lamp.to = 1;
    });
    canvas.addEventListener("pointerleave", () => { lamp.to = 0; });
  };
  $$("[data-dots]").forEach(draw);
})();
