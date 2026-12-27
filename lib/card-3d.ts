/**
 * Carte Omero en relief (three.js) : modèle fait dans Blender (cadre rainuré, cristaux, Omero gonflé et découpé
 * en couches noires, ailes ou queues derrière lui, halo), film arc-en-ciel dont les teintes changent avec l'angle, vraies ombres entre les couches.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { PackDef, Rarity } from "@/lib/packs";

const DIR = "/packs/3d";
const METAL: Record<Rarity, [number, number, number]> = { common: [0.72, 0.76, 0.84], rare: [0.12, 0.4, 1], epic: [0.6, 0.2, 1], legendary: [1, 0.62, 0.08] };
const FOIL: Record<Rarity, number> = { common: 0.3, rare: 0.65, epic: 0.9, legendary: 1.15 };

const glb = new Map<string, Promise<THREE.Group>>();
const model = (n: string) => {
  let p = glb.get(n);
  if (!p) { p = new GLTFLoader().loadAsync(`${DIR}/${n}.glb`).then((g) => g.scene); p.catch(() => glb.delete(n)); glb.set(n, p); }
  return p;
};
/** Commence à charger la carte pendant que le sachet s'ouvre */
export const preloadCard = (color: PackDef["color"], r: Rarity) => { void model("card").catch(() => {}); void model(`m-${color}-${r}`).catch(() => {}); };

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);

export async function createCard(canvas: HTMLCanvasElement, o: { color: PackDef["color"]; rarity: Rarity; reduced?: boolean; onReady?: () => void }) {
  const id = `m-${o.color}-${o.rarity}`;
  const tl = new THREE.TextureLoader();
  const [base, om, art, word, title, plate, hero, rear, halo, backT] = await Promise.all([
    model("card"), model(id),
    ...[`${o.color}-card`, "word", `title-${o.color}-${o.rarity}`, `plate-${o.color}-${o.rarity}`, id, `${id}-dos`, o.rarity === "common" ? id : `${id}-aura`, "card-back"].map((n) => tl.loadAsync(`${DIR}/${n}.webp`)),
  ] as [Promise<THREE.Group>, Promise<THREE.Group>, ...Promise<THREE.Texture>[]]) as [THREE.Group, THREE.Group, ...THREE.Texture[]];
  const r = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
  r.toneMapping = THREE.NoToneMapping;
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  const trash: { dispose: () => void }[] = [];
  [art, word, title, plate, hero, rear, halo, backT].forEach((t) => { t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy()); t.needsUpdate = true; trash.push(t); });
  // Le dos est vu à l'endroit
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(22, 1, 0.1, 30);
  { // Studio
    const s = new THREE.Scene(); s.background = new THREE.Color(0x161722);
    const box = (x: number, y: number, z: number, w: number, h: number, p: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(p, p, p), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
    box(-4, 3, 4, 1.6, 5, 9); box(5, 1, 3, 1, 6, 6); box(0, 6, 2, 6, 1, 9); box(0, -5, 3, 5, 0.7, 3); box(0, 2, -6, 6, 3, 4);
    const g = new THREE.PMREMGenerator(r); const t = g.fromScene(s, 0.03).texture; g.dispose(); scene.environment = t; trash.push(t);
  }
  const key = new THREE.DirectionalLight(0xffffff, 2.6); key.position.set(-1.7, 2.3, 3.2); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 5; key.shadow.bias = -0.0012; key.shadow.normalBias = 0.006;
  Object.assign(key.shadow.camera, { left: -1, right: 1, top: 1, bottom: -1, near: 1, far: 7 });
  scene.add(key);
  const tilt = { value: new THREE.Vector2() };
  const mat = (p: THREE.MeshPhysicalMaterialParameters, foil: number, glow: number) => {
    const m = new THREE.MeshPhysicalMaterial({ clearcoat: 0.9, clearcoatRoughness: 0.08, ...p });
    m.onBeforeCompile = (s) => {
      s.uniforms.uTilt = tilt;
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vObj;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvObj = position;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vObj;\nuniform vec2 uTilt;")
        .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * ${glow.toFixed(3)};
        #if ${foil > 0 ? 1 : 0}
        float hh = vObj.x * 1.15 + vObj.y * 0.9 + sin(vObj.x * 7.0 + vObj.y * 3.0) * 0.07 + normal.x * 0.55 + normal.y * 0.4 + uTilt.x * 1.5 + uTilt.y * 1.1;
        vec3 rb = clamp(abs(mod(hh * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
        float grain = 0.82 + 0.18 * sin((vObj.x - vObj.y) * 420.0);
        float bd = pow(0.5 + 0.5 * sin(hh * 9.0), 3.0) * grain;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * (0.45 + 1.5 * rb), bd * ${Math.min(0.85, foil).toFixed(3)});
        totalEmissiveRadiance += rb * bd * ${(foil * 0.42).toFixed(3)} * (0.25 + diffuseColor.rgb);
        #endif`);
    };
    // Un programme par réglage : le texte du code change avec foil et glow
    m.customProgramCacheKey = () => `card-${foil.toFixed(3)}-${glow.toFixed(3)}`;
    trash.push(m); return m;
  };
  const f = FOIL[o.rarity];
  const dark = new THREE.MeshStandardMaterial({ color: 0x0a0a0e, roughness: 0.45, metalness: 0.1, side: THREE.DoubleSide }); trash.push(dark);
  const M: Record<string, THREE.Material> = {
    panel: mat({ map: art, metalness: 0.35, roughness: 0.25 }, f * 0.8, 0.22),
    frame: mat({ color: new THREE.Color(...METAL[o.rarity]), metalness: 0.75, roughness: 0.22, side: THREE.DoubleSide }, f * 1.25, 0.14),
    crystal_far: mat({ map: art, metalness: 0.4, roughness: 0.12, side: THREE.DoubleSide }, f, 0.3),
    crystal_near: mat({ map: art, metalness: 0.4, roughness: 0.1, side: THREE.DoubleSide }, f, 0.5),
    word: mat({ map: word, metalness: 0.02, roughness: 0.25 }, 0, 0.22), title: mat({ map: title, metalness: 0.05, roughness: 0.35, clearcoat: 0.4 }, 0, 0.35), plate: mat({ map: plate, metalness: 0.05, roughness: 0.35, clearcoat: 0.4 }, 0, 0.35),
    omero: mat({ map: hero, metalness: 0, roughness: 0.3, clearcoat: 0.6 }, 0, 0.2),
    dos: mat({ map: rear, metalness: 0, roughness: 0.5, clearcoat: 0.2 }, 0, 0.22), aura: new THREE.MeshBasicMaterial({ map: halo, transparent: true, depthWrite: false }),
    back: new THREE.MeshStandardMaterial({ map: backT, roughness: 0.35, metalness: 0.2 }),
  };
  trash.push(M.back, M.aura);
  const card = new THREE.Group(), pivot = new THREE.Group();
  for (const g of [base, om]) g.traverse((n) => {
    if (!(n instanceof THREE.Mesh)) return;
    const m = new THREE.Mesh(n.geometry, M[n.name] ?? dark);
    m.castShadow = n.name !== "panel" && n.name !== "back" && n.name !== "aura"; m.receiveShadow = n.name !== "back" && n.name !== "aura"; card.add(m);
  });
  card.position.z = -0.06; pivot.add(card); scene.add(pivot);

  const size = () => {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); r.setSize(w, h, false); cam.aspect = w / h;
    const vh = Math.max(1.72, 1.4 / cam.aspect);
    cam.position.z = vh / 2 / Math.tan((11 * Math.PI) / 180); cam.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(size); ro.observe(canvas); size();

  // La carte tourne au doigt dans tous les sens, puis revient de face
  const q = new THREE.Quaternion(), t1 = new THREE.Quaternion(), home = new THREE.Quaternion(), e = new THREE.Euler();
  let drag: { x: number; y: number } | null = null, sx = 0, sy = 0, idle = 0, now = 0;
  const turn = (ax: THREE.Vector3, a: number) => q.premultiply(t1.setFromAxisAngle(ax, a));
  const down = (ev: PointerEvent) => { drag = { x: ev.clientX, y: ev.clientY }; sx = sy = 0; canvas.setPointerCapture?.(ev.pointerId); };
  const move = (ev: PointerEvent) => { if (!drag) return; sy = (ev.clientX - drag.x) * 0.011; sx = (ev.clientY - drag.y) * 0.011; drag = { x: ev.clientX, y: ev.clientY }; turn(Y, sy); turn(X, sx); idle = now + 1.3; };
  const up = () => { drag = null; };
  canvas.addEventListener("pointerdown", down); canvas.addEventListener("pointermove", move); canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up);
  let raf = 0, last = performance.now(), first = true;
  const z = new THREE.Vector3();
  const tick = (t: number) => {
    raf = requestAnimationFrame(tick);
    if (document.hidden) { last = t; return; }
    const dt = Math.min(0.05, (t - last) / 1000); last = t; now += dt;
    home.setFromEuler(e.set(-0.1 + Math.cos(now * 0.9) * 0.13, Math.sin(now * 0.8) * 0.42, 0));
    if (o.reduced) home.identity();
    if (!drag) { if (now < idle) { turn(Y, sy); turn(X, sx); const k = Math.exp(-dt * 2.4); sx *= k; sy *= k; } else q.slerp(home, 1 - Math.exp(-dt * 4.5)); }
    pivot.quaternion.copy(q);
    if (!o.reduced && now < 1.5) { const p = 1 - Math.pow(1 - now / 1.5, 3); pivot.quaternion.premultiply(t1.setFromAxisAngle(Y, Math.PI * 3 * (1 - p))); pivot.scale.setScalar(0.86 + 0.14 * p); }
    z.set(0, 0, 1).applyQuaternion(pivot.quaternion); tilt.value.set(z.x, z.y);
    r.render(scene, cam);
    if (first) { first = false; o.onReady?.(); }
  };
  raf = requestAnimationFrame(tick);
  return () => {
    cancelAnimationFrame(raf); ro.disconnect();
    canvas.removeEventListener("pointerdown", down); canvas.removeEventListener("pointermove", move); canvas.removeEventListener("pointerup", up); canvas.removeEventListener("pointercancel", up);
    trash.forEach((d) => d.dispose()); r.dispose(); r.forceContextLoss();
  };
}
