// Texturas del mapa 3D dibujadas con <canvas> al abrirlo: no se descargan imágenes (0 KB de red)
// y funcionan sin señal. Casi todas son en gris claro: el color final lo pone la variable CSS
// del material (src/cielo.js), así sirven de día, al atardecer y de noche.

// Ruido de valor que se repite sin costuras (la textura se puede embaldosar).
function makeNoise(rnd, cells) {
  const g = Float32Array.from({ length:cells * cells }, rnd);
  const at = (x, y) => g[((y % cells + cells) % cells) * cells + ((x % cells + cells) % cells)];
  const s = (t) => t * t * (3 - 2 * t);
  return (u, v) => {                                 // u, v en [0, 1)
    const fx = u * cells, fy = v * cells, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = s(fx - x0), ty = s(fy - y0);
    const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx, b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx;
    return a + (b - a) * ty;
  };
}
export function seeded(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

export function makeTextures(THREE, { hi }) {
  const rnd = seeded(97);
  const canvas = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
  const tex = (c, srgb = true) => {
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = hi ? 8 : 4; return t;
  };
  // Llena un canvas pixel a pixel con fn(u, v) → [r, g, b] (0-255)
  function paint(size, fn) {
    const [c, g] = canvas(size), img = g.createImageData(size, size), d = img.data;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const [r, gg, b] = fn(x / size, y / size), i = (y * size + x) * 4;
      d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0); return [c, g];
  }
  const fbm = (octs) => { const ns = octs.map(([cells]) => makeNoise(rnd, cells)); return (u, v) => octs.reduce((a, [, amp], i) => a + ns[i](u, v) * amp, 0); };
  const S = hi ? 256 : 128;

  // Asfalto: grano fino, parches y algo de desgaste
  const asphalt = (() => {
    const n = fbm([[4, .35], [16, .3], [64, .35]]);
    const [c] = paint(S, (u, v) => { const k = 205 + n(u, v) * 40 + (rnd() < .04 ? 14 : 0); return [k, k, k + 2]; });
    return tex(c);
  })();

  // Pintura de vías (canal alfa). Ancho = calzada; largo = 12 m. main: carril blanco discontinuo; sec: eje amarillo.
  function markings(main) {
    const [c, g] = canvas(256, 256);
    const line = (x, w, color, dash) => {
      g.fillStyle = color;
      if (!dash) g.fillRect(x - w / 2, 0, w, 256);
      else g.fillRect(x - w / 2, 0, w, 256 * dash);
    };
    line(9, 4, '#f4f4ef'); line(247, 4, '#f4f4ef');                // bordes continuos
    if (main) line(128, 4, '#f4f4ef', .375);                         // 4,5 m pintado / 7,5 m vacío
    else { line(124, 3, '#f2c230', .5); line(132, 3, '#f2c230', .5); } // doble amarillo discontinuo
    const t = tex(c); t.wrapS = THREE.ClampToEdgeWrapping; return t;
  }

  // Andén: losas de concreto de 1 m con juntas (la textura cubre 4 × 4 m)
  const sidewalk = (() => {
    const n = fbm([[8, .5], [32, .5]]), tone = Array.from({ length:16 }, () => rnd() * 14 - 7);
    const [c] = paint(S, (u, v) => {
      const cx = u * 4 % 1, cy = v * 4 % 1, j = cx < .025 || cy < .025;
      const k = j ? 170 : 236 + tone[Math.floor(u * 4) + Math.floor(v * 4) * 4] + n(u, v) * 14 - 7;
      return [k, k, k - 3];
    });
    return tex(c);
  })();

  // Adoquín del paseo: ladrillo en espiga sencilla (la textura cubre 2 × 2 m)
  const pavers = (() => {
    const n = fbm([[16, .6], [64, .4]]);
    const [c] = paint(S, (u, v) => {
      const row = Math.floor(v * 10), off = row % 2 ? .05 : 0, bx = (u + off) * 10 % 1, by = v * 10 % 1;
      const j = bx < .06 || by < .1, id = Math.floor((u + off) * 10) * 7 + row * 13;
      const k = j ? 178 : 232 + ((id * 2654435761) % 17) - 8 + n(u, v) * 12;
      return [k + 4, k, k - 6];
    });
    return tex(c);
  })();

  // Pasto: manchas de verde más y menos amarillo (la textura cubre 8 × 8 m)
  const grass = (() => {
    const big = fbm([[3, .6], [8, .4]]), fine = fbm([[64, .5], [128, .5]]);
    const [c] = paint(S, (u, v) => { const b = big(u, v), f = fine(u, v); return [196 + b * 50 + f * 18, 214 + b * 30 + f * 22, 180 + f * 20]; });
    return tex(c);
  })();

  // Suelo de las urbanizaciones: tierra, concreto y prado mezclados a gran escala (cubre 60 × 60 m)
  const ground = (() => {
    const big = fbm([[4, .5], [12, .3], [48, .2]]), fine = fbm([[96, 1]]);
    const [c] = paint(S, (u, v) => { const b = big(u, v), f = fine(u, v) * 16; return [214 + b * 30 + f, 220 + b * 26 + f, 204 + b * 20 + f]; });
    return tex(c);
  })();

  // Cubierta de las torres: impermeabilizante con manchas
  const roof = (() => {
    const n = fbm([[6, .5], [32, .5]]);
    const [c] = paint(hi ? 128 : 64, (u, v) => { const k = 196 + n(u, v) * 50; return [k, k, k]; });
    return tex(c);
  })();

  // Fachada típica de Ciudad Guabinas: muro claro, ventanas con marco blanco, columnas de balcones
  // con baranda negra. 8 módulos × 8 pisos (25,6 m × 20,8 m). La versión "noche" ilumina ventanas al azar.
  const FAC = hi ? 1024 : 512, bay = FAC / 8, floor = FAC / 8;
  const facade = (() => {
    const [c, g] = canvas(FAC), [cn, gn] = canvas(FAC);
    g.fillStyle = '#f8f7f3'; g.fillRect(0, 0, FAC, FAC);
    gn.fillStyle = '#000'; gn.fillRect(0, 0, FAC, FAC);
    // textura del pañete
    const n = makeNoise(rnd, 32);
    for (let i = 0; i < FAC * FAC / 90; i++) { const x = rnd() * FAC, y = rnd() * FAC, k = n(x / FAC, y / FAC); g.fillStyle = `rgba(120,118,110,${.015 + k * .03})`; g.fillRect(x, y, 2, 2); }
    const BALC = [1, 5], BLANK = [3];                          // columnas con balcón y muro ciego (escaleras)
    for (let f = 0; f < 8; f++) {
      const y0 = f * floor;
      g.fillStyle = '#e6e4de'; g.fillRect(0, y0 + floor - FAC / 1024 * 6, FAC, FAC / 1024 * 6);   // línea de placa
      for (let b = 0; b < 8; b++) {
        const x0 = b * bay, P = (v) => v * bay / 128;
        const lit = rnd() < .3, warm = `rgba(255,${200 + rnd() * 40 | 0},${130 + rnd() * 60 | 0},${.55 + rnd() * .45})`;
        if (BLANK.includes(b)) { g.fillStyle = '#56636d'; g.fillRect(x0 + P(56), y0 + P(30), P(16), P(64)); if (lit) { gn.fillStyle = warm; gn.fillRect(x0 + P(56), y0 + P(30), P(16), P(64)); } continue; }
        const balc = BALC.includes(b);
        const wx = x0 + P(balc ? 22 : 36), ww = P(balc ? 84 : 56), wy = y0 + P(balc ? 18 : 34), wh = P(balc ? 100 : 54);
        if (balc) { g.fillStyle = '#e2e0d9'; g.fillRect(x0 + P(12), y0 + P(10), P(104), P(114)); }   // fondo del balcón
        g.fillStyle = '#ffffff'; g.fillRect(wx - P(4), wy - P(4), ww + P(8), wh + P(8));           // marco
        const gr = g.createLinearGradient(0, wy, 0, wy + wh); gr.addColorStop(0, '#b3c4d1'); gr.addColorStop(.45, '#71838f'); gr.addColorStop(1, '#5a6873');
        g.fillStyle = gr; g.fillRect(wx, wy, ww, wh);
        if (rnd() < .45) { g.fillStyle = rnd() < .5 ? 'rgba(235,228,210,.55)' : 'rgba(200,210,220,.45)'; g.fillRect(wx, wy, ww * (.3 + rnd() * .4), wh); } // cortina
        g.fillStyle = '#ffffff'; g.fillRect(wx + ww / 2 - P(2), wy, P(4), wh);                  // parteluz
        if (lit) { gn.fillStyle = warm; gn.fillRect(wx, wy, ww, wh); }
        if (balc) {                                                                               // baranda negra
          g.fillStyle = '#1d2226'; g.fillRect(x0 + P(10), y0 + P(78), P(108), P(4));
          for (let k = 0; k <= 18; k++) g.fillRect(x0 + P(10 + k * 6), y0 + P(78), P(2), P(44));
          g.fillStyle = '#eeede8'; g.fillRect(x0 + P(6), y0 + P(120), P(116), P(8));            // borde de la placa
        }
      }
    }
    return { map:tex(c), night:tex(cn) };
  })();

  // Reja de barrotes negros: panel de 2,5 × 2 m (canal alfa)
  const fence = (() => {
    const [c, g] = canvas(128, 64);
    g.fillStyle = '#fff';
    g.fillRect(0, 2, 128, 3); g.fillRect(0, 58, 128, 3);         // pasamanos arriba y abajo
    for (let x = 3; x < 128; x += 6) g.fillRect(x, 0, 2, 64);   // barrotes
    g.fillRect(0, 0, 4, 64); g.fillRect(124, 0, 4, 64);         // postes
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
  })();

  // Charco de luz de los postes (solo de noche)
  const glow = (() => {
    const [c, g] = canvas(64), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,214,150,1)'); r.addColorStop(.5, 'rgba(255,190,120,.35)'); r.addColorStop(1, 'rgba(255,170,90,0)');
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();

  // Casas y bodegas del barrio: un atlas de fachadas en blanco (el color de cada casa lo pone el vértice).
  // A lo ancho cubre 18 m = tres lotes de 6 m, cada uno distinto; a lo alto, franjas que el 3D elige por piso:
  //   piso1  primer piso de casa (2,9 m): puerta metálica, ventana con reja, garaje o local con cortina
  //   piso   pisos altos (2,9 m): ventanas con marco, balcón con baranda, viga de placa abajo
  //   pretil remate de la terraza (1 m) con su borde
  //   bod1   bodega abajo (4,5 m): muro de bloque, lámina y portón enrollable
  //   bod2   bodega arriba (4,5 m): lámina, columnas y franja de tejas traslúcidas
  // La versión "noche" enciende algunas ventanas.
  const CASA_W = 18, casa = (() => {
    const W = hi ? 1024 : 512, pm = W / CASA_W, PAD = 6;
    const ROWS = [['piso1', 2.9], ['piso', 2.9], ['pretil', 1], ['bod1', 4.5], ['bod2', 4.5]];
    let y = 0; const at = {};
    for (const [k, h] of ROWS) { at[k] = { y0:y, h:h * pm }; y += Math.round(h * pm) + PAD * 2; }
    const H = y, [c, g] = canvas(W, H), [cn, gn] = canvas(W, H);
    g.fillStyle = '#f2efe9'; g.fillRect(0, 0, W, H); gn.fillStyle = '#000'; gn.fillRect(0, 0, W, H);
    const n = makeNoise(rnd, 48);
    for (let i = 0; i < W * H / 60; i++) { const x = rnd() * W, yy = rnd() * H, k = n(x / W, yy / H); g.fillStyle = `rgba(110,100,90,${.02 + k * .05})`; g.fillRect(x, yy, 2, 2); }
    // r(x, y, w, h) en metros desde la esquina de abajo de la franja
    let R = null; const rect = (fill, x, yb, w, h, ctx = g) => { ctx.fillStyle = fill; ctx.fillRect(x * pm, R.y0 + R.h - (yb + h) * pm, w * pm, h * pm); };
    const glass = (x, yb, w, h) => {
      const top = R.y0 + R.h - (yb + h) * pm, gr = g.createLinearGradient(0, top, 0, top + h * pm);
      gr.addColorStop(0, '#9fb3c2'); gr.addColorStop(.5, '#5f717d'); gr.addColorStop(1, '#4b5a64'); g.fillStyle = gr; g.fillRect(x * pm, top, w * pm, h * pm);
      if (rnd() < .5) rect(rnd() < .5 ? 'rgba(236,226,204,.6)' : 'rgba(205,214,222,.5)', x, yb, w * (.35 + rnd() * .3), h);
      if (rnd() < .35) rect(`rgba(255,${205 + rnd() * 30 | 0},${140 + rnd() * 50 | 0},${.6 + rnd() * .4})`, x, yb, w, h, gn);
    };
    const window_ = (x, yb, w, h, reja) => {
      rect('#fbfbf9', x - .08, yb - .08, w + .16, h + .16); glass(x, yb, w, h); rect('#fbfbf9', x + w / 2 - .03, yb, .06, h);
      rect('#d6d1c6', x - .14, yb - .14, w + .28, .07);                                    // alféizar
      if (reja) { for (let k = .12; k < w; k += .14) rect('#22272b', x + k, yb, .025, h); rect('#22272b', x, yb + h * .5, w, .03); rect('#22272b', x, yb + h - .03, w, .03); }
    };
    const shutter = (x, yb, w, h, tone) => { rect(tone, x, yb, w, h); for (let k = .05; k < h; k += .09) rect('rgba(0,0,0,.13)', x, yb + k, w, .025); rect('#4a5056', x - .05, yb + h, w + .1, .12); };
    const door = (x, w, tone) => { rect(tone, x, 0, w, 2.15); rect('rgba(0,0,0,.18)', x + .1, .15, w - .2, .05); rect('rgba(0,0,0,.18)', x + .1, 1.05, w - .2, .05); rect('rgba(0,0,0,.18)', x + .1, 1.95, w - .2, .05); rect('#c9c2b4', x + w - .2, 1, .06, .06); };
    const joints = () => { for (const x of [0, 6, 12]) rect('rgba(70,62,55,.35)', x, 0, .05, R.h / pm); };
    // Primer piso
    R = at.piso1;
    rect('#b9b2a6', 0, 0, CASA_W, .35);                                                     // zócalo
    door(.7, 1, '#5d6369'); window_(2.4, .95, 1.8, 1.2, true); window_(4.6, 1.2, .8, .9, true);
    shutter(6.5, 0, 2.7, 2.35, '#8d9398'); door(9.8, .95, '#6b4d3a'); window_(11.1, 1.2, .6, .8, true);
    shutter(12.4, 0, 3.6, 2.5, '#a6adb3'); rect('#d84c38', 12.3, 2.55, 3.8, .3); window_(16.6, .95, 1, 1.2, true);   // local con aviso
    joints();
    // Pisos altos
    R = at.piso;
    rect('#d9d4c9', 0, 0, CASA_W, .2);                                                      // viga de placa
    window_(.9, .95, 1.5, 1.25, false); window_(3.5, .95, 1.5, 1.25, false);
    rect('#e3ded3', 6.6, .2, 2.6, 2.2); glass(6.9, .25, 2, 2.05); rect('#fbfbf9', 7.88, .25, .06, 2.05);  // balcón
    rect('#1d2226', 6.5, 1.05, 2.9, .05); for (let k = 6.55; k < 9.4; k += .12) rect('#1d2226', k, .2, .025, .9);
    window_(10.2, 1.0, 1.2, 1.2, false); window_(12.9, .95, 2.4, 1.25, false); window_(16.4, 1.6, .6, .5, false);
    joints();
    // Pretil
    R = at.pretil;
    rect('#fbfaf6', 0, .9, CASA_W, .1); rect('rgba(0,0,0,.1)', 0, .84, CASA_W, .06); rect('#d9d4c9', 0, 0, CASA_W, .12);
    for (let x = 0; x < CASA_W; x += .9 + rnd()) rect('rgba(70,70,60,.08)', x, 0, .06 + rnd() * .1, .85);   // chorreado
    // Bodega abajo: muro de bloque hasta 1,2 m, lámina arriba, portón enrollable y puerta de servicio
    R = at.bod1;
    const ribs = (yb, h) => { for (let x = 0; x < CASA_W; x += .2) { rect('rgba(255,255,255,.35)', x, yb, .07, h); rect('rgba(0,0,0,.09)', x + .1, yb, .06, h); } };
    ribs(1.2, 3.3);
    rect('#c7c2b8', 0, 0, CASA_W, 1.2); for (let yb = .2; yb < 1.2; yb += .2) rect('rgba(0,0,0,.08)', 0, yb, CASA_W, .02);
    for (const x of [0, 6, 12]) rect('#9aa0a4', x, 0, .25, 4.5);                           // columnas
    shutter(1.4, 0, 4.4, 3.9, '#9aa2a8'); rect('#5f676d', 8.2, 0, 1, 2.2); rect('#e3b23c', 13, 3.3, 3.5, .5);   // portón, puerta, franja
    // Bodega arriba: lámina, columnas y tejas traslúcidas
    R = at.bod2;
    ribs(0, 4.5); for (const x of [0, 6, 12]) rect('#9aa0a4', x, 0, .25, 4.5);
    rect('#d4dde2', .3, 1.4, 17.4, .8); for (let x = .3; x < 17.7; x += 1.1) rect('rgba(0,0,0,.12)', x, 1.4, .04, .8);
    // v de cada franja (la textura se voltea al subir: v = 1 arriba)
    const rows = {};
    for (const [k, h] of ROWS) rows[k] = { v0:1 - (at[k].y0 + at[k].h) / H, v1:1 - at[k].y0 / H, h };
    const t = tex(c), tn = tex(cn); for (const q of [t, tn]) q.wrapT = THREE.ClampToEdgeWrapping;
    return { map:t, night:tn, rows, w:CASA_W };
  })();

  // Teja de barro (2 × 2 m: filas de 33 cm, canales de 20 cm) y lámina ondulada (2 × 2 m, ondas de 18 cm)
  const teja = (() => {
    const s = hi ? 256 : 128, [c, g] = canvas(s), px = s / 2;
    g.fillStyle = '#b4633f'; g.fillRect(0, 0, s, s);
    for (let r = 0; r < 6; r++) for (let k = 0; k < 10; k++) {
      const x = (k + (r % 2) * .5) * .2 * px, y = r * s / 6, gr = g.createLinearGradient(x, 0, x + .2 * px, 0), d = .85 + rnd() * .3;
      gr.addColorStop(0, `rgba(90,40,22,${.5 * d})`); gr.addColorStop(.45, `rgba(225,140,95,${.35 * d})`); gr.addColorStop(1, `rgba(90,40,22,${.5 * d})`);
      g.fillStyle = gr; g.fillRect(x, y, .2 * px, s / 6); g.fillRect(x - s, y, .2 * px, s / 6);
      g.fillStyle = 'rgba(50,25,15,.35)'; g.fillRect(0, y + s / 6 - 2, s, 2);
      if (rnd() < .2) { g.fillStyle = `rgba(60,60,50,${.15 + rnd() * .2})`; g.fillRect(x, y, .2 * px, s / 6); }   // moho
    }
    return tex(c);
  })();
  const lamina = (() => {
    const s = hi ? 256 : 128, [c, g] = canvas(s), px = s / 2;
    g.fillStyle = '#c3c9cc'; g.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += .18 * px) { const gr = g.createLinearGradient(x, 0, x + .18 * px, 0); gr.addColorStop(0, 'rgba(0,0,0,.18)'); gr.addColorStop(.5, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(0,0,0,.18)'); g.fillStyle = gr; g.fillRect(x, 0, .18 * px, s); }
    const n = fbm([[4, .6], [16, .4]]);
    for (let i = 0; i < 900; i++) { const x = rnd() * s, y = rnd() * s; g.fillStyle = `rgba(120,95,70,${n(x / s, y / s) * .12})`; g.fillRect(x, y, 3, 3); }   // óxido
    return tex(c);
  })();

  return { asphalt, markMain:markings(true), markSec:markings(false), sidewalk, pavers, grass, ground, roof, facade, fence, glow, casa, teja, lamina,
    FACADE_M:{ w:25.6, h:20.8 } };
}
