// The MeetScript hero typewriter: the port of .lavish/prototype-src/tw/typewriter-scene.mjs as a
// module the HeroScene island loads with a dynamic import after the poster has painted. It is the
// original three.js machine (an extruded body profile, 39 keys, a platen with two knobs, a bent
// chrome lever, two ribbon spools, a name plate and a sheet drawn on a canvas texture), not a new
// scene: the geometry numbers, the sample sheet and every timing come from the prototype.
//
// three.js enters only through `await import("three")` inside mount(), so the library never sits in
// the landing's first script graph. Every colour is read from the --color-scene-* tokens on the
// stage and every duration from the --duration-* tokens, so light, dark and reduced motion follow
// the design without a literal here. The loop renders on change, stops off-screen and in a hidden
// tab, and destroy() disposes every geometry, material, texture, the shadow map and the renderer.
import { prefersReducedMotion } from '../../lib/motion';

export type Ink = 'type' | 'cite';

export type MountOptions = {
  stage: HTMLElement;
  frame: HTMLElement;
  host: HTMLElement;
  label: HTMLElement | null;
  input: HTMLTextAreaElement | null;
  counter: HTMLElement | null;
  status: HTMLElement | null;
  reduced?: boolean;
  onInk?: (ink: Ink) => void;
  onSound?: (on: boolean) => void;
  debug?: boolean;
};

export type SceneSnapshot = {
  ready: boolean;
  live: boolean;
  visible: boolean;
  pageVisible: boolean;
  playing: boolean;
  sampleAt: number;
  sampleLength: number;
  text: string;
  inked: string[];
  line: number;
  col: number;
  sheet: number;
  words: number;
  counter: string;
  ink: string;
  sound: boolean;
  carriageX: number;
  paperBottom: number;
  keyY: Record<string, number>;
  keyBaseY: Record<string, number>;
  keyPresses: number;
  keyTravel: { key: string; depth: number };
  pointer: { x: number; y: number; in: boolean };
  tilt: { x: number; y: number };
  halo: string;
  hover: string;
  label: string;
  frames: number;
  renderMs: number;
  running: boolean;
  tweening: number;
  reduced: boolean;
  destroyed: boolean;
  timings: { key: number; carriage: number };
  memory: { geometries: number; textures: number };
  created: { geometries: number; materials: number; textures: number };
  disposed: {
    geometries: number;
    materials: number;
    textures: number;
    shadow: boolean;
    environment: boolean;
    renderer: boolean;
  };
};

export type SceneApi = {
  action(name: 'type' | 'return' | 'feed' | 'sheet' | 'sound' | 'ink'): void;
  setInk(ink: Ink): void;
  typeText(text: string): void;
  hover(action: string | null, fromFocus?: boolean): void;
  stopSample(): void;
  state(): SceneSnapshot;
  partPoint(action: 'return' | 'feed' | 'ink' | 'focus' | 'key'): { x: number; y: number } | null;
  destroy(): void;
};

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
const CW = 1024;
const CH = 1536; // paper canvas
const PW = 2.6; // paper width in world units
const PX = CW / PW; // pixels per world unit
const SH = CH / PX; // sheet height in world units
const MARGIN = 80;
const TOP = 160;
const COLS = 30;
const CHAR = (CW - 2 * MARGIN) / COLS; // px per column
const FS = Math.round(CHAR / 0.6); // mono advance is 0.6 em
const LH = Math.round(FS * 1.28);
const MAX_LINES = Math.floor((CH - TOP - 70) / LH);
const VIS_MAX = 2.5; // most paper shown above the platen
const KEY_ROWS = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM,.'];
// The machine turns toward a fine pointer by at most 4 degrees of yaw and 2 of pitch.
const YAW = (4 * Math.PI) / 180;
const PITCH = (2 * Math.PI) / 180;

type SampleChar = { ch: string; ink: Ink };

const css = (el: HTMLElement, name: string): string => getComputedStyle(el).getPropertyValue(name).trim();
const ms = (el: HTMLElement, name: string, fallback: number): number => {
  const value = css(el, name);
  const number = parseFloat(value);
  return Number.isFinite(number) ? (value.endsWith('ms') ? number : number * 1000) : fallback;
};
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const hash = (i: number) => {
  const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};

export function parseSample(text: string): SampleChar[] {
  const out: SampleChar[] = [];
  let cite = false;
  for (const ch of text) {
    if (ch === '{') {
      cite = true;
      continue;
    }
    if (ch === '}') {
      cite = false;
      continue;
    }
    out.push({ ch, ink: cite ? 'cite' : 'type' });
  }
  return out;
}

export function layout(chars: SampleChar[]): SampleChar[][] {
  const lines: SampleChar[][] = [[]];
  for (const c of chars) {
    if (c.ch === '\n') {
      lines.push([]);
      continue;
    }
    if (lines[lines.length - 1]!.length >= COLS) lines.push([]);
    lines[lines.length - 1]!.push(c);
  }
  return lines;
}

export async function mount(options: MountOptions): Promise<SceneApi> {
  const { stage, frame, host, label, input, counter, status } = options;
  const reduced = options.reduced ?? prefersReducedMotion();
  // three.js arrives here and nowhere else: a static import would join the landing's first chunk.
  const THREE: any = await import('three');
  const { RoundedBoxGeometry }: any = await import('three/addons/geometries/RoundedBoxGeometry.js');
  const { RoomEnvironment }: any = await import('three/addons/environments/RoomEnvironment.js');

  const diagnostics = Boolean(import.meta.env.DEV || import.meta.env.HERO_FRAME_DIAGNOSTICS);
  const timings = {
    key: reduced ? 0 : ms(stage, '--duration-keystroke', 120),
    carriage: reduced ? 0 : ms(stage, '--duration-carriage', 360),
    interval: ms(stage, '--duration-type-interval', 55),
  };

  // ---------- resource bookkeeping: destroy() must leave nothing on the GPU
  const created = { geometries: 0, materials: 0, textures: 0 };
  const disposed = { geometries: 0, materials: 0, textures: 0, shadow: false, environment: false, renderer: false };
  const disposedOnce = new WeakSet<object>();
  const disposables: { dispose(): void }[] = [];
  function track<T extends { dispose(): void }>(object: T, kind: 'geometries' | 'materials' | 'textures'): T {
    created[kind] += 1;
    const dispose = object.dispose.bind(object);
    object.dispose = () => {
      if (disposedOnce.has(object)) return;
      disposedOnce.add(object);
      disposed[kind] += 1;
      dispose();
    };
    disposables.push(object);
    return object;
  }
  const geo = <T extends object>(geometry: T) => track(geometry as unknown as { dispose(): void }, 'geometries') as unknown as T;
  const mat = <T extends object>(material: T) => track(material as unknown as { dispose(): void }, 'materials') as unknown as T;
  const tex = <T extends object>(texture: T) => track(texture as unknown as { dispose(): void }, 'textures') as unknown as T;

  const listeners: (() => void)[] = [];
  const on = (el: EventTarget, event: string, fn: EventListenerOrEventListenerObject, opts?: AddEventListenerOptions) => {
    el.addEventListener(event, fn, opts);
    listeners.push(() => el.removeEventListener(event, fn, opts));
  };

  // ---------- renderer, scene, camera
  const canvas = document.createElement('canvas');
  canvas.className =
    'absolute inset-0 block size-full touch-manipulation opacity-0 transition-opacity duration-[var(--duration-slow)] ease-[var(--ease-out)] data-[ready=true]:opacity-100';
  canvas.setAttribute('aria-hidden', 'true');
  frame.appendChild(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false; // the shadow map renders only while the machine moves
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envRT = pmrem.fromScene(room, 0.04);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.6;
  room.traverse((o: any) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) o.material.dispose();
  });
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(26, 1120 / 960, 0.1, 100);
  camera.position.set(-5.5, 6.1, 12.4);
  camera.lookAt(new THREE.Vector3(0.45, 1.3, -0.35));

  const light = new THREE.DirectionalLight(0xffffff, 2.3);
  light.position.set(-8, 8, 3);
  light.castShadow = true;
  light.shadow.mapSize.set(512, 512);
  Object.assign(light.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 });
  light.shadow.bias = -0.0008;
  light.shadow.normalBias = 0.02;
  scene.add(light);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd9cbb8, 0.85));

  // ---------- materials (token colours, filled in by applyTheme)
  const M = {
    body: mat(new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.02 })),
    metal: mat(new THREE.MeshStandardMaterial({ metalness: 0.88, roughness: 0.28 })),
    dark: mat(new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.1 })),
    rubber: mat(new THREE.MeshStandardMaterial({ roughness: 0.82 })),
    paper: mat(new THREE.MeshStandardMaterial({ roughness: 0.92, side: THREE.DoubleSide })),
    plate: mat(new THREE.MeshStandardMaterial({ metalness: 0.7, roughness: 0.32 })),
    shadow: mat(new THREE.ShadowMaterial({ opacity: 0.3 })),
    glow: mat(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })),
  };
  let colors: Record<string, string> = {};
  const mesh = (geometry: any, material: any, parent: any, cast = true) => {
    const object = new THREE.Mesh(geometry, material);
    object.castShadow = cast;
    object.receiveShadow = true;
    parent.add(object);
    return object;
  };

  // ---------- ground
  const ground = new THREE.Mesh(geo(new THREE.PlaneGeometry(40, 40)), M.shadow);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // ---------- machine
  const machine = new THREE.Group();
  machine.rotation.y = 0.4;
  scene.add(machine);
  const box = (w: number, h: number, d: number, r: number, m: any, x: number, y: number, z: number, parent: any = machine) => {
    const object = mesh(geo(new RoundedBoxGeometry(w, h, d, 4, r)), m, parent);
    object.position.set(x, y, z);
    return object;
  };
  const cyl = (r: number, h: number, m: any, parent: any = machine, seg = 32) =>
    mesh(geo(new THREE.CylinderGeometry(r, r, h, seg)), m, parent);

  // body: a side profile extruded across the width, so the shell reads as one cast piece
  const profile = (pts: number[][]) => {
    const shape = new THREE.Shape();
    shape.moveTo(pts[0]![0], pts[0]![1]);
    for (const q of pts.slice(1)) {
      if (q.length === 4) shape.quadraticCurveTo(q[0], q[1], q[2], q[3]);
      else shape.lineTo(q[0]!, q[1]!);
    }
    return shape;
  };
  const extrude = (shape: any, depth: number, bevel: number, m: any, x: number) => {
    const geometry = geo(
      new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: true,
        bevelThickness: bevel,
        bevelSize: bevel,
        bevelSegments: 5,
        curveSegments: 18,
      }),
    );
    geometry.rotateY(-Math.PI / 2);
    geometry.translate(depth / 2, 0, 0);
    const object = mesh(geometry, m, machine);
    object.position.x = x;
    return object;
  };
  extrude(
    profile([
      [-1.6, 0.08],
      [1.62, 0.08],
      [1.88, 0.1, 1.88, 0.36],
      [1.86, 0.6, 1.55, 0.62],
      [1.05, 0.6],
      [-0.42, 0.93],
      [-0.52, 1.08],
      [-0.6, 1.14, -0.8, 1.14],
      [-1.5, 1.14],
      [-1.76, 1.14, -1.76, 0.9],
      [-1.76, 0.3],
      [-1.76, 0.08, -1.6, 0.08],
    ]),
    4.5,
    0.1,
    M.body,
    0,
  );
  const cheek = profile([
    [-1.6, 0.08],
    [1.62, 0.08],
    [1.9, 0.1, 1.9, 0.4],
    [1.88, 0.7, 1.5, 0.72],
    [-0.4, 1.16],
    [-0.52, 1.2, -0.8, 1.2],
    [-1.5, 1.2],
    [-1.78, 1.2, -1.78, 0.92],
    [-1.78, 0.3],
    [-1.78, 0.08, -1.6, 0.08],
  ]);
  extrude(cheek, 0.4, 0.1, M.body, -2.06);
  extrude(cheek, 0.4, 0.1, M.body, 2.06);
  const WELL_TILT = 0.2245;
  const wellY = (z: number) => 0.6 + (1.05 - z) * Math.tan(WELL_TILT);
  const well = box(3.6, 0.05, 1.55, 0.02, M.dark, 0, wellY(0.3) + 0.03, 0.3); // keyboard bed
  well.rotation.x = WELL_TILT;
  well.castShadow = false;
  for (const [x, z] of [
    [-1.95, -1.4],
    [1.95, -1.4],
    [-1.95, 1.5],
    [1.95, 1.5],
  ]) {
    const foot = cyl(0.15, 0.08, M.dark);
    foot.position.set(x, 0.04, z);
  }
  const rail = box(4.2, 0.06, 0.08, 0.025, M.metal, 0, 1.2, -0.6); // carriage rail (fixed)
  rail.castShadow = false;
  const guide = box(0.3, 0.14, 0.1, 0.03, M.metal, 0, 1.12, -0.45); // type guide
  guide.castShadow = false;
  // name plate on the front apron
  const plateTex = tex(new THREE.CanvasTexture(document.createElement('canvas')));
  plateTex.colorSpace = THREE.SRGBColorSpace;
  const plate = box(0.9, 0.18, 0.05, 0.02, M.plate, 0, 0.34, 1.97);
  const plateFace = new THREE.Mesh(
    geo(new THREE.PlaneGeometry(0.84, 0.15)),
    mat(new THREE.MeshStandardMaterial({ map: plateTex, metalness: 0.6, roughness: 0.35, transparent: true })),
  );
  plateFace.position.set(0, 0, 0.027);
  plate.add(plateFace);

  // ribbon spools: the ink control
  const spools: any[] = [];
  for (const x of [-1.5, 1.5]) {
    const spool = new THREE.Group();
    spool.position.set(x, 1.14, -0.58);
    machine.add(spool);
    const cap = cyl(0.24, 0.08, M.metal, spool);
    cap.position.y = 0.04;
    const hub = cyl(0.11, 0.1, M.dark, spool);
    hub.position.y = 0.09;
    const ring = cyl(0.29, 0.02, M.glow, spool);
    ring.position.y = 0.005;
    ring.castShadow = false;
    spool.userData = { label: 'Ink ribbon · switch colour', action: 'ink', anchor: new THREE.Vector3(0, 0.2, 0), glow: ring };
    spools.push(spool);
  }

  // keys
  const keyMeshes = new Map<string, any>();
  const keyGroups: any[] = [];
  const legends: any[] = [];
  const legend = (ch: string) => {
    const canvas2 = document.createElement('canvas');
    canvas2.width = canvas2.height = 128;
    const texture = tex(new THREE.CanvasTexture(canvas2));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    texture.userData = { ch, canvas: canvas2 };
    return texture;
  };
  const drawLegend = (texture: any) => {
    const canvas2 = texture.userData.canvas;
    const g = canvas2.getContext('2d');
    g.clearRect(0, 0, 128, 128);
    g.fillStyle = colors.key;
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = colors.legend;
    g.globalAlpha = 0.55;
    g.lineWidth = 5;
    g.beginPath();
    g.arc(64, 64, 52, 0, Math.PI * 2);
    g.stroke();
    g.globalAlpha = 1;
    g.fillStyle = colors.legend;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '500 54px "Geist Mono", ui-monospace, monospace';
    g.fillText(texture.userData.ch, 64, 68);
    texture.needsUpdate = true;
  };
  const capGeo = geo(new THREE.CylinderGeometry(0.128, 0.128, 0.05, 32));
  const rimGeo = geo(new THREE.CylinderGeometry(0.145, 0.145, 0.03, 32));
  const stemGeo = geo(new THREE.CylinderGeometry(0.02, 0.02, 0.22, 8));
  KEY_ROWS.forEach((row, r) => {
    const z = -0.2 + r * 0.33;
    const off = -((row.length - 1) * 0.32) / 2 + (r % 2 ? 0.06 : -0.02);
    [...row].forEach((ch, i) => {
      const key = new THREE.Group();
      const baseY = wellY(z) + 0.24;
      key.position.set(off + i * 0.32, baseY, z);
      key.rotation.x = WELL_TILT;
      const texture = legend(ch);
      legends.push(texture);
      const capMat = M.dark;
      const topMat = mat(new THREE.MeshStandardMaterial({ map: texture, roughness: 0.3 }));
      const cap = new THREE.Mesh(capGeo, [capMat, topMat, capMat]);
      cap.castShadow = true;
      cap.position.y = 0.04;
      key.add(cap);
      const rim = new THREE.Mesh(rimGeo, M.metal);
      rim.castShadow = true;
      key.add(rim);
      const stem = new THREE.Mesh(stemGeo, M.metal);
      stem.position.y = -0.11;
      key.add(stem);
      key.userData = { label: `Key ${ch}`, action: 'key', ch, baseY, press: -1, capMat, anchor: new THREE.Vector3(0, 0.12, 0) };
      machine.add(key);
      keyMeshes.set(ch, key);
      keyGroups.push(key);
    });
  });
  const space = box(2.1, 0.07, 0.15, 0.035, M.metal, 0, wellY(1.1) + 0.2, 1.1);
  space.rotation.x = WELL_TILT;
  space.userData = { label: 'Space bar', action: 'key', ch: ' ', baseY: space.position.y, press: -1, anchor: new THREE.Vector3(0, 0.1, 0) };
  keyMeshes.set(' ', space);
  keyGroups.push(space);

  // ---------- carriage (moves along x)
  const carriage = new THREE.Group();
  carriage.position.set(0, 1.5, -1.0);
  machine.add(carriage);
  const platen = cyl(0.26, 3.7, M.rubber, carriage, 40);
  platen.rotation.z = Math.PI / 2;
  for (const s of [-1, 1]) {
    const end = cyl(0.27, 0.06, M.metal, carriage);
    end.rotation.z = Math.PI / 2;
    end.position.x = s * 1.88;
  }
  const knobs: any[] = [];
  for (const s of [-1, 1]) {
    const knob = new THREE.Group();
    knob.position.x = s * 2.02;
    carriage.add(knob);
    const body = cyl(0.21, 0.2, M.body, knob);
    body.rotation.z = Math.PI / 2;
    const cap = cyl(0.15, 0.08, M.metal, knob);
    cap.rotation.z = Math.PI / 2;
    cap.position.x = s * 0.13;
    const ring = cyl(0.25, 0.24, M.glow, knob);
    ring.rotation.z = Math.PI / 2;
    ring.castShadow = false;
    knob.userData = { label: 'Platen knob · feed one line', action: 'feed', anchor: new THREE.Vector3(s * 0.15, 0.3, 0), glow: ring };
    knobs.push(knob);
  }
  const bail = cyl(0.016, 3.0, M.metal, carriage, 8);
  bail.rotation.z = Math.PI / 2;
  bail.position.set(0, 0.2, 0.26);
  for (const x of [-0.7, 0.7]) {
    const roller = cyl(0.045, 0.12, M.rubber, carriage, 16);
    roller.rotation.z = Math.PI / 2;
    roller.position.set(x, 0.2, 0.26);
  }
  // carriage return lever (left)
  const lever = new THREE.Group();
  lever.position.set(-1.9, 0.12, 0.15);
  carriage.add(lever);
  {
    const path = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-0.3, 0.1, 0.2),
      new THREE.Vector3(-0.58, 0.24, 0.36),
      new THREE.Vector3(-0.78, 0.32, 0.42),
    ]);
    mesh(geo(new THREE.TubeGeometry(path, 24, 0.032, 10)), M.metal, lever);
    const tip = box(0.3, 0.06, 0.14, 0.028, M.metal, -0.88, 0.33, 0.44, lever);
    tip.rotation.y = 0.45;
    const ring = mesh(geo(new THREE.SphereGeometry(0.24, 20, 14)), M.glow, lever, false);
    ring.position.set(-0.8, 0.32, 0.42);
    lever.userData.glow = ring;
  }
  Object.assign(lever.userData, {
    label: 'Carriage return ↵',
    action: 'return',
    anchor: new THREE.Vector3(-0.86, 0.42, 0.44),
  });

  // the sheet
  const paperCanvas = document.createElement('canvas');
  paperCanvas.width = CW;
  paperCanvas.height = CH;
  const pctx = paperCanvas.getContext('2d', { willReadFrequently: true })!;
  const paperTex = tex(new THREE.CanvasTexture(paperCanvas));
  paperTex.colorSpace = THREE.SRGBColorSpace;
  paperTex.generateMipmaps = false;
  paperTex.minFilter = THREE.LinearFilter;
  M.paper.map = paperTex;
  const paperGeo = geo(new THREE.PlaneGeometry(PW, 1));
  paperGeo.translate(0, 0.5, 0);
  const paperPivot = new THREE.Group();
  paperPivot.position.set(0, 0.22, 0.07);
  paperPivot.rotation.x = -0.34;
  carriage.add(paperPivot);
  const paper = new THREE.Mesh(paperGeo, M.paper);
  paper.castShadow = true;
  paperPivot.add(paper);
  paper.userData = { label: 'Paper · select, then type', action: 'focus', anchor: null };

  // ---------- state
  const S = {
    chars: [] as SampleChar[],
    sheet: 1,
    ink: 'type' as Ink,
    sound: false,
    sample: parseSample(SAMPLE),
    sampleAt: 0,
    playing: false,
    nextAt: 0,
    lineIdx: 0,
    bottom: 0,
    hover: null as any,
    focusPart: null as any,
    pointer: { x: 0, y: 0, in: false },
    tilt: { x: 0, y: 0 },
    shadowAt: 0,
    shadowDirty: true,
    visible: true,
    pageVisible: !document.hidden,
    destroyed: false,
    frames: 0,
    dirty: true,
    keyPresses: 0,
    keyTravel: { key: '', depth: 0 },
    firstFrame: false,
    ready: false,
    live: false,
    lastTick: 0,
    renderMs: 0,
  };
  const tweens: { obj: any; prop: string; from: number; to: number; start: number; dur: number; ease: (t: number) => number }[] = [];
  const tween = (obj: any, prop: string, to: number, dur: number, ease = easeOut) => {
    const now = performance.now();
    for (let i = tweens.length - 1; i >= 0; i--) {
      const t = tweens[i]!;
      if (t.obj !== obj || t.prop !== prop) continue;
      // A retarget must start from where the running tween has reached, not from its first key.
      // Under a slow renderer several keys land in one frame; without this the carriage tween is
      // recreated from the old position every frame and never travels.
      const k = Math.min(1, Math.max(0, (now - t.start) / t.dur));
      obj[prop] = t.from + (t.to - t.from) * t.ease(k);
      tweens.splice(i, 1);
    }
    if (!dur) {
      obj[prop] = to;
      S.dirty = true;
      requestFrame();
      return;
    }
    tweens.push({ obj, prop, from: obj[prop], to, start: now, dur, ease });
    requestFrame();
  };
  const colX = (col: number) => -PW / 2 + (MARGIN + col * CHAR + CHAR / 2) / PX;
  const lineBottom = (i: number) => (TOP + i * LH + LH * 0.42) / PX;

  function applyTheme() {
    colors = {
      body: css(stage, '--color-scene-body'),
      metal: css(stage, '--color-scene-metal'),
      key: css(stage, '--color-scene-key'),
      legend: css(stage, '--color-scene-legend'),
      paper: css(stage, '--color-scene-paper'),
      type: css(stage, '--color-scene-type'),
      cite: css(stage, '--color-scene-cite'),
      shadow: css(stage, '--color-scene-shadow'),
      focus: css(stage, '--color-focus'),
    };
    if (colors.body) M.body.color.set(colors.body);
    if (colors.metal) M.metal.color.set(colors.metal);
    if (colors.metal) M.plate.color.set(colors.metal);
    if (colors.key) M.dark.color.set(colors.key);
    if (colors.key) M.rubber.color.set(colors.key);
    if (colors.shadow) M.shadow.color.set(colors.shadow);
    if (colors.focus) M.glow.color.set(colors.focus);
    legends.forEach(drawLegend);
    drawPlate();
    redrawPaper();
    S.dirty = true;
    requestFrame();
  }
  function drawPlate() {
    const image = plateTex.image;
    image.width = 512;
    image.height = 88;
    const g = image.getContext('2d');
    g.clearRect(0, 0, 512, 88);
    g.fillStyle = colors.key;
    g.globalAlpha = 0.78;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = 'italic 400 58px "Instrument Serif", Georgia, serif';
    g.fillText('MeetScript', 256, 48);
    g.globalAlpha = 1;
    plateTex.needsUpdate = true;
  }
  function paperHeader() {
    pctx.fillStyle = colors.paper;
    pctx.fillRect(0, 0, CW, CH);
    pctx.fillStyle = colors.type;
    pctx.globalAlpha = 0.42;
    pctx.font = `400 ${Math.round(FS * 0.52)}px "Geist Mono", ui-monospace, monospace`;
    pctx.textBaseline = 'alphabetic';
    pctx.textAlign = 'left';
    pctx.fillText(`MEETSCRIPT · SHEET ${String(S.sheet).padStart(3, '0')}`, MARGIN, 78);
    pctx.textAlign = 'right';
    pctx.fillText('SAMPLE · LOCAL DEMO', CW - MARGIN, 78);
    pctx.globalAlpha = 0.18;
    pctx.fillRect(MARGIN, 96, CW - 2 * MARGIN, 2);
    pctx.globalAlpha = 1;
    pctx.textAlign = 'left';
  }
  function glyph(c: SampleChar, line: number, col: number, index: number) {
    if (c.ch === ' ') return;
    const jx = (hash(index) - 0.5) * 1.6;
    const jy = (hash(index + 7) - 0.5) * 2.2;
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
    let index = 0;
    layout(S.chars).forEach((line, li) => line.forEach((c, ci) => glyph(c, li, ci, index++)));
    paperTex.needsUpdate = true;
    S.dirty = true;
  }
  function setPaperBottom(b: number) {
    S.bottom = b;
    const vis = Math.max(0.3, Math.min(b, VIS_MAX));
    paper.scale.y = vis;
    paperTex.repeat.set(1, vis / SH);
    paperTex.offset.set(0, 1 - b / SH);
  }
  const paperState = {
    get b() {
      return S.bottom;
    },
    set b(v: number) {
      setPaperBottom(v);
    },
  };
  const carState = {
    get x() {
      return carriage.position.x;
    },
    set x(v: number) {
      carriage.position.x = v;
    },
  };

  function syncCarriage(animateReturn: boolean) {
    const lines = layout(S.chars);
    const li = lines.length - 1;
    const col = lines[li]!.length;
    const newLine = li !== S.lineIdx;
    S.lineIdx = li;
    const targetX = -colX(col);

    if (newLine && animateReturn) {
      tween(carState, 'x', targetX, timings.carriage, easeOut);
      tween(paperState, 'b', lineBottom(li), timings.carriage * 0.7, easeInOut);
      tween(platen.rotation, 'x', platen.rotation.x - (LH / PX) / 0.26, timings.carriage * 0.7, easeInOut);
      tween(lever.rotation, 'z', -0.28, timings.carriage * 0.35);
      setTimeout(() => tween(lever.rotation, 'z', 0, timings.carriage * 0.5), timings.carriage * 0.4);
      ding();
    } else if (newLine) {
      tween(carState, 'x', targetX, 0);
      tween(paperState, 'b', lineBottom(li), 0);
    } else {
      tween(carState, 'x', targetX, reduced ? 0 : Math.max(60, timings.key * 0.6), easeOut);
    }
    updateCounter(lines);
  }
  function counterText(lines = layout(S.chars)) {
    const words = S.chars
      .map((c) => c.ch)
      .join('')
      .split(/\s+/)
      .filter(Boolean).length;
    const line = String(lines.length).padStart(2, '0');
    const col = String(lines[lines.length - 1]!.length + 1).padStart(2, '0');
    return `<b>Sheet ${String(S.sheet).padStart(3, '0')}</b> / Ln ${line} · Col ${col} / ${words} ${words === 1 ? 'word' : 'words'}<span class="cursor" aria-hidden="true"></span>`;
  }
  function updateCounter(lines = layout(S.chars)) {
    if (counter) counter.innerHTML = counterText(lines);
    stage.dataset.twLine = String(lines.length);
    stage.dataset.twCol = String(lines[lines.length - 1]!.length);
    stage.dataset.twChars = String(S.chars.length);
  }
  const say = (text: string) => {
    if (!status) return;
    status.textContent = '';
    setTimeout(() => {
      status.textContent = text;
    }, 30);
  };
  let lastValue = '';
  const syncInput = () => {
    if (!input) return;
    input.value = S.chars.map((c) => c.ch).join('');
    // Keep the input echo in step, or the next input event looks like a replacement.
    lastValue = input.value;
  };

  // ---------- sound: off by default, on only after the visitor selects Sound
  let audio: AudioContext | null = null;
  function click(strength = 1) {
    if (!S.sound) return;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    audio = audio ?? new Ctor();
    const n = Math.floor(audio.sampleRate * 0.03);
    const buffer = audio.createBuffer(1, n, audio.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 6) * 0.5 * strength;
    const source = audio.createBufferSource();
    source.buffer = buffer;
    const filter = audio.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2400;
    filter.Q.value = 0.9;
    source.connect(filter).connect(audio.destination);
    source.start();
  }
  function ding() {
    if (!S.sound) return;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    audio = audio ?? new Ctor();
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.frequency.value = 2093;
    gain.gain.setValueAtTime(0.12, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.9);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start();
    oscillator.stop(audio.currentTime + 0.95);
  }

  // ---------- typing
  function press(ch: string) {
    const key = keyMeshes.get(ch === '·' ? '.' : ch.toUpperCase());
    if (key) {
      key.userData.press = performance.now();
      key.userData.held = false;
      S.keyTravel = { key: key.userData.ch, depth: 0 };
      S.keyPresses += 1;
      S.dirty = true;
      requestFrame();
    }
    click(ch === ' ' ? 0.7 : 1);
  }
  function typeChar(ch: string, ink: Ink = S.ink, fromInput = false) {
    if (ch === '\r') return;
    let lines = layout(S.chars);
    const wouldWrap = ch !== '\n' && lines[lines.length - 1]!.length >= COLS;
    if ((ch === '\n' || wouldWrap) && lines.length >= MAX_LINES) {
      newSheet(true);
      lines = layout(S.chars);
      if (ch === '\n') return;
    }
    S.chars.push({ ch, ink });
    if (ch !== '\n') {
      press(ch);
      const L = layout(S.chars);
      const li = L.length - 1;
      glyph(S.chars[S.chars.length - 1]!, li, L[li]!.length - 1, S.chars.length - 1);
      paperTex.needsUpdate = true;
    }
    if (!fromInput) syncInput();
    syncCarriage(true);
  }
  function backspace(n = 1) {
    for (let i = 0; i < n && S.chars.length; i++) S.chars.pop();
    redrawPaper();
    syncInput();
    click(0.5);
    const lines = layout(S.chars);
    S.lineIdx = lines.length - 1;
    tween(carState, 'x', -colX(lines[S.lineIdx]!.length), timings.carriage * 0.4);
    tween(paperState, 'b', lineBottom(S.lineIdx), timings.carriage * 0.4);
    updateCounter(lines);
  }
  function carriageReturn() {
    stopSample();
    typeChar('\n');
    say(`Carriage returned. Line ${S.lineIdx + 1}.`);
  }
  function lineFeed() {
    // feed without return: keep the column by padding the next line with spaces
    stopSample();
    const lines = layout(S.chars);
    const col = lines[lines.length - 1]!.length;
    typeChar('\n');
    for (let i = 0; i < col; i++) S.chars.push({ ch: ' ', ink: S.ink });
    syncInput();
    syncCarriage(false);
    tween(carState, 'x', -colX(col), 0);
    say(`Line fed. Line ${S.lineIdx + 1}.`);
  }
  function newSheet(auto = false) {
    S.chars = [];
    S.sheet += 1;
    S.lineIdx = 0;
    redrawPaper();
    syncInput();
    tween(carState, 'x', -colX(0), timings.carriage);
    tween(paperState, 'b', lineBottom(0), timings.carriage, easeInOut);
    updateCounter();
    if (!auto) say(`New sheet ${S.sheet}.`);
  }
  function applyInk(ink: Ink) {
    // Selecting any control stops the sample at once (the accessible name of Type says so).
    stopSample();
    S.ink = ink === 'cite' ? 'cite' : 'type';
    for (const spool of spools) spool.rotation.y += 0.6;
    S.dirty = true;
    requestFrame();
    options.onInk?.(S.ink);
    say(S.ink === 'cite' ? 'Vermilion ink.' : 'Black ink.');
  }
  function setSound(on: boolean) {
    stopSample();
    S.sound = on;
    options.onSound?.(S.sound);
    if (S.sound) click(1);
    say(S.sound ? 'Sound on.' : 'Sound off.');
  }
  function playSample(restart: boolean) {
    if (restart || S.sampleAt >= S.sample.length) {
      if (S.chars.length) newSheet(true);
      S.sampleAt = 0;
    }
    S.playing = true;
    S.nextAt = performance.now() + 250;
    stage.dataset.twPlaying = 'true';
    requestFrame();
  }
  function stopSample() {
    if (S.playing) {
      S.playing = false;
      stage.dataset.twPlaying = 'false';
    }
  }

  // ---------- input: typing is opt-in (only while the sheet field has focus)
  if (input) {
    on(input, 'focus', () => {
      stopSample();
      stage.classList.add('is-typing');
      lastValue = input.value;
      S.focusPart = null;
      showPart(null);
    });
    on(input, 'blur', () => {
      stage.classList.remove('is-typing');
      showPart(null);
    });
    on(input, 'keydown', (event) => {
      const e = event as KeyboardEvent;
      if (e.key === 'Escape') {
        e.preventDefault();
        const type = stage.querySelector<HTMLElement>('[data-tw-action="type"]');
        if (type) type.focus();
        else input.blur();
      }
      e.stopPropagation();
    });
    on(input, 'keyup', (event) => (event as KeyboardEvent).stopPropagation());
    on(input, 'input', () => {
      const value = input.value.replace(/\r/g, '');
      if (value.startsWith(lastValue)) {
        for (const ch of value.slice(lastValue.length)) typeChar(ch, S.ink, true);
      } else if (lastValue.startsWith(value)) {
        const n = lastValue.length - value.length;
        S.chars.length = Math.max(0, S.chars.length - n);
        redrawPaper();
        syncCarriage(false);
        click(0.5);
      } else {
        S.chars = [...value].map((ch) => ({ ch, ink: S.ink }));
        redrawPaper();
        syncCarriage(false);
      }
      lastValue = input.value = S.chars.map((c) => c.ch).join('');
      input.setSelectionRange(input.value.length, input.value.length);
      S.dirty = true;
      requestFrame();
    });
  }

  // ---------- pointer: hover labels, clicks on parts, a small tilt toward the pointer
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const targets = [lever, ...knobs, ...spools, paper, ...keyGroups];
  const partOf = (object: any) => {
    let node = object;
    while (node && !targets.includes(node)) node = node.parent;
    return node;
  };
  function pick(event: PointerEvent | MouseEvent) {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    // the invisible glow shapes double as generous hit areas for the lever, the knobs and the spools
    const hit = ray.intersectObjects(targets, true)[0];
    return hit ? partOf(hit.object) : null;
  }
  const fine = window.matchMedia('(pointer: fine)').matches;
  on(canvas, 'pointermove', (event) => {
    const e = event as PointerEvent;
    const rect = canvas.getBoundingClientRect();
    S.pointer = {
      x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
      // NDC y grows upward, so the pointer's downward axis is flipped.
      y: -(((e.clientY - rect.top) / rect.height) * 2 - 1),
      in: true,
    };
    const part = pick(e);
    if (part !== S.hover) {
      S.hover = part;
      showPart(part, false, e);
      canvas.style.cursor = part ? 'pointer' : '';
    } else if (part && part === paper) showPart(part, false, e);
    S.dirty = true;
    requestFrame();
  });
  on(canvas, 'pointerleave', () => {
    S.pointer.in = false;
    S.hover = null;
    showPart(S.focusPart);
    canvas.style.cursor = '';
    S.dirty = true;
    requestFrame();
  });
  on(canvas, 'click', (event) => {
    const part = pick(event as MouseEvent);
    if (!part) {
      // A tap on the stage is the paper: stop the sample and put the caret in the sheet.
      stopSample();
      input?.focus();
      return;
    }
    const action = part.userData.action;
    if (action === 'return') carriageReturn();
    else if (action === 'feed') lineFeed();
    else if (action === 'ink') applyInk(S.ink === 'cite' ? 'type' : 'cite');
    else if (action === 'focus') input?.focus();
    else if (action === 'key') {
      stopSample();
      typeChar(part.userData.ch === ' ' ? ' ' : String(part.userData.ch).toLowerCase());
    }
  });

  const projected = new THREE.Vector3();
  let labelPart: any = null;
  let labelEvent: MouseEvent | null = null;
  function showPart(part: any, fromFocus = false, event?: MouseEvent | null) {
    if (fromFocus) S.focusPart = part;
    let target = part;
    if (!target && S.focusPart && !fromFocus) target = S.focusPart;
    labelPart = target;
    labelEvent = event ?? null;
    M.glow.opacity = target && target.userData.glow ? 0.22 : 0;
    for (const part2 of [lever, ...knobs, ...spools]) if (part2.userData.glow) part2.userData.glow.visible = part2 === target;
    if (!label) return;
    if (!target) {
      label.dataset.visible = 'false';
      delete stage.dataset.twHover;
      S.dirty = true;
      requestFrame();
      return;
    }
    label.textContent = target.userData.label;
    label.dataset.visible = 'true';
    stage.dataset.twHover = target.userData.action;
    placeLabel();
    S.dirty = true;
    requestFrame();
  }
  function placeLabel() {
    if (!labelPart || !label || label.dataset.visible === 'false') return;
    const rect = frame.getBoundingClientRect();
    const width = frame.clientWidth || 1;
    const scale = rect.width / width;
    let x: number;
    let y: number;
    if (labelPart.userData.anchor) {
      labelPart.updateWorldMatrix(true, false);
      projected.copy(labelPart.userData.anchor).applyMatrix4(labelPart.matrixWorld).project(camera);
      x = (projected.x * 0.5 + 0.5) * width;
      y = (-projected.y * 0.5 + 0.5) * frame.clientHeight;
    } else if (labelEvent) {
      x = (labelEvent.clientX - rect.left) / scale;
      y = (labelEvent.clientY - rect.top) / scale - 18;
    } else {
      paper.updateWorldMatrix(true, false);
      projected.set(0, 0.9, 0).applyMatrix4(paper.matrixWorld).project(camera);
      x = (projected.x * 0.5 + 0.5) * width;
      y = (-projected.y * 0.5 + 0.5) * frame.clientHeight;
    }
    const labelWidth = label.offsetWidth;
    x = Math.max(8 + labelWidth / 2, Math.min(width - 8 - labelWidth / 2, x));
    label.style.transform = `translate(${Math.round(x - labelWidth / 2)}px, ${Math.round(y - label.offsetHeight - 8)}px)`;
  }

  // ---------- size, visibility, loop
  function resize() {
    const w = frame.clientWidth;
    const h = frame.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // keep the whole machine in frame on narrow, tall stages
    camera.fov = w < 520 ? 23 : 26;
    camera.updateProjectionMatrix();
    S.dirty = true;
    requestFrame();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(frame);
  const io = new IntersectionObserver(
    (entries) => {
      S.visible = entries.some((entry) => entry.isIntersecting);
      if (!S.visible) stopSample();
      loopState();
    },
    { threshold: 0.01 },
  );
  io.observe(stage);
  on(document, 'visibilitychange', () => {
    S.pageVisible = !document.hidden;
    if (!S.pageVisible) stopSample();
    loopState();
  });
  const themeObserver = new MutationObserver(() => applyTheme());
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
  on(darkQuery, 'change', () => applyTheme());

  let running = false;
  function loopState() {
    if (S.destroyed) return;
    const want = S.visible && S.pageVisible;
    if (want && !running) {
      S.dirty = true;
      requestFrame();
    } else if (!want && running) {
      running = false;
      renderer.setAnimationLoop(null);
    }
    stage.dataset.twLoop = running ? 'on' : 'off';
  }
  function requestFrame() {
    if (S.destroyed || running || !S.visible || !S.pageVisible) return;
    running = true;
    renderer.setAnimationLoop(tick);
  }

  function tick() {
    if (S.destroyed) return;
    const now = performance.now();
    // Sample typing: real time, so a slow frame catches up instead of typing one character per
    // frame. A software renderer can drop below 2 fps, where a real-time catch-up would type dozens
    // of keys in one frame and skip whole lines; a handful of keys per frame keeps every line and
    // the carriage return visible, so the sample stretches under load instead of being swallowed.
    const maxCatchUp = 8;
    let catchUp = 0;
    while (S.playing && now >= S.nextAt && catchUp++ < maxCatchUp) {
      const c = S.sample[S.sampleAt++]!;
      typeChar(c.ch, c.ink);
      const base = timings.interval;
      S.nextAt += c.ch === '\n' ? base * 7 : c.ch === ' ' ? base * 1.6 : base * (0.55 + hash(S.sampleAt) * 0.9);
      if (S.sampleAt >= S.sample.length) stopSample();
    }
    // tweens
    for (let i = tweens.length - 1; i >= 0; i--) {
      const t = tweens[i]!;
      // A tween created later in this same frame has not started yet: never extrapolate backwards.
      const k = Math.max(0, Math.min(1, (now - t.start) / t.dur));
      t.obj[t.prop] = t.from + (t.to - t.from) * t.ease(k);
      S.dirty = true;
      if (k >= 1) tweens.splice(i, 1);
    }
    // key travel
    const slowFrame = now - (S.lastTick || now) > timings.key;
    for (const key of keyGroups) {
      const pressed = key.userData.press;
      if (pressed < 0) continue;
      const t = timings.key ? (now - pressed) / timings.key : 1;
      let d = Math.max(0, Math.min(1, t < 0.35 ? t / 0.35 : 1 - (t - 0.35) / 0.65));
      if (t >= 1) {
        // A frame slower than the whole travel would never show the key down: hold it for one frame.
        if (slowFrame && !key.userData.held) {
          d = 1;
          key.userData.held = true;
        } else {
          key.userData.press = -1;
          key.userData.held = false;
          d = 0;
        }
      }
      key.position.y = key.userData.baseY - 0.07 * d;
      if (d > S.keyTravel.depth) S.keyTravel = { key: key.userData.ch, depth: d };
      S.dirty = true;
    }
    // tilt toward the pointer, eased frame-rate independently, fine pointers only
    if (!reduced && fine) {
      const tx = S.pointer.in ? S.pointer.x * YAW : 0;
      const ty = S.pointer.in ? S.pointer.y * PITCH : 0;
      const dt = Math.min(100, now - (S.lastTick || now));
      const k = 1 - Math.exp(-dt / 160);
      const nx = S.tilt.x + (tx - S.tilt.x) * k;
      const ny = S.tilt.y + (ty - S.tilt.y) * k;
      if (Math.abs(nx - S.tilt.x) + Math.abs(ny - S.tilt.y) > 1e-5) {
        S.tilt.x = nx;
        S.tilt.y = ny;
        S.dirty = true;
        S.shadowDirty = true;
      }
      machine.rotation.y = 0.4 + S.tilt.x;
      machine.rotation.x = S.tilt.y;
    }
    S.lastTick = now;
    const busy = S.dirty || tweens.length > 0 || S.playing;
    if (S.dirty) {
      S.dirty = false;
      // the shadow follows the carriage and the tilt, re-rendered at most every 120 ms
      if (tweens.length) S.shadowDirty = true;
      if (S.shadowDirty && (now - S.shadowAt > 120 || !tweens.length)) {
        renderer.shadowMap.needsUpdate = true;
        S.shadowAt = now;
        S.shadowDirty = false;
      }
      const renderStart = performance.now();
      renderer.render(scene, camera);
      S.renderMs = performance.now() - renderStart;
      S.frames += 1;
      if (diagnostics) {
        canvas.dataset.frames = String(S.frames);
        (window as unknown as { __heroFrames?: number }).__heroFrames = S.frames;
      }
      placeLabel();
      if (!S.firstFrame) {
        S.firstFrame = true;
        // The sample starts once the scene is on screen and the canvas has faded in, so its run is
        // never eaten by shader warm-up or by the poster cross-fade.
        if (reduced) stage.querySelector<HTMLElement>('[data-tw-action="type"]')?.focus();
        else {
          const fade = ms(stage, '--duration-slow', 300);
          window.setTimeout(() => {
            if (!S.destroyed) playSample(true);
          }, fade);
        }
        S.ready = true;
        canvas.dataset.ready = 'true';
        host.dataset.sceneState = 'ready';
        stage.dataset.twState = 'live';
        S.live = true;
      }
    }
    if (!busy) {
      running = false;
      renderer.setAnimationLoop(null);
    }
    stage.dataset.twLoop = running ? 'on' : 'off';
  }
  on(canvas, 'webglcontextlost', (event) => {
    event.preventDefault();
    stage.dataset.twState = 'nowebgl';
    renderer.setAnimationLoop(null);
    running = false;
    stopSample();
    host.dataset.sceneState = 'fallback';
    canvas.remove();
    release();
  });

  // ---------- start
  applyTheme();
  setPaperBottom(lineBottom(0));
  carriage.position.x = -colX(0);
  updateCounter();
  resize();
  loopState();
  if (options.debug) stage.dataset.twDebug = 'true';

  // ---------- api for the island's controls and the diagnostics of the motion tests
  const PART_FOR: Record<string, any> = { return: lever, feed: knobs[1], type: paper, sheet: paper, focus: paper, ink: spools[0] };
  const api: SceneApi = {
    action(name) {
      if (name === 'type') input?.focus();
      else if (name === 'return') carriageReturn();
      else if (name === 'feed') lineFeed();
      else if (name === 'sheet') {
        stopSample();
        newSheet();
      } else if (name === 'sound') setSound(!S.sound);
      else if (name === 'ink') applyInk(S.ink === 'cite' ? 'type' : 'cite');
      S.dirty = true;
      requestFrame();
    },
    typeText(text) {
      stopSample();
      for (const ch of text) typeChar(ch);
    },
    setInk(ink) {
      applyInk(ink);
    },
    hover(action, fromFocus = false) {
      const part = action ? (PART_FOR[action] ?? null) : null;
      showPart(part, fromFocus);
    },
    stopSample,
    partPoint(action) {
      const part = PART_FOR[action];
      if (!part) return null;
      part.updateWorldMatrix(true, true);
      const anchor =
        action === 'focus'
          ? new THREE.Vector3(0, 0.35, 0)
          : action === 'return'
            ? new THREE.Vector3(-0.86, 0.33, 0.44)
            : action === 'feed'
              ? new THREE.Vector3(0.05, 0, 0)
              : new THREE.Vector3(0, 0.08, 0);
      projected.copy(anchor).applyMatrix4(part.matrixWorld).project(camera);
      const rect = canvas.getBoundingClientRect();
      return {
        x: rect.left + (projected.x * 0.5 + 0.5) * rect.width,
        y: rect.top + (-projected.y * 0.5 + 0.5) * rect.height,
      };
    },
    state() {
      const lines = layout(S.chars);
      const words = S.chars
        .map((c) => c.ch)
        .join('')
        .split(/\s+/)
        .filter(Boolean).length;
      return {
        ready: S.ready,
        live: S.live,
        visible: S.visible,
        pageVisible: S.pageVisible,
        playing: S.playing,
        sampleAt: S.sampleAt,
        sampleLength: S.sample.length,
        text: S.chars.map((c) => c.ch).join(''),
        inked: S.chars.map((c) => c.ink),
        line: lines.length,
        col: lines[lines.length - 1]!.length + 1,
        sheet: S.sheet,
        words,
        counter: counter?.textContent ?? '',
        ink: S.ink,
        sound: S.sound,
        carriageX: carriage.position.x,
        paperBottom: S.bottom,
        keyY: Object.fromEntries([...keyMeshes].map(([k, v]) => [k, v.position.y])),
        keyBaseY: Object.fromEntries([...keyMeshes].map(([k, v]) => [k, v.userData.baseY])),
        keyPresses: S.keyPresses,
        keyTravel: { ...S.keyTravel },
        pointer: { ...S.pointer },
        tilt: { x: S.tilt.x, y: S.tilt.y },
        halo: labelPart?.userData?.action ?? '',
        hover: stage.dataset.twHover ?? '',
        label: label?.textContent ?? '',
        frames: S.frames,
        renderMs: Math.round(S.renderMs),
        running,
        tweening: tweens.length,
        reduced,
        destroyed: S.destroyed,
        timings: { key: timings.key, carriage: timings.carriage },
        memory: { geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures },
        created: { ...created },
        disposed: { ...disposed },
      };
    },
    destroy() {
      if (S.destroyed) return;
      destroy();
    },
  };
  Object.assign(stage, { __tw: api });
  // The frame counter and the scene diagnostics exist in dev and test builds only.
  if (diagnostics) (window as unknown as { __hero?: SceneApi }).__hero = api;

  let released = false;
  function release() {
    if (released) return;
    released = true;
    renderer.setAnimationLoop(null);
    running = false;
    ro.disconnect();
    io.disconnect();
    themeObserver.disconnect();
    listeners.forEach((off) => off());
    listeners.length = 0;
    scene.traverse((object: any) => {
      if (object.geometry) object.geometry.dispose();
    });
    disposables.forEach((resource) => resource.dispose());
    light.shadow.dispose();
    disposed.shadow = true;
    envRT.dispose();
    disposed.environment = true;
    renderer.dispose();
    disposed.renderer = true;
    if (audio) void audio.close();
    canvas.remove();
    stage.classList.remove('is-live', 'is-typing');
    if (label) label.dataset.visible = 'false';
  }
  function destroy() {
    if (S.destroyed) return;
    S.destroyed = true;
    stopSample();
    release();
    stage.dataset.twState = 'poster';
    host.dataset.sceneState = 'fallback';
  }

  return api;
}
