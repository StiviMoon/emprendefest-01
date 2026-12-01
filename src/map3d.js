// Mapa 3D con three.js. interfaz.js lo carga aparte (import dinámico) para que la página abra rápido.
import { S, CX, CY } from './data/zona.js';
import { SHOPS } from './datos.js';
import { css, onTheme } from './tema.js';
import { E3, FERIA_END, FERIA_MID, FERIA_START, H, PASEO_LEN, PATH_W, ROW_GAP, STAGE, STAGE_D, STAGE_W, TENTS, TENT_D, TENT_W, W, W3, bestMin, centerRaw, clamp, crSample, ease, feriaPts, firstRowAt, frame, inPoly, inTower, lineDist, lineLen, makeCurve, medianM, parkM, paseoCurve, paseoPts, reduceMotion, roadM, roomAt, rowLen, rows, segDist, smooth, stageF, startU, tentCount, towerRects, uAt, vadd, withY } from './geo.js';

/* =====================================================================
   12. MAPA 3D (three.js se descarga aparte; si falla, queda el plano 2D)
   ===================================================================== */
export function create3D(THREE, MapControls, ctx) {
  const { host } = ctx;
  let vw = 0, vh = 0;
  const syncSize = () => { const z = ctx.size(); vw = z.vw; vh = z.vh; };
  syncSize();
  const V = (o, y) => new THREE.Vector3(o.x, y ?? o.y ?? 0, o.z);
  const touch = matchMedia('(pointer:coarse)').matches;
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias:true, powerPreference:'high-performance' }); }
  catch { renderer = new THREE.WebGLRenderer({ antialias:false, powerPreference:'low-power' }); }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, touch ? 1.75 : 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const canvas = renderer.domElement; canvas.style.display = 'none';
  host.appendChild(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, .5, 3000);
  const controls = new MapControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.12; controls.screenSpacePanning = false;
  controls.zoomSpeed = 1.1; controls.rotateSpeed = .6; controls.panSpeed = 1;
  controls.minDistance = 14; controls.maxDistance = 420; controls.maxPolarAngle = 1.3;
  controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };

  const hemi = new THREE.HemisphereLight(0xffffff, 0xa8b2ad, 1.6); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff6e8, 1.9);
  sun.castShadow = true; sun.shadow.mapSize.set(touch ? 1024 : 2048, touch ? 1024 : 2048);
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = .4; scene.add(sun); scene.add(sun.target);

  const DS = THREE.DoubleSide;
  const M = (o = {}) => new THREE.MeshStandardMaterial({ roughness:1, ...o });
  const mats = { ground:M(), park:M(), median:M(), road:M({ side:DS }), curb:M({ side:DS }), paseo:M({ side:DS }),
    block:M(), blockTop:M(), tree:M({ flatShading:true }), tent:M({ roughness:.85 }), stage:M({ roughness:.6 }),
    pole:M({ color:0x9aa3a8, roughness:.6, metalness:.3 }), screen:new THREE.MeshBasicMaterial({ color:0x0f9d6a }) };

  function ribbon(pts, w, y) {
    const pos = [], idx = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      pos.push(pts[i][0] - tz * w / 2, y, pts[i][1] + tx * w / 2, pts[i][0] + tz * w / 2, y, pts[i][1] - tx * w / 2);
      if (i) { const k = (i - 1) * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3));
    g.setIndex(idx); return g;
  }
  function flatPoly(pts, y) {
    const g = new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z))));
    g.rotateX(-Math.PI / 2); g.translate(0, y, 0); return g;
  }

  // Suelo, parques, vías y bloques
  { const g = new THREE.Mesh(new THREE.PlaneGeometry(W + 600, H + 600), mats.ground); g.rotation.x = -Math.PI / 2; g.receiveShadow = true; scene.add(g); }
  for (const p of parkM) scene.add(new THREE.Mesh(flatPoly(p, .02), mats.park));
  { const m = new THREE.Mesh(flatPoly(medianM, .03), mats.median); m.receiveShadow = true; scene.add(m); }
  roadM.forEach((r, i) => scene.add(new THREE.Mesh(ribbon(r.m, r.w * S + 4, .04 + i * .0004), mats.curb)));
  roadM.forEach((r, i) => { const m = new THREE.Mesh(ribbon(r.m, r.w * S, .08 + i * .0006), mats.road); m.receiveShadow = true; scene.add(m); });
  for (const t of towerRects) {
    const h = 7, m = new THREE.Mesh(new THREE.BoxGeometry(t.len, h, t.wid), [mats.block, mats.block, mats.blockTop, mats.block, mats.block, mats.block]);
    m.position.set(t.x, h / 2, t.z); m.rotation.y = t.rot; m.receiveShadow = true; scene.add(m);
  }
  { const m = new THREE.Mesh(ribbon(paseoPts, PATH_W, .06), mats.paseo); m.receiveShadow = true; scene.add(m); }

  // Tarima central
  {
    const g = new THREE.Group(); g.position.copy(V(STAGE.pos));
    g.rotation.y = Math.atan2(STAGE.t.x, STAGE.t.z);
    const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
    add(new THREE.BoxGeometry(STAGE_W, 1.1, STAGE_D), mats.stage, 0, .55, 0);
    add(new THREE.BoxGeometry(STAGE_W, .12, STAGE_D), mats.tent, 0, 1.16, 0).castShadow = false;
    add(new THREE.BoxGeometry(STAGE_W - 1, 4.2, .25), mats.stage, 0, 3.3, -STAGE_D / 2 + .3);
    add(new THREE.BoxGeometry(STAGE_W - 3, 2.2, .05), mats.screen, 0, 3.6, -STAGE_D / 2 + .46);
    for (const x of [-STAGE_W / 2 + .3, STAGE_W / 2 - .3]) for (const z of [-STAGE_D / 2 + .3, STAGE_D / 2 - .3]) add(new THREE.BoxGeometry(.3, 6, .3), mats.pole, x, 3, z);
    add(new THREE.BoxGeometry(STAGE_W + .4, .5, STAGE_D + .4), mats.pole, 0, 6.2, 0);
    add(new THREE.BoxGeometry(STAGE_W + .2, .08, STAGE_D + .2), mats.tent, 0, 6.5, 0);
    for (const x of [-STAGE_W / 2 - 1.2, STAGE_W / 2 + 1.2]) add(new THREE.BoxGeometry(1.2, 2.6, 1.2), mats.stage, x, 1.3, STAGE_D / 2 - 1);
    scene.add(g);
  }
  // Carpas (geometrías compartidas para que sigan siendo livianas en el celular)
  const brandMats = {}, brandMat = (c) => brandMats[c] || (brandMats[c] = new THREE.MeshStandardMaterial({ color:c, roughness:.75 }));
  {
    const roofG = new THREE.ConeGeometry(1, 1.3, 4, 1); roofG.rotateY(Math.PI / 4); roofG.scale(TENT_W / Math.SQRT2 * 1.04, 1, TENT_D / Math.SQRT2 * 1.04);
    const poleG = new THREE.CylinderGeometry(.05, .05, 2.3, 6), backG = new THREE.BoxGeometry(TENT_W, 2.1, .04);
    const counterG = new THREE.BoxGeometry(TENT_W / 2 - .3, .95, .7), flapG = new THREE.BoxGeometry(TENT_W / 2 - .15, .38, .05), showG = new THREE.BoxGeometry(1.6, .5, .3);
    for (const tent of TENTS) {
      const g = new THREE.Group(); g.position.copy(V(tent.c)); g.rotation.y = Math.atan2(tent.front.x, tent.front.z);
      const add = (geo, mat, x, y, z, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; g.add(m); return m; };
      add(roofG, mats.tent, 0, 2.95, 0);
      for (const [x, z] of [[-3, -2], [3, -2], [-3, 2], [3, 2], [0, 2], [0, -2]]) add(poleG, mats.pole, x, 1.15, z, false);
      add(backG, mats.tent, 0, 1.25, -TENT_D / 2, false);
      const xa = { x:Math.cos(g.rotation.y), z:-Math.sin(g.rotation.y) };
      tent.shops.forEach(s => {
        const x = (((s.pos.x - tent.c.x) * xa.x + (s.pos.z - tent.c.z) * xa.z) < 0 ? -1 : 1) * TENT_W / 4;
        add(counterG, brandMat(s.color), x, .48, TENT_D / 2 - .55, false);
        add(flapG, brandMat(s.color), x, 2.15, TENT_D / 2 + .02, false);
        add(showG, mats.tent, x + .1, 1.2, -TENT_D / 2 + .3, false);
      });
      scene.add(g);
    }
  }
  const selRing = new THREE.Mesh(new THREE.RingGeometry(1.3, 1.75, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent:true, opacity:0, depthWrite:false }));
  selRing.position.y = .12; selRing.renderOrder = 4; scene.add(selRing);
  {
    const c = FERIA_MID.p;
    sun.position.set(c.x - 110, 200, c.z + 80); sun.target.position.copy(V(c));
    const r = lineLen / 2 + 30; Object.assign(sun.shadow.camera, { left:-r, right:r, top:r, bottom:-r, near:10, far:600 }); sun.shadow.camera.updateProjectionMatrix();
  }
  // Árboles (pocos, lejos de la feria)
  {
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const spots = [];
    const ok = (p) => !inTower(p) && roadM.every(r => lineDist(p, r.m) > r.w * S / 2 + 3) && lineDist(p, paseoPts) > 5 && lineDist(p, feriaPts) > 14;
    const minX = -CX * S, minZ = -CY * S; let tries = 0;
    while (spots.length < 200 && tries++ < 8000) {
      const p = [minX + rnd() * W, minZ + rnd() * H];
      const inPark = parkM.some(pl => inPoly(p, pl)), inMed = inPoly(p, medianM);
      if ((inPark ? rnd() < .35 : inMed ? rnd() < .5 : 0) && ok(p)) spots.push(p);
    }
    const im = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), mats.tree, spots.length), o = new THREE.Object3D();
    spots.forEach((p, i) => { const r = 1.8 + rnd() * 1.6; o.position.set(p[0], r * 1.1, p[1]); o.scale.setScalar(r); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
    im.castShadow = true; scene.add(im);
  }
  // Nombres de calles
  function streetLabel(text, a, b) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 64;
    const g = c.getContext('2d'); g.font = '700 34px Manrope, Inter, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#8a9498'; g.fillText(text, 256, 34);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(26, 3.25), new THREE.MeshBasicMaterial({ map:t, transparent:true, depthWrite:false }));
    m.rotation.x = -Math.PI / 2;
    let ang = Math.atan2(-(b[1] - a[1]), b[0] - a[0]); if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
    m.rotation.z = ang; m.position.set((a[0] + b[0]) / 2, .16, (a[1] + b[1]) / 2); scene.add(m);
  }
  for (const r of roadM) {
    if (!r.name) continue;
    const n = r.m.length; if (n < 20) continue;
    for (const f of (r.main ? [.25, .7] : [.45])) { const i = Math.min(n - 3, Math.max(2, Math.floor(n * f))); streetLabel(r.name, r.m[i - 2], r.m[i + 2]); }
  }

  // Tema
  function applyTheme() {
    const set = (m, n) => m.color.set(css(n));
    set(mats.ground, '--map-ground'); set(mats.park, '--map-park'); set(mats.median, '--map-park-2');
    set(mats.road, '--map-road'); set(mats.curb, '--map-curb'); set(mats.paseo, '--map-paseo');
    set(mats.block, '--map-block'); set(mats.blockTop, '--map-block-top'); set(mats.tree, '--map-tree'); set(mats.tent, '--map-tent'); set(mats.stage, '--map-stage');
    const lit = parseFloat(css('--map-lit')) || 0;
    scene.background = new THREE.Color(css('--map-sky')); scene.fog = new THREE.Fog(css('--map-sky'), 320, 850);
    hemi.intensity = lit ? .9 : 1.6; sun.intensity = lit ? .7 : 1.9;
    selRing.material.color.set(css('--accent')); mats.screen.color.set(css('--accent'));
  }
  applyTheme(); onTheme(applyTheme);

  // Cámara: vistas y transiciones suaves (se interpolan distancia, ángulos y centro)
  const azAlong = (t) => Math.atan2(-t.x, -t.z);
  const sph = new THREE.Spherical();
  function camState() { sph.setFromVector3(new THREE.Vector3().subVectors(camera.position, controls.target)); return { target:controls.target.clone(), dist:sph.radius, polar:sph.phi, az:sph.theta }; }
  function applyCam(st) {
    sph.set(st.dist, Math.max(.0001, st.polar), st.az);
    camera.position.copy(st.target).add(new THREE.Vector3().setFromSpherical(sph));
    controls.target.copy(st.target);
  }
  let tween = null;
  function flyTo(to, ms = 900) {
    const from = camState();
    const st = { target:to.target ?? from.target, dist:to.dist ?? from.dist, polar:to.polar ?? from.polar, az:to.az ?? from.az };
    let dAz = st.az - from.az; dAz = Math.atan2(Math.sin(dAz), Math.cos(dAz)); st.az = from.az + dAz;
    if (reduceMotion || ms === 0) { applyCam(st); controls.update(); tween = null; return; }
    tween = { from, to:st, start:performance.now(), ms };
  }
  const fitDist = (len) => len / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) * (vw < vh ? 1.25 : .9);
  const VIEWS = {
    general: () => ({ target:V(frame(uAt(lineLen * .3)).p), dist:Math.min(230, fitDist(lineLen) * .8), polar:.9, az:azAlong(FERIA_START.t) + .22 }),
    pasillo: () => ({ target:V(frame(uAt(firstRowAt + 22)).p, 1.5), dist:26, polar:1.24, az:azAlong(FERIA_START.t) }),
    plano:   () => ({ target:V(FERIA_MID.p), dist:fitDist(lineLen) * 1.35, polar:.0001, az:azAlong(FERIA_MID.t) }),
  };
  let view = 'general';
  function setView(v, ms = 1000) {
    view = v;
    document.querySelectorAll('.views button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === v)));
    controls.enableRotate = v !== 'plano';
    controls.maxPolarAngle = 1.3;
    flyTo(VIEWS[v](), ms);
    if (tween) tween.done = () => { if (view === 'plano') controls.maxPolarAngle = .0001; };
    else if (v === 'plano') controls.maxPolarAngle = .0001;
  }
  const BOUND = { minX:-CX * S, maxX:(1236 - CX) * S, minZ:-CY * S, maxZ:(912 - CY) * S };
  controls.addEventListener('change', () => {
    const t = controls.target, cx = clamp(t.x, BOUND.minX, BOUND.maxX), cz = clamp(t.z, BOUND.minZ, BOUND.maxZ);
    if (cx !== t.x || cz !== t.z) { const dx = cx - t.x, dz = cz - t.z; t.x += dx; t.z += dz; camera.position.x += dx; camera.position.z += dz; }
  });
  // Encuadra un puesto en el centro del espacio libre.
  // along = cámara detrás, mirando a lo largo del sendero (para pasar de uno a otro sin giros bruscos).
  function frameShop(s, { along = false, bottomPx = null, instant = false } = {}) {
    const flat = view === 'plano';
    const dist = flat ? 45 : along ? 38 : 32, polar = flat ? .0001 : along ? .8 : .66;
    const az = flat ? camState().az : along ? azAlong(s.tent.tan) : Math.atan2(s.tent.front.x, s.tent.front.z);
    const fa = ctx.freeArea(bottomPx);
    const offsetPx = vh / 2 - (fa.top + (vh - fa.bottom)) / 2;
    const mPerPx = 2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / vh;
    const shift = offsetPx * mPerPx / (flat ? 1 : Math.cos(polar) * .9 + .1);
    flyTo({ target:V(s.pos).add(new THREE.Vector3(Math.sin(az), 0, Math.cos(az)).multiplyScalar(shift)), dist, polar, az }, instant ? 0 : along ? 650 : 900);
  }

  // Marcadores
  const tmp = new THREE.Vector3();
  const project = (v) => {
    tmp.set(v.x, v.y || 0, v.z).project(camera);
    return { x:(tmp.x + 1) / 2 * vw, y:(1 - tmp.y) / 2 * vh, ok:!(tmp.z > 1 || Math.abs(tmp.x) > 1.2 || Math.abs(tmp.y) > 1.2), depth:tmp.z };
  };

  // Bucle
  let running = false, lost = false;
  function resize() {
    syncSize();
    renderer.setSize(vw, vh, false); camera.aspect = vw / vh;
    camera.fov = vw < 600 ? 50 : 42; camera.updateProjectionMatrix();
  }
  function loop(now) {
    if (!running) return;
    requestAnimationFrame(loop);
    syncSize();
    if (lost) return;
    const on = ctx.selected();
    selRing.material.opacity = on ? .9 : 0;
    if (on && !reduceMotion) selRing.scale.setScalar(1 + .12 * Math.sin(now / 260));
    if (tween) {
      const k = Math.min(1, (now - tween.start) / tween.ms), e = ease(k), a = tween.from, b = tween.to;
      applyCam({ target:a.target.clone().lerp(b.target, e), dist:a.dist + (b.dist - a.dist) * e, polar:a.polar + (b.polar - a.polar) * e, az:a.az + (b.az - a.az) * e });
      if (k >= 1) { const done = tween.done; tween = null; done?.(); }
    }
    controls.update();
    renderer.render(scene, camera);
    const st = camState();
    ctx.layoutPins(project, { near:st.dist < 70 || view === 'pasillo', compact:st.dist > 150, az:st.az });
  }
  {
    let tap = null;
    canvas.addEventListener('pointerdown', e => { tween = null; ctx.onMapTouch(); tap = { x:e.clientX, y:e.clientY, t:performance.now() }; });
    canvas.addEventListener('pointerup', e => {
      if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 8 && performance.now() - tap.t < 350) ctx.exitFocus();
      tap = null;
    });
  }
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; ctx.onLost(); });
  canvas.addEventListener('webglcontextrestored', () => { lost = false; ctx.onRestored(); });

  resize(); applyCam(VIEWS.general()); controls.update();
  renderer.render(scene, camera);                   // primer cuadro: si WebGL falla, falla aquí y no a medias
  return {
    kind:'3d',
    show() { canvas.style.display = 'block'; if (!running) { running = true; requestAnimationFrame(loop); } },
    hide() { canvas.style.display = 'none'; running = false; },
    resize,
    home(instant) { setView('general', instant ? 0 : 1000); },
    refit() { setView(view === 'pasillo' ? 'general' : view, 700); },
    mark(id) { const s = SHOPS.find(x => x.id === id); if (s) selRing.position.set(s.pos.x, .12, s.pos.z); },
    focus: frameShop,
    focusPoint(p, kind) {
      const st = camState();
      flyTo(kind === 'stage' ? { target:V(p), dist:34, polar:1.0 } : { target:V(p), dist:Math.min(st.dist, 34), polar:Math.min(st.polar, 1.05) });
    },
    setView,
    zoom(f) { const st = camState(); flyTo({ dist:clamp(st.dist * f, controls.minDistance, controls.maxDistance) }, 450); },
    compass() { flyTo({ az:view === 'plano' ? azAlong(FERIA_MID.t) : 0 }, 650); },
  };
}

