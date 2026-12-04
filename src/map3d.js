// Mapa 3D con three.js. interfaz.js lo carga aparte (import dinámico) para que la página abra rápido.
// La escena (torres, vías, rejas, árboles, carpas…) se arma en escena3d.js; aquí van la cámara,
// la luz del sol, los nombres de calles y el bucle de dibujo.
import { LIMITES, SUELO } from './ciudad.js';
import { SHOPS } from './datos.js';
import { css, onTheme } from './tema.js';
import { horaLocal, luz } from './cielo.js';
import { FERIA_MID, FERIA_START, clamp, ease, firstRowAt, frame, lineLen, reduceMotion, roadM, uAt } from './geo.js';
import { buildCity } from './escena3d.js';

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
  const hi = !touch && (navigator.hardwareConcurrency || 4) >= 4;
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias:true, powerPreference:'high-performance' }); }
  catch { renderer = new THREE.WebGLRenderer({ antialias:false, powerPreference:'low-power' }); }
  let maxDpr = Math.min(window.devicePixelRatio || 1, touch ? 1.75 : 2);
  renderer.setPixelRatio(maxDpr);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const canvas = renderer.domElement; canvas.style.display = 'none';
  host.appendChild(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 1, LIMITES.r + 5200);
  const controls = new MapControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.12; controls.screenSpacePanning = false;
  controls.zoomSpeed = 1.1; controls.rotateSpeed = .6; controls.panSpeed = 1;
  controls.minDistance = 14; controls.maxDistance = 300; controls.maxPolarAngle = 1.3;
  controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };

  // Sol: su dirección y color salen de la hora real (src/cielo.js)
  const sun = new THREE.DirectionalLight(0xfff3df, 2.1);
  sun.castShadow = true; sun.shadow.mapSize.set(touch ? 1024 : 2048, touch ? 1024 : 2048);
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = .5; scene.add(sun); scene.add(sun.target);
  const SUN_DIR = new THREE.Vector3(-110, 210, 70).normalize();

  const t0 = performance.now();
  const city = buildCity(THREE, scene, { hi });
  if (import.meta.env?.DEV) console.debug(`Escena 3D armada en ${Math.round(performance.now() - t0)} ms`);
  if (import.meta.env?.DEV) { window.__scene3d = scene; window.__fly3d = (to, ms) => flyTo(to, ms); }   // solo en desarrollo, para medir y mirar

  const selRing = new THREE.Mesh(new THREE.RingGeometry(1.3, 1.75, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent:true, opacity:0, depthWrite:false }));
  selRing.position.y = .3; selRing.renderOrder = 4; scene.add(selRing);

  // Nombres de calles pintados sobre el asfalto
  function streetLabel(text, a, b) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 64;
    const g = c.getContext('2d'); g.font = '700 34px Manrope, Inter, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 6; g.strokeStyle = 'rgba(20,24,27,.55)'; g.strokeText(text, 256, 34);
    g.fillStyle = 'rgba(255,255,255,.92)'; g.fillText(text, 256, 34);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(26, 3.25), new THREE.MeshBasicMaterial({ map:t, transparent:true, depthWrite:false, fog:false }));
    m.rotation.x = -Math.PI / 2;
    let ang = Math.atan2(-(b[1] - a[1]), b[0] - a[0]); if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
    m.rotation.z = ang; m.position.set((a[0] + b[0]) / 2, .22, (a[1] + b[1]) / 2); m.renderOrder = 3; scene.add(m);
  }
  // Un nombre por tramo largo; si la misma calle ya tiene uno a menos de 160 m, no se repite
  const labeled = [];
  for (const r of roadM) {
    if (!r.name || r.priv) continue;
    const n = r.m.length; if (n < 20) continue;
    for (const f of (r.main ? [.25, .7] : [.45])) {
      const i = Math.min(n - 3, Math.max(2, Math.floor(n * f))), c = r.m[i];
      if (labeled.some(l => l.name === r.name && Math.hypot(l.c[0] - c[0], l.c[1] - c[1]) < 160)) continue;
      labeled.push({ name:r.name, c }); streetLabel(r.name, r.m[i - 2], r.m[i + 2]);
    }
  }

  // Ruta a pie hasta la feria (al tocar un conjunto): cinta del color de la app sobre la calle
  const routeMat = new THREE.MeshBasicMaterial({ transparent:true, opacity:.92, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-4, polygonOffsetUnits:-4 });
  let routeMesh = null;
  function showRoute(pts) {
    if (routeMesh) { scene.remove(routeMesh); routeMesh.geometry.dispose(); routeMesh = null; }
    if (pts && pts.length > 1) {
      const P = [], I = [], w = 1.6;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
        let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
        P.push(pts[i][0] - tz * w, .32, pts[i][1] + tx * w, pts[i][0] + tz * w, .32, pts[i][1] - tx * w);
        if (i) { const k = (i - 1) * 2; I.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
      routeMesh = new THREE.Mesh(g, routeMat); routeMesh.renderOrder = 5; scene.add(routeMesh);
    }
    redraw();
  }

  // Tema
  let dirty = 2;                                   // cuadros que faltan por dibujar
  const redraw = () => { dirty = Math.max(dirty, 2); };
  function applyTheme() {
    city.theme(css);
    selRing.material.color.set(css('--accent')); routeMat.color.set(css('--accent'));
    redraw();
  }
  applyTheme(); onTheme(applyTheme);

  // Luz según la hora de Colombia; se revisa cada minuto (?hora=17.5 o __feria.hora(17.5) para ver otra)
  let forced = (() => { const q = parseFloat(new URLSearchParams(location.search).get('hora')); return q >= 0 && q < 24 ? q : null; })();
  let lightKey = '';
  function applyLight() {
    const { h, doy } = horaLocal(), hh = forced ?? h, key = (hh * 60 | 0) + '/' + doy;
    if (key === lightKey) return;
    lightKey = key;
    const L = luz(hh, doy);
    city.light(L, sun); SUN_DIR.set(...L.dir);
    if (lastSt) fitShadow(lastSt);
    redraw();
  }
  let lastSt = null;
  applyLight();
  setInterval(() => { if (document.visibilityState === 'visible') applyLight(); }, 60e3);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') applyLight(); });

  // Cámara: vistas y transiciones suaves (se interpolan distancia, ángulos y centro)
  const azAlong = (t) => Math.atan2(-t.x, -t.z);
  const sph = new THREE.Spherical();
  function camState() { sph.setFromVector3(new THREE.Vector3().subVectors(camera.position, controls.target)); return { target:controls.target.clone(), dist:sph.radius, polar:sph.phi, az:sph.theta }; }
  function applyCam(st) {
    sph.set(st.dist, Math.max(.0001, st.polar), st.az);
    camera.position.copy(st.target).add(new THREE.Vector3().setFromSpherical(sph));
    controls.target.copy(st.target);
  }
  let tween = null, zoomGoal = null;               // zoomGoal: distancia meta del zoom con rueda/trackpad
  function flyTo(to, ms = 900) {
    const from = camState();
    const st = { target:to.target ?? from.target, dist:to.dist ?? from.dist, polar:to.polar ?? from.polar, az:to.az ?? from.az };
    let dAz = st.az - from.az; dAz = Math.atan2(Math.sin(dAz), Math.cos(dAz)); st.az = from.az + dAz;
    redraw(); zoomGoal = null;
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
  // Toda la zona importada (con suelo real), menos el borde donde el suelo se desvanece; si no hay suelo, los conjuntos
  const IN = 150, BOUND = SUELO
    ? { minX:Math.min(LIMITES.minX, SUELO.x0 + IN), maxX:Math.max(LIMITES.maxX, SUELO.maxX - IN), minZ:Math.min(LIMITES.minZ, SUELO.z0 + IN), maxZ:Math.max(LIMITES.maxZ, SUELO.maxZ - IN) }
    : { minX:LIMITES.minX - 80, maxX:LIMITES.maxX + 80, minZ:LIMITES.minZ - 80, maxZ:LIMITES.maxZ + 80 };
  controls.addEventListener('change', () => {
    redraw();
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

  // La sombra sigue a la cámara: cubre lo que se ve con el mismo mapa de sombras (más nítida de cerca).
  let shadowR = 0;
  function fitShadow(st) {
    const r = clamp(st.dist * .8, 55, 190), step = r * 2 / sun.shadow.mapSize.x;
    const tx = Math.round(st.target.x / step) * step, tz = Math.round(st.target.z / step) * step;   // en la rejilla de texeles: no titila
    sun.target.position.set(tx, 0, tz); sun.position.set(tx, 0, tz).addScaledVector(SUN_DIR, 400);
    if (Math.abs(r - shadowR) > r * .08) {
      shadowR = r; Object.assign(sun.shadow.camera, { left:-r, right:r, top:r, bottom:-r, near:50, far:900 }); sun.shadow.camera.updateProjectionMatrix();
    }
  }

  // Calidad adaptativa: si el celular no da ~35 cuadros por segundo moviendo el mapa, baja resolución y sombras.
  let quality = 0, slow = 0, frames = 0, lastDraw = 0, lastDegrade = 0, slowWindows = 0, markAt = -1e9;
  function degrade(now) {
    quality++; lastDegrade = now; slow = frames = 0;
    if (quality === 1) { maxDpr = Math.min(maxDpr, 1.25); renderer.setPixelRatio(maxDpr); }
    else if (quality === 2) { maxDpr = 1; renderer.setPixelRatio(1); renderer.shadowMap.type = THREE.PCFShadowMap; sun.shadow.map?.dispose(); sun.shadow.map = null; sun.shadow.mapSize.set(1024, 1024); }
    else if (quality === 3) { renderer.shadowMap.enabled = false; scene.traverse(o => { if (o.material) o.material.needsUpdate = true; }); }
    resize();
  }

  // Bucle: solo dibuja cuando algo cambió (cámara, tema, selección…); quieto, no gasta batería.
  let running = false, lost = false, lastNow = 0;
  function resize() {
    syncSize();
    renderer.setSize(vw, vh, false); camera.aspect = vw / vh;
    camera.fov = vw < 600 ? 50 : 42; camera.updateProjectionMatrix();
    controls.maxDistance = Math.max(260, VIEWS.plano().dist * 1.25, fitDist(LIMITES.r * 1.6));   // alejar hasta ver toda Ciudad Guabinas
    redraw();
  }
  function loop(now) {
    if (!running) return;
    requestAnimationFrame(loop);
    const { vw:w, vh:h } = ctx.size(); if (w !== vw || h !== vh) resize();
    if (lost) return;
    const dt = Math.min(.1, (now - (lastNow || now)) / 1000); lastNow = now;
    const on = ctx.selected();
    if (selRing.material.opacity !== (on ? .9 : 0)) { selRing.material.opacity = on ? .9 : 0; redraw(); }
    // El anillo late 2,5 s al elegir un puesto y luego queda quieto (así el mapa deja de redibujarse)
    if (on && !reduceMotion && now - markAt < 2500) { selRing.scale.setScalar(1 + .12 * Math.sin((now - markAt) / 260)); redraw(); }
    else if (selRing.scale.x !== 1) { selRing.scale.setScalar(1); redraw(); }
    if (tween) {
      const k = Math.min(1, (now - tween.start) / tween.ms), e = ease(k), a = tween.from, b = tween.to;
      applyCam({ target:a.target.clone().lerp(b.target, e), dist:a.dist + (b.dist - a.dist) * e, polar:a.polar + (b.polar - a.polar) * e, az:a.az + (b.az - a.az) * e });
      redraw();
      if (k >= 1) { const done = tween.done; tween = null; done?.(); }
    }
    if (zoomGoal !== null) {                       // zoom de rueda/trackpad: se acerca a la meta poco a poco
      const c = camState(), d = c.dist + (zoomGoal - c.dist) * Math.min(1, dt * 14);
      applyCam({ ...c, dist:d }); redraw();
      if (Math.abs(zoomGoal - d) < .05) zoomGoal = null;
    }
    if (controls.update()) redraw();
    const st = camState();
    if (dirty > 0) {
      // Niebla según lo lejos que esté la cámara: de cerca se ve el horizonte brumoso; de lejos, toda la ciudad nítida
      if (scene.fog) { scene.fog.near = Math.max(380, st.dist * 1.2); scene.fog.far = scene.fog.near + LIMITES.r + 2400; }
      const targets = st.dist > 60 ? [controls.target, ...city.fairPoints] : [controls.target];
      if (city.update(camera.position, targets, dt)) redraw();
      fitShadow(st); lastSt = st;
      renderer.render(scene, camera);
      dirty--;
      // Medición de velocidad solo con cuadros seguidos (moviendo el mapa)
      if (now - lastDraw < 100) { frames++; if (now - lastDraw > 29) slow++; }
      lastDraw = now;
      // Baja la calidad solo tras dos tandas lentas seguidas con la página a la vista (una pestaña oculta también va lenta)
      if (frames >= 45) {
        slowWindows = slow / frames > .5 && document.visibilityState === 'visible' ? slowWindows + 1 : 0;
        if (slowWindows >= 2 && quality < 3 && now - lastDegrade > 2500) { degrade(now); slowWindows = 0; }
        slow = frames = 0;
      }
    }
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
  // Rueda y trackpad: el zoom de MapControls salta lo mismo con cada evento, y un trackpad manda decenas
  // por gesto (por eso con un toque se alejaba muchísimo). Aquí el zoom es proporcional a cuánto se movió.
  host.addEventListener('wheel', e => {
    if (e.target !== canvas) return;
    e.preventDefault(); e.stopPropagation();          // en captura: MapControls ya no recibe la rueda
    let d = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? vh : 1);
    d = clamp(d, -120, 120);
    const k = e.ctrlKey ? .012 : .0012;               // ctrlKey = pellizco en el trackpad del Mac
    tween = null;
    zoomGoal = clamp((zoomGoal ?? camState().dist) * Math.exp(d * k), controls.minDistance, controls.maxDistance);
    ctx.onMapTouch(); redraw();
  }, { capture:true, passive:false });

  // Girar el mapa con dos dedos (como en los mapas del celular). Pellizcar y arrastrar ya lo hace MapControls.
  {
    const fingers = new Map();
    let prevAng = null, acc = 0;
    const angle = () => { const [a, b] = [...fingers.values()]; return Math.atan2(b.y - a.y, b.x - a.x); };
    const reset = () => { prevAng = fingers.size === 2 ? angle() : null; acc = 0; };
    canvas.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') { fingers.set(e.pointerId, { x:e.clientX, y:e.clientY }); reset(); } });
    canvas.addEventListener('pointermove', e => {
      if (!fingers.has(e.pointerId)) return;
      fingers.set(e.pointerId, { x:e.clientX, y:e.clientY });
      if (fingers.size !== 2 || prevAng === null) return;
      const a = angle(); let d = a - prevAng; d = Math.atan2(Math.sin(d), Math.cos(d)); prevAng = a;
      acc += d;
      if (Math.abs(acc) < .09) return;                // ~5°: pellizcar mueve un poco el ángulo y no debe girar
      const c = camState(); applyCam({ ...c, az:c.az + d }); redraw();
    });
    const up = e => { if (fingers.delete(e.pointerId)) reset(); };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  }
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; ctx.onLost(); });
  canvas.addEventListener('webglcontextrestored', () => { lost = false; redraw(); ctx.onRestored(); });

  resize(); applyCam(VIEWS.general()); controls.update(); fitShadow(camState());
  renderer.render(scene, camera);                   // primer cuadro: si WebGL falla, falla aquí y no a medias
  return {
    kind:'3d',
    show() { canvas.style.display = 'block'; redraw(); if (!running) { running = true; lastNow = 0; requestAnimationFrame(loop); } },
    hide() { canvas.style.display = 'none'; running = false; },
    resize,
    home(instant) { setView('general', instant ? 0 : 1000); },
    refit() { setView(view === 'pasillo' ? 'general' : view, 700); },
    mark(id) { const s = SHOPS.find(x => x.id === id); if (s) { selRing.position.set(s.pos.x, .3, s.pos.z); markAt = performance.now(); redraw(); } },
    focus: frameShop,
    route: showRoute,
    // Encuadra dos puntos (conjunto y feria) en el espacio libre, mirando desde arriba en diagonal
    frameBetween(a, b, bottomPx = null) {
      const mid = { x:(a.x + b.x) / 2, z:(a.z + b.z) / 2 }, span = Math.hypot(a.x - b.x, a.z - b.z) + 120;
      const fa = ctx.freeArea(bottomPx), frac = Math.max(.35, (vh - fa.top - fa.bottom) / vh), left = fa.left || 0;
      // Cuanto más largo el trayecto, más desde arriba (en diagonal, lo lejano se achica y no cabe)
      const polar = span > 700 ? .2 : span > 400 ? .35 : .55, tan = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
      // El trayecto queda vertical en pantalla (la feria, b, abajo junto a la tarjeta; el conjunto, a, arriba): se ajusta al alto libre
      const dist = clamp(span / (2 * tan) / frac * 1.15, 120, controls.maxDistance);
      const az = span > 160 ? azAlong({ x:a.x - b.x, z:a.z - b.z }) : camState().az, offsetPx = vh / 2 - (fa.top + (vh - fa.bottom)) / 2;
      const mPerPx = 2 * dist * tan / vh, back = new THREE.Vector3(Math.sin(az), 0, Math.cos(az)), right = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az));
      // Centro del espacio libre: más abajo si la tarjeta tapa el pie de la pantalla, a la derecha si la hoja está a la izquierda
      const target = V(mid, 0).add(back.multiplyScalar(offsetPx * mPerPx / (Math.cos(polar) * .9 + .1))).add(right.multiplyScalar(-left / 2 * mPerPx));
      flyTo({ target, dist, polar, az }, 1000);
    },
    focusPoint(p, kind) {
      const st = camState();
      flyTo(kind === 'stage' ? { target:V(p), dist:34, polar:1.0 } : { target:V(p), dist:Math.min(st.dist, 34), polar:Math.min(st.polar, 1.05) });
    },
    setView,
    hora(h) { forced = h ?? null; lightKey = ''; applyLight(); },
    zoom(f) { const st = camState(); flyTo({ dist:clamp(st.dist * f, controls.minDistance, controls.maxDistance) }, 450); },
    compass() { flyTo({ az:view === 'plano' ? azAlong(FERIA_MID.t) : 0 }, 650); },
    // Para medir en el navegador: window.__feria3d.info() → draw calls, triángulos, calidad
    info() { return { calls:renderer.info.render.calls, triangles:renderer.info.render.triangles, geometries:renderer.info.memory.geometries, textures:renderer.info.memory.textures, quality, dpr:renderer.getPixelRatio(), dist:+camState().dist.toFixed(1), az:+camState().az.toFixed(3) }; },
  };
}
