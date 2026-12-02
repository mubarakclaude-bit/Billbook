// Window Studio's 3D picture: a wall with the window, and the chosen curtain or blind in it.
// It only draws the numbers it is given (size, panels, the cloth's drop); it never works one out for a price.
import type * as THREE from "three";
import { tint, WALL, wallFor, type Look } from "./looks";

type Three = typeof THREE;

/** What the picture shows */
export type View = {
  /** Window size in inches */
  widthIn: number;
  heightIn: number;
  look: Look;
  /** The cloth's colour, or the blind's own */
  color: string;
  sheer: boolean;
  velvet: boolean;
  /** Panels for one window, as the calculation gave them (0 for blinds without cloth) */
  panelsEach: number;
  /** Cloth added to each panel's length, from the device's rules */
  extraCm: number;
};

/** Pixels at each edge of the picture that the controls cover; the window is framed in what is left */
export type Insets = { top: number; right: number; bottom: number; left: number };

export type Scene = { show(view: View): void; setOpen(open: boolean): void; setInsets(insets: Insets): void; dispose(): void };

/** What the tapes cover inside the frame, so the window is centred in the space left between them */
export const EDGE: Insets = { top: 0, right: 60, bottom: 58, left: 0 };

export function createScene(T: Three, canvas: HTMLCanvasElement, stage: HTMLElement): Scene | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch {
    return null;
  }
  // What the controls cover; the studio sets it from the real layout once it has been measured
  const edge: Insets = { ...EDGE };
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.outputEncoding = T.sRGBEncoding;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(28, 1, 0.1, 2000);
  // Colours are given as they look on screen, so they are turned into light values first
  const lin = (hex: string) => new T.Color(hex).convertSRGBToLinear();

  scene.add(new T.HemisphereLight(lin("#fffaf2"), lin("#cdbba4"), 0.62));
  const sun = new T.DirectionalLight(lin("#fff1df"), 1.05);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 6;
  sun.shadow.bias = -0.0005;
  scene.add(sun);
  scene.add(sun.target);
  const fill = new T.DirectionalLight(lin("#e4ecff"), 0.28);
  scene.add(fill);
  const glow = new T.PointLight(lin("#fff6e8"), 0.5, 18, 2);
  scene.add(glow);

  const tex = (w: number, h: number, paint: (g: CanvasRenderingContext2D, w: number, h: number) => void) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    paint(c.getContext("2d")!, w, h);
    const t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.encoding = T.sRGBEncoding;
    t.anisotropy = 4;
    return t;
  };
  // Fine woven threads, so the cloth reads as fabric up close
  const weave = tex(128, 128, (g, w, h) => {
    g.fillStyle = "#fff";
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < w; i += 2) {
      g.fillStyle = `rgba(0,0,0,${0.035 + Math.random() * 0.03})`;
      g.fillRect(0, i, w, 1);
      g.fillStyle = `rgba(0,0,0,${0.025 + Math.random() * 0.025})`;
      g.fillRect(i, 0, 1, h);
    }
    for (let k = 0; k < 2200; k++) {
      g.fillStyle = `rgba(0,0,0,${Math.random() * 0.05})`;
      g.fillRect(Math.random() * w, Math.random() * h, 1, 1);
    }
  });
  // A soft pearl floor, with only a hint of boards so the room has depth
  const planks = tex(256, 256, (g, w, h) => {
    g.fillStyle = "#dfe1e5";
    g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) {
      g.fillStyle = `hsl(220, 8%, ${87 + Math.random() * 4}%)`;
      g.fillRect(0, y, w, 31);
      g.fillStyle = "rgba(90,100,115,.14)";
      g.fillRect(0, y + 31, w, 1);
    }
  });
  const sky = tex(4, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, "#a9d4f2");
    gr.addColorStop(0.65, "#e9f4fb");
    gr.addColorStop(0.66, "#cfe0c8");
    gr.addColorStop(1, "#b9cfae");
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  });

  const mat = (hex: string, o: THREE.MeshStandardMaterialParameters = {}) => new T.MeshStandardMaterial({ color: lin(hex), roughness: 0.85, metalness: 0, ...o });
  const wallMat = mat(WALL, { roughness: 0.95 });
  const floorMat = new T.MeshStandardMaterial({ map: planks, roughness: 0.6 });
  const frameMat = mat("#ffffff", { roughness: 0.4 });
  const revealMat = mat("#dfe2e6", { side: T.BackSide, roughness: 1 });
  const rodMat = mat("#2f2b28", { roughness: 0.35, metalness: 0.5 });
  const brass = mat("#c8a25a", { roughness: 0.28, metalness: 0.85 });
  const glassMat = new T.MeshBasicMaterial({ map: sky, toneMapped: false });
  // Kept for the whole visit; everything else is made fresh for each drawing and thrown away after it
  const shared = new Set<THREE.Material>([wallMat, floorMat, frameMat, revealMat, rodMat, brass, glassMat]);
  const sharedTextures = new Set<THREE.Texture>([weave, planks, sky]);
  const wallNow = lin(WALL);
  const wallTarget = lin(WALL);

  let room = new T.Group();
  scene.add(room);
  let view: View | null = null;
  let openK = 0;
  let openTarget = 0;
  let need = true;
  let rebuildNeeded = true;
  let cw = 1;
  let ch = 1;
  let raf = 0;
  // A fixed three-quarter view, a little from the left and above
  const YAW = -0.34;
  const cam = { dist: 20, distT: 20, cy: 0, cyT: 0 };
  const rand = (i: number) => {
    const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  };

  // The room grows with the window, so a very large window still stands on a wall and a floor
  function shell(W: number, H: number, floorY: number) {
    const g = new T.Group();
    const half = W / 2 + 40;
    const up = H / 2 + 30;
    const s = new T.Shape();
    s.moveTo(-half, floorY);
    s.lineTo(half, floorY);
    s.lineTo(half, up);
    s.lineTo(-half, up);
    s.lineTo(-half, floorY);
    const hole = new T.Path();
    hole.moveTo(-W / 2, -H / 2);
    hole.lineTo(-W / 2, H / 2);
    hole.lineTo(W / 2, H / 2);
    hole.lineTo(W / 2, -H / 2);
    hole.lineTo(-W / 2, -H / 2);
    s.holes.push(hole);
    const wall = new T.Mesh(new T.ShapeGeometry(s), wallMat);
    wall.receiveShadow = true;
    g.add(wall);
    planks.repeat.set((half * 2) / 15, 40 / 13);
    const floor = new T.Mesh(new T.PlaneGeometry(half * 2, 40), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, floorY, 20);
    floor.receiveShadow = true;
    g.add(floor);
    const skirt = new T.Mesh(new T.BoxGeometry(half * 2, 0.4, 0.08), frameMat);
    skirt.position.set(0, floorY + 0.2, 0.04);
    skirt.receiveShadow = true;
    g.add(skirt);
    const reveal = new T.Mesh(new T.BoxGeometry(W, H, 0.55), revealMat);
    reveal.position.z = -0.275;
    reveal.receiveShadow = true;
    g.add(reveal);
    const glass = new T.Mesh(new T.PlaneGeometry(W, H), glassMat);
    glass.position.z = -0.53;
    g.add(glass);
    const bar = (w: number, h: number, d: number, x: number, y: number, z: number) => {
      const b = new T.Mesh(new T.BoxGeometry(w, h, d), frameMat);
      b.position.set(x, y, z);
      b.castShadow = true;
      b.receiveShadow = true;
      g.add(b);
    };
    const f = 0.22;
    bar(W + f * 2, f, 0.16, 0, H / 2 + f / 2, 0.08);
    bar(W + f * 2, f, 0.16, 0, -H / 2 - f / 2, 0.08);
    bar(f, H, 0.16, -W / 2 - f / 2, 0, 0.08);
    bar(f, H, 0.16, W / 2 + f / 2, 0, 0.08);
    bar(0.09, H, 0.07, 0, 0, -0.47);
    bar(W, 0.09, 0.07, 0, H * 0.12, -0.47);
    bar(W + 1, 0.15, 0.65, 0, -H / 2 - f - 0.075, 0.3);
    glow.position.set(0, 0, 1.2);
    return g;
  }

  function clothMat(v: View, repeatX: number, repeatY: number) {
    const map = weave.clone();
    map.needsUpdate = true;
    map.repeat.set(repeatX, repeatY);
    return new T.MeshStandardMaterial({
      color: lin(v.color),
      map,
      bumpMap: map,
      bumpScale: 0.004,
      vertexColors: true,
      side: T.DoubleSide,
      roughness: v.velvet ? 0.72 : 0.9,
      transparent: v.sheer,
      opacity: v.sheer ? 0.74 : 1,
      emissive: v.sheer ? lin("#fff7ea") : lin("#000000"),
      emissiveIntensity: v.sheer ? 0.12 : 0,
    });
  }

  // A side curtain. Folds are rounded and a little uneven, deeper at the hem than under the heading,
  // with shade in every valley. The drawing shows the calculation's panels and drop; it works out nothing.
  function sidePanel(v: View, edge: number, anchorRight: boolean, width: number, top: number, drop: number, folds: number, k: number) {
    const look = v.look;
    const segX = Math.min(Math.max(Math.round(folds * 14), 40), 600);
    const geo = new T.PlaneGeometry(1, 1, segX, 28);
    const p = geo.attributes.position;
    const col = new Float32Array(p.count * 3);
    const amp = 0.09 + 0.2 * k + (look === "ripple" ? 0.05 : 0);
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) + 0.5;
      const vv = p.getY(i) + 0.5;
      const t = u * folds;
      const fi = Math.floor(t);
      const fr = t - fi;
      let f: number;
      if (look === "ripple") f = 0.5 + 0.5 * Math.sin(t * Math.PI * 2);
      else if (look === "eyelet") f = 0.5 + 0.5 * Math.cos(t * Math.PI * 2);
      else f = Math.pow(Math.sin(fr * Math.PI), 0.75);
      const own = 0.82 + 0.36 * rand(fi + (anchorRight ? 50 : 0));
      const head = look === "pleat" && vv > 0.9 ? 0.45 + 0.55 * (1 - (vv - 0.9) / 0.1) : 1;
      const flare = 1 + 0.5 * (1 - vv) * (0.6 + k);
      const z = 0.44 + amp * own * f * flare * head;
      const spread = 1 + 0.16 * k * (1 - vv);
      const x = anchorRight ? edge - (1 - u) * width * spread : edge + u * width * spread;
      const y = top - (1 - vv) * drop + (vv < 0.02 ? 0.025 * Math.sin(t * Math.PI * 2) : 0);
      p.setXYZ(i, x, y, z);
      let ao = 0.58 + 0.42 * f;
      if (vv > 0.97) ao *= 0.86;
      if (vv < 0.03) ao *= 0.84;
      col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = ao;
    }
    geo.setAttribute("color", new T.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const m = new T.Mesh(geo, clothMat(v, Math.max(width * 2.4, 1), drop * 2.4));
    m.castShadow = true;
    m.receiveShadow = !v.sheer;
    return m;
  }

  function clear() {
    scene.remove(room);
    room.traverse((o) => {
      const mesh = o as THREE.Mesh;
      mesh.geometry?.dispose();
      const materials = mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : [];
      for (const m of materials) {
        if (shared.has(m)) continue;
        const map = (m as THREE.MeshStandardMaterial).map;
        if (map && !sharedTextures.has(map)) map.dispose();
        m.dispose();
      }
    });
  }

  function build() {
    if (!view) return;
    const v = view;
    const W = Math.max(v.widthIn, 6) / 12;
    const H = Math.max(v.heightIn, 6) / 12;
    const floorY = -H / 2 - 3;
    wallTarget.copy(lin(wallFor(v.color)));
    clear();
    room = new T.Group();
    scene.add(room);
    room.add(shell(W, H, floorY));
    const k = openK;
    const g = new T.Group();
    room.add(g);
    const box = (bw: number, bh: number, bd: number, x: number, y: number, z: number, m: THREE.Material) => {
      const b = new T.Mesh(new T.BoxGeometry(bw, bh, bd), m);
      b.position.set(x, y, z);
      b.castShadow = true;
      b.receiveShadow = true;
      g.add(b);
      return b;
    };
    let top = H / 2 + 0.5;
    let bottom = -H / 2 - 0.4;

    if (v.look === "pleat" || v.look === "ripple" || v.look === "eyelet") {
      // The drop drawn is the calculation's panel length: the window's height plus the added cloth
      const drop = (Math.max(v.heightIn, 6) * 2.54 + Math.max(v.extraCm, 0)) / 30.48;
      const rodW = W + 1.5;
      top = H / 2 + 0.6;
      bottom = top - drop;
      if (v.look === "ripple") box(rodW + 0.2, 0.08, 0.16, 0, top + 0.06, 0.44, rodMat);
      else {
        const rod = new T.Mesh(new T.CylinderGeometry(0.055, 0.055, rodW + 0.6, 24), rodMat);
        rod.rotation.z = Math.PI / 2;
        rod.position.set(0, top + 0.06, 0.46);
        rod.castShadow = true;
        g.add(rod);
        for (const s of [-1, 1]) {
          const fin = new T.Mesh(new T.SphereGeometry(0.14, 24, 18), brass);
          fin.position.set(s * (rodW / 2 + 0.36), top + 0.06, 0.46);
          fin.castShadow = true;
          g.add(fin);
          box(0.07, 0.32, 0.46, s * (rodW / 2 + 0.08), top + 0.06, 0.23, rodMat);
        }
      }
      // Without a panel count (no cloth, say) the picture still shows a pair
      const panels = Math.min(v.panelsEach > 0 ? v.panelsEach : 2, 400);
      const left = Math.ceil(panels / 2);
      const right = panels - left;
      const gathered = Math.max((rodW / 2) * (1 - 0.72 * k), 0.5);
      if (left) g.add(sidePanel(v, -rodW / 2, false, gathered, top, drop, left * 2.5, k));
      if (right) g.add(sidePanel(v, rodW / 2, true, gathered, top, drop, right * 2.5, k));
      if (v.look === "eyelet") {
        for (const [x0, n] of [[-rodW / 2, left], [rodW / 2 - gathered, right]]) {
          if (!n) continue;
          const rings = Math.min(Math.max(Math.round(n * 2.5), 2), 120);
          for (let i = 0; i <= rings; i++) {
            const ring = new T.Mesh(new T.TorusGeometry(0.1, 0.022, 12, 28), brass);
            ring.position.set(x0 + (gathered * i) / rings, top + 0.06, 0.46);
            g.add(ring);
          }
        }
      }
    } else if (v.look === "roman") {
      const drop = (H + 0.25) * (1 - 0.78 * k);
      const Wc = W + 0.25;
      box(Wc + 0.12, 0.17, 0.24, 0, H / 2 + 0.3, 0.32, rodMat);
      const n = Math.min(Math.max(3, Math.round(drop / 0.75)), 60);
      const geo = new T.PlaneGeometry(1, 1, 10, n * 12);
      const p = geo.attributes.position;
      const col = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        const u = p.getX(i) + 0.5;
        const vv = p.getY(i) + 0.5;
        const fold = Math.pow(Math.abs(Math.sin((1 - vv) * n * Math.PI)), 0.45);
        p.setXYZ(i, -Wc / 2 + u * Wc, H / 2 + 0.22 - (1 - vv) * drop, 0.34 + (0.07 + 0.06 * k) * fold + 0.02 * Math.sin(u * Math.PI));
        const ao = 0.62 + 0.38 * fold;
        col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = ao;
      }
      geo.setAttribute("color", new T.BufferAttribute(col, 3));
      geo.computeVertexNormals();
      const m = new T.Mesh(geo, clothMat(v, Wc * 2.4, drop * 2.4));
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
      // The calculation's panels show as soft seams across the blind
      const seams = Math.min(v.panelsEach, 200);
      if (seams > 1) {
        const seamMat = mat(tint(v.color, -0.14));
        for (let i = 1; i < seams; i++) box(0.015, drop, 0.012, -Wc / 2 + (Wc * i) / seams, H / 2 + 0.22 - drop / 2, 0.45, seamMat);
      }
      bottom = H / 2 + 0.22 - drop;
    } else if (v.look === "vertical") {
      const vane = 3.5 / 12;
      const n = Math.min(Math.max(3, Math.ceil(W / vane)), 2000);
      box(W + 0.22, 0.15, 0.2, 0, H / 2 + 0.13, 0.32, mat("#77716b", { roughness: 0.4, metalness: 0.3 }));
      const inst = new T.InstancedMesh(new T.BoxGeometry(vane * 0.96, H + 0.15, 0.025), mat(v.color, { roughness: 0.8 }), n);
      const o = new T.Object3D();
      for (let i = 0; i < n; i++) {
        o.position.set(-W / 2 + vane * (i + 0.5), 0, 0.32);
        o.rotation.set(0, 0.14 + k * 1.25, 0);
        o.updateMatrix();
        inst.setMatrixAt(i, o.matrix);
      }
      inst.castShadow = true;
      inst.receiveShadow = true;
      g.add(inst);
    } else if (v.look === "pvc" || v.look === "roller") {
      const pvc = v.look === "pvc";
      const drop = (H + 0.2) * (1 - 0.85 * k);
      const roll = new T.Mesh(new T.CylinderGeometry(0.11, 0.11, W + 0.3, 24), mat("#6d6762", { roughness: 0.45 }));
      roll.rotation.z = Math.PI / 2;
      roll.position.set(0, H / 2 + 0.22, 0.34);
      roll.castShadow = true;
      g.add(roll);
      const sheet = new T.Mesh(
        new T.PlaneGeometry(W + 0.2, drop),
        new T.MeshStandardMaterial({ color: lin(v.color), transparent: pvc, opacity: pvc ? 0.5 : 1, roughness: pvc ? 0.15 : 0.85, metalness: pvc ? 0.1 : 0, side: T.DoubleSide }),
      );
      sheet.position.set(0, H / 2 + 0.16 - drop / 2, 0.32);
      sheet.castShadow = !pvc;
      g.add(sheet);
      box(W + 0.2, 0.06, 0.06, 0, H / 2 + 0.16 - drop, 0.32, mat("#6d6762"));
    } else {
      const look = v.look;
      const slat = look === "wood" ? 0.15 : look === "zebra" ? 0.24 : 0.075;
      const gap = look === "wood" ? 0.17 : look === "zebra" ? 0.24 : 0.085;
      const drop = (H + 0.05) * (1 - 0.86 * k);
      const n = Math.min(Math.max(1, Math.floor(drop / gap)), 4000);
      box(W + 0.16, 0.17, 0.22, 0, H / 2 + 0.06, 0.3, mat(look === "wood" ? "#5d3e25" : "#6d6762", { roughness: 0.45 }));
      const geo = new T.BoxGeometry(W + 0.05, slat, look === "zebra" ? 0.02 : 0.14);
      const solid = new T.InstancedMesh(geo, mat(v.color, { roughness: look === "venetian" ? 0.38 : 0.7, metalness: look === "venetian" ? 0.3 : 0 }), n);
      const sheer = look === "zebra" ? new T.InstancedMesh(geo.clone(), new T.MeshStandardMaterial({ color: lin("#f6f3ee"), transparent: true, opacity: 0.42, roughness: 0.9 }), n) : null;
      const o = new T.Object3D();
      for (let i = 0; i < n; i++) {
        o.position.set(0, H / 2 - gap * (i + 0.5), 0.28);
        o.rotation.set(look === "zebra" ? 0 : -0.45 + k * 0.3, 0, 0);
        o.updateMatrix();
        solid.setMatrixAt(i, o.matrix);
        if (sheer) {
          o.position.y -= gap / 2;
          o.updateMatrix();
          sheer.setMatrixAt(i, o.matrix);
        }
      }
      solid.castShadow = true;
      solid.receiveShadow = true;
      g.add(solid);
      if (sheer) g.add(sheer);
      box(W + 0.1, 0.05, 0.05, 0, H / 2 - gap * n - 0.02, 0.28, mat("#8f8a84"));
    }

    // Light and shadows follow the size of the room
    const span = Math.max(W, H) + 7;
    sun.position.set(-span * 0.6, span * 0.9, span);
    fill.position.set(span * 0.7, span * 0.25, span * 0.8);
    Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 1, far: span * 5 });
    sun.shadow.camera.updateProjectionMatrix();
    // Frame the window in the space the tapes leave free, with room to breathe around it
    const topY = top + 0.9;
    const lowY = Math.min(bottom, -H / 2) - 1.6;
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    const freeH = Math.max((ch - edge.top - edge.bottom) / ch, 0.2);
    const freeW = Math.max((cw - edge.left - edge.right) / cw, 0.2);
    const aspect = cw / ch;
    cam.distT = Math.max(((topY - lowY) * 1.3) / (2 * tan * freeH), ((W + 2.8) * 1.34 + 2) / (2 * tan * aspect * freeW), 7);
    cam.cyT = (topY + lowY) / 2;
    need = true;
  }

  function fit() {
    cw = canvas.clientWidth;
    ch = canvas.clientHeight;
    if (!cw || !ch) return;
    renderer.setSize(cw, ch, false);
    camera.aspect = cw / ch;
    // Shift the picture so its centre sits in the free space, not under the tapes
    camera.setViewOffset(cw, ch, (edge.right - edge.left) / 2, (edge.bottom - edge.top) / 2, cw, ch);
    camera.updateProjectionMatrix();
    rebuildNeeded = true;
  }
  const observer = new ResizeObserver(fit);
  observer.observe(canvas);

  function frame() {
    if (rebuildNeeded) {
      rebuildNeeded = false;
      build();
    }
    if (openK !== openTarget) {
      openK = reduce ? openTarget : openK + Math.sign(openTarget - openK) * Math.min(Math.abs(openTarget - openK), 0.05);
      build();
    }
    const ease = reduce ? 1 : 0.14;
    const settle = (a: number, b: number) => (Math.abs(b - a) < 0.0005 ? b : a + (b - a) * ease);
    const before = cam.dist + cam.cy;
    cam.dist = settle(cam.dist, cam.distT);
    cam.cy = settle(cam.cy, cam.cyT);
    // The wall eases to its new shade, and the frame around the drawing follows it
    if (!wallNow.equals(wallTarget)) {
      wallNow.lerp(wallTarget, reduce ? 1 : 0.1);
      if (Math.abs(wallNow.r - wallTarget.r) + Math.abs(wallNow.g - wallTarget.g) + Math.abs(wallNow.b - wallTarget.b) < 0.002) wallNow.copy(wallTarget);
      wallMat.color.copy(wallNow);
      stage.style.background = `#${wallNow.clone().convertLinearToSRGB().getHexString()}`;
      need = true;
    }
    if (view && (need || before !== cam.dist + cam.cy)) {
      camera.position.set(Math.sin(YAW) * cam.dist, cam.cy + cam.dist * 0.1, Math.cos(YAW) * cam.dist);
      camera.lookAt(0, cam.cy, 0);
      renderer.render(scene, camera);
      need = false;
    }
    raf = requestAnimationFrame(frame);
  }
  fit();
  raf = requestAnimationFrame(frame);

  return {
    show(next) {
      view = next;
      rebuildNeeded = true;
    },
    setInsets(next) {
      Object.assign(edge, next);
      fit();
    },
    setOpen(open) {
      openTarget = open ? 1 : 0;
    },
    dispose() {
      cancelAnimationFrame(raf);
      observer.disconnect();
      clear();
      for (const m of shared) m.dispose();
      for (const t of sharedTextures) t.dispose();
      renderer.dispose();
    },
  };
}
