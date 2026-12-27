/**
 * Le sachet Omero en vraie 3D (three.js) : forme gonflée avec ses plis, reflets de studio qui glissent quand il tourne,
 * tours complets à 360° (gauche/droite et haut/bas), rotation au doigt, carrousel et déchirure du sachet.
 * Chargé seulement sur la page des packs.
 */
import * as THREE from "three";

const NX = 112, NY = 200, ROW = NX + 1;
/** Ligne de déchirure, juste sous la soudure du haut */
const TEAR = 180;
const DIR = "/packs/3d";
const HALF_W = 0.485;

let geoP: Promise<Int16Array> | null = null;
const loadGeo = () => (geoP ??= fetch(`${DIR}/pouch.bin`).then((r) => { if (!r.ok) throw new Error("pouch"); return r.arrayBuffer(); }).then((b) => new Int16Array(b)).catch((e) => { geoP = null; throw e; }));

type Face = { body: THREE.BufferGeometry; strip: THREE.BufferGeometry };
function build(raw: Int16Array, side: 0 | 1): Face {
  const n = ROW * (NY + 1), pos = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
    const k = j * ROW + i, q = (side * n + k) * 3;
    pos[k * 3] = raw[q] / 32000; pos[k * 3 + 1] = raw[q + 1] / 32000; pos[k * 3 + 2] = raw[q + 2] / 32000;
    // Ligne de déchirure un peu irrégulière
    if (j === TEAR) pos[k * 3 + 1] += (Math.sin(i * 1.7) + Math.sin(i * 0.61 + 2)) * 0.0022;
    uv[k * 2] = side === 0 ? i / NX : 1 - i / NX; uv[k * 2 + 1] = j / NY;
  }
  const idx = (a: number, b: number) => {
    const o: number[] = [];
    for (let j = a; j < b; j++) for (let i = 0; i < NX; i++) {
      const p = j * ROW + i, r = p + 1, s = p + ROW, t = s + 1;
      if (side === 0) o.push(p, r, t, p, t, s); else o.push(p, t, r, p, s, t);
    }
    return o;
  };
  const full = new THREE.BufferGeometry();
  full.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  full.setIndex(idx(0, NY));
  full.computeVertexNormals();
  const make = (a: number, b: number) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos.slice(), 3));
    g.setAttribute("normal", (full.getAttribute("normal") as THREE.BufferAttribute).clone());
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx(a, b));
    return g;
  };
  const f = { body: make(0, TEAR), strip: make(TEAR, NY) };
  full.dispose();
  return f;
}

/** Studio : fond sombre et bandes lumineuses, pour des reflets nets sur le film brillant */
function studio(r: THREE.WebGLRenderer) {
  const s = new THREE.Scene();
  s.background = new THREE.Color(0x0b0b10);
  const box = (x: number, y: number, z: number, w: number, h: number, p: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(p, p, p), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  box(-5, 2.5, 3.5, 1.3, 7, 9); box(5, 1.5, 3.2, 0.8, 7, 7); box(0, 6, 2.5, 6, 1.2, 10); box(0, -6, 2, 6, 0.8, 4);
  box(-3, 3, -5, 1.4, 6, 8); box(4, 0, -5, 1, 7, 6); box(0, 1, 8, 1.6, 1.6, 1.4);
  const g = new THREE.PMREMGenerator(r), t = g.fromScene(s, 0.02).texture;
  g.dispose();
  s.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
  return t;
}

const ease = (t: number) => 1 - Math.pow(1 - t, 3);
const inOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), ONE = new THREE.Quaternion();
const qt = new THREE.Quaternion();
/** Tours complets, dans les quatre sens l'un après l'autre */
const TURNS: [THREE.Vector3, number][] = [[Y, 1], [X, 1], [Y, -1], [X, -1]];

type Pack = {
  root: THREE.Group; body: THREE.Mesh[]; strip: THREE.Mesh[]; mats: THREE.MeshPhysicalMaterial[]; shine: { value: number };
  q: THREE.Quaternion; turn: number; turnT: number; next: number;
};

export type PackMode = "rail" | "solo" | "open";
export type PackEngine = {
  /** Va au pack demandé (carrousel) */
  go: (i: number) => void;
  /** Le tirage est connu : on peut déchirer le sachet */
  arm: (color: string) => void;
  tear: () => void;
  destroy: () => void;
};
type Opts = {
  mode: PackMode; colors: string[]; index?: number; reduced?: boolean;
  onIndex?: (i: number) => void; onTap?: (i: number) => void; onReady?: () => void; onTorn?: () => void; onCard?: () => void;
};

export async function createPacks(canvas: HTMLCanvasElement, o: Opts): Promise<PackEngine> {
  const raw = await loadGeo();
  const r = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
  r.toneMapping = THREE.NoToneMapping;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(26, 1, 0.1, 40);
  const env = studio(r);
  scene.environment = env;
  const key = new THREE.DirectionalLight(0xffffff, 1.1); scene.add(key);
  const front = build(raw, 0), back = build(raw, 1);
  const inside = new THREE.MeshStandardMaterial({ color: 0xb9bdc8, metalness: 0.75, roughness: 0.35, side: THREE.BackSide });
  const loader = new THREE.TextureLoader(), trash: { dispose: () => void }[] = [env, inside, front.body, front.strip, back.body, back.strip];
  const tex = (u: string, cb?: () => void) => { const t = loader.load(u, cb); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy()); trash.push(t); return t; };
  let dead = false, waiting = 1;
  const loaded = () => { if (--waiting === 0 && !dead) o.onReady?.(); };

  const make = (color: string, first: boolean): Pack => {
    const shine = { value: -1 };
    const mat = (side: string, cb?: () => void) => {
      const m = new THREE.MeshPhysicalMaterial({ map: tex(`${DIR}/${color}-${side}.webp`, cb), metalness: 0.22, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 0.8 });
      // L'illustration garde son éclat ; une bande de lumière traverse le film
      m.onBeforeCompile = (s) => {
        s.uniforms.uShine = shine;
        s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uShine;")
          .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
          totalEmissiveRadiance += diffuseColor.rgb * 0.54;
          float d = vMapUv.x * 0.55 + vMapUv.y - uShine;
          float band = exp(-d * d * 190.0) * 0.55 + exp(-pow(d - 0.11, 2.0) * 1400.0) * 0.4;
          totalEmissiveRadiance += (diffuseColor.rgb * 0.9 + 0.35) * band;`);
      };
      trash.push(m);
      return m;
    };
    const mats = [mat("front", first ? loaded : undefined), mat("back")];
    const root = new THREE.Group();
    const body: THREE.Mesh[] = [], strip: THREE.Mesh[] = [];
    [front, back].forEach((f, k) => {
      const b = new THREE.Mesh(f.body, mats[k]), s = new THREE.Mesh(f.strip, mats[k]);
      root.add(b, s); body.push(b); strip.push(s);
      if (o.mode === "open") { const bi = new THREE.Mesh(f.body, inside), si = new THREE.Mesh(f.strip, inside); root.add(bi, si); body.push(bi); strip.push(si); }
    });
    scene.add(root);
    return { root, body, strip, mats, shine, q: new THREE.Quaternion(), turn: -1, turnT: 0, next: 0 };
  };
  const packs = o.colors.map((c, i) => make(c, i === (o.index ?? 0)));

  // --- Taille ---
  let w = 1, h = 1, viewW = 1, viewH = 1;
  const size = () => {
    w = canvas.clientWidth || 1; h = canvas.clientHeight || 1;
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); r.setSize(w, h, false);
    cam.aspect = w / h;
    // Le sachet (1,75 de haut) occupe une part fixe de la hauteur
    viewH = o.mode === "rail" ? 1.98 : o.mode === "solo" ? 2.1 : 3.6;
    if (viewH * cam.aspect < 1.2) viewH = 1.2 / cam.aspect;
    viewW = viewH * cam.aspect;
    cam.position.set(0, 0, viewH / 2 / Math.tan((13 * Math.PI) / 180)); cam.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(size); ro.observe(canvas); size();

  // --- Doigt ---
  let pos = o.index ?? 0, target = pos, vel = 0, shown = pos;
  let drag: { x: number; y: number; t: number; moved: number; p0: number } | null = null;
  let spinX = 0, spinY = 0, idleAt = 0, now = 0;
  const gap = () => Math.max(0.98, Math.min(1.25, viewW * 0.62));
  const spin = (p: Pack, ax: THREE.Vector3, a: number) => p.q.premultiply(qt.setFromAxisAngle(ax, a));

  // --- Ouverture ---
  let armed: THREE.Color | null = null, tearP = 0, tearAuto = false, torn = -1, cardDone = false, waitT = 0;
  const cardG = new THREE.Group();
  let halo: THREE.Sprite | null = null, sparks: THREE.Points | null = null;
  let sparkV: Float32Array | null = null;
  const base = o.mode === "open" ? [front, back].map((f) => (f.strip.getAttribute("position").array as Float32Array).slice()) : [];
  const baseBody = o.mode === "open" ? [front, back].map((f) => (f.body.getAttribute("position").array as Float32Array).slice()) : [];
  if (o.mode === "open") {
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const g = c.getContext("2d")!, gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.25, "rgba(255,255,255,.45)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const glow = new THREE.CanvasTexture(c); trash.push(glow);
    const hm = new THREE.SpriteMaterial({ map: glow, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    halo = new THREE.Sprite(hm); halo.position.set(0, 0.72, -0.12); scene.add(halo); trash.push(hm);
    const N = 160, pg = new THREE.BufferGeometry();
    pg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3).fill(99), 3)); sparkV = new Float32Array(N * 3);
    const pm = new THREE.PointsMaterial({ map: glow, size: 0.075, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    sparks = new THREE.Points(pg, pm); sparks.frustumCulled = false; scene.add(sparks); trash.push(pg, pm);
    // Dos de la carte, à coins ronds
    const sh = new THREE.Shape(), a = 0.36, b = 0.504, q = 0.045;
    sh.moveTo(-a + q, -b); sh.lineTo(a - q, -b); sh.quadraticCurveTo(a, -b, a, -b + q); sh.lineTo(a, b - q); sh.quadraticCurveTo(a, b, a - q, b); sh.lineTo(-a + q, b); sh.quadraticCurveTo(-a, b, -a, b - q); sh.lineTo(-a, -b + q); sh.quadraticCurveTo(-a, -b, -a + q, -b);
    const cg = new THREE.ShapeGeometry(sh, 8), uv = cg.getAttribute("uv") as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) + a) / (2 * a), (uv.getY(i) + b) / (2 * b));
    const cm = new THREE.MeshBasicMaterial({ map: tex(`${DIR}/card-back.webp`), side: THREE.DoubleSide });
    cardG.add(new THREE.Mesh(cg, cm)); cardG.visible = false; scene.add(cardG); trash.push(cg, cm);
  }
  const peel = (p: number) => {
    const frontX = -HALF_W + p * (HALF_W * 2 + 0.02), K = 2.6;
    [front, back].forEach((f, s) => {
      const at = f.strip.getAttribute("position") as THREE.BufferAttribute, src = base[s], a = at.array as Float32Array;
      for (let k = TEAR * ROW * 3; k < src.length; k += 3) {
        const d = frontX - src[k];
        if (d <= 0) { a[k] = src[k]; a[k + 1] = src[k + 1]; a[k + 2] = src[k + 2]; continue; }
        const an = Math.min(d * K, 2.4), rest = d - an / K, lift = (1 - Math.cos(an)) / K + rest * Math.sin(an);
        a[k] = frontX - Math.sin(an) / K - rest * Math.cos(an); a[k + 1] = src[k + 1] + lift * 0.75; a[k + 2] = src[k + 2] + lift * 0.7;
      }
      at.needsUpdate = true; f.strip.computeBoundingSphere();
    });
  };
  const gape = (g: number) => [front, back].forEach((f, s) => {
    const at = f.body.getAttribute("position") as THREE.BufferAttribute, a = at.array as Float32Array, src = baseBody[s];
    for (let j = TEAR - 46; j <= TEAR; j++) for (let i = 0; i <= NX; i++) {
      const k = (j * ROW + i) * 3, e = Math.pow((j - TEAR + 46) / 46, 2) * Math.cos((i / NX - 0.5) * Math.PI);
      a[k + 2] = src[k + 2] + (s ? -1 : 1) * e * 0.1 * g;
    }
    at.needsUpdate = true;
  });

  const down = (e: PointerEvent) => {
    if (o.mode === "open" && torn >= 0) return;
    drag = { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0, p0: pos }; vel = spinX = spinY = 0;
    canvas.setPointerCapture?.(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.moved += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY;
    if (o.mode === "rail") { const d = (-dx / w) * (viewW / gap()); pos += pos + d < 0 || pos + d > packs.length - 1 ? d * 0.3 : d; vel = d; return; }
    if (o.mode === "open") { if (armed && torn < 0 && !tearAuto) tearP = clamp(tearP + Math.abs(dx) / (w * 0.5)); return; }
    const p = packs[0]; p.turn = -1;
    spinY = dx * 0.011; spinX = dy * 0.011; spin(p, Y, spinY); spin(p, X, spinX); idleAt = now + 1.4;
  };
  const up = () => {
    if (!drag) return;
    const d = drag; drag = null;
    const tap = d.moved < 8 && performance.now() - d.t < 400;
    if (o.mode === "rail") {
      if (tap) { const rect = canvas.getBoundingClientRect(), off = ((d.x - rect.left) / w - 0.5) * viewW; const i = clamp(Math.round(pos + off / gap()), 0, packs.length - 1); if (i === Math.round(pos)) o.onTap?.(i); else target = i; }
      else target = clamp(Math.round(pos + vel * 7), Math.max(0, Math.round(d.p0) - 1), Math.min(packs.length - 1, Math.round(d.p0) + 1));
    } else if (o.mode === "open") { if (armed && (tap || tearP > 0.3)) tearAuto = true; }
    else if (tap) { o.onTap?.(0); packs[0].turn = (packs[0].next++) % 4; packs[0].turnT = now; }
  };
  canvas.addEventListener("pointerdown", down); canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up);

  // --- Boucle ---
  let visible = true;
  const io = new IntersectionObserver((e) => { visible = e[0].isIntersecting; }); io.observe(canvas);
  let raf = 0, last = performance.now();
  if (o.mode !== "rail" && !o.reduced) { packs[0].turn = 0; packs[0].turnT = 0; packs[0].next = 1; }
  const settle = (p: Pack, sway: THREE.Quaternion, dt: number) => p.q.slerp(sway, 1 - Math.exp(-dt * 5));
  const sway = new THREE.Quaternion(), eul = new THREE.Euler(), full = new THREE.Quaternion();
  const drive = (p: Pack, dt: number, active: boolean) => {
    eul.set(Math.cos(now * 0.9) * 0.09, Math.sin(now * 1.05) * 0.26, Math.sin(now * 0.7) * 0.018); sway.setFromEuler(eul);
    if (o.reduced) { p.root.quaternion.copy(ONE); return; }
    if (!drag || o.mode !== "solo") {
      if (o.mode === "solo" && now < idleAt) { spin(p, Y, spinY); spin(p, X, spinX); const f = Math.exp(-dt * 2.2); spinX *= f; spinY *= f; }
      else settle(p, sway, dt);
    }
    p.root.quaternion.copy(p.q);
    if (p.turn >= 0) {
      const t = clamp((now - p.turnT) / 1.9), [ax, dir] = TURNS[p.turn];
      p.root.quaternion.premultiply(full.setFromAxisAngle(ax, dir * inOut(t) * Math.PI * 2));
      if (t >= 1) { p.turn = -1; idleAt = Math.max(idleAt, now); p.turnT = now; }
    } else if (active && !drag && now > idleAt && now - p.turnT > 3.4) { p.turn = p.next++ % 4; p.turnT = now; }
    p.shine.value = -0.4 + ((now * 0.55) % 3.2) * 1.3;
  };
  const tick = (t: number) => {
    raf = requestAnimationFrame(tick);
    if (!visible || document.hidden) { last = t; return; }
    const dt = Math.min(0.05, (t - last) / 1000); last = t; now += dt;
    key.position.set(Math.sin(now * 0.8) * 3, 2.5, 4);
    if (o.mode === "rail") {
      if (!drag) { pos += (target - pos) * (1 - Math.exp(-dt * 9)); }
      const i = clamp(Math.round(pos), 0, packs.length - 1);
      if (i !== shown) { packs[shown].turn = -1; shown = i; packs[i].turnT = now - 1.8; o.onIndex?.(i); }
      packs.forEach((p, k) => {
        const d = k - pos, a = Math.min(Math.abs(d), 1.4);
        p.root.visible = Math.abs(d) < viewW / gap() / 2 + 0.75;
        if (!p.root.visible) return;
        drive(p, dt, k === i && Math.abs(d) < 0.03);
        p.root.position.set(d * gap(), -a * 0.02, -a * 0.75);
        qt.setFromEuler(eul.set(0, clamp(d, -1.2, 1.2) * -0.42, clamp(d, -1.2, 1.2) * -0.07)); p.root.quaternion.premultiply(qt);
        const l = 1 - Math.min(a, 1) * 0.45; p.mats.forEach((m) => { m.color.setScalar(l); });
      });
    } else if (o.mode === "solo") {
      drive(packs[0], dt, true);
      const s = o.reduced ? 1 : 0.8 + 0.2 * ease(clamp(now / 0.9)); packs[0].root.scale.setScalar(s);
    } else openTick(packs[0], dt);
    r.render(scene, cam);
  };
  const openTick = (p: Pack, dt: number) => {
    const hm = halo!.material;
    if (torn < 0) {
      if (tearAuto) tearP = clamp(tearP + dt * 1.7);
      if (tearP === 0) { drive(p, dt, false); if (armed && p.turn < 0) { waitT += dt; const k = 0.012; p.root.rotation.z += Math.sin(now * 46) * k; if (waitT > 6) tearAuto = true; } }
      else {
        p.turn = -1; settle(p, ONE, dt * 2); p.root.quaternion.copy(p.q); p.root.rotation.z += Math.sin(now * 60) * 0.006 * (1 - tearP);
        peel(tearP); hm.opacity = tearP * 0.55; halo!.scale.setScalar(0.5 + tearP * 1.3); if (armed) hm.color.copy(armed);
      }
      p.shine.value = -0.4 + ((now * 0.8) % 2.4) * 1.3;
      if (tearP >= 1) { torn = now; burst(); o.onTorn?.(); }
      return;
    }
    const t = now - torn;
    // La bande s'envole, le sachet s'ouvre et descend, la carte monte dans la lumière
    p.strip.forEach((m) => { m.position.set(t * 0.9, 0.2 * t - 1.6 * t * t + t * 1.3, t * 1.4); m.rotation.z = -t * 3.2; m.visible = t < 1.3; });
    const g = ease(clamp(t / 0.5)); gape(g);
    const rise = inOut(clamp((t - 0.15) / 1.05)), leave = inOut(clamp((t - 0.85) / 0.7));
    p.root.quaternion.identity(); p.root.position.y = -0.25 * g - leave * 3.2;
    cardG.visible = true; cardG.position.set(0, -0.32 - 0.25 * g * (1 - rise) + rise * 0.98 - leave * 0.46, leave * 0.35);
    const s = 1 + leave * 0.58; cardG.scale.setScalar(s); cardG.rotation.z = Math.sin(t * 2.2) * 0.03 * (1 - leave);
    hm.opacity = 0.6 * (1 - clamp((t - 1.1) / 0.9)) + 0.15; halo!.scale.setScalar(1.8 + g * 1.6 + leave * 1.2); halo!.position.y = 0.6 - leave * 0.6;
    const at = sparks!.geometry.getAttribute("position") as THREE.BufferAttribute, a = at.array as Float32Array;
    for (let i = 0; i < a.length; i += 3) { a[i] += sparkV![i] * dt; a[i + 1] += sparkV![i + 1] * dt; a[i + 2] += sparkV![i + 2] * dt; sparkV![i + 1] -= 1.5 * dt; }
    at.needsUpdate = true; (sparks!.material as THREE.PointsMaterial).opacity = 1 - clamp((t - 1) / 1);
    if (!cardDone && t > 1.75) { cardDone = true; o.onCard?.(); }
    if (cardDone && t > 1.95) cardG.visible = false;
  };
  const burst = () => {
    const a = sparks!.geometry.getAttribute("position").array as Float32Array;
    for (let i = 0; i < a.length; i += 3) {
      a[i] = (Math.random() - 0.5) * 0.8; a[i + 1] = 0.66; a[i + 2] = (Math.random() - 0.5) * 0.1;
      sparkV![i] = (Math.random() - 0.5) * 2.4; sparkV![i + 1] = 0.6 + Math.random() * 2.4; sparkV![i + 2] = (Math.random() - 0.3) * 1.6;
    }
    if (armed) (sparks!.material as THREE.PointsMaterial).color.copy(armed).lerp(new THREE.Color(1, 1, 1), 0.35);
  };
  raf = requestAnimationFrame(tick);

  return {
    go: (i) => { target = clamp(i, 0, packs.length - 1); },
    arm: (c) => { armed = new THREE.Color(c); },
    tear: () => { if (armed) tearAuto = true; },
    destroy: () => {
      dead = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
      canvas.removeEventListener("pointerdown", down); canvas.removeEventListener("pointermove", move); canvas.removeEventListener("pointerup", up); canvas.removeEventListener("pointercancel", up);
      trash.forEach((d) => d.dispose()); r.dispose(); r.forceContextLoss();
    },
  };
}
