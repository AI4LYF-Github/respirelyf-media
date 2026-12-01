import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { OVERHANG, PHONE, WATCH, outline, type ScreenDims } from "./dims";

/**
 * The 3D phone and watch, modelled in code from their real dimensions (millimetres).
 *
 * Each screen is a cut-out: the canvas is left transparent there, and the HTML screen sits behind
 * the canvas, so the glass, the bezel and anything passing in front cover it correctly.
 */
export type DeviceKey = "phone" | "watch";

/** `x` and `y` are fractions of the visible half-width and half-height; `z` is in millimetres. */
export type Pose = { x: number; y: number; z: number; rx: number; ry: number; rz: number; s: number };

export type ScreenFrame = {
  /** the HTML screen's corners in CSS pixels: top-left, top-right, bottom-right, bottom-left */
  quad: Float64Array;
  /** 1 when the screen faces the viewer, 0 or less when it faces away */
  facing: number;
  /** centre of the screen in CSS pixels */
  cx: number;
  cy: number;
};

export type DeviceScene = {
  resize: (width: number, height: number, viewHeight: number) => void;
  setPixelRatio: (dpr: number) => void;
  /** `shadow` 0–1 scales the soft contact shadows (a device filling the frame shouldn't cast one onto the page). */
  render: (poses: Record<DeviceKey, Pose>, shadow?: number) => void;
  screens: Record<DeviceKey, ScreenFrame>;
  dispose: () => void;
};

type Profile = [o: number, z: number][];

/**
 * A solid made by sweeping an edge profile around a rounded-rectangle outline: `o` is the inward
 * offset from the outline (≤ 0) and `z` the height. Each profile part gets its own material, and
 * the first and last points are closed with flat caps (front and back).
 */
function sweptSolid(w: number, h: number, r: number, parts: { profile: Profile; material: number }[], caps: [number, number]) {
  const contour = outline(w, h, r);
  const n = contour.length;
  const normals = contour.map((_, i) => {
    const [ax, ay] = contour[(i - 1 + n) % n];
    const [bx, by] = contour[(i + 1) % n];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    return [(by - ay) / len, -(bx - ax) / len];
  });
  const position: number[] = [];
  const index: number[] = [];
  const geometry = new THREE.BufferGeometry();
  let start = 0;

  const ring = (o: number, z: number) => {
    const base = position.length / 3;
    for (let i = 0; i < n; i++) position.push(contour[i][0] + normals[i][0] * o, contour[i][1] + normals[i][1] * o, z);
    return base;
  };
  const group = (material: number) => {
    geometry.addGroup(start, index.length - start, material);
    start = index.length;
  };

  for (const { profile, material } of parts) {
    let prev = ring(profile[0][0], profile[0][1]);
    for (let j = 1; j < profile.length; j++) {
      const next = ring(profile[j][0], profile[j][1]);
      for (let i = 0; i < n; i++) {
        const a = prev + i;
        const b = prev + ((i + 1) % n);
        const c = next + ((i + 1) % n);
        const d = next + i;
        index.push(a, c, b, a, d, c);
      }
      prev = next;
    }
    group(material);
  }

  // flat caps, fanned from the centre (the outline is convex)
  const cap = (o: number, z: number, front: boolean, material: number) => {
    const centre = position.length / 3;
    position.push(0, 0, z);
    const edge = ring(o, z);
    for (let i = 0; i < n; i++) {
      const a = edge + i;
      const b = edge + ((i + 1) % n);
      if (front) index.push(centre, a, b);
      else index.push(centre, b, a);
    }
    group(material);
  };
  const first = parts[0].profile[0];
  const last = parts[parts.length - 1].profile.at(-1)!;
  cap(first[0], first[1], true, caps[0]);
  cap(last[0], last[1], false, caps[1]);

  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** A quarter-round from angle a0 to a1 (degrees) around (oc, zc). */
const arc = (oc: number, zc: number, ro: number, rz: number, a0: number, a1: number, steps: number): Profile =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const a = ((a0 + ((a1 - a0) * i) / steps) * Math.PI) / 180;
    return [oc + ro * Math.cos(a), zc + rz * Math.sin(a)];
  });

const flatShape = (w: number, h: number, r: number) => new THREE.Shape(outline(w, h, r).map(([x, y]) => new THREE.Vector2(x, y)));

/** The screen cut-out: writes transparent pixels, so the HTML screen behind the canvas shows through. */
export const cutout = new THREE.MeshBasicMaterial({ color: 0x000000, opacity: 0, blending: THREE.NoBlending });

function softShadowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d")!;
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.5, "rgba(255,255,255,.45)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildPhone(m: Materials) {
  const group = new THREE.Group();
  const half = PHONE.d / 2;
  const rr = 1.15; // radius of the frame's rounded edges

  const body = sweptSolid(
    PHONE.w,
    PHONE.h,
    PHONE.r,
    [
      { profile: arc(-rr, half - rr, rr, rr, 90, 64, 3), material: 0 },
      { profile: [...arc(-rr, half - rr, rr, rr, 64, 0, 6), ...arc(-rr, -(half - rr), rr, rr, 0, -64, 6)], material: 1 },
      { profile: arc(-rr, -(half - rr), rr, rr, -64, -90, 3), material: 2 },
    ],
    [0, 2],
  );
  group.add(new THREE.Mesh(body, [m.frontGlass, m.titanium, m.backGlass]));

  const screen = new THREE.Mesh(new THREE.ShapeGeometry(flatShape(PHONE.screen.w, PHONE.screen.h, PHONE.screen.r), 6), cutout);
  screen.position.z = half + 0.02;
  group.add(screen);

  // side buttons: action and volume on the left, side button and camera control on the right
  const button = (side: -1 | 1, y: number, length: number, material: THREE.Material, depth = 3) => {
    const b = new THREE.Mesh(new RoundedBoxGeometry(1.2, length, depth, 3, 0.5), material);
    b.position.set(side * (PHONE.w / 2 - 0.25), y, 0);
    group.add(b);
  };
  button(-1, 38, 6.5, m.titanium);
  button(-1, 26, 10.5, m.titanium);
  button(-1, 13.5, 10.5, m.titanium);
  button(1, 25, 17, m.titanium);
  button(1, -21, 12.5, m.sapphire, 2.6);

  // camera plateau, top left when seen from the back
  const back = new THREE.Group();
  back.rotation.y = Math.PI; // its +z now points out of the back
  back.position.z = -half;
  group.add(back);
  const pu = -PHONE.w / 2 + 3.6 + 18.3; // plateau centre, in back-view coordinates
  const pv = PHONE.h / 2 - 3.6 - 18.7;
  const plateau = sweptSolid(36.6, 37.4, 9.6, [{ profile: [[-0.6, 1.1], ...arc(-0.6, 0.5, 0.6, 0.6, 90, 0, 4).slice(1), [0, -0.3]], material: 0 }], [0, 0]);
  const plateauMesh = new THREE.Mesh(plateau, m.plateau);
  plateauMesh.position.set(pu, pv, 0);
  back.add(plateauMesh);

  // each lens sits in a raised titanium ring (profile listed outside-in, so the normals face out)
  const lathe = new THREE.LatheGeometry(
    [
      [7.78, 0],
      [7.7, 1.35],
      [7.35, 1.72],
      [6.55, 1.78],
      [6.35, 1.2],
    ].map(([x, y]) => new THREE.Vector2(x, y)),
    64,
  ).rotateX(Math.PI / 2);
  const lens = (u: number, v: number) => {
    const l = new THREE.Group();
    l.position.set(pu + u, pv + v, 1.1);
    l.add(new THREE.Mesh(lathe, m.titanium));
    const glass = new THREE.Mesh(new THREE.CircleGeometry(6.45, 64), m.lens);
    glass.position.z = 1.25;
    const core = new THREE.Mesh(new THREE.CircleGeometry(3.2, 48), m.lensCore);
    core.position.z = 1.27;
    l.add(glass, core);
    back.add(l);
  };
  lens(-8.8, 8.9);
  lens(-8.8, -8.9);
  lens(8.6, 0);
  const dot = (u: number, v: number, r: number, material: THREE.Material) => {
    const d = new THREE.Mesh(new THREE.CircleGeometry(r, 32), material);
    d.position.set(pu + u, pv + v, 1.12);
    back.add(d);
  };
  dot(8.7, 11.4, 2.1, m.flash);
  dot(8.7, -11.4, 2.5, m.lensCore);

  return { group, screen };
}

function buildWatch(m: Materials) {
  const group = new THREE.Group();
  const half = WATCH.d / 2;

  const caseProfile: Profile = [
    [-0.95, 3.5],
    [-0.62, 3.36],
    [-0.36, 3.12],
    [-0.17, 2.78],
    [-0.05, 2.35],
    [0, 1.85],
    [0, 0.5],
    [-0.06, -0.3],
    [-0.22, -1.05],
    [-0.52, -1.75],
    [-0.98, -2.4],
    [-1.62, -2.98],
    [-2.45, -3.45],
    [-3.4, -3.78],
  ];
  const body = sweptSolid(
    WATCH.w,
    WATCH.h,
    WATCH.r,
    [
      // the front glass curves down into the case
      { profile: arc(-3.6, half - 1.35, 2.65, 1.35, 90, 0, 8), material: 0 },
      { profile: caseProfile, material: 1 },
      {
        profile: [
          [-3.4, -3.78],
          [-4.6, -4.05],
          [-5.9, -4.25],
          [-7.0, -4.38],
        ],
        material: 2,
      },
    ],
    [0, 2],
  );
  group.add(new THREE.Mesh(body, [m.frontGlass, m.aluminium, m.sensor]));

  const screen = new THREE.Mesh(new THREE.ShapeGeometry(flatShape(WATCH.screen.w, WATCH.screen.h, WATCH.screen.r), 6), cutout);
  screen.position.z = half + 0.02;
  group.add(screen);

  // the Digital Crown, faceted so it catches the light like knurling, and the side button
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(3.45, 3.45, 3, 40, 1).rotateZ(Math.PI / 2), m.crown);
  crown.position.set(WATCH.w / 2 + 1.2, 8, 1.1);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 1.4, 32, 1).rotateZ(Math.PI / 2), m.aluminium);
  neck.position.set(WATCH.w / 2 - 0.2, 8, 1.1);
  const side = new THREE.Mesh(new RoundedBoxGeometry(1.6, 10, 3, 3, 0.6), m.aluminium);
  side.position.set(WATCH.w / 2 - 0.4, -8, 1.1);
  const speaker = new THREE.Mesh(new RoundedBoxGeometry(0.6, 13, 1, 2, 0.25), m.slot);
  speaker.position.set(-WATCH.w / 2 + 0.15, -4, 1.1);
  group.add(crown, neck, side, speaker);

  // a sport band, looping round behind the case as if round a wrist
  const loop = [
    [21, -1.2],
    [26.5, -3.2],
    [30.6, -8.4],
    [32.4, -16.5],
    [31.2, -25.6],
    [26.8, -33.6],
    [19.4, -39.6],
    [10.2, -43.2],
    [0, -44.4],
    [-10.2, -43.2],
    [-19.4, -39.6],
    [-26.8, -33.6],
    [-31.2, -25.6],
    [-32.4, -16.5],
    [-30.6, -8.4],
    [-26.5, -3.2],
    [-21, -1.2],
  ].map(([y, z]) => new THREE.Vector3(0, y, z));
  const path = new THREE.CatmullRomCurve3(loop, false, "centripetal");
  const section = flatShape(23, 2.7, 1.3);
  const extruded = new THREE.ExtrudeGeometry(section, { steps: 160, extrudePath: path });
  extruded.deleteAttribute("normal");
  extruded.deleteAttribute("uv");
  const band = mergeVertices(extruded); // shared vertices, so the band shades smoothly
  band.computeVertexNormals();
  extruded.dispose();
  group.add(new THREE.Mesh(band, m.band));

  return { group, screen };
}

export type Materials = ReturnType<typeof createMaterials>;

export function createMaterials() {
  return {
    frontGlass: new THREE.MeshPhysicalMaterial({ color: 0x030406, roughness: 0.06, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04 }),
    backGlass: new THREE.MeshPhysicalMaterial({ color: 0x2a2b2e, roughness: 0.62, metalness: 0.15, clearcoat: 0.25, clearcoatRoughness: 0.5 }),
    titanium: new THREE.MeshPhysicalMaterial({ color: 0x4a4b4f, roughness: 0.3, metalness: 1 }),
    sapphire: new THREE.MeshPhysicalMaterial({ color: 0x15171b, roughness: 0.1, metalness: 0.4, clearcoat: 1 }),
    plateau: new THREE.MeshPhysicalMaterial({ color: 0x2c2d31, roughness: 0.22, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.1 }),
    lens: new THREE.MeshPhysicalMaterial({
      color: 0x07080d,
      roughness: 0.04,
      metalness: 0.3,
      clearcoat: 1,
      iridescence: 0.5,
      iridescenceIOR: 1.6,
      iridescenceThicknessRange: [180, 420],
    }),
    lensCore: new THREE.MeshPhysicalMaterial({ color: 0x0d1226, roughness: 0.12, metalness: 0.7 }),
    flash: new THREE.MeshStandardMaterial({ color: 0xf2ecdc, roughness: 0.55, metalness: 0 }),
    aluminium: new THREE.MeshPhysicalMaterial({ color: 0x111214, roughness: 0.17, metalness: 1, clearcoat: 0.6, clearcoatRoughness: 0.1 }),
    crown: new THREE.MeshPhysicalMaterial({ color: 0x141518, roughness: 0.26, metalness: 1, flatShading: true }),
    sensor: new THREE.MeshPhysicalMaterial({ color: 0x0a0b0d, roughness: 0.2, metalness: 0.1, clearcoat: 1 }),
    slot: new THREE.MeshBasicMaterial({ color: 0x040405 }),
    band: new THREE.MeshPhysicalMaterial({
      color: 0x2b5f9e,
      roughness: 0.58,
      metalness: 0,
      sheen: 0.6,
      sheenRoughness: 0.5,
      sheenColor: new THREE.Color(0x9ec6ff),
      clearcoat: 0.12,
      clearcoatRoughness: 0.6,
    }),
  };
}

const v = new THREE.Vector3();
const normal = new THREE.Vector3();
const toCamera = new THREE.Vector3();

/** Where a device's glass lands on screen (CSS px corners, centre, and how much it faces the camera). */
export function projectScreen(group: THREE.Object3D, d: ScreenDims & { z: number }, camera: THREE.Camera, width: number, height: number, out: ScreenFrame) {
  const hw = d.w / 2 + OVERHANG;
  const hh = d.h / 2 + OVERHANG;
  const corners = [-hw, hh, hw, hh, hw, -hh, -hw, -hh];
  for (let i = 0; i < 4; i++) {
    v.set(corners[i * 2], corners[i * 2 + 1], d.z).applyMatrix4(group.matrixWorld).project(camera);
    out.quad[i * 2] = ((v.x + 1) / 2) * width;
    out.quad[i * 2 + 1] = ((1 - v.y) / 2) * height;
  }
  v.set(0, 0, d.z).applyMatrix4(group.matrixWorld);
  toCamera.copy(camera.position).sub(v).normalize();
  v.project(camera);
  out.cx = ((v.x + 1) / 2) * width;
  out.cy = ((1 - v.y) / 2) * height;
  normal.set(0, 0, 1).transformDirection(group.matrixWorld);
  out.facing = normal.dot(toCamera);
}

export function createDeviceScene(canvas: HTMLCanvasElement): DeviceScene {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const env = pmrem.fromScene(room, 0.035).texture;
  scene.environment = env;
  scene.environmentRotation.set(0.15, 0.7, 0);
  room.dispose();

  const key = new THREE.DirectionalLight(0xffffff, 1.4);
  key.position.set(-260, 420, 520);
  const rim = new THREE.DirectionalLight(0xcfe4ff, 1.1);
  rim.position.set(420, 120, -260);
  scene.add(key, rim);

  const materials = createMaterials();
  const shadowMaterial = new THREE.MeshBasicMaterial({ map: softShadowTexture(), color: 0x0b2f78, transparent: true, opacity: 0.2, depthWrite: false });

  const phone = buildPhone(materials);
  const watch = buildWatch(materials);
  const devices = { phone, watch };
  const shadows = {
    phone: new THREE.Mesh(new THREE.PlaneGeometry(92, 24), shadowMaterial),
    watch: new THREE.Mesh(new THREE.PlaneGeometry(52, 16), shadowMaterial),
  };
  scene.add(phone.group, watch.group, shadows.phone, shadows.watch);

  const camera = new THREE.PerspectiveCamera(26, 1, 40, 4000);
  let width = 1;
  let height = 1;
  let halfW = 1;
  let halfH = 1;

  const screens: Record<DeviceKey, ScreenFrame> = {
    phone: { quad: new Float64Array(8), facing: 0, cx: 0, cy: 0 },
    watch: { quad: new Float64Array(8), facing: 0, cx: 0, cy: 0 },
  };
  const dims: Record<DeviceKey, ScreenDims & { z: number }> = {
    phone: { ...PHONE.screen, z: PHONE.d / 2 + 0.02 },
    watch: { ...WATCH.screen, z: WATCH.d / 2 + 0.02 },
  };
  const heights: Record<DeviceKey, number> = { phone: PHONE.h, watch: 92 };
  const project = (key: DeviceKey) => projectScreen(devices[key].group, dims[key], camera, width, height, screens[key]);

  return {
    resize(w, h, viewHeight) {
      width = Math.max(1, w);
      height = Math.max(1, h);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      halfH = viewHeight / 2;
      halfW = halfH * camera.aspect;
      camera.position.set(0, 0, halfH / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
    },
    setPixelRatio(dpr) {
      renderer.setPixelRatio(dpr);
      renderer.setSize(width, height, false);
    },
    render(poses, shadow = 1) {
      shadowMaterial.opacity = 0.2 * shadow;
      for (const key of ["phone", "watch"] as const) {
        const p = poses[key];
        const { group } = devices[key];
        group.position.set(p.x * halfW, p.y * halfH, p.z);
        group.rotation.set(p.rx, p.ry, p.rz, "YXZ");
        group.scale.setScalar(p.s);
        const shadow = shadows[key];
        shadow.position.set(group.position.x, group.position.y - heights[key] * 0.62 * p.s, p.z - 30);
        shadow.scale.setScalar(p.s);
        group.updateMatrixWorld();
      }
      renderer.render(scene, camera);
      project("phone");
      project("watch");
    },
    screens,
    dispose() {
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
      Object.values(materials).forEach((mat) => mat.dispose());
      shadowMaterial.map?.dispose();
      shadowMaterial.dispose();
      env.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}
