import { edificiosDelMapa, torreEnRecinto } from './recinto.js';
// Escena realista de Ciudad Guabinas para el mapa 3D: torres de ~12 pisos con fachada, rejas y setos
// de los conjuntos, piscinas y parqueaderos, locales en el primer piso hacia la 20B, vías con pintura,
// andenes, separador con palmas, postes de luz, carros, el barrio alrededor, cerros al occidente y las carpas.
//
// Rendimiento: todo lo que no se mueve se une en pocas mallas (cada malla = 1 "draw call"), lo que
// se repite usa InstancedMesh y las texturas se dibujan con canvas (0 KB de descarga).
// Antes eran ~650 draw calls por cuadro; ahora son ~50.
// Calles y edificios reales (ciudad.js): OSM, Microsoft, Google y el calco de 2025. Las casas, bodegas y paneles
// solares usan su huella real; el color del suelo y el monte salen de ESA WorldCover (bosque, potrero, tierra).
import { COMERCIOS, FILAS_PANELES, INDUSTRIA, LIMITES, LINEAS, OBRAS, PANELES, SOLAR, SUBESTACION, SUELO, cellIndex } from './ciudad.js';
import { FERIA_END, FERIA_MID, FERIA_START, PATH_W, STAGE, STAGE_D, STAGE_W, TENTS, TENT_D, TENT_W,
  feriaPts, inPoly, lineDist, medianM, segDist, paseoPts, parkM, roadM, towerRects } from './geo.js';
import { makeTextures, seeded } from './texturas3d.js';

const SIDEWALK = 2.6;                       // ancho del andén (m)
const TOWER_GAP = SIDEWALK + 1.8;           // del borde de la calzada a la fachada: andén, reja, seto y antejardín
const FLOOR_H = 2.6;                        // altura de un piso (m)
const FLOORS = [12, 12, 11, 13, 12, 10, 12, 11, 13, 12, 6, 12, 11, 12, 5, 12];   // pisos aproximados (ver docs/ARQUITECTURA.md)

export function buildCity(THREE, scene, { hi }) {
  const rnd = seeded(20251203);
  const T = makeTextures(THREE, { hi });
  const colorCache = {}, col = (h) => colorCache[h] || (colorCache[h] = new THREE.Color(h));
  const WHITE = col('#ffffff');

  /* ---------- Constructor de mallas unidas ---------- */
  function builder() {
    const P = [], N = [], U = [], C = [], A = [], I = [];
    const vert = (x, y, z, nx, ny, nz, u, v, c, a = 0) => { P.push(x, y, z); N.push(nx, ny, nz); U.push(u, v); C.push(c.r, c.g, c.b); A.push(a); return P.length / 3 - 1; };
    const v3 = new THREE.Vector3(), n3 = new THREE.Vector3(), nm = new THREE.Matrix3();
    return {
      vert,
      tri(a, b, c) { I.push(a, b, c); },
      // Copia una geometría de three.js transformada por la matriz m
      geo(g, m, c, a = 0) {
        const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv, base = P.length / 3;
        nm.getNormalMatrix(m);
        for (let i = 0; i < pos.count; i++) {
          v3.fromBufferAttribute(pos, i).applyMatrix4(m); n3.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
          vert(v3.x, v3.y, v3.z, n3.x, n3.y, n3.z, uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0, c, a);
        }
        if (g.index) for (let i = 0; i < g.index.count; i++) I.push(base + g.index.getX(i));
        else for (let i = 0; i < pos.count; i++) I.push(base + i);
      },
      // Cuadrilátero con normal y UV propios (puntos en sentido antihorario vistos desde afuera)
      quad(p, uv, c, a = 0) {
        const e1 = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]], e2 = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
        n3.set(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]).normalize();
        const i = P.length / 3;
        p.forEach((q, k) => vert(q[0], q[1], q[2], n3.x, n3.y, n3.z, uv[k][0], uv[k][1], c, a));
        I.push(i, i + 1, i + 2, i, i + 2, i + 3);
      },
      get empty() { return !I.length; },
      build(withA = false) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
        g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
        if (withA) g.setAttribute('aTower', new THREE.Float32BufferAttribute(A, 1));
        g.setIndex(I); g.computeBoundingSphere(); return g;
      },
    };
  }
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const tankGeo = new THREE.CylinderGeometry(.55, .5, 1.1, 8), tankLid = new THREE.CylinderGeometry(.3, .45, .14, 8);
  const _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const mat4 = (x, y, z, sx = 1, sy = 1, sz = 1, ry = 0, parent = null) => {
    const m = new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromAxisAngle(UP, ry), _s.set(sx, sy, sz));
    return parent ? m.premultiply(parent) : m;
  };
  const box = (B, x, y, z, sx, sy, sz, c, ry = 0, parent = null, a = 0) => B.geo(unitBox, mat4(x, y, z, sx, sy, sz, ry, parent), c, a);

  /* ---------- Materiales (el color sale de la hora del día: src/cielo.js) ---------- */
  const M = (o = {}) => new THREE.MeshStandardMaterial({ roughness:1, ...o });
  const rep = (t, m) => { t.repeat.set(1 / m, 1 / m); return t; };
  const mats = {
    ground:M({ map:rep(T.ground, 60), vertexColors:true }),
    park:M({ map:rep(T.grass, 8) }), median:M({ map:T.grass }),
    sidewalk:M({ map:rep(T.sidewalk, 4) }), curb:M(),
    road:M({ map:rep(T.asphalt, 6), roughness:.95 }),
    markMain:M({ map:T.markMain, alphaTest:.5, alphaToCoverage:true, polygonOffset:true, polygonOffsetFactor:-2, polygonOffsetUnits:-2 }),
    markSec:M({ map:T.markSec, alphaTest:.5, alphaToCoverage:true, polygonOffset:true, polygonOffsetFactor:-2, polygonOffsetUnits:-2 }),
    paseo:M({ map:rep(T.pavers, 2) }),
    facade:M({ map:T.facade.map, emissiveMap:T.facade.night, emissive:0xffffff, emissiveIntensity:0, roughness:.8, vertexColors:true }),
    roof:M({ map:rep(T.roof, 6), vertexColors:true }),
    detail:M({ vertexColors:true, roughness:.85 }),
    fence:M({ map:T.fence, alphaTest:.5, alphaToCoverage:true, side:THREE.DoubleSide, color:0x1b1f22, roughness:.5, metalness:.4 }),
    hedge:M({ flatShading:true }),
    lamp:M({ vertexColors:true, roughness:.6, metalness:.3 }),
    lampHead:M({ color:0xf3f3f0, emissive:0xffe2b0, emissiveIntensity:0 }),
    glow:new THREE.MeshBasicMaterial({ map:T.glow, transparent:true, depthWrite:false, blending:THREE.AdditiveBlending, opacity:.75 }),
    tree:M({ vertexColors:true, flatShading:true }),
    car:M({ vertexColors:true, roughness:.45, metalness:.35 }),
    tent:M({ vertexColors:true, roughness:.85, side:THREE.DoubleSide }),
    stage:M({ vertexColors:true, roughness:.6 }),
    yard:M({ vertexColors:true, roughness:.85 }),
    house:M({ map:T.casa.map, emissiveMap:T.casa.night, emissive:0xffffff, emissiveIntensity:0, vertexColors:true, roughness:.9 }),
    techo:M({ map:(() => { const t = T.roof.clone(); t.repeat.set(1, 1); t.needsUpdate = true; return t; })(), vertexColors:true }),
    teja:M({ map:T.teja, vertexColors:true, roughness:.85 }),
    lamina:M({ map:T.lamina, vertexColors:true, roughness:.45, metalness:.35 }),
    casaDet:M({ vertexColors:true, roughness:.75 }),
    lot:M({ roughness:1, polygonOffset:true, polygonOffsetFactor:-1 }),
    water:M({ color:0x3fa9d6, roughness:.12, metalness:.1, emissive:0x0d5f86, emissiveIntensity:0 }),
    shop:M({ vertexColors:true, roughness:.25, metalness:.2, emissive:0xffd49a, emissiveIntensity:0 }),
    mountain:M({ vertexColors:true }),
    panel:M({ color:0x2b3f5c, roughness:.3, metalness:.55, side:THREE.DoubleSide }),
    steel:M({ vertexColors:true, roughness:.55, metalness:.6 }),
    concrete:M({ vertexColors:true, roughness:.95 }),
    sky:new THREE.MeshBasicMaterial({ vertexColors:true, side:THREE.BackSide, depthWrite:false, fog:false }),
  };
  mats.median.map = T.grass;                 // misma textura (y repetición) que los parques
  const add = (geo, mat, { cast = false, receive = true, order = 0 } = {}) => {
    const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = receive; m.renderOrder = order;
    m.matrixAutoUpdate = false; m.updateMatrix(); scene.add(m); return m;
  };

  /* ---------- Ayudas de ubicación ---------- */
  const bbox = (pts, pad) => pts.reduce((b, [x, z]) => [Math.min(b[0], x - pad), Math.min(b[1], z - pad), Math.max(b[2], x + pad), Math.max(b[3], z + pad)], [1e9, 1e9, -1e9, -1e9]);
  // Calles reales; las privadas (vías internas de los conjuntos) van sin andén, pintura, postes ni rejas
  const FAIR_C = [FERIA_MID.p.x, FERIA_MID.p.z], fairDist = (p) => Math.hypot(p[0] - FAIR_C[0], p[1] - FAIR_C[1]);
  const roads = roadM.map(r => ({ r, hw:r.w / 2, main:r.main, priv:r.priv, sep:r.sep, bb:bbox(r.m, r.w / 2 + 12) }));
  // Lejos de la feria se dibuja más simple (menos árboles, carros y adornos): se ve chiquito
  roads.forEach(o => { o.far = o.r.m.every(p => fairDist(p) > 520); });
  const publicRoads = roads.filter(o => !o.priv);
  // Índices por celdas de 32 m: cada consulta revisa solo lo cercano (hay miles de tramos)
  const roadIdx = cellIndex(), ROAD_PAD = 24;
  for (const o of roads) for (let i = 0; i < o.r.pts.length - 1; i++) { const a = o.r.pts[i], b = o.r.pts[i + 1]; roadIdx.add({ o, a, b }, a, b, o.hw + ROAD_PAD); }
  const onRoad = (p, pad, skip = null) => pad > ROAD_PAD ? roads.some(o => o !== skip && lineDist(p, o.r.pts) < o.hw + pad)
    : roadIdx.at(p).some(g => g.o !== skip && segDist(p, g.a, g.b) < g.o.hw + pad);
  const inBox = (p, t, pad) => { const dx = p[0] - t.x, dz = p[1] - t.z, c = Math.cos(t.rot), s = Math.sin(t.rot); return Math.abs(dx * c - dz * s) < t.len / 2 + pad && Math.abs(dx * s + dz * c) < t.wid / 2 + pad; };
  const rectIdx = cellIndex(), RECT_PAD = 36;
  const addRect = (t) => { const c = [t.x, t.z]; rectIdx.add(t, c, c, Math.hypot(t.len, t.wid) / 2 + RECT_PAD); };   // torres calcadas + barrio de afuera
  towerRects.forEach(t => addRect({ x:t.x, z:t.z, rot:t.rot, len:t.len, wid:t.wid }));
  const nearTower = (p, pad) => rectIdx.at(p).some(t => inBox(p, t, pad));
  const parkBoxes = parkM.map(pl => bbox(pl, 0)), medianBox = bbox(medianM, 0);
  const inBB = (p, b) => p[0] > b[0] && p[0] < b[2] && p[1] > b[1] && p[1] < b[3];
  const inPark = (p) => parkM.some((pl, i) => inBB(p, parkBoxes[i]) && inPoly(p, pl));
  const inMedian = (p) => inBB(p, medianBox) && inPoly(p, medianM);
  const buildIdx = cellIndex();
  for (const e of edificiosDelMapa) { const b = bbox(e.pts, 0); buildIdx.add({ e, b }, [b[0], b[1]], [b[2], b[3]], 1); }
  const inBuilding = (p) => buildIdx.at(p).some(({ e, b }) => inBB(p, b) && inPoly(p, e.pts));
  const nearFair = (p, d) => fairDist(p) < 200 + d && lineDist(p, feriaPts) < d;   // la feria mide ~150 m: lejos, ni se mira
  const nearTent = (p, d) => TENTS.some(t => Math.hypot(p[0] - t.c.x, p[1] - t.c.z) < d) || Math.hypot(p[0] - STAGE.pos.x, p[1] - STAGE.pos.z) < d + 3;
  // Recorre una línea cada `step` metros: f(punto, tangente, normal, distancia)
  function walk(pts, step, f, start = step / 2) {
    let acc = 0, next = start;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
      if (!l) continue;
      const t = [dx / l, dz / l], n = [-t[1], t[0]];
      while (next <= acc + l) { const k = (next - acc) / l; f([a[0] + dx * k, a[1] + dz * k], t, n, next); next += step; }
      acc += l;
    }
    return acc;
  }

  /* ---------- Cinta a lo largo de una línea (vías, andenes, pintura, paseo) ---------- */
  function ribbon(B, pts, w, y, { unitU = false, c = WHITE, from = 0, to = pts.length - 1 } = {}) {
    let len = 0, prev = null;
    for (let i = from; i <= to; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      if (i > from) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      const L = B.vert(pts[i][0] - tz * w / 2, y, pts[i][1] + tx * w / 2, 0, 1, 0, unitU ? 0 : -w / 2, len, c);
      B.vert(pts[i][0] + tz * w / 2, y, pts[i][1] - tx * w / 2, 0, 1, 0, unitU ? 1 : w / 2, len, c);
      if (prev !== null) { B.tri(prev, prev + 2, prev + 1); B.tri(prev + 1, prev + 2, prev + 3); }
      prev = L;
    }
  }
  // Cuadrilátero en el piso, mirando siempre hacia arriba
  function floorQuad(B, p, uv, c = WHITE) {
    const y = (p[1][2] - p[0][2]) * (p[2][0] - p[0][0]) - (p[1][0] - p[0][0]) * (p[2][2] - p[0][2]);
    if (y < 0) { p = p.slice().reverse(); uv = uv.slice().reverse(); }
    B.quad(p, uv, c);
  }
  function flatPoly(pts, y) {
    const g = new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z))));
    g.rotateX(-Math.PI / 2); g.translate(0, y, 0); return g;
  }

  /* ---------- Cielo y cerros (al occidente, la cordillera Occidental) ---------- */
  const CC = [LIMITES.cx, LIMITES.cz], SKY_R = LIMITES.r + 2600;   // centro y radio de la ciudad
  const sky = new THREE.Mesh(new THREE.SphereGeometry(SKY_R, 32, 16), mats.sky);
  sky.position.set(CC[0], 0, CC[1]); sky.updateMatrix(); sky.matrixAutoUpdate = false;
  sky.geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(sky.geometry.attributes.position.count * 3), 3));
  sky.renderOrder = -10; scene.add(sky);
  function paintSky(top, horizon) {
    const pos = sky.geometry.attributes.position, c = sky.geometry.attributes.color, a = new THREE.Color(top), b = new THREE.Color(horizon), t = new THREE.Color();
    for (let i = 0; i < pos.count; i++) { const k = Math.max(0, pos.getY(i) / SKY_R); t.copy(b).lerp(a, Math.pow(k, .55)); c.setXYZ(i, t.r, t.g, t.b); }
    c.needsUpdate = true;
  }
  {
    const B = builder(), n = 180, r0 = LIMITES.r + 500, R = [r0, r0 + 250, r0 + 550, r0 + 900, r0 + 1250], F = [0, .5, 1, .8, .45];
    const noise = (a, k) => Math.sin(a * 7 + k) * .18 + Math.sin(a * 17 + k * 2) * .1 + Math.sin(a * 41 + k * 3) * .05;
    const Hh = (a) => {                                    // altura según la dirección (a = 0 este, π oeste)
      const west = Math.max(0, -Math.cos(a)), north = Math.max(0, -Math.sin(a));
      return 70 + 330 * Math.pow(west, 1.4) + 90 * Math.pow(north, 2);
    };
    const low = col('#9fbf8a'), high = col('#4f7a52'), t = new THREE.Color();
    for (let j = 0; j < R.length; j++) for (let i = 0; i <= n; i++) {
      const a = i / n * Math.PI * 2, h = j ? Hh(a) * F[j] * (1 + noise(a, j)) : -2;
      t.copy(low).lerp(high, Math.min(1, Math.max(0, h / 300)));
      B.vert(CC[0] + Math.cos(a) * R[j], h, CC[1] + Math.sin(a) * R[j], 0, 1, 0, 0, 0, t);
    }
    for (let j = 0; j < R.length - 1; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + n + 1; B.tri(a, a + 1, b); B.tri(a + 1, b + 1, b); }
    const g = B.build(); g.computeVertexNormals();
    const m = add(g, mats.mountain, { receive:false }); m.renderOrder = -5;
  }

  /* ---------- Suelo, parques, separador ---------- */
  {
    const B = builder(), L = LIMITES.r + 2200, n = 36, near = col('#ffffff'), far = col('#c9d9b4'), t = new THREE.Color();
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const x = CC[0] - L + 2 * L * i / n, z = CC[1] - L + 2 * L * j / n, d = Math.hypot(x - CC[0], z - CC[1]);
      t.copy(near).lerp(far, Math.min(1, Math.max(0, (d - LIMITES.r) / 500)));
      B.vert(x, 0, z, 0, 1, 0, x, -z, t);
    }
    // Debajo de la malla de WorldCover no hay suelo base: dos planos casi juntos titilan de lejos (z-fighting)
    const cell = 2 * L / n, under = (i, j) => {
      if (!SUELO) return false;
      const x0 = CC[0] - L + i * cell, z0 = CC[1] - L + j * cell;
      return x0 > SUELO.x0 + 140 && x0 + cell < SUELO.maxX - 140 && z0 > SUELO.z0 + 140 && z0 + cell < SUELO.maxZ - 140;
    };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { if (under(i, j)) continue; const a = j * (n + 1) + i, b = a + n + 1; B.tri(a, b, a + 1); B.tri(a + 1, b, b + 1); }
    add(B.build(), mats.ground);
  }
  // Suelo real (ESA WorldCover): malla de 20 m con el color de cada cobertura, que se funde en el borde
  if (SUELO) {
    const B = builder(), S = 20, cols = Math.floor((SUELO.maxX - SUELO.x0) / S), rows = Math.floor((SUELO.maxZ - SUELO.z0) / S);
    const TONO = { b:col('#43693a'), m:col('#a3ad6c'), p:col('#c3d197'), c:col('#c9cf92'), u:col('#e4ddca'), t:col('#d9be94'), a:col('#8db4c4'), h:col('#9db88a') };
    const base = col('#ffffff'), acc = new THREE.Color(), tmp = new THREE.Color();
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const x = SUELO.x0 + i * S, z = SUELO.z0 + j * S;
      acc.setRGB(0, 0, 0); let n = 0;                     // promedio de las celdas de 10 m alrededor (bordes suaves)
      for (const dx of [-12, -4, 4, 12]) for (const dz of [-12, -4, 4, 12]) { const c = TONO[SUELO.at(x + dx, z + dz)]; if (c) { acc.add(c); n++; } }
      if (n) acc.multiplyScalar(1 / n); else acc.copy(base);
      const edge = Math.min(i, j, cols - i, rows - j) / 6;   // los últimos ~120 m se mezclan con el suelo de afuera
      tmp.copy(base).lerp(acc, Math.min(1, edge));
      B.vert(x, .004, z, 0, 1, 0, x, -z, tmp);
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = j * (cols + 1) + i, b = a + cols + 1; B.tri(a, b, a + 1); B.tri(a + 1, b, b + 1); }
    add(B.build(), mats.ground);
  }
  for (const p of parkM) add(flatPoly(p, .01), mats.park);
  add(flatPoly(medianM, .012), mats.median);

  /* ---------- Vías: andén, sardinel, asfalto y pintura ---------- */
  {
    const side = builder(), curb = builder(), asph = builder(), mMain = builder(), mSec = builder();
    roads.forEach((o, i) => {
      if (!o.priv) { ribbon(side, o.r.m, o.hw * 2 + SIDEWALK * 2, .02 + (i % 12) * .003); ribbon(curb, o.r.m, o.hw * 2 + .5, .07); }
      ribbon(asph, o.r.m, o.hw * 2, .08 + (i % 12) * .004);
      if (o.priv) return;
      // La pintura se corta donde esta vía cruza otra (si no, las líneas atravesarían el cruce)
      const ok = o.r.m.map(p => !onRoad(p, 1.5, o));
      let s = -1;
      for (let k = 0; k <= ok.length; k++) {
        if (k < ok.length && ok[k]) { if (s < 0) s = k; continue; }
        if (s >= 0 && k - 1 - s >= 2) ribbon(o.main ? mMain : mSec, o.r.m, o.hw * 2 - .3, .16, { unitU:true, from:s, to:k - 1 });
        s = -1;
      }
    });
    add(side.build(), mats.sidewalk); add(curb.build(), mats.curb); add(asph.build(), mats.road);
    // La pintura usa UV v en metros; la textura cubre 12 m
    mats.markMain.map.repeat.set(1, 1 / 12); mats.markSec.map.repeat.set(1, 1 / 12);
    if (!mMain.empty) add(mMain.build(), mats.markMain, { order:1 });
    if (!mSec.empty) add(mSec.build(), mats.markSec, { order:1 });
  }
  { const B = builder(); ribbon(B, paseoPts, PATH_W, .03); add(B.build(), mats.paseo); }

  /* ---------- Torres de apartamentos ---------- */
  // Cada bloque calcado del satélite se vuelve una torre de ~12 pisos; los bloques muy largos se
  // parten en dos torres pegadas con un piso de diferencia (así se ven en Ciudad Guabinas).
  const ACCENTS = ['#c3c7c9', '#b9bdc0', '#9aa4ab', '#d2a948', '#c9ccce', '#8d99a3', '#c58a5a', '#b4bbbf'];
  // fadeId: las 62 torres más cercanas a la feria se pueden desvanecer si la tapan (el shader tiene 64 casillas;
  // la 63 es «nunca»). Las demás quedan siempre sólidas.
  const OUTER = 63, byFair = towerRects.map((t, i) => [fairDist([t.x, t.z]), i]).sort((a, b) => a[0] - b[0]);
  const fadeId = new Array(towerRects.length).fill(OUTER); byFair.slice(0, 62).forEach(([, i], k) => { fadeId[i] = k; });
  const towerVols = [];
  towerRects.forEach((t, k) => {
    if (torreEnRecinto(t)) return;
    const i = fadeId[k], floors = t.floors || FLOORS[(k * 7 + 3) % FLOORS.length], ax = Math.cos(t.rot), az = -Math.sin(t.rot);
    const parts = t.len > 38 ? [[-1, floors], [1, Math.max(5, floors + (i % 2 ? 1 : -1))]] : [[0, floors]];
    const len = parts.length > 1 ? (t.len - 1.4) / 2 : t.len;
    for (const [side, f] of parts) {
      const off = side * (len / 2 + .7);
      towerVols.push(setBack({ i, k, x:t.x + ax * off, z:t.z + az * off, rot:t.rot, len, wid:t.wid, h:f * FLOOR_H, u0:(k * 3.7) % 20, simple:fairDist([t.x, t.z]) > 600,
        accent:col(ACCENTS[(k * 5 + 1) % ACCENTS.length]), tone:.96 + ((k * 37) % 5) * .01 }));
    }
  });
  // Los bloques calcados del satélite a veces pisan el andén o la calzada: se recorta la torre por el
  // lado que da a la calle hasta dejar el andén, la reja y un antejardín (TOWER_GAP desde el borde de la vía).
  function setBack(v) {
    const ax = Math.cos(v.rot), az = -Math.sin(v.rot), bx = Math.sin(v.rot), bz = Math.cos(v.rot);
    // Holgura hasta la calle pública más cercana (el índice por celdas trae solo los tramos a menos de ~24 m)
    const slack = (p) => { let m = 1e9; for (const g of roadIdx.at(p)) if (!g.o.priv) m = Math.min(m, segDist(p, g.a, g.b) - g.o.hw - TOWER_GAP); return m; };
    const e = [v.len / 2, v.len / 2, v.wid / 2, v.wid / 2];   // extensión hacia -x, +x, -z, +z (ejes de la torre)
    const world = (lx, lz) => [v.x + ax * lx + bx * lz, v.z + az * lx + bz * lz];
    for (let it = 0; it < 80; it++) {
      let worst = 0, wl = null;
      const per = (x0, z0, x1, z1) => { const n = Math.max(2, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 1.5)); for (let k = 0; k <= n; k++) { const lx = x0 + (x1 - x0) * k / n, lz = z0 + (z1 - z0) * k / n, s = slack(world(lx, lz)); if (s < worst) { worst = s; wl = [lx, lz]; } } };
      per(-e[0], -e[2], e[1], -e[2]); per(e[1], -e[2], e[1], e[3]); per(e[1], e[3], -e[0], e[3]); per(-e[0], e[3], -e[0], -e[2]);
      if (!wl) break;
      // Hacia dónde queda la vía (en ejes de la torre): se recorta ese lado
      const p = world(wl[0], wl[1]), h = .5;
      const gx = slack([p[0] + ax * h, p[1] + az * h]) - slack([p[0] - ax * h, p[1] - az * h]);
      const gz = slack([p[0] + bx * h, p[1] + bz * h]) - slack([p[0] - bx * h, p[1] - bz * h]);
      const cut = Math.min(4, Math.max(.5, -worst));
      const side = Math.abs(gx) >= Math.abs(gz) ? (gx > 0 ? 0 : 1) : (gz > 0 ? 2 : 3);
      if (e[side] + e[side ^ 1] - cut < 8) break;                 // no dejar torres de menos de 8 m
      e[side] -= cut;
    }
    const cx = (e[1] - e[0]) / 2, cz = (e[3] - e[2]) / 2, [x, z] = world(cx, cz);
    return { ...v, x, z, len:e[0] + e[1], wid:e[2] + e[3] };
  }
  // Dentro de una torre ya recortada (para no poner rejas ni árboles encima); incluye las del barrio de afuera
  const allVols = [], volIdx = cellIndex();
  const addVol = (v) => { allVols.push(v); volIdx.add(v, [v.x, v.z], [v.x, v.z], Math.hypot(v.len, v.wid) / 2 + 3); };
  towerVols.forEach(addVol);
  const inTowerVol = (p, pad = 2) => volIdx.at(p).some(v => inBox(p, v, pad));

  /* ---------- Patios de los conjuntos y barrio de afuera ---------- */
  // local(): punto en los ejes de una torre o manzana (a = a lo largo, b = de través)
  const local = (c, rot, a, b) => [c[0] + Math.cos(rot) * a + Math.sin(rot) * b, c[1] - Math.sin(rot) * a + Math.cos(rot) * b];
  const inRect = (p, r, pad) => { const dx = p[0] - r.c[0], dz = p[1] - r.c[1], c = Math.cos(r.rot), sn = Math.sin(r.rot); return Math.abs(dx * c - dz * sn) < r.L / 2 + pad && Math.abs(dx * sn + dz * c) < r.W / 2 + pad; };
  const yards = [], yardIdx = cellIndex();   // yards: piscinas, parqueaderos y parques infantiles { kind, c, rot, L, W }
  const addYard = (y) => { yards.push(y); yardIdx.add(y, y.c, y.c, Math.hypot(y.L, y.W) / 2 + 2); };
  const inYard = (p, pad = 0) => yardIdx.at(p).some(y => inRect(p, y, pad));
  // ¿Cabe un rectángulo aquí sin pisar calles, torres, parques, el separador, la feria ni otros patios?
  function fits(c, rot, L, W, pad = 1.5) {
    const na = Math.max(2, Math.ceil((L + 2 * pad) / 3)), nb = Math.max(2, Math.ceil((W + 2 * pad) / 3));
    for (let i = 0; i <= na; i++) for (let j = 0; j <= nb; j++) {
      const p = local(c, rot, -L / 2 - pad + (L + 2 * pad) * i / na, -W / 2 - pad + (W + 2 * pad) * j / nb);
      if (onRoad(p, SIDEWALK + 1) || inTowerVol(p, .5) || inYard(p, .5) || inBuilding(p)) return false;
      if (inPark(p) || inMedian(p) || (fairDist(p) < 260 && lineDist(p, paseoPts) < 14)) return false;
    }
    return true;
  }
  // Piscinas y parqueaderos junto a las torres (los conjuntos de Guabinas tienen las dos cosas; su sitio exacto es inventado)
  towerRects.forEach((t, i) => {
    const v = towerVols.find(x => x.k === i), kinds = [];
    if (!v) return;
    if (i % 3 === 0) kinds.push('pool');
    if (i % 2 === 1) kinds.push('lot');
    for (const kind of kinds) {
      const [L, W] = kind === 'pool' ? [18, 11] : [24, 13], gb = v.wid / 2 + W / 2 + 5, ga = v.len / 2 + L / 2 + 5;
      const cands = [[0, gb], [0, -gb], [ga, 0], [-ga, 0], [v.len / 3, gb + 6], [-v.len / 3, -gb - 6], [0, gb + 14], [0, -gb - 14]];
      for (const [a, b] of cands) { const c = local([v.x, v.z], v.rot, a, b); if (fits(c, v.rot, L, W)) { addYard({ kind, c, rot:v.rot, L, W }); break; } }
    }
  });
  // Casas y bodegas con su huella real: fachada de barrio por piso (puertas, rejas, garajes, locales y ventanas
  // en la cara que da a la calle; ventanas atrás), terraza con pretil, tanque y cuarto útil, o techo a dos aguas
  // de teja; las bodegas con lámina, portón y techo de lámina. Pisos según el tamaño del lote (2,9 m cada uno).
  {
    const CA = T.casa, RW = CA.rows, FH = 2.9, PRETIL = 1, FAR = hi ? 1e9 : 900;   // lejos (celular): terraza sin pretil ni tanque
    const walls = builder(), losas = builder(), tejas = builder(), laminas = builder(), extra = builder();
    const HOUSE = ['#f4efe6', '#efe3cf', '#e8d6bb', '#f3e6cf', '#dfe5e6', '#efd9c7', '#e4c9a8', '#f2ece0', '#d9c3a0', '#e9dfd0', '#cfdbd5', '#f1d4bd'].map(col);
    const SHED = ['#eef1f2', '#e3e8ea', '#f1efe9'].map(col), LOSA = ['#dcd8cf', '#cfcac0', '#c98e7a', '#e2ded6', '#b9a08f', '#d4d0c7'].map(col);   // concreto y manto impermeable rojizo
    const TEJA = ['#ffffff', '#f1e4dc', '#e4d8d0'].map(col), LAM = ['#ffffff', '#e6ebee', '#d9dfe3'].map(col);
    const TANK = col('#1f2427'), TANK_LID = col('#30363a');
    const vAt = (row, f) => row.v0 + (row.v1 - row.v0) * Math.min(1, Math.max(0, f));
    // Muro a→b entre y0 e y1 con la franja `row` desde f0 hasta f1 (fracción de la franja)
    const wall = (a, b, L, u0, y0, y1, row, f0, f1, c) => walls.quad([[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]],
      [[u0, vAt(row, f0)], [u0 + L / CA.w, vAt(row, f0)], [u0 + L / CA.w, vAt(row, f1)], [u0, vAt(row, f1)]], c);
    // Cara convexa (3 o 4 puntos) que mira hacia `want`: si el orden la deja al revés, se voltea
    const face = (B, P, UV, c, want) => {
      const e1 = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], e2 = [P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]];
      let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0]; const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      if (nx * want[0] + ny * want[1] + nz * want[2] < 0) { P = P.slice().reverse(); UV = UV.slice().reverse(); nx = -nx; ny = -ny; nz = -nz; }
      const ix = P.map((q, k) => B.vert(q[0], q[1], q[2], nx, ny, nz, UV[k][0], UV[k][1], c));
      for (let k = 1; k < ix.length - 1; k++) B.tri(ix[0], ix[k], ix[k + 1]);
    };
    // Tapa horizontal de cualquier polígono (también cóncavo), mirando hacia arriba; UV en metros / s
    const cap = (B, ring, y, s2, c) => {
      const ix = ring.map(([x, z]) => B.vert(x, y, z, 0, 1, 0, x / s2, z / s2, c));
      for (const [a, b, d] of THREE.ShapeUtils.triangulateShape(ring.map(([x, z]) => new THREE.Vector2(x, z)), [])) {
        const A = ring[a], Bq = ring[b], D = ring[d], cy = (Bq[1] - A[1]) * (D[0] - A[0]) - (Bq[0] - A[0]) * (D[1] - A[1]);
        if (cy > 0) B.tri(ix[a], ix[b], ix[d]); else B.tri(ix[a], ix[d], ix[b]);
      }
    };
    const UP3 = [0, 1, 0];
    // Polígono hacia adentro `d` metros (solo si sigue siendo válido: si no, null)
    const inset = (pts, d) => {
      const n = pts.length, out = [];
      for (let i = 0; i < n; i++) {
        const p0 = pts[(i + n - 1) % n], p1 = pts[i], p2 = pts[(i + 1) % n];
        const l1 = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), l2 = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]); if (l1 < .3 || l2 < .3) return null;
        // normal de cada lado; si d la saca hacia afuera, insetIn prueba con −d
        const n1 = [(p1[1] - p0[1]) / l1, -(p1[0] - p0[0]) / l1], n2 = [(p2[1] - p1[1]) / l2, -(p2[0] - p1[0]) / l2];
        const bx = n1[0] + n2[0], bz = n1[1] + n2[1], bl = Math.hypot(bx, bz); if (bl < .2) return null;
        const k = d / ((bx * n1[0] + bz * n1[1]) / bl); if (Math.abs(k) > Math.abs(d) * 3) return null;
        out.push([p1[0] - bx / bl * k, p1[1] - bz / bl * k]);
      }
      return out;
    };
    const insetIn = (pts, d) => {
      const a0 = Math.abs(areaOf(pts));
      for (const k of [d, -d]) { const q = inset(pts, k); if (q && Math.sign(areaOf(q)) === Math.sign(areaOf(pts)) && Math.abs(areaOf(q)) < a0 && Math.abs(areaOf(q)) > a0 * .5) return q; }
      return null;
    };
    const areaOf = (pts) => pts.reduce((s2, p, i) => { const q = pts[(i + 1) % pts.length]; return s2 + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
    // ¿Rectángulo? (4 esquinas casi rectas): sirve para el techo a dos aguas
    const isRect = (pts) => pts.length === 4 && pts.every((p, i) => {
      const a = pts[(i + 3) % 4], b = pts[(i + 1) % 4], ux = a[0] - p[0], uz = a[1] - p[1], vx = b[0] - p[0], vz = b[1] - p[1];
      return Math.abs(ux * vx + uz * vz) / (Math.hypot(ux, uz) * Math.hypot(vx, vz) || 1) < .12;
    });
    // Techo a dos aguas sobre un rectángulo: cumbrera a lo largo, culatas en los lados cortos
    const gable = (pts, y, pitch, B, uvScale, rc, wc, bod) => {
      const l0 = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]), l1 = Math.hypot(pts[2][0] - pts[1][0], pts[2][1] - pts[1][1]);
      const P = l0 >= l1 ? pts : [pts[1], pts[2], pts[3], pts[0]], half = Math.min(l0, l1) / 2, rise = half * Math.tan(pitch);
      const m1 = [(P[1][0] + P[2][0]) / 2, (P[1][1] + P[2][1]) / 2], m3 = [(P[3][0] + P[0][0]) / 2, (P[3][1] + P[0][1]) / 2];
      const len = Math.max(l0, l1), sl = Math.hypot(half, rise) / uvScale, ul = len / uvScale, top = y + rise;
      // aleros de 40 cm: la teja sale un poco de la pared
      const ov = .4, ex = (p, m) => { const dx = p[0] - m[0], dz = p[1] - m[1], l = Math.hypot(dx, dz) || 1; return [p[0] + dx / l * ov, p[1] + dz / l * ov]; };
      const drop = ov * rise / half, e = [ex(P[0], m3), ex(P[1], m1), ex(P[2], m1), ex(P[3], m3)];
      face(B, [[e[0][0], y - drop, e[0][1]], [e[1][0], y - drop, e[1][1]], [m1[0], top, m1[1]], [m3[0], top, m3[1]]], [[0, 0], [ul, 0], [ul, sl], [0, sl]], rc, UP3);
      face(B, [[e[2][0], y - drop, e[2][1]], [e[3][0], y - drop, e[3][1]], [m3[0], top, m3[1]], [m1[0], top, m1[1]]], [[0, 0], [ul, 0], [ul, sl], [0, sl]], rc, UP3);
      const gx = (m1[0] + m3[0]) / 2, gz = (m1[1] + m3[1]) / 2;
      // culatas (mismo muro, franja lisa del pretil o de la lámina)
      const row = bod ? RW.bod2 : RW.pretil;
      for (const [a, b, m] of [[P[1], P[2], m1], [P[3], P[0], m3]]) {
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]) / CA.w;
        face(walls, [[a[0], y, a[1]], [b[0], y, b[1]], [m[0], top, m[1]]], [[0, vAt(row, .3)], [L, vAt(row, .3)], [L / 2, vAt(row, .6)]], wc, [m[0] - gx, 0, m[1] - gz]);
      }
      return top;
    };
    edificiosDelMapa.forEach(e => {
      const n = e.indice;
      if (e.kind === 'panel') return;
      let pts = e.pts; const A = areaOf(pts);
      if (A > 0) pts = pts.slice().reverse();            // sentido horario visto desde arriba (x este, z sur): normales hacia afuera
      const bod = e.kind === 'bodega', area = Math.abs(A), cx = pts.reduce((s2, q) => s2 + q[0], 0) / pts.length, cz = pts.reduce((s2, q) => s2 + q[1], 0) / pts.length;
      const far = fairDist([cx, cz]) > FAR, h = (n * 2654435761 >>> 0) / 4294967296;   // h: azar fijo por edificio
      if (bod) {
        const hgt = 7 + (n % 3) * 1.2, wc = SHED[n % SHED.length];
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i], b = pts[(i + 1) % pts.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), u0 = (i * 7 % 3) / 3;
          wall(a, b, L, u0, 0, 4.5, RW.bod1, 0, 1, wc); wall(a, b, L, u0, 4.5, hgt, RW.bod2, 0, (hgt - 4.5) / 4.5, wc);
        }
        if (isRect(pts)) gable(pts, hgt, .2, laminas, 2, LAM[n % LAM.length], wc, true);
        else cap(laminas, pts, hgt, 2, LAM[n % LAM.length]);
        return;
      }
      // Casas: 1 piso las pequeñas (kioscos, garajes, casitas de finca), 2 la mayoría, 3 algunas
      const floors = area < 45 ? 1 : area < 80 ? (h < .35 ? 1 : 2) : area > 250 ? 2 : (h < .3 ? 3 : 2), hgt = floors * FH;
      const wc = HOUSE[(n * 7) % HOUSE.length], tile = isRect(pts) && area < 400 && h > .72;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < .05) continue;
        // ¿Da a una calle pública? Entonces lleva puertas, garajes o local en el primer piso
        const nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L, q = [(a[0] + b[0]) / 2 + nx * 4, (a[1] + b[1]) / 2 + nz * 4];
        const front = L > 3 && roadIdx.at(q).some(g => !g.o.priv && segDist(q, g.a, g.b) < g.o.hw + 9);
        const u0 = Math.floor(h * 3 + i) % 3 / 3;     // empieza en un lote distinto en cada pared
        wall(a, b, L, u0, 0, FH, front ? RW.piso1 : RW.piso, 0, 1, wc);
        for (let k = 1; k < floors; k++) wall(a, b, L, u0, k * FH, (k + 1) * FH, RW.piso, 0, 1, wc);
        if (!tile) wall(a, b, L, u0, hgt, hgt + PRETIL, RW.pretil, 0, 1, wc);
      }
      if (tile) { gable(pts, hgt, .42, tejas, 2, TEJA[n % TEJA.length], wc, false); return; }
      // Terraza: pretil con espesor (cara interior y borde) y losa más abajo; lejos, solo la tapa
      const lc = LOSA[n % LOSA.length], inn = far ? null : insetIn(pts, .18);
      if (!inn) { cap(losas, pts, hgt + PRETIL, 6, lc); return; }
      const top = hgt + PRETIL, floorY = hgt + .12, capV = vAt(RW.pretil, .95);
      for (let i = 0; i < pts.length; i++) {
        const j = (i + 1) % pts.length, a = pts[i], b = pts[j], ia = inn[i], ib = inn[j], L = Math.hypot(ib[0] - ia[0], ib[1] - ia[1]);
        face(walls, [[ib[0], floorY, ib[1]], [ia[0], floorY, ia[1]], [ia[0], top, ia[1]], [ib[0], top, ib[1]]], [[L / CA.w, vAt(RW.pretil, .12)], [0, vAt(RW.pretil, .12)], [0, vAt(RW.pretil, .9)], [L / CA.w, vAt(RW.pretil, .9)]], wc,
          [cx - (ia[0] + ib[0]) / 2, 0, cz - (ia[1] + ib[1]) / 2]);
        face(walls, [[a[0], top, a[1]], [ia[0], top, ia[1]], [ib[0], top, ib[1]], [b[0], top, b[1]]], [[0, capV], [0, capV], [.01, capV], [.01, capV]], wc, UP3);
      }
      cap(losas, inn, floorY, 6, lc);
      // Tanque de agua negro (la mayoría) y cuarto útil con la escalera (casas de 2 y 3 pisos)
      const tx = cx + (inn[0][0] - cx) * .55, tz = cz + (inn[0][1] - cz) * .55;
      if (h > .2) { extra.geo(tankGeo, mat4(tx, floorY + .55, tz, 1, 1, 1), TANK); extra.geo(tankLid, mat4(tx, floorY + 1.12, tz), TANK_LID); }
      if (floors > 1 && area > 70 && h < .55) {
        const sx = cx + (inn[2][0] - cx) * .5, sz = cz + (inn[2][1] - cz) * .5, ang = Math.atan2(-(inn[1][1] - inn[0][1]), inn[1][0] - inn[0][0]);
        box(extra, sx, floorY + 1.2, sz, 2.6, 2.4, 2.4, wc, ang); box(extra, sx, floorY + 2.45, sz, 2.8, .1, 2.6, lc, ang);
      }
    });
    if (!walls.empty) add(walls.build(), mats.house, { cast:true });
    for (const [B, m] of [[losas, mats.techo], [tejas, mats.teja], [laminas, mats.lamina]]) if (!B.empty) add(B.build(), m, { cast:B !== losas });
    if (!extra.empty) add(extra.build(), mats.casaDet, { cast:true });
    for (const z of INDUSTRIA) add(flatPoly(z, .011), mats.lot);
  }
  // Comercios con nombre (Overture): aviso con su nombre en la casa o bodega más cercana a su ubicación,
  // en la fachada que da a la calle. La ubicación de Overture es aproximada (a veces cae en el vecino).
  {
    const pick = [], usados = new Set(), seen = new Set();
    for (const c of COMERCIOS) {
      if (seen.has(c.n)) continue; seen.add(c.n);
      const p = [c.x, c.z]; let best = null, bd = 30;
      for (const dx of [-32, 0, 32]) for (const dz of [-32, 0, 32]) for (const { e } of buildIdx.at([p[0] + dx, p[1] + dz])) {
        if (e.kind === 'panel' || usados.has(e)) continue;
        const d = inPoly(p, e.pts) ? 0 : lineDist(p, [...e.pts, e.pts[0]]);
        if (d < bd) { bd = d; best = e; }
      }
      if (!best) continue;
      usados.add(best);
      // La pared cuyo frente queda más cerca de una calle pública
      const pts = best.pts, cx = pts.reduce((s, q) => s + q[0], 0) / pts.length, cz = pts.reduce((s, q) => s + q[1], 0) / pts.length;
      let wall = null, wd = 1e9;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 4) continue;
        let nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L; const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
        if (nx * (mx - cx) + nz * (mz - cz) < 0) { nx = -nx; nz = -nz; }
        const q = [mx + nx * 6, mz + nz * 6], d = publicRoads.reduce((m, o) => (q[0] > o.bb[0] && q[0] < o.bb[2] && q[1] > o.bb[1] && q[1] < o.bb[3]) ? Math.min(m, lineDist(q, o.r.pts) - o.hw) : m, 60);
        if (d < wd) { wd = d; wall = { a, b, L, nx, nz }; }
      }
      if (wall) pick.push({ c, wall, bod:best.kind === 'bodega' });
    }
    if (pick.length) {
      // Atlas: una fila de 64 px por aviso, color según el tipo de negocio
      const RW = hi ? 512 : 256, RH = hi ? 64 : 32, cv = document.createElement('canvas'); cv.width = RW; cv.height = RH * pick.length;
      const g = cv.getContext('2d'), BG = (c) => /restaurant|food|eatery|bakery|coffee|bar$/.test(c) ? '#c0392b' : /store|shop/.test(c) ? '#1f5fa8' : /clinic|pharmacy|beauty|salon|barber|gym/.test(c) ? '#2e8b57' : '#30363b';
      pick.forEach(({ c }, k) => {
        g.fillStyle = BG(c.c); g.fillRect(0, k * RH, RW, RH);
        g.fillStyle = '#fff'; g.font = `700 ${RH * .5}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        const txt = c.n.length > 30 ? c.n.slice(0, 29) + '…' : c.n, w = g.measureText(txt).width, s = Math.min(1, (RW - RH * .4) / w);
        g.save(); g.translate(RW / 2, k * RH + RH / 2); g.scale(s, 1); g.fillText(txt, 0, 0); g.restore();
      });
      const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4;
      mats.sign = M({ map:tx, emissiveMap:tx, emissive:0xffffff, emissiveIntensity:0, roughness:.6, side:THREE.DoubleSide });
      const S = builder(), N = pick.length;
      pick.forEach(({ wall: w, bod }, k) => {
        const ux = (w.b[0] - w.a[0]) / w.L, uz = (w.b[1] - w.a[1]) / w.L, sw = Math.min(w.L - 1, bod ? 9 : 5.5), sh = sw / 8 * (bod ? 1.2 : 1.1);
        const mx = (w.a[0] + w.b[0]) / 2 + w.nx * .25, mz = (w.a[1] + w.b[1]) / 2 + w.nz * .25, y = bod ? 6.2 : 3.1;
        const L = [mx - ux * sw / 2, mz - uz * sw / 2], R = [mx + ux * sw / 2, mz + uz * sw / 2];
        // Que el texto se lea de izquierda a derecha mirando la pared desde la calle
        const flip = (ux * w.nz - uz * w.nx) < 0, [P0, P1] = flip ? [R, L] : [L, R], v0 = 1 - (k + 1) / N, v1 = 1 - k / N;
        S.quad([[P0[0], y, P0[1]], [P1[0], y, P1[1]], [P1[0], y + sh, P1[1]], [P0[0], y + sh, P0[1]]], [[0, v0], [1, v0], [1, v1], [0, v1]], WHITE);
      });
      add(S.build(), mats.sign);
    }
  }
  // Parque solar: filas de paneles con su huella real, inclinadas hacia el cielo, sobre patas bajas
  {
    const P = builder(), steel = builder(), gray = col('#8e959a');
    for (const e of edificiosDelMapa) if (e.kind === 'panel') {
      let pts = e.pts; const A = pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
      if (A > 0) pts = pts.slice().reverse();
      const base = pts.map(([x, z]) => P.vert(x, 1.5 + ((x * 0.37 + z * 0.11) % 1 + 1) % 1 * .5, z, 0, 1, 0, x, z, WHITE));
      for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(pts.map(([x, z]) => new THREE.Vector2(x, z)), [])) P.tri(base[a], base[c], base[b]);
      for (const [x, z] of pts) steel.geo(unitBox, mat4(x, .75, z, .15, 1.5, .15), gray);
    }
    // Filas mapeadas en OSM: rectángulo inclinado (borde bajo a 0,8 m, alto a 2,2 m)
    for (const r of FILAS_PANELES) {
      const ax = Math.cos(r.rot), az = -Math.sin(r.rot), bx = Math.sin(r.rot), bz = Math.cos(r.rot), a = r.len / 2, b = r.wid / 2;
      const q = (u, v, y) => [r.x + ax * u + bx * v, y, r.z + az * u + bz * v];
      P.quad([q(-a, -b, .8), q(a, -b, .8), q(a, b, 2.2), q(-a, b, 2.2)], [[0, 0], [1, 0], [1, 1], [0, 1]], WHITE);
    }
    // Áreas de paneles sin huella: filas de 3,6 m cada 6 m, a lo largo del lado más largo del área
    for (const poly of PANELES) {
      let ang = 0, best = 0;
      for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L > best) { best = L; ang = Math.atan2(b[1] - a[1], b[0] - a[0]); } }
      const U = [Math.cos(ang), Math.sin(ang)], V = [-U[1], U[0]], c = poly[0];
      const us = poly.map(p => (p[0] - c[0]) * U[0] + (p[1] - c[1]) * U[1]), vs = poly.map(p => (p[0] - c[0]) * V[0] + (p[1] - c[1]) * V[1]);
      const at = (u, v) => [c[0] + U[0] * u + V[0] * v, c[1] + U[1] * u + V[1] * v];
      for (let v = Math.min(...vs) + 3; v < Math.max(...vs); v += 6) {
        let s = null;
        for (let u = Math.min(...us); u <= Math.max(...us) + 2; u += 2) {
          const inside = inPoly(at(u, v), poly) && SUELO?.at(...at(u, v)) !== 'b';
          if (inside && s === null) s = u;
          if ((!inside || u > Math.max(...us)) && s !== null) {
            if (u - s > 6) {                                   // fila: borde bajo a 0,8 m y alto a 2,2 m (inclinada)
              const a0 = at(s, v - 1.8), a1 = at(u - 2, v - 1.8), b1 = at(u - 2, v + 1.8), b0 = at(s, v + 1.8);
              P.quad([[a0[0], .8, a0[1]], [a1[0], .8, a1[1]], [b1[0], 2.2, b1[1]], [b0[0], 2.2, b0[1]]], [[0, 0], [1, 0], [1, 1], [0, 1]], WHITE);
            }
            s = null;
          }
        }
      }
    }
    if (!P.empty) { add(P.build(), mats.panel); add(steel.build(), mats.steel); }
  }
  // Líneas de alta tensión: torres de celosía (tronco que se adelgaza y crucetas) y cables con catenaria
  if (LINEAS.length) {
    const S = builder(), steel = col('#9aa1a6'), wire = [], seen = new Set();
    for (const ln of LINEAS) {
      for (let i = 0; i < ln.length; i++) {
        const [x, z] = ln[i], k = Math.round(x) + ',' + Math.round(z);
        const nx = ln[Math.min(i + 1, ln.length - 1)], pv = ln[Math.max(i - 1, 0)], ang = Math.atan2(nx[1] - pv[1], nx[0] - pv[0]);
        if (!seen.has(k)) {
          seen.add(k);
          S.geo(unitBox, mat4(x, 7, z, 2.2, 14, 2.2, -ang), steel); S.geo(unitBox, mat4(x, 20, z, 1.2, 12, 1.2, -ang), steel);
          S.geo(unitBox, mat4(x, 22, z, .5, .5, 9, -ang), steel); S.geo(unitBox, mat4(x, 26, z, .5, .5, 6, -ang), steel);
        }
        if (i < ln.length - 1) {                           // 3 cables por tramo, colgando en el medio
          const [x2, z2] = ln[i + 1], L = Math.hypot(x2 - x, z2 - z), sx = -Math.sin(ang), sz = Math.cos(ang);
          for (const [off, y] of [[-4.3, 22], [4.3, 22], [0, 26]]) for (let s = 0; s < 8; s++) {
            const t0 = s / 8, t1 = (s + 1) / 8, sag = (t) => y - 4 * Math.min(6, L / 60) * t * (1 - t);
            wire.push(x + (x2 - x) * t0 + sx * off, sag(t0), z + (z2 - z) * t0 + sz * off, x + (x2 - x) * t1 + sx * off, sag(t1), z + (z2 - z) * t1 + sz * off);
          }
        }
      }
    }
    add(S.build(), mats.steel, { cast:true });
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
    const wl = new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color:0x4a5156 })); wl.matrixAutoUpdate = false; scene.add(wl);
  }
  // Subestación eléctrica: patio de grava, pórticos de acero, transformadores y cerca
  for (const poly of SUBESTACION) {
    const S = builder(), C = builder(), b = bbox(poly, 0), steel = col('#aeb4b8'), trafo = col('#6d7a6f'), wall = col('#c9c6bd');
    add(flatPoly(poly, .012), mats.lot);
    for (let x = b[0] + 8; x < b[2]; x += 14) for (let z = b[1] + 8; z < b[3]; z += 18) {
      if (!inPoly([x, z], poly) || !inPoly([x + 6, z + 6], poly) || rnd() < .25) continue;
      const h = 8 + rnd() * 5;                           // pórtico: dos columnas y una viga
      S.geo(unitBox, mat4(x - 3, h / 2, z, .35, h, .35), steel); S.geo(unitBox, mat4(x + 3, h / 2, z, .35, h, .35), steel);
      S.geo(unitBox, mat4(x, h, z, 6.6, .4, .4), steel);
      if (rnd() < .35) C.geo(unitBox, mat4(x + 5, 1.6, z + 7, 4, 3.2, 3), trafo);
    }
    for (let i = 0; i < poly.length; i++) {               // cerca de malla de 2,5 m
      const a = poly[i], q = poly[(i + 1) % poly.length], L = Math.hypot(q[0] - a[0], q[1] - a[1]), ang = Math.atan2(q[1] - a[1], q[0] - a[0]);
      C.geo(unitBox, mat4((a[0] + q[0]) / 2, 1.25, (a[1] + q[1]) / 2, L, 2.5, .12, -ang), wall);
    }
    add(S.build(), mats.steel, { cast:true }); add(C.build(), mats.concrete, { cast:true });
  }
  // Edificios en obra negra (Filandia): losas y columnas de concreto, sin fachada, y una grúa torre
  if (OBRAS.length) {
    const C = builder(), G = builder(), conc = col('#b9b6ad'), yel = col('#e3b23c');
    for (const o of OBRAS) {
      const ax = Math.cos(o.rot), az = -Math.sin(o.rot), bx = Math.sin(o.rot), bz = Math.cos(o.rot), fl = o.floors;
      for (let f = 0; f <= fl; f++) C.geo(unitBox, mat4(o.x, f * FLOOR_H + .12, o.z, o.len, .25, o.wid, o.rot), conc);
      for (let u = -1; u <= 1; u += 2 / Math.max(1, Math.round(o.len / 6))) for (const v of [-1, 0, 1]) {
        const x = o.x + ax * u * (o.len / 2 - .3) + bx * v * (o.wid / 2 - .3), z = o.z + az * u * (o.len / 2 - .3) + bz * v * (o.wid / 2 - .3);
        C.geo(unitBox, mat4(x, fl * FLOOR_H / 2, z, .45, fl * FLOOR_H, .45), conc);
      }
    }
    const o = OBRAS[0], H = 42;                           // grúa: mástil, pluma y contrapeso
    G.geo(unitBox, mat4(o.x, H / 2, o.z, 1.6, H, 1.6), yel);
    G.geo(unitBox, mat4(o.x + 14, H, o.z, 40, 1.2, 1.2, .6), yel);
    G.geo(unitBox, mat4(o.x - 6, H - 1, o.z, 4, 2, 2, .6), col('#5a5f63'));
    add(C.build(), mats.concrete, { cast:true }); add(G.build(), mats.steel, { cast:true });
  }
  // Locales en el primer piso: las fachadas que dan a la 20B, la Calle 8 y la Calle 9 (la zona baja)
  // tienen tienditas hacia la calle, sin conexión con el interior de la torre (así es en Ciudad Guabinas).
  const SHOP_STREETS = ['Carrera 20B', 'Calle 8', 'Calle 9'];
  const mainRoads = publicRoads.filter(o => SHOP_STREETS.includes(o.r.name) && o.r.m.some(p => fairDist(p) < 450)), toMain = (p) => Math.min(...mainRoads.map(o => lineDist(p, o.r.pts) - o.hw));
  const shopWalls = [];
  for (const v of towerVols) {
    if (fairDist([v.x, v.z]) > 420) continue;
    const hl = v.len / 2, hw = v.wid / 2, C = [v.x, v.z];
    for (const [a, b, n] of [[[-hl, hw], [hl, hw], [0, 1]], [[hl, hw], [hl, -hw], [1, 0]], [[hl, -hw], [-hl, -hw], [0, -1]], [[-hl, -hw], [-hl, hw], [-1, 0]]]) {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ma = (a[0] + b[0]) / 2, mb = (a[1] + b[1]) / 2;
      if (L < 10) continue;
      const dm = toMain(local(C, v.rot, ma, mb)), dOut = toMain(local(C, v.rot, ma + n[0] * 6, mb + n[1] * 6));
      if (dm < 12 && dOut < dm - 3) shopWalls.push({ v, a, b, n, L, depth:dm, A:local(C, v.rot, ...a), B:local(C, v.rot, ...b) });
    }
  }
  const nearShop = (p, d) => shopWalls.some(w => segDist(p, w.A, w.B) < d);

  const fadeU = { value:new Float32Array(64) }, fade = new Float32Array(64), fadeTo = new Float32Array(64);
  {
    const fac = builder(), roofB = builder(), det = builder(), shop = builder(), plaza = builder(), F = T.FACADE_M;
    const plinth = col('#8b9094'), parapet = col('#ecebe6'), machine = col('#d9d8d2'), tank = col('#3d464d');
    for (const v of allVols) {
      const parent = new THREE.Matrix4().makeRotationY(v.rot).setPosition(v.x, 0, v.z), hl = v.len / 2, hw = v.wid / 2, H = v.h;
      const P = (x, y, z) => { _p.set(x, y, z).applyMatrix4(parent); return [_p.x, _p.y, _p.z]; };
      const tone = new THREE.Color(v.tone, v.tone, v.tone * .985), u0 = (v.u0 ?? v.i * 3.7) % F.w;
      // 4 fachadas: UV en metros (8 módulos × 8 pisos por baldosa de textura)
      const walls = [[[-hl, hw], [hl, hw]], [[hl, hw], [hl, -hw]], [[hl, -hw], [-hl, -hw]], [[-hl, -hw], [-hl, hw]]];
      for (const [a, b] of walls) {
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]), U0 = u0 / F.w, U1 = (u0 + L) / F.w, V1 = H / F.h;
        fac.quad([P(a[0], 0, a[1]), P(b[0], 0, b[1]), P(b[0], H, b[1]), P(a[0], H, a[1])], [[U0, 0], [U1, 0], [U1, V1], [U0, V1]], tone, v.i);
      }
      roofB.quad([P(-hl, H + .05, hw), P(hl, H + .05, hw), P(hl, H + .05, -hw), P(-hl, H + .05, -hw)], [[-hl, hw], [hl, hw], [hl, -hw], [-hl, -hw]], WHITE, v.i);
      // Antepecho de la cubierta, zócalo, franjas verticales de color y cuarto de máquinas con tanques
      box(det, 0, H + .45, hw - .1, v.len, .9, .2, parapet, 0, parent, v.i); box(det, 0, H + .45, -hw + .1, v.len, .9, .2, parapet, 0, parent, v.i);
      box(det, hl - .1, H + .45, 0, .2, .9, v.wid, parapet, 0, parent, v.i); box(det, -hl + .1, H + .45, 0, .2, .9, v.wid, parapet, 0, parent, v.i);
      box(det, 0, .6, 0, v.len + .4, 1.2, v.wid + .4, plinth, 0, parent, v.i);
      box(det, -hl / 3, H + 1.5, 0, 4.2, 3, Math.min(5, v.wid - 2), machine, 0, parent, v.i);
      if (v.simple) continue;
      const bands = [-hl + .7, hl - .7]; if (v.len > 24) bands.push((v.i % 3 - 1) * 3.2);
      for (const x of bands) for (const s of [1, -1]) box(det, x, (H + .9) / 2, s * (hw + .12), 1.2, H + .9, .3, v.accent, 0, parent, v.i);
      for (const s of [1, -1]) box(det, s * (hl + .12), (H + .9) / 2, 0, .3, H + .9, 2.4, v.accent, 0, parent, v.i);
      box(det, hl / 3, H + 1.1, -hw / 3, 2.2, 1.6, 2.2, tank, 0, parent, v.i);
    }
    // Locales: columnas, vitrina (se ilumina de noche), aviso de color y algunos toldos o cortinas metálicas
    const SIGNS = ['#d23b2f', '#f2c230', '#1f6fb8', '#2e9e5b', '#ffffff', '#e5702a', '#7b4bb3', '#111417'].map(col);
    const AWN = ['#c8382e', '#1f6fb8', '#2e9e5b', '#f0a92a', '#e9e7e1'].map(col), pillar = col('#e9e7e1'), shutter = col('#9fa5a9'), glassC = col('#3a4954');
    for (const w of shopWalls) {
      const { v } = w, parent = new THREE.Matrix4().makeRotationY(v.rot).setPosition(v.x, 0, v.z);
      const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1], ry = Math.atan2(-dz, dx), n = Math.max(2, Math.round(w.L / 4.4)), uw = w.L / n;
      const at = (t, o) => [w.a[0] + dx * t + w.n[0] * o, w.a[1] + dz * t + w.n[1] * o];
      for (let k = 0; k <= n; k++) { const [x, z] = at(k / n, .25); box(det, x, 1.65, z, .45, 3.3, .5, pillar, ry, parent, v.i); }
      for (let k = 0; k < n; k++) {
        const t = (k + .5) / n, r = rnd();
        let [x, z] = at(t, .28);
        if (r < .2) box(det, x, 1.4, z, uw - .5, 2.5, .06, shutter, ry, parent, v.i);
        else box(shop, x, 1.4, z, uw - .5, 2.5, .06, glassC, ry, parent, v.i);
        [x, z] = at(t, .32); box(det, x, 2.95, z, uw - .45, .55, .3, SIGNS[Math.floor(rnd() * SIGNS.length)], ry, parent, v.i);
        if (rnd() < .55) { [x, z] = at(t, .95); box(det, x, 2.6, z, uw - .7, .08, 1.3, AWN[Math.floor(rnd() * AWN.length)], ry, parent, v.i); }
      }
      // Andén ancho frente a los locales (del muro hasta la calle)
      const d = Math.min(12, w.depth + .4), Pp = (t, o) => { const [x, z] = at(t, o); _p.set(x, .015, z).applyMatrix4(parent); return [_p.x, .015, _p.z]; };
      floorQuad(plaza, [Pp(0, d), Pp(1, d), Pp(1, .1), Pp(0, .1)], [[0, d], [w.L, d], [w.L, 0], [0, 0]]);
    }
    const fg = fac.build(true), rg = roofB.build(true), dg = det.build(true);
    for (const [g, m] of [[fg, mats.facade], [rg, mats.roof], [dg, mats.detail]]) { fadeable(m); add(g, m, { cast:true }); }
    if (!shop.empty) { fadeable(mats.shop); add(shop.build(true), mats.shop); }
    if (!plaza.empty) add(plaza.build(), mats.sidewalk);
  }
  // Piscinas (borde de concreto, agua y asoleadoras) y parqueaderos (asfalto, líneas y carros)
  const lotCars = [];
  {
    const B = builder(), W = builder(), deck = col('#e6e1d4'), rim = col('#cfc8b8'), lounger = col('#f4f4f2'), asphalt = col('#5d6266'), line = col('#f2f2ee');
    for (const y of yards) {
      const parent = new THREE.Matrix4().makeRotationY(y.rot).setPosition(y.c[0], 0, y.c[1]);
      if (y.kind === 'pool') {
        box(B, 0, .07, 0, y.L, .14, y.W, deck, 0, parent);
        box(B, 0, .16, 0, y.L - 3.2, .06, y.W - 3.2, rim, 0, parent);
        const pL = y.L - 4, pW = y.W - 4, Pw = (a, b) => { _p.set(a, .2, b).applyMatrix4(parent); return [_p.x, .2, _p.z]; };
        floorQuad(W, [Pw(-pL / 2, pW / 2), Pw(pL / 2, pW / 2), Pw(pL / 2, -pW / 2), Pw(-pL / 2, -pW / 2)], [[0, 0], [1, 0], [1, 1], [0, 1]]);
        for (let k = 0; k < 3; k++) box(B, -y.L / 2 + 3 + k * 2.2, .3, y.W / 2 - .9, .8, .25, 1.9, lounger, 0, parent);
      } else if (y.kind === 'play') {                     // parque infantil: piso de caucho, rodadero, columpios
        box(B, 0, .04, 0, y.L, .08, y.W, col('#c4613f'), 0, parent);
        box(B, -2.5, 1.1, -1, 1.6, 2.2, 1.6, col('#2f7fc1'), 0, parent); box(B, -2.5, 2.35, -1, 1.9, .3, 1.9, col('#f2c230'), 0, parent);
        box(B, -.4, .65, -1, 2.8, .12, .8, col('#e0412f'), Math.PI, parent);
        for (const x of [1.6, 4.4]) box(B, x, 1.2, 2, .12, 2.4, .12, col('#4b5257'), 0, parent);
        box(B, 3, 2.4, 2, 3, .12, .12, col('#4b5257'), 0, parent);
        for (const x of [2.4, 3.6]) box(B, x, .55, 2, .5, .06, .3, col('#e0412f'), 0, parent);
      } else {
        box(B, 0, .03, 0, y.L, .06, y.W, asphalt, 0, parent);
        const n = Math.floor(y.L / 2.6), x0 = -n * 1.3;
        for (const side of [1, -1]) {
          for (let k = 0; k <= n; k++) box(B, x0 + k * 2.6, .065, side * (y.W / 2 - 2.6), .12, .02, 4.8, line, 0, parent);
          for (let k = 0; k < n; k++) if (rnd() < (fairDist(y.c) > 470 ? .35 : .6)) lotCars.push({ p:local(y.c, y.rot, x0 + (k + .5) * 2.6, side * (y.W / 2 - 2.6)), yaw:y.rot + Math.PI / 2 + (rnd() < .5 ? 0 : Math.PI) });
        }
      }
    }
    if (!B.empty) add(B.build(), mats.yard);
    if (!W.empty) add(W.build(), mats.water);
  }
  // Una torre que tapa la feria se "disuelve" con un tramado (no necesita transparencia ni ordenar mallas)
  function fadeable(mat) {
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uFade = fadeU;
      sh.vertexShader = 'attribute float aTower;\nuniform float uFade[64];\nvarying float vFade;\n' +
        sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vFade = uFade[int(aTower + .5)];');
      sh.fragmentShader = 'varying float vFade;\n' + sh.fragmentShader.replace('void main() {',
        'void main() {\n  if (vFade > .01 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) < vFade) discard;');
    };
    mat.customProgramCacheKey = () => 'torre-desvanece';
  }
  // ¿El segmento a→b atraviesa la torre? (prueba de cajas en coordenadas de la torre)
  function hits(v, a, b) {
    const c = Math.cos(v.rot), s = Math.sin(v.rot);
    const lx = (x, z) => (x - v.x) * c - (z - v.z) * s, lz = (x, z) => (x - v.x) * s + (z - v.z) * c;
    const o = [lx(a.x, a.z), a.y, lz(a.x, a.z)], e = [lx(b.x, b.z), b.y, lz(b.x, b.z)];
    const lo = [-v.len / 2 - 1, 0, -v.wid / 2 - 1], hi2 = [v.len / 2 + 1, v.h + 3, v.wid / 2 + 1];
    let t0 = 0, t1 = 1;
    for (let k = 0; k < 3; k++) {
      const d = e[k] - o[k];
      if (Math.abs(d) < 1e-9) { if (o[k] < lo[k] || o[k] > hi2[k]) return false; continue; }
      let ta = (lo[k] - o[k]) / d, tb = (hi2[k] - o[k]) / d; if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t0 > t1) return false;
    }
    return true;
  }

  /* ---------- Rejas y setos de los conjuntos (a lo largo de las calles, detrás del andén) ---------- */
  {
    const spots = [], PANEL = 2.5;
    for (const o of publicRoads) for (const sd of [1, -1]) {
      // Lejos de la feria los paneles son de 5 m (se ven de lejos y son la mitad de piezas)
      const off = o.hw + SIDEWALK + .25, sx = o.far ? 2 : 1, gate = o.far ? 13 : 26; let k = 0;
      walk(o.r.m, PANEL * sx, (c, t, n) => {
        k++;
        if (k % gate > gate - 3) return;                       // portón cada ~60 m
        const p = [c[0] + n[0] * sd * off, c[1] + n[1] * sd * off];
        if (inTowerVol(p, 1) || !nearTower(p, 26) || inYard(p, 1) || inMedian(p) || inPark(p)) return;
        if (fairDist(p) < 450 && (lineDist(p, paseoPts) < 8 || nearShop(p, 14))) return;
        if (onRoad(p, SIDEWALK + .6, o) || lineDist(p, o.r.pts) < off - .4) return;
        spots.push({ p, sx, yaw:Math.atan2(-t[1], t[0]), n:[n[0] * sd, n[1] * sd] });
      });
    }
    const fenceG = new THREE.PlaneGeometry(PANEL, 1.9); fenceG.translate(0, .95, 0);
    const hedgeG = new THREE.BoxGeometry(PANEL, .9, .7); hedgeG.translate(0, .45, 0);
    const fence = new THREE.InstancedMesh(fenceG, mats.fence, spots.length);
    const hedges = spots.filter((s, i) => (i * 7) % 10 < (s.sx > 1 ? 4 : 7));
    const hedge = new THREE.InstancedMesh(hedgeG, mats.hedge, hedges.length);
    const m = new THREE.Matrix4();
    spots.forEach((s, i) => fence.setMatrixAt(i, mat4(s.p[0], 0, s.p[1], s.sx, 1, 1, s.yaw)));
    hedges.forEach((s, i) => hedge.setMatrixAt(i, m.copy(mat4(s.p[0] + s.n[0] * .6, 0, s.p[1] + s.n[1] * .6, s.sx, .8 + (i % 4) * .1, 1, s.yaw))));
    fence.receiveShadow = true; hedge.castShadow = hedge.receiveShadow = true;
    scene.add(fence, hedge);
  }

  /* ---------- Postes de luz ---------- */
  const lampSpots = [];
  for (const o of publicRoads) {
    const sides = o.main && !o.sep ? [1, -1] : o.main ? [1, -1].filter(sd => { const c = o.r.m[Math.floor(o.r.m.length / 2)], a = o.r.m[Math.floor(o.r.m.length / 2) + 1]; const l = Math.hypot(a[0] - c[0], a[1] - c[1]); return inPoly([c[0] - (a[1] - c[1]) / l * sd * (o.hw + 6), c[1] + (a[0] - c[0]) / l * sd * (o.hw + 6)], medianM); }) : [1];
    for (const sd of sides) walk(o.r.m, o.far ? 44 : o.main ? 26 : 32, (c, t, n) => {
      const off = o.hw + .7, p = [c[0] + n[0] * sd * off, c[1] + n[1] * sd * off];
      if (onRoad(p, .4, o) || nearTent(p, 5) || inTowerVol(p)) return;
      lampSpots.push({ p, yaw:Math.atan2(n[1] * sd, -n[0] * sd) });      // el brazo mira hacia la vía
    });
  }
  const glowMesh = (() => {
    const B = builder(), metal = col('#5d666c');
    B.geo(new THREE.CylinderGeometry(.08, .12, 8, 6), mat4(0, 4, 0), metal);
    box(B, .85, 7.9, 0, 1.8, .08, .08, metal); box(B, 0, .25, 0, .3, .5, .3, col('#7c8387'));
    const lamps = new THREE.InstancedMesh(B.build(), mats.lamp, lampSpots.length);
    const headG = new THREE.BoxGeometry(.75, .14, .32); headG.translate(1.75, 7.84, 0);
    const heads = new THREE.InstancedMesh(headG, mats.lampHead, lampSpots.length);
    const gG = new THREE.PlaneGeometry(14, 14); gG.rotateX(-Math.PI / 2); gG.translate(1.75, .2, 0);
    const glows = new THREE.InstancedMesh(gG, mats.glow, lampSpots.length);
    lampSpots.forEach((s, i) => { const m = mat4(s.p[0], 0, s.p[1], 1, 1, 1, s.yaw); lamps.setMatrixAt(i, m); heads.setMatrixAt(i, m); glows.setMatrixAt(i, m); });
    lamps.castShadow = true; glows.renderOrder = 2; glows.visible = false;
    scene.add(lamps, heads, glows); return glows;
  })();

  /* ---------- Árboles: palmas y árboles de copa en el separador, parques, andenes y conjuntos ---------- */
  {
    const energia = [...SOLAR, ...SUBESTACION].map(z => ({ z, b:bbox(z, 0) })), inEnergia = (p) => energia.some(({ z, b }) => inBB(p, b) && inPoly(p, z));
    const broad = [], palm = [], free = (p, d = 3) => !onRoad(p, d) && !inEnergia(p) && !inTowerVol(p) && !inYard(p, 1.5) && !inBuilding(p) && !nearFair(p, 9) && (fairDist(p) > 320 || (!nearTent(p, 6) && lineDist(p, paseoPts) > 3.5));
    // Hileras en los bordes del separador, alternando palma y árbol
    for (const o of roads.filter(o => o.sep)) for (const sd of [1, -1]) {
      let k = 0;
      walk(o.r.m, 11, (c, t, n) => {
        const off = o.hw + SIDEWALK + 1.2, p = [c[0] + n[0] * sd * off, c[1] + n[1] * sd * off];
        if (!inMedian(p) || !free(p, SIDEWALK)) return;
        (k++ % 2 ? broad : palm).push(p);
      });
    }
    // Arborización de los andenes en las calles secundarias
    for (const o of publicRoads.filter(o => !o.sep)) for (const sd of [1, -1]) walk(o.r.m, 13, (c, t, n) => {
      const p = [c[0] + n[0] * sd * (o.hw + 1.4), c[1] + n[1] * sd * (o.hw + 1.4)];
      if (rnd() < (o.far ? .12 : .5) && !onRoad(p, .9, o) && !inTowerVol(p) && lineDist(p, o.r.pts) > o.hw + 1) broad.push(p);
    });
    // Parques, separador, jardines de los conjuntos y potreros con árboles sueltos (Yumbo es verde)
    // La probabilidad sigue la cobertura real (WorldCover): en el potrero, árboles sueltos; en la tierra, casi nada
    const O = LIMITES, cap = (hi ? 1600 : 900) + broad.length + palm.length, monte = [];
    const POR_SUELO = { b:.3, m:.12, p:.035, c:.03, u:.05, t:.004, a:0, h:.05, '':.05 };
    for (let tries = 0; tries < 30000 && broad.length + palm.length < cap; tries++) {
      const p = [O.minX + rnd() * (O.maxX - O.minX), O.minZ + rnd() * (O.maxZ - O.minZ)], s = SUELO ? SUELO.at(p[0], p[1]) : '';
      const prob = inPark(p) ? .45 : inMedian(p) ? .22 : nearTower(p, 20) ? .2 : onRoad(p, 20) ? .02 : POR_SUELO[s] ?? .05;
      if (rnd() < prob && free(p)) (rnd() < .15 && s !== 'b' ? palm : broad).push(p);
    }
    // Monte: copas grandes donde WorldCover dice bosque (cerros y quebradas), en todo el mapa
    if (SUELO) {
      const capM = hi ? 7000 : 3200;
      for (let tries = 0; tries < capM * 6 && monte.length < capM; tries++) {
        const p = [SUELO.x0 + rnd() * (SUELO.maxX - SUELO.x0), SUELO.z0 + rnd() * (SUELO.maxZ - SUELO.z0)];
        if (SUELO.at(p[0], p[1]) !== 'b' || fairDist(p) < 260 || inEnergia(p) || onRoad(p, 4) || inTowerVol(p) || inBuilding(p)) continue;
        monte.push(p);
      }
    }
    // Geometrías (una malla instanciada por especie, con colores por vértice)
    const BB = builder();
    BB.geo(new THREE.CylinderGeometry(.13, .2, 2.6, 5), mat4(0, 1.3, 0), col('#6b4f35'));
    BB.geo(new THREE.IcosahedronGeometry(1.7, 1), mat4(0, 3.5, 0, 1, .85, 1), col('#5c8c43'));
    BB.geo(new THREE.IcosahedronGeometry(1.15, 0), mat4(.9, 3.1, .35), col('#6d9c4b'));
    BB.geo(new THREE.IcosahedronGeometry(1.05, 0), mat4(-.8, 3.2, -.45), col('#527f3b'));
    const PB = builder(), frond = col('#4f8a3c');
    PB.geo(new THREE.CylinderGeometry(.15, .22, 7.2, 6), mat4(0, 3.6, 0), col('#8a7a62'));
    PB.geo(new THREE.IcosahedronGeometry(.35, 0), mat4(0, 7.1, 0), col('#5b4a33'));
    for (let k = 0; k < 9; k++) {
      const m = new THREE.Matrix4().makeTranslation(0, 7.2, 0)
        .multiply(new THREE.Matrix4().makeRotationY(k / 9 * Math.PI * 2 + (k % 2) * .2))
        .multiply(new THREE.Matrix4().makeRotationZ(-.35 - (k % 3) * .12))
        .multiply(new THREE.Matrix4().makeTranslation(1.45, 0, 0))
        .multiply(new THREE.Matrix4().makeScale(2.9, .05, .55));
      PB.geo(unitBox, m, frond);
    }
    const tint = new THREE.Color();
    // Lejos del trazado: árbol sencillo (28 triángulos en vez de 140) y sin sombra
    const FB = builder();
    FB.geo(new THREE.CylinderGeometry(.13, .2, 2.6, 4, 1, true), mat4(0, 1.3, 0), col('#6b4f35'));
    FB.geo(new THREE.IcosahedronGeometry(1.9, 0), mat4(0, 3.5, 0, 1, .9, 1), col('#5c8c43'));
    const nearArea = (p) => fairDist(p) < 380;
    // Copa de monte: una sola pieza de 8 triángulos, ancha y achatada (de lejos se ve igual que un árbol)
    const MB = builder();
    MB.geo(new THREE.OctahedronGeometry(1, 0), mat4(0, 5, 0, 6.4, 3.4, 6.4), col('#4f7a3a'));
    if (monte.length) {
      const im = new THREE.InstancedMesh(MB.build(), mats.tree, monte.length);
      monte.forEach((p, i) => {
        const s = .7 + rnd() * .8;
        im.setMatrixAt(i, mat4(p[0], 0, p[1], s, s * (.8 + rnd() * .5), s, rnd() * Math.PI * 2));
        im.setColorAt(i, tint.setHSL(.26 + rnd() * .07, .3 + rnd() * .2, .3 + rnd() * .12).multiplyScalar(2.1));
      });
      im.receiveShadow = true; scene.add(im);
    }
    for (const [B, list, shadow] of [[BB, broad.filter(nearArea), true], [PB, palm.filter(p => fairDist(p) < 700), true], [FB, broad.filter(p => !nearArea(p)), false]]) {
      if (!list.length) continue;
      const im = new THREE.InstancedMesh(B.build(), mats.tree, list.length);
      list.forEach((p, i) => {
        const s = .75 + rnd() * .55;
        im.setMatrixAt(i, mat4(p[0], 0, p[1], s, s * (.9 + rnd() * .25), s, rnd() * Math.PI * 2));
        im.setColorAt(i, tint.setHSL(.27 + rnd() * .06, .25 + rnd() * .2, .45 + rnd() * .15).multiplyScalar(2.1));
      });
      im.castShadow = shadow; im.receiveShadow = true; scene.add(im);
    }
  }

  /* ---------- Carros parqueados en las calles de los conjuntos ---------- */
  {
    const spots = [];
    for (const o of publicRoads.filter(o => !o.main)) for (const sd of [1, -1]) {
      const L = walk(o.r.m, 1e9, () => {});
      walk(o.r.m, 5.8, (c, t, n, d) => {
        if (d < 10 || d > L - 10 || rnd() > (o.far ? .07 : .38)) return;
        const p = [c[0] + n[0] * sd * (o.hw - 1.15), c[1] + n[1] * sd * (o.hw - 1.15)];
        if (onRoad(p, 2.5, o) || !nearTower(p, 34)) return;
        spots.push({ p, yaw:Math.atan2(-t[1], t[0]) + (rnd() < .5 ? 0 : Math.PI) });
      });
    }
    spots.push(...lotCars);
    const B = builder(), glass = col('#26313a'), tyre = col('#151719');
    box(B, 0, .58, 0, 4.2, .72, 1.76, WHITE); box(B, -.25, 1.22, 0, 2.3, .6, 1.6, glass); box(B, -.25, 1.54, 0, 2.1, .06, 1.5, WHITE);
    for (const x of [-1.35, 1.35]) box(B, x, .32, 0, .64, .64, 1.84, tyre);          // llantas: una pieza por eje (menos triángulos)
    const PAINT = ['#f1f1ef', '#f1f1ef', '#c7cacc', '#9ea3a7', '#2b2f33', '#9b1c1c', '#1f4f8f', '#e6e1d6', '#5b6066'];
    const cars = new THREE.InstancedMesh(B.build(), mats.car, spots.length);
    spots.forEach((s, i) => { cars.setMatrixAt(i, mat4(s.p[0], 0, s.p[1], 1, 1, 1, s.yaw)); cars.setColorAt(i, col(PAINT[Math.floor(rnd() * PAINT.length)])); });
    cars.castShadow = true; cars.receiveShadow = true; scene.add(cars);
  }

  /* ---------- Tarima ---------- */
  const screen = (() => {
    const B = builder(), parent = new THREE.Matrix4().makeRotationY(Math.atan2(STAGE.t.x, STAGE.t.z)).setPosition(STAGE.pos.x, 0, STAGE.pos.z);
    const deck = col('#2b2f33'), skirt = col('#1b1e21'), metal = col('#9aa3a8'), canvas = col('#f4f4f2'), black = col('#111315');
    box(B, 0, .55, 0, STAGE_W, 1.1, STAGE_D, skirt, 0, parent); box(B, 0, 1.13, 0, STAGE_W + .1, .06, STAGE_D + .1, deck, 0, parent);
    box(B, 0, 3.3, -STAGE_D / 2 + .3, STAGE_W - 1, 4.2, .25, deck, 0, parent);
    for (const x of [-STAGE_W / 2 + .3, STAGE_W / 2 - .3]) for (const z of [-STAGE_D / 2 + .3, STAGE_D / 2 - .3]) box(B, x, 3.3, z, .3, 6.6, .3, metal, 0, parent);
    box(B, 0, 6.5, STAGE_D / 2 - .3, STAGE_W, .45, .35, metal, 0, parent); box(B, 0, 6.5, -STAGE_D / 2 + .3, STAGE_W, .45, .35, metal, 0, parent);
    for (const x of [-STAGE_W / 2 + .3, STAGE_W / 2 - .3]) box(B, x, 6.5, 0, .35, .45, STAGE_D, metal, 0, parent);
    box(B, 0, 6.85, 0, STAGE_W + .3, .08, STAGE_D + .3, canvas, 0, parent);
    for (const x of [-STAGE_W / 2 - 1.1, STAGE_W / 2 + 1.1]) { box(B, x, .9, STAGE_D / 2 - 1, 1.1, 1.8, 1.1, black, 0, parent); box(B, x, 2.4, STAGE_D / 2 - 1, .9, 1.2, .9, black, 0, parent); }
    for (const x of [-2.5, 2.5]) box(B, x, 1.2, STAGE_D / 2 + .7, 1.4, .25, 1.4, deck, 0, parent);  // escalones
    add(B.build(), mats.stage, { cast:true });
    const s = new THREE.Mesh(new THREE.PlaneGeometry(STAGE_W - 3, 2.2), new THREE.MeshBasicMaterial({ color:0x0f9d6a }));
    s.applyMatrix4(mat4(0, 3.6, -STAGE_D / 2 + .44, 1, 1, 1, 0, parent)); scene.add(s); return s;
  })();

  /* ---------- Carpas de la feria (todas en una malla) ---------- */
  {
    const B = builder(), fabric = col('#fbfbf9'), wall = col('#f0f0ec'), metal = col('#9aa3a8'), wood = col('#d8c6a4');
    const goods = ['#e8d5b5', '#c94f3d', '#3d7cc9', '#f0c04a', '#6aa84f', '#ffffff', '#8e5a3c', '#f29ac0', '#333a40'].map(col);
    const v = new THREE.Vector3();
    const tri = (parent, a, b, c, color) => {
      const p = [a, b, c].map(q => { v.set(...q).applyMatrix4(parent); return [v.x, v.y, v.z]; });
      const e1 = p[1].map((x, k) => x - p[0][k]), e2 = p[2].map((x, k) => x - p[0][k]);
      const n = new THREE.Vector3(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]).normalize();
      const i = p.map(q => B.vert(q[0], q[1], q[2], n.x, n.y, n.z, 0, 0, color)); B.tri(...i);
    };
    const hd = TENT_D / 2 + .1, eave = 2.35, apex = 3.55;
    for (const tent of TENTS) {
      if (tent.enTarima) continue;                                                           // la carpa principal es la tarima
      const W = tent.w, hw = W / 2 + .1;                                                     // todas miden lo mismo; los puestos se reparten adentro
      const ry = Math.atan2(tent.front.x, tent.front.z), parent = new THREE.Matrix4().makeRotationY(ry).setPosition(tent.c.x, 0, tent.c.z);
      const A = [0, apex, 0], c4 = [[-hw, eave, hd], [hw, eave, hd], [hw, eave, -hd], [-hw, eave, -hd]];
      for (let k = 0; k < 4; k++) tri(parent, c4[k], c4[(k + 1) % 4], A, fabric);            // techo (doble cara por el material)
      // Faldón alrededor del techo; el del frente lleva el color de cada negocio
      box(B, 0, eave - .16, -hd, W + .2, .32, .03, fabric, 0, parent);
      for (const s of [-1, 1]) box(B, s * hw, eave - .16, 0, .03, .32, TENT_D + .2, fabric, 0, parent);
      const postes = [-W / 2, W / 2]; for (let x = -W / 2 + 3; x < W / 2 - 1; x += 3) postes.push(x);
      for (const x of postes) for (const z of [-TENT_D / 2, TENT_D / 2]) box(B, x, eave / 2, z, .06, eave, .06, metal, 0, parent);
      box(B, 0, 1.05, -TENT_D / 2, W, 2.1, .03, wall, 0, parent);                            // lona de atrás
      for (const s of [-1, 1]) box(B, s * W / 2, 1.05, -.5, .03, 2.1, TENT_D - 1, wall, 0, parent);   // costados
      const n = tent.puestos.length;
      for (let j = 1; j < n; j++) box(B, -W / 2 + W * j / n, .9, -.6, .03, 1.8, TENT_D - 1.4, wall, 0, parent);   // división entre puestos
      const xa = { x:Math.cos(ry), z:-Math.sin(ry) }, sg = Math.sign(tent.tan.x * xa.x + tent.tan.z * xa.z) || 1;
      for (const p of tent.puestos) if (!p.shop) box(B, sg * p.x, eave - .16, hd, p.w + .05, .32, .03, fabric, 0, parent);   // puesto reservado o libre: faldón blanco
      tent.shops.forEach(s => {
        // Centro del puesto en los ejes de la carpa (la carpa se reparte entre sus 1 a 4 puestos)
        const x = (s.pos.x - tent.c.x) * xa.x + (s.pos.z - tent.c.z) * xa.z, sw = s.slot.w, brand = col(s.color);
        const tw = Math.min(2.5, sw - .5), items = Math.max(2, Math.round(sw / .75)), step = (tw - .4) / (items - 1);
        box(B, x, eave - .16, hd, sw + (n === 1 ? .2 : .05), .32, .03, brand, 0, parent);       // faldón con su color
        box(B, x, .43, TENT_D / 2 - .55, tw, .76, .74, brand, 0, parent);                     // mantel
        box(B, x, .8, TENT_D / 2 - .55, tw + .05, .04, .8, wall, 0, parent);                   // tabla
        box(B, x, .62, -TENT_D / 2 + .3, tw - .2, 1.24, .4, wood, 0, parent);                  // estante de atrás
        box(B, x, 1.7, -TENT_D / 2 + .05, Math.min(1.6, sw - .6), .5, .02, brand, 0, parent);  // aviso
        for (let k = 0; k < items; k++) {                                                       // productos en la mesa y el estante
          const g = goods[(k * 3 + s.num) % goods.length], w = .18 + rnd() * .22, h = .1 + rnd() * .25;
          box(B, x - tw / 2 + .2 + k * step, .82 + h / 2, TENT_D / 2 - .55 + (rnd() - .5) * .3, w, h, w, g, 0, parent);
          box(B, x - tw / 2 + .3 + k * step * .9, 1.24 + h / 2, -TENT_D / 2 + .3, w, h, w * .8, goods[(k + s.num) % goods.length], 0, parent);
        }
      });
    }
    add(B.build(), mats.tent, { cast:true });
  }

  /* ---------- Tema, animación de torres y postes ---------- */
  const hemi = new THREE.HemisphereLight(0xdbe8f5, 0x8d8f78, 1.35);
  scene.add(hemi);
  // Colores de la pantalla de la tarima: siguen el tema de la app
  function theme(css) { screen.material.color.set(css('--accent')); }
  // Luz según la hora (src/cielo.js): colores de materiales, cielo, sol, ventanas y postes encendidos
  function light(L, sun) {
    const c = L.colors, set = (m, k) => m.color.set(c[k]);
    set(mats.ground, 'ground'); set(mats.park, 'grass'); set(mats.median, 'grass2');
    set(mats.sidewalk, 'sidewalk'); set(mats.curb, 'curb'); set(mats.road, 'asphalt'); set(mats.paseo, 'paseo');
    set(mats.facade, 'facade'); set(mats.roof, 'roof'); set(mats.hedge, 'hedge'); set(mats.mountain, 'mountain');
    for (const k of ['detail', 'tree', 'car', 'lamp', 'stage', 'yard', 'house', 'teja', 'lamina', 'casaDet']) set(mats[k], 'shade');
    set(mats.techo, 'shade');
    mats.lot.color.set(c.sidewalk);
    set(mats.tent, 'tent'); mats.markMain.color.set(c.marks); mats.markSec.color.set(c.marks);
    paintSky(L.top, L.sky);
    scene.background = new THREE.Color(L.sky);
    scene.fog = new THREE.Fog(L.sky, 380, 3000);          // map3d.js corre la niebla según lo lejos que esté la cámara
    const on = L.lights;
    mats.facade.emissiveIntensity = 1.1 * on; mats.house.emissiveIntensity = .9 * on;
    mats.shop.emissiveIntensity = .55 * on; if (mats.sign) mats.sign.emissiveIntensity = .7 * on; mats.water.emissiveIntensity = .8 * on;   // vitrinas y piscinas iluminadas
    mats.lampHead.emissiveIntensity = on > .25 ? 2.2 * Math.min(1, on * 1.3) : 0;
    glowMesh.visible = on > .25; mats.glow.opacity = .75 * Math.min(1, on * 1.3);
    mats.tent.emissive.setRGB(.353 * on, .29 * on, .22 * on);       // de noche la feria tiene luz propia
    hemi.color.set(L.hemi); hemi.groundColor.set(L.gnd); hemi.intensity = L.hi;
    sun.color.set(L.sun); sun.intensity = L.si;
  }
  // Calcula qué torres tapan la feria vista desde la cámara. Devuelve true mientras alguna se anima.
  function update(cam, targets, dt) {
    fadeTo.fill(0);
    for (const v of towerVols) {
      if (v.i === OUTER || fadeTo[v.i]) continue;
      const inside = hits(v, cam, cam);
      if (inside || targets.some(t => hits(v, cam, t))) fadeTo[v.i] = .82;
    }
    let moving = false;
    const k = Math.min(1, dt * 7);
    for (let i = 0; i < OUTER; i++) {
      const d = fadeTo[i] - fade[i];
      if (Math.abs(d) > .005) { fade[i] += d * k; moving = true; } else fade[i] = fadeTo[i];
      fadeU.value[i] = fade[i];
    }
    return moving;
  }
  const fairPoints = [FERIA_START.p, FERIA_MID.p, FERIA_END.p, STAGE.pos].map(p => new THREE.Vector3(p.x, 2, p.z));
  return { theme, light, update, fairPoints, mats };
}
