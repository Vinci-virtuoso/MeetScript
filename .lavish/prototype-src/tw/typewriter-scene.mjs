// MeetScript hero scene: an original, interactive typewriter that types sample minutes.
// Design prototype for the Tropos design review (.lavish/). Not product code: ticket 015
// rebuilds it as a React island (dynamic import of three after the poster paints).
// Every colour comes from the --color-scene-* tokens; every timing from the --duration-* tokens.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export const VERSION = THREE.REVISION;

// The sample sheet. {...} marks the source time codes and labels typed in the cite ink.
export const SAMPLE =
  'Product design review\n' +
  'Wed 9 Dec · sample, not live\n' +
  '\n' +
  '{DECISION}\n' +
  'Keep recording controls at\n' +
  'the top, also on mobile. {03:24}\n' +
  '\n' +
  '{ACTION} · unassigned\n' +
  'Share the new prototype. {03:41}\n' +
  '\n' +
  '{ACTION} · Dmitri Volkov\n' +
  'Test evidence links with five\n' +
  'participants. {11:08}';

// Sheet geometry (canvas pixels and world units).
const CW = 1024, CH = 1536;          // paper canvas
const PW = 2.6;                      // paper width in world units
const PX = CW / PW;                  // pixels per world unit
const SH = CH / PX;                  // sheet height in world units
const MARGIN = 80, TOP = 160, COLS = 30;
const CHAR = (CW - 2 * MARGIN) / COLS; // px per column
const FS = Math.round(CHAR / 0.6);   // mono advance is 0.6 em
const LH = Math.round(FS * 1.28);
const MAX_LINES = Math.floor((CH - TOP - 70) / LH);
const VIS_MAX = 2.5;                // most paper shown above the platen
const KEY_ROWS = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM,.'];

const css = (el, name, fallback) => (getComputedStyle(el).getPropertyValue(name).trim() || fallback);
const ms = (el, name, fallback) => { const v = css(el, name, ''); const n = parseFloat(v); return Number.isFinite(n) ? (v.endsWith('ms') ? n : n * 1000) : fallback; };
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const hash = (i) => { const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };

export function hasWebGL() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; }
}

export function parseSample(s) {
  const out = []; let cite = false;
  for (const ch of s) {
    if (ch === '{') { cite = true; continue; }
    if (ch === '}') { cite = false; continue; }
    out.push({ ch, ink: cite ? 'cite' : 'type' });
  }
  return out;
}

export function layout(chars) {
  const lines = [[]];
  for (const c of chars) {
    if (c.ch === '\n') { lines.push([]); continue; }
    if (lines[lines.length - 1].length >= COLS) lines.push([]);
    lines[lines.length - 1].push(c);
  }
  return lines;
}

export function mount(stage, opts = {}) {
  const reduced = !!opts.reduced;
  const frame = stage.querySelector('.tw-frame');
  const labelEl = stage.querySelector('.tw-label');
  const input = stage.querySelector('.tw-input');
  const counter = stage.querySelector('[data-tw="counter"]');
  const status = stage.querySelector('[data-tw="status"]');
  const T = {
    key: reduced ? 0 : ms(stage, '--duration-keystroke', 120),
    carriage: reduced ? 0 : ms(stage, '--duration-carriage', 360),
    interval: ms(stage, '--duration-type-interval', 55),
    fade: ms(stage, '--duration-slow', 300),
  };
  const disposables = [];
  const track = (x) => { disposables.push(x); return x; };
  const listeners = [];
  const on = (el, ev, fn, o) => { el.addEventListener(ev, fn, o); listeners.push(() => el.removeEventListener(ev, fn, o)); };

  // ---------- renderer, scene, camera
  const canvas = document.createElement('canvas');
  canvas.className = 'tw-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  frame.appendChild(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: opts.antialias !== false, alpha: true, preserveDrawingBuffer: !!opts.preserve });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false; // the shadow map renders only when the machine moves (see tick)
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envRT = pmrem.fromScene(room, 0.04);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.6;
  room.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(26, 1120 / 960, 0.1, 100);
  const CAM = new THREE.Vector3(-5.5, 6.1, 12.4);
  const LOOK = new THREE.Vector3(0.45, 1.3, -0.35);
  camera.position.copy(CAM); camera.lookAt(LOOK);

  const key = new THREE.DirectionalLight(0xffffff, 2.3);
  key.position.set(-8, 8, 3);
  key.castShadow = true;
  key.shadow.mapSize.set(512, 512);
  Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 });
  key.shadow.bias = -0.0008; key.shadow.normalBias = 0.02;
  scene.add(key);
  const hemi = new THREE.HemisphereLight(0xffffff, 0xd9cbb8, 0.85);
  scene.add(hemi);

  // ---------- materials (token colours, filled in by applyTheme)
  const M = {
    body: track(new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.02 })),
    metal: track(new THREE.MeshStandardMaterial({ metalness: 0.88, roughness: 0.28 })),
    dark: track(new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.1 })),
    rubber: track(new THREE.MeshStandardMaterial({ roughness: 0.82 })),
    paper: track(new THREE.MeshStandardMaterial({ roughness: 0.92, side: THREE.DoubleSide })),
    plate: track(new THREE.MeshStandardMaterial({ metalness: 0.7, roughness: 0.32 })),
    shadow: track(new THREE.ShadowMaterial({ opacity: 0.3 })),
    glow: track(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })),
  };
  let colors = {};
  const geo = (g) => track(g);
  const mesh = (g, m, parent, cast = true) => { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; parent.add(o); return o; };

  // ---------- ground
  const ground = new THREE.Mesh(geo(new THREE.PlaneGeometry(40, 40)), M.shadow);
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

  // ---------- machine
  const machine = new THREE.Group();
  machine.rotation.y = 0.4;
  scene.add(machine);
  const box = (w, h, d, r, m, x, y, z, parent = machine) => { const o = mesh(geo(new RoundedBoxGeometry(w, h, d, 4, r)), m, parent); o.position.set(x, y, z); return o; };
  const cyl = (r, h, m, parent = machine, seg = 32) => mesh(geo(new THREE.CylinderGeometry(r, r, h, seg)), m, parent);

  // body: a side profile extruded across the width, so the shell reads as one cast piece
  const profile = (pts) => { const sh = new THREE.Shape(); sh.moveTo(pts[0][0], pts[0][1]); for (const q of pts.slice(1)) (q.length === 4 ? sh.quadraticCurveTo(q[0], q[1], q[2], q[3]) : sh.lineTo(q[0], q[1])); return sh; };
  const extrude = (shape, depth, bevel, m, x) => {
    const g = geo(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 5, curveSegments: 18 }));
    g.rotateY(-Math.PI / 2); g.translate(depth / 2, 0, 0);
    const o = mesh(g, m, machine); o.position.x = x; return o;
  };
  extrude(profile([[-1.6, 0.08], [1.62, 0.08], [1.88, 0.1, 1.88, 0.36], [1.86, 0.6, 1.55, 0.62], [1.05, 0.6], [-0.42, 0.93], [-0.52, 1.08], [-0.6, 1.14, -0.8, 1.14], [-1.5, 1.14], [-1.76, 1.14, -1.76, 0.9], [-1.76, 0.3], [-1.76, 0.08, -1.6, 0.08]]), 4.5, 0.1, M.body, 0);
  const cheek = profile([[-1.6, 0.08], [1.62, 0.08], [1.9, 0.1, 1.9, 0.4], [1.88, 0.7, 1.5, 0.72], [-0.4, 1.16], [-0.52, 1.2, -0.8, 1.2], [-1.5, 1.2], [-1.78, 1.2, -1.78, 0.92], [-1.78, 0.3], [-1.78, 0.08, -1.6, 0.08]]);
  extrude(cheek, 0.4, 0.1, M.body, -2.06);
  extrude(cheek, 0.4, 0.1, M.body, 2.06);
  const WELL_TILT = 0.2245;
  const wellY = (z) => 0.6 + (1.05 - z) * Math.tan(WELL_TILT);
  const well = box(3.6, 0.05, 1.55, 0.02, M.dark, 0, wellY(0.3) + 0.03, 0.3);   // keyboard bed
  well.rotation.x = WELL_TILT; well.castShadow = false;
  for (const [x, z] of [[-1.95, -1.4], [1.95, -1.4], [-1.95, 1.5], [1.95, 1.5]]) { const f = cyl(0.15, 0.08, M.dark); f.position.set(x, 0.04, z); }
  const rail = box(4.2, 0.06, 0.08, 0.025, M.metal, 0, 1.2, -0.6);   // carriage rail (fixed)
  rail.castShadow = false;
  const guide = box(0.3, 0.14, 0.1, 0.03, M.metal, 0, 1.12, -0.45); // type guide
  guide.castShadow = false;
  // name plate on the front apron
  const plateTex = track(new THREE.CanvasTexture(document.createElement('canvas')));
  plateTex.colorSpace = THREE.SRGBColorSpace;
  const plate = box(0.9, 0.18, 0.05, 0.02, M.plate, 0, 0.34, 1.97);
  const plateFace = new THREE.Mesh(geo(new THREE.PlaneGeometry(0.84, 0.15)), track(new THREE.MeshStandardMaterial({ map: plateTex, metalness: 0.6, roughness: 0.35, transparent: true })));
  plateFace.position.set(0, 0, 0.027); plate.add(plateFace);

  // ribbon spools: the ink control
  const spools = [];
  for (const x of [-1.5, 1.5]) {
    const s = new THREE.Group(); s.position.set(x, 1.14, -0.58); machine.add(s);
    const cap = cyl(0.24, 0.08, M.metal, s); cap.position.y = 0.04;
    const hub = cyl(0.11, 0.1, M.dark, s); hub.position.y = 0.09;
    const ring = cyl(0.29, 0.02, M.glow, s); ring.position.y = 0.005; ring.castShadow = false;
    s.userData = { label: 'Ink ribbon · switch colour', action: 'ink', anchor: new THREE.Vector3(0, 0.2, 0), glow: ring };
    spools.push(s);
  }

  // keys
  const keyMeshes = new Map();
  const keyGroups = [];
  const legend = (ch) => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const t = track(new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    t.userData = { ch, canvas: c };
    return t;
  };
  const drawLegend = (t) => {
    const c = t.userData.canvas, g = c.getContext('2d');
    g.clearRect(0, 0, 128, 128);
    g.fillStyle = colors.key; g.fillRect(0, 0, 128, 128);
    g.strokeStyle = colors.legend; g.globalAlpha = 0.55; g.lineWidth = 5;
    g.beginPath(); g.arc(64, 64, 52, 0, Math.PI * 2); g.stroke(); g.globalAlpha = 1;
    g.fillStyle = colors.legend; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '500 54px "Geist Mono", ui-monospace, monospace';
    g.fillText(t.userData.ch, 64, 68);
    t.needsUpdate = true;
  };
  const legends = [];
  const capGeo = geo(new THREE.CylinderGeometry(0.128, 0.128, 0.05, 32));
  const rimGeo = geo(new THREE.CylinderGeometry(0.145, 0.145, 0.03, 32));
  const stemGeo = geo(new THREE.CylinderGeometry(0.02, 0.02, 0.22, 8));
  KEY_ROWS.forEach((row, r) => {
    const z = -0.2 + r * 0.33;
    const off = -((row.length - 1) * 0.32) / 2 + (r % 2 ? 0.06 : -0.02);
    [...row].forEach((ch, i) => {
      const k = new THREE.Group();
      const baseY = wellY(z) + 0.24;
      k.position.set(off + i * 0.32, baseY, z);
      k.rotation.x = WELL_TILT;
      const tex = legend(ch); legends.push(tex);
      const capMat = M.dark;
      const topMat = track(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.3 }));
      const cap = new THREE.Mesh(capGeo, [capMat, topMat, capMat]); cap.castShadow = true; cap.position.y = 0.04; k.add(cap);
      const rim = new THREE.Mesh(rimGeo, M.metal); rim.castShadow = true; k.add(rim);
      const stem = new THREE.Mesh(stemGeo, M.metal); stem.position.y = -0.11; k.add(stem);
      k.userData = { label: `Key ${ch}`, action: 'key', ch, baseY, press: -1, capMat, anchor: new THREE.Vector3(0, 0.12, 0) };
      machine.add(k); keyMeshes.set(ch, k); keyGroups.push(k);
    });
  });
  const space = box(2.1, 0.07, 0.15, 0.035, M.metal, 0, wellY(1.1) + 0.2, 1.1);
  space.rotation.x = WELL_TILT;
  space.userData = { label: 'Space bar', action: 'key', ch: ' ', baseY: space.position.y, press: -1, anchor: new THREE.Vector3(0, 0.1, 0) };
  keyMeshes.set(' ', space); keyGroups.push(space);

  // ---------- carriage (moves along x)
  const carriage = new THREE.Group();
  carriage.position.set(0, 1.5, -1.0);
  machine.add(carriage);
  const platen = cyl(0.26, 3.7, M.rubber, carriage, 40); platen.rotation.z = Math.PI / 2;
  for (const s of [-1, 1]) { const e = cyl(0.27, 0.06, M.metal, carriage); e.rotation.z = Math.PI / 2; e.position.x = s * 1.88; }
  const knobs = [];
  for (const s of [-1, 1]) {
    const g = new THREE.Group(); g.position.x = s * 2.02; carriage.add(g);
    const k = cyl(0.21, 0.2, M.body, g); k.rotation.z = Math.PI / 2;
    const c = cyl(0.15, 0.08, M.metal, g); c.rotation.z = Math.PI / 2; c.position.x = s * 0.13;
    const ring = cyl(0.25, 0.24, M.glow, g); ring.rotation.z = Math.PI / 2; ring.castShadow = false;
    g.userData = { label: 'Platen knob · feed one line', action: 'feed', anchor: new THREE.Vector3(s * 0.15, 0.3, 0), glow: ring };
    knobs.push(g);
  }
  const bail = cyl(0.016, 3.0, M.metal, carriage, 8); bail.rotation.z = Math.PI / 2; bail.position.set(0, 0.2, 0.26);
  for (const x of [-0.7, 0.7]) { const b = cyl(0.045, 0.12, M.rubber, carriage, 16); b.rotation.z = Math.PI / 2; b.position.set(x, 0.2, 0.26); }
  // carriage return lever (left)
  const lever = new THREE.Group(); lever.position.set(-1.9, 0.12, 0.15); carriage.add(lever);
  { const path = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(-0.3, 0.1, 0.2), new THREE.Vector3(-0.58, 0.24, 0.36), new THREE.Vector3(-0.78, 0.32, 0.42)]);
    mesh(geo(new THREE.TubeGeometry(path, 24, 0.032, 10)), M.metal, lever);
    const tip = box(0.3, 0.06, 0.14, 0.028, M.metal, -0.88, 0.33, 0.44, lever); tip.rotation.y = 0.45;
    const ring = mesh(geo(new THREE.SphereGeometry(0.24, 20, 14)), M.glow, lever, false); ring.position.set(-0.8, 0.32, 0.42); lever.userData.glow = ring; }
  Object.assign(lever.userData, { label: 'Carriage return ↵', action: 'return', anchor: new THREE.Vector3(-0.86, 0.42, 0.44) });

  // the sheet
  const paperCanvas = document.createElement('canvas'); paperCanvas.width = CW; paperCanvas.height = CH;
  const pctx = paperCanvas.getContext('2d', { willReadFrequently: true }); // CPU-backed: uploads skip a GPU readback
  const paperTex = track(new THREE.CanvasTexture(paperCanvas));
  paperTex.colorSpace = THREE.SRGBColorSpace; paperTex.generateMipmaps = false; paperTex.minFilter = THREE.LinearFilter;
  M.paper.map = paperTex;
  const paperGeo = geo(new THREE.PlaneGeometry(PW, 1)); paperGeo.translate(0, 0.5, 0);
  const paperPivot = new THREE.Group(); paperPivot.position.set(0, 0.22, 0.07); paperPivot.rotation.x = -0.34; carriage.add(paperPivot);
  const paper = new THREE.Mesh(paperGeo, M.paper); paper.castShadow = true; paperPivot.add(paper);
  paper.userData = { label: 'Paper · select, then type', action: 'focus', anchor: null };

  // ---------- state
  const S = {
    chars: [], sheet: 1, ink: 'type', sound: false, sample: parseSample(SAMPLE), sampleAt: 0, playing: false,
    nextAt: 0, carX: 0, bottom: 0, lineIdx: 0, hover: null, focusPart: null, pointer: { x: 0, y: 0, in: false },
    tilt: { x: 0, y: 0 }, shadowAt: 0, shadowDirty: true, visible: true, pageVisible: !document.hidden, destroyed: false, frames: 0, dirty: true,
  };
  const tweens = [];
  const tween = (obj, prop, to, dur, ease = easeOut) => {
    for (let i = tweens.length - 1; i >= 0; i--) if (tweens[i].obj === obj && tweens[i].prop === prop) tweens.splice(i, 1);
    if (!dur) { obj[prop] = to; S.dirty = true; return; }
    tweens.push({ obj, prop, from: obj[prop], to, start: performance.now(), dur, ease });
  };
  const colX = (col) => -PW / 2 + (MARGIN + col * CHAR + CHAR / 2) / PX;
  const lineBottom = (i) => (TOP + i * LH + LH * 0.42) / PX;

  function applyTheme() {
    colors = {
      body: css(stage, '--color-scene-body', '#d0533a'), metal: css(stage, '--color-scene-metal', '#cfc9bf'),
      key: css(stage, '--color-scene-key', '#1d1a16'), legend: css(stage, '--color-scene-legend', '#f4efe6'),
      paper: css(stage, '--color-scene-paper', '#fbf7ef'), type: css(stage, '--color-scene-type', '#2a2520'),
      cite: css(stage, '--color-scene-cite', '#b4431d'), shadow: css(stage, '--color-scene-shadow', '#3a2412'),
      focus: css(stage, '--color-focus', '#2b5fc4'),
    };
    M.body.color.set(colors.body); M.metal.color.set(colors.metal); M.plate.color.set(colors.metal);
    M.dark.color.set(colors.key); M.rubber.color.set(colors.key);
    M.shadow.color.set(colors.shadow); M.glow.color.set(colors.focus);
    legends.forEach(drawLegend);
    drawPlate(); redrawPaper(); S.dirty = true;
  }
  function drawPlate() {
    const c = plateTex.image; c.width = 512; c.height = 88; const g = c.getContext('2d');
    g.clearRect(0, 0, 512, 88);
    g.fillStyle = colors.key; g.globalAlpha = 0.78; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'italic 400 58px "Instrument Serif", Georgia, serif'; g.fillText('MeetScript', 256, 48);
    g.globalAlpha = 1; plateTex.needsUpdate = true;
  }
  function paperHeader() {
    pctx.fillStyle = colors.paper; pctx.fillRect(0, 0, CW, CH);
    pctx.fillStyle = colors.type; pctx.globalAlpha = 0.42;
    pctx.font = `400 ${Math.round(FS * 0.52)}px "Geist Mono", ui-monospace, monospace`;
    pctx.textBaseline = 'alphabetic'; pctx.textAlign = 'left';
    pctx.fillText(`MEETSCRIPT · SHEET ${String(S.sheet).padStart(3, '0')}`, MARGIN, 78);
    pctx.textAlign = 'right'; pctx.fillText('SAMPLE · LOCAL DEMO', CW - MARGIN, 78);
    pctx.globalAlpha = 0.18; pctx.fillRect(MARGIN, 96, CW - 2 * MARGIN, 2);
    pctx.globalAlpha = 1; pctx.textAlign = 'left';
  }
  function glyph(c, line, col, index) {
    if (c.ch === ' ') return;
    const jx = (hash(index) - 0.5) * 1.6, jy = (hash(index + 7) - 0.5) * 2.2;
    pctx.save();
    pctx.globalAlpha = 0.8 + hash(index + 3) * 0.2;
    pctx.fillStyle = c.ink === 'cite' ? colors.cite : colors.type;
    pctx.font = `500 ${FS}px "Geist Mono", ui-monospace, monospace`;
    pctx.translate(MARGIN + col * CHAR + jx, TOP + line * LH + jy);
    pctx.rotate((hash(index + 11) - 0.5) * 0.02);
    pctx.fillText(c.ch, 0, 0);
    pctx.restore();
  }
  function redrawPaper() {
    paperHeader();
    let idx = 0;
    layout(S.chars).forEach((L, li) => L.forEach((c, ci) => glyph(c, li, ci, idx++)));
    paperTex.needsUpdate = true; S.dirty = true;
  }
  function setPaperBottom(b) {
    S.bottom = b;
    const vis = Math.max(0.3, Math.min(b, VIS_MAX));
    paper.scale.y = vis;
    paperTex.repeat.set(1, vis / SH);
    paperTex.offset.set(0, 1 - b / SH);
  }
  const paperState = { get b() { return S.bottom; }, set b(v) { setPaperBottom(v); } };
  const carState = { get x() { return carriage.position.x; }, set x(v) { carriage.position.x = v; } };

  function syncCarriage(animateReturn) {
    const lines = layout(S.chars);
    const li = lines.length - 1, col = lines[li].length;
    const newLine = li !== S.lineIdx;
    S.lineIdx = li;
    const targetX = -colX(col);
    if (newLine && animateReturn) {
      tween(carState, 'x', targetX, T.carriage, easeOut);
      tween(paperState, 'b', lineBottom(li), T.carriage * 0.7, easeInOut);
      tween(platen.rotation, 'x', platen.rotation.x - (LH / PX) / 0.26, T.carriage * 0.7, easeInOut);
      tween(lever.rotation, 'z', -0.28, T.carriage * 0.35); setTimeout(() => tween(lever.rotation, 'z', 0, T.carriage * 0.5), T.carriage * 0.4);
      ding();
    } else if (newLine) {
      tween(carState, 'x', targetX, 0); tween(paperState, 'b', lineBottom(li), 0);
    } else {
      tween(carState, 'x', targetX, reduced ? 0 : Math.max(60, T.key * 0.6), easeOut);
    }
    updateCounter(lines);
  }
  function updateCounter(lines = layout(S.chars)) {
    const words = S.chars.map((c) => c.ch).join('').split(/\s+/).filter(Boolean).length;
    if (counter) counter.innerHTML = `<b>Sheet ${String(S.sheet).padStart(3, '0')}</b> / Ln ${String(lines.length).padStart(2, '0')} · Col ${String(lines[lines.length - 1].length + 1).padStart(2, '0')} / ${words} ${words === 1 ? 'word' : 'words'}<span class="cursor" aria-hidden="true"></span>`;
    stage.dataset.twLine = String(lines.length); stage.dataset.twCol = String(lines[lines.length - 1].length); stage.dataset.twChars = String(S.chars.length);
  }
  const say = (t) => { if (status) { status.textContent = ''; setTimeout(() => { status.textContent = t; }, 30); } };
  const syncInput = () => { if (input) input.value = S.chars.map((c) => c.ch).join(''); };

  // ---------- sound: off by default, on only after the visitor presses Sound
  let audio = null;
  function click(strength = 1) {
    if (!S.sound) return;
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const n = Math.floor(audio.sampleRate * 0.03), buf = audio.createBuffer(1, n, audio.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 6) * 0.5 * strength;
    const src = audio.createBufferSource(); src.buffer = buf;
    const f = audio.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2400; f.Q.value = 0.9;
    src.connect(f).connect(audio.destination); src.start();
  }
  function ding() {
    if (!S.sound) return;
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = 2093; g.gain.setValueAtTime(0.12, audio.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.9);
    o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + 0.95);
  }

  // ---------- typing
  function press(ch) {
    const k = keyMeshes.get(ch === '·' ? '.' : ch.toUpperCase());
    if (k) { k.userData.press = performance.now(); S.dirty = true; }
    click(ch === ' ' ? 0.7 : 1);
  }
  function typeChar(ch, ink = S.ink, fromInput = false) {
    if (ch === '\r') return;
    let lines = layout(S.chars);
    const wouldWrap = ch !== '\n' && lines[lines.length - 1].length >= COLS;
    if ((ch === '\n' || wouldWrap) && lines.length >= MAX_LINES) { newSheet(true); lines = layout(S.chars); if (ch === '\n') return; }
    S.chars.push({ ch, ink });
    if (ch !== '\n') {
      press(ch);
      const L = layout(S.chars); const li = L.length - 1;
      glyph(S.chars[S.chars.length - 1], li, L[li].length - 1, S.chars.length - 1);
      paperTex.needsUpdate = true;
    }
    if (!fromInput) syncInput();
    syncCarriage(true);
  }
  function backspace(n = 1) {
    for (let i = 0; i < n && S.chars.length; i++) S.chars.pop();
    redrawPaper(); syncInput(); click(0.5);
    const lines = layout(S.chars); S.lineIdx = lines.length - 1;
    tween(carState, 'x', -colX(lines[S.lineIdx].length), T.carriage * 0.4);
    tween(paperState, 'b', lineBottom(S.lineIdx), T.carriage * 0.4);
    updateCounter(lines);
  }
  function carriageReturn() { stopSample(); typeChar('\n'); say(`Carriage returned. Line ${S.lineIdx + 1}.`); }
  function lineFeed() {
    // feed without return: keep the column by padding the next line with spaces
    stopSample();
    const lines = layout(S.chars); const col = lines[lines.length - 1].length;
    typeChar('\n'); for (let i = 0; i < col; i++) S.chars.push({ ch: ' ', ink: S.ink });
    syncInput(); syncCarriage(false); tween(carState, 'x', -colX(col), 0);
    say(`Line fed. Line ${S.lineIdx + 1}.`);
  }
  function newSheet(auto = false) {
    S.chars = []; S.sheet += 1; S.lineIdx = 0; redrawPaper(); syncInput();
    tween(carState, 'x', -colX(0), T.carriage); tween(paperState, 'b', lineBottom(0), T.carriage, easeInOut);
    updateCounter();
    if (!auto) say(`New sheet ${S.sheet}.`);
  }
  function setInk(ink) {
    S.ink = ink === 'cite' ? 'cite' : 'type';
    stage.querySelectorAll('[data-tw-ink]').forEach((b) => { const on = b.dataset.twInk === S.ink; b.setAttribute('aria-pressed', String(on)); b.tabIndex = on ? 0 : -1; });
    for (const s of spools) s.rotation.y += 0.6;
    S.dirty = true; say(S.ink === 'cite' ? 'Vermilion ink.' : 'Black ink.');
  }
  function playSample(restart) {
    if (restart || S.sampleAt >= S.sample.length) { if (S.chars.length) newSheet(true); S.sampleAt = 0; }
    S.playing = true; S.nextAt = performance.now() + 250; setSampleButton();
  }
  function stopSample() { if (S.playing) { S.playing = false; setSampleButton(); } }
  function setSampleButton() {
    const b = stage.querySelector('[data-tw-action="sample"]'); if (!b) return;
    const done = S.sampleAt >= S.sample.length;
    b.querySelector('[data-tw-text]').textContent = S.playing ? 'Pause' : done ? 'Replay' : 'Play';
    b.setAttribute('aria-label', S.playing ? 'Pause the sample typing' : done ? 'Replay the sample typing' : 'Play the sample typing');
    b.querySelectorAll('[data-tw-icon]').forEach((i) => { i.toggleAttribute('hidden', i.dataset.twIcon !== (S.playing ? 'pause' : done ? 'replay' : 'play')); });
    stage.dataset.twPlaying = String(S.playing);
  }
  function download() {
    const text = S.chars.map((c) => c.ch).join('');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text + '\n'], { type: 'text/plain' }));
    a.download = `meetscript-sheet-${String(S.sheet).padStart(3, '0')}.txt`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    say('Sheet saved as a text file.');
  }

  // ---------- input: typing is opt-in (only while the sheet field has focus)
  let lastValue = '';
  if (input) {
    on(input, 'focus', () => { stopSample(); stage.classList.add('is-typing'); lastValue = input.value; S.focusPart = null; showPart(null); });
    on(input, 'blur', () => { stage.classList.remove('is-typing'); showPart(null); });
    on(input, 'keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); const t = stage.querySelector('[data-tw-action="type"]'); if (t) t.focus(); else input.blur(); } e.stopPropagation(); });
    on(input, 'keyup', (e) => e.stopPropagation());
    on(input, 'input', () => {
      const v = input.value.replace(/\r/g, '');
      if (v.startsWith(lastValue)) { for (const ch of v.slice(lastValue.length)) typeChar(ch, S.ink, true); }
      else if (lastValue.startsWith(v)) { const n = lastValue.length - v.length; S.chars.length = Math.max(0, S.chars.length - n); redrawPaper(); syncCarriage(false); click(0.5); }
      else { S.chars = [...v].map((ch) => ({ ch, ink: S.ink })); redrawPaper(); syncCarriage(false); }
      lastValue = input.value = S.chars.map((c) => c.ch).join('');
      input.setSelectionRange(input.value.length, input.value.length);
    });
  }

  // ---------- controls
  const ACTIONS = {
    type: () => input && input.focus(),
    return: carriageReturn,
    feed: lineFeed,
    sheet: () => { stopSample(); newSheet(); },
    download,
    sound: (b) => { S.sound = !S.sound; b.setAttribute('aria-pressed', String(S.sound)); b.querySelectorAll('[data-tw-icon]').forEach((i) => { i.toggleAttribute('hidden', i.dataset.twIcon !== (S.sound ? 'volume' : 'volumeOff')); }); if (S.sound) click(1); say(S.sound ? 'Sound on.' : 'Sound off.'); },
    sample: () => (S.playing ? stopSample() : playSample(false)),
  };
  const PART_FOR = { return: lever, feed: knobs[1], type: paper, sheet: paper, ink: spools[0] };
  stage.querySelectorAll('[data-tw-action]').forEach((b) => {
    const act = b.dataset.twAction;
    on(b, 'click', () => ACTIONS[act] && ACTIONS[act](b));
    if (PART_FOR[act]) { on(b, 'focus', () => showPart(PART_FOR[act], true)); on(b, 'blur', () => showPart(null)); on(b, 'pointerenter', () => showPart(PART_FOR[act], true)); on(b, 'pointerleave', () => showPart(null)); }
  });
  const inks = [...stage.querySelectorAll('[data-tw-ink]')];
  inks.forEach((b) => { b.tabIndex = b.getAttribute('aria-pressed') === 'true' ? 0 : -1; });
  inks.forEach((b, i) => {
    on(b, 'click', () => setInk(b.dataset.twInk));
    // ToggleGroup keys: arrows move and select, Home and End jump
    on(b, 'keydown', (e) => {
      const n = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: inks.length - 1 }[e.key];
      if (n === undefined) return; e.preventDefault();
      const t = inks[(n + inks.length) % inks.length]; setInk(t.dataset.twInk); t.focus();
    });
    on(b, 'focus', () => showPart(spools[0], true)); on(b, 'blur', () => showPart(null));
  });

  // ---------- pointer: hover labels, clicks on parts, a small tilt toward the pointer
  const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2();
  const targets = [lever, ...knobs, ...spools, paper, ...keyGroups];
  const partOf = (o) => { while (o && !targets.includes(o)) o = o.parent; return o; };
  function pick(e) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    // the invisible glow shapes double as generous hit areas for the lever, the knobs and the spools
    const hit = ray.intersectObjects(targets, true)[0];
    return hit ? partOf(hit.object) : null;
  }
  const fine = window.matchMedia('(pointer: fine)').matches;
  on(canvas, 'pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    S.pointer = { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: ((e.clientY - r.top) / r.height) * 2 - 1, in: true };
    const p = pick(e);
    if (p !== S.hover) { S.hover = p; showPart(p, false, e); canvas.style.cursor = p ? 'pointer' : ''; }
    else if (p && p === paper) showPart(p, false, e);
    S.dirty = true;
  });
  on(canvas, 'pointerleave', () => { S.pointer.in = false; S.hover = null; showPart(S.focusPart); canvas.style.cursor = ''; S.dirty = true; });
  on(canvas, 'click', (e) => {
    const p = pick(e); if (!p) return;
    const a = p.userData.action;
    if (a === 'return') carriageReturn();
    else if (a === 'feed') lineFeed();
    else if (a === 'ink') setInk(S.ink === 'cite' ? 'type' : 'cite');
    else if (a === 'focus') input && input.focus();
    else if (a === 'key') { stopSample(); typeChar(p.userData.ch === ' ' ? ' ' : p.userData.ch.toLowerCase()); }
  });

  const tmp = new THREE.Vector3();
  let labelPart = null, labelEvent = null;
  function showPart(part, fromFocus, e) {
    if (fromFocus) S.focusPart = part;
    if (!part && S.focusPart && !fromFocus) part = S.focusPart;
    labelPart = part; labelEvent = e || null;
    M.glow.opacity = part && part.userData.glow ? 0.22 : 0;
    [lever, ...knobs, ...spools].forEach((t) => { if (t.userData.glow) t.userData.glow.visible = t === part; });
    if (!labelEl) return;
    if (!part) { labelEl.hidden = true; stage.dataset.twHover = ''; return; }
    labelEl.textContent = part.userData.label; labelEl.hidden = false; stage.dataset.twHover = part.userData.action;
    placeLabel(); S.dirty = true;
  }
  function placeLabel() {
    if (!labelPart || !labelEl || labelEl.hidden) return;
    const r = frame.getBoundingClientRect(); const w = frame.clientWidth || 1; const scale = r.width / w;
    let x, y;
    if (labelPart.userData.anchor) {
      labelPart.updateWorldMatrix(true, false);
      tmp.copy(labelPart.userData.anchor).applyMatrix4(labelPart.matrixWorld).project(camera);
      x = (tmp.x * 0.5 + 0.5) * w; y = (-tmp.y * 0.5 + 0.5) * frame.clientHeight;
    } else if (labelEvent) { x = (labelEvent.clientX - r.left) / scale; y = (labelEvent.clientY - r.top) / scale - 18; }
    else { paper.updateWorldMatrix(true, false); tmp.set(0, 0.9, 0).applyMatrix4(paper.matrixWorld).project(camera); x = (tmp.x * 0.5 + 0.5) * w; y = (-tmp.y * 0.5 + 0.5) * frame.clientHeight; }
    const lw = labelEl.offsetWidth;
    x = Math.max(8 + lw / 2, Math.min(w - 8 - lw / 2, x));
    labelEl.style.transform = `translate(${Math.round(x - lw / 2)}px, ${Math.round(y - labelEl.offsetHeight - 8)}px)`;
  }

  // ---------- size, visibility, loop
  function resize() {
    const w = frame.clientWidth, h = frame.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h;
    // keep the whole machine in frame on narrow, tall stages
    camera.fov = w < 520 ? 23 : 26; // a closer frame on phones
    camera.updateProjectionMatrix(); S.dirty = true;
  }
  const ro = new ResizeObserver(resize); ro.observe(frame);
  const io = new IntersectionObserver((es) => { S.visible = es.some((x) => x.isIntersecting); loopState(); }, { threshold: 0.01 });
  io.observe(stage);
  on(document, 'visibilitychange', () => { S.pageVisible = !document.hidden; loopState(); });
  const themeHost = stage.closest('[data-theme]');
  const mo = new MutationObserver(() => applyTheme());
  if (themeHost) mo.observe(themeHost, { attributes: true, attributeFilter: ['data-theme'] });
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  const mqDark = window.matchMedia('(prefers-color-scheme: dark)'); on(mqDark, 'change', applyTheme);

  let running = false;
  function loopState() {
    const want = S.visible && S.pageVisible && !S.destroyed;
    if (want && !running) { running = true; S.dirty = true; renderer.setAnimationLoop(tick); }
    else if (!want && running) { running = false; renderer.setAnimationLoop(null); }
    stage.dataset.twLoop = running ? 'on' : 'off';
  }
  let first = true;
  const timing = [];
  function tick(now) {
    now = performance.now();
    const t0 = now;
    // sample typing
    if (S.playing && now >= S.nextAt) {
      const c = S.sample[S.sampleAt++];
      typeChar(c.ch, c.ink);
      const base = T.interval;
      S.nextAt = now + (c.ch === '\n' ? base * 7 : c.ch === ' ' ? base * 1.6 : base * (0.55 + hash(S.sampleAt) * 0.9));
      if (S.sampleAt >= S.sample.length) { S.playing = false; setSampleButton(); }
    }
    // tweens
    for (let i = tweens.length - 1; i >= 0; i--) {
      const t = tweens[i]; const k = Math.min(1, (now - t.start) / t.dur);
      t.obj[t.prop] = t.from + (t.to - t.from) * t.ease(k); S.dirty = true;
      if (k >= 1) tweens.splice(i, 1);
    }
    // key travel
    for (const k of keyGroups) {
      const p = k.userData.press; if (p < 0) continue;
      const t = T.key ? (now - p) / T.key : 1;
      const d = t < 0.35 ? t / 0.35 : 1 - (t - 0.35) / 0.65;
      k.position.y = k.userData.baseY - 0.07 * Math.max(0, Math.min(1, d));
      if (t >= 1) { k.userData.press = -1; k.position.y = k.userData.baseY; }
      S.dirty = true;
    }
    // tilt toward the pointer, 4 degrees at most, fine pointers only
    if (!reduced && fine) {
      const tx = S.pointer.in ? S.pointer.x * 0.07 : 0, ty = S.pointer.in ? S.pointer.y * 0.035 : 0;
      const dt = Math.min(100, now - (S.lastTick || now)), k = 1 - Math.exp(-dt / 160); // frame-rate independent easing
      const nx = S.tilt.x + (tx - S.tilt.x) * k, ny = S.tilt.y + (ty - S.tilt.y) * k;
      if (Math.abs(nx - S.tilt.x) + Math.abs(ny - S.tilt.y) > 1e-5) { S.tilt.x = nx; S.tilt.y = ny; S.dirty = true; S.shadowDirty = true; }
      machine.rotation.y = 0.4 + S.tilt.x; machine.rotation.x = S.tilt.y;
    }
    S.lastTick = now;
    if (!S.dirty) return;
    S.dirty = false;
    // the shadow follows the carriage and the tilt, re-rendered at most every 120 ms
    if (tweens.length) S.shadowDirty = true;
    if (S.shadowDirty && (now - S.shadowAt > 120 || !tweens.length)) { renderer.shadowMap.needsUpdate = true; S.shadowAt = now; S.shadowDirty = false; }
    renderer.render(scene, camera);
    S.frames++; stage.dataset.twFrames = String(S.frames); window.__heroFrames = (window.__heroFrames || 0) + 1;
    placeLabel();
    if (opts.debug) timing.push(Math.round(performance.now() - t0));
    if (first) { first = false; stage.classList.add('is-live'); stage.dataset.twState = 'live'; }
  }
  on(canvas, 'webglcontextlost', (e) => { e.preventDefault(); stage.classList.remove('is-live'); stage.dataset.twState = 'nowebgl'; renderer.setAnimationLoop(null); running = false; });

  // ---------- start
  applyTheme();
  setPaperBottom(lineBottom(0)); carriage.position.x = -colX(0);
  updateCounter(); setSampleButton(); resize(); loopState();
  if (opts.autoplay !== false && !reduced) playSample(true);
  if (opts.fill) { for (const c of S.sample) typeChar(c.ch, c.ink); S.sampleAt = S.sample.length; tweens.length = 0; setPaperBottom(lineBottom(S.lineIdx)); carriage.position.x = -colX(layout(S.chars)[S.lineIdx].length); setSampleButton(); for (const k of keyGroups) { k.userData.press = -1; k.position.y = k.userData.baseY; } S.dirty = true; }

  const api = {
    typeText: (s) => { stopSample(); for (const ch of s) typeChar(ch); },
    carriageReturn, lineFeed, newSheet: () => newSheet(), setInk, playSample, stopSample, backspace,
    timing, _three: { renderer, paperTex, scene, M },
    capture(w = 1120, h = 960, type = 'image/webp', q = 0.9) {
      const pw = frame.clientWidth, ph = frame.clientHeight, pr = renderer.getPixelRatio();
      renderer.setPixelRatio(1); renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = 26; camera.updateProjectionMatrix();
      renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera);
      const url = canvas.toDataURL(type, q);
      renderer.setPixelRatio(pr); resize(); S.dirty = true;
      return url;
    },
    // client coordinates of a physical control (for tests and the review notes)
    partPoint(action) {
      const part = { return: lever, feed: knobs[1], ink: spools[0], focus: paper }[action]; if (!part) return null;
      part.updateWorldMatrix(true, true);
      const a = action === 'focus' ? new THREE.Vector3(0, 0.85, 0) : action === 'return' ? new THREE.Vector3(-0.86, 0.33, 0.44) : action === 'feed' ? new THREE.Vector3(0.05, 0, 0) : new THREE.Vector3(0, 0.08, 0);
      tmp.copy(a).applyMatrix4(part.matrixWorld).project(camera);
      const r = canvas.getBoundingClientRect();
      return { x: r.left + (tmp.x * 0.5 + 0.5) * r.width, y: r.top + (-tmp.y * 0.5 + 0.5) * r.height };
    },
    renderNow: () => { S.dirty = true; tick(); },
    state: () => ({ visible: S.visible, pageVisible: S.pageVisible, tilt: { ...S.tilt }, hover: stage.dataset.twHover || '', text: S.chars.map((c) => c.ch).join(''), line: S.lineIdx + 1, col: layout(S.chars)[S.lineIdx].length, sheet: S.sheet, ink: S.ink, sound: S.sound, playing: S.playing, carriageX: carriage.position.x, paperBottom: S.bottom, frames: S.frames, running, keyY: Object.fromEntries([...keyMeshes].map(([k, v]) => [k, v.position.y])), memory: { ...renderer.info.memory } }),
    destroy() {
      if (S.destroyed) return; S.destroyed = true;
      renderer.setAnimationLoop(null); running = false;
      ro.disconnect(); io.disconnect(); mo.disconnect(); listeners.forEach((f) => f());
      scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      disposables.forEach((d) => d.dispose && d.dispose());
      key.shadow.dispose(); envRT.dispose(); renderer.dispose(); renderer.forceContextLoss && renderer.forceContextLoss();
      canvas.remove(); stage.classList.remove('is-live', 'is-typing'); stage.dataset.twState = 'poster';
      if (audio) audio.close();
      if (labelEl) labelEl.hidden = true;
    },
  };
  stage.__tw = api;
  return api;
}

// Boot every stage on the page: poster first, the scene after idle and in view.
export function boot(root = document) {
  const stages = [...root.querySelectorAll('[data-scene="typewriter"]')];
  const rm = window.matchMedia('(prefers-reduced-motion: reduce)');
  stages.forEach((stage) => {
    if (stage.__twBooted) return; stage.__twBooted = true;
    const startBtn = stage.querySelector('[data-tw-action="start"]');
    if (!hasWebGL()) { stage.dataset.twState = 'nowebgl'; return; }
    const start = (reduced) => { if (stage.__tw) return; try { mount(stage, Object.assign({ reduced }, window.__twOpts || {})); } catch (e) { stage.dataset.twState = 'nowebgl'; console.error(e); } };
    if (startBtn) startBtn.addEventListener('click', () => { start(rm.matches); const t = stage.querySelector('[data-tw-action="type"]'); if (t) t.focus(); });
    if (rm.matches) { stage.dataset.twState = 'reduced'; return; }
    stage.dataset.twState = 'loading';
    const idle = window.requestIdleCallback || ((f) => setTimeout(f, 200));
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); idle(() => start(false), { timeout: 800 }); } });
    io.observe(stage);
  });
  window.addEventListener('pagehide', () => stages.forEach((s) => s.__tw && s.__tw.destroy()), { once: true });
}
