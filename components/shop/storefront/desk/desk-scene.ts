import type * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BokehPass } from "three/examples/jsm/postprocessing/BokehPass.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import {
  paintDrawerLabel,
  paintGlow,
  paintLedgerPage,
  paintProductCard,
  paintSlip,
  paintStamp,
  paintStampMark,
  paintWood,
  seeded,
  type DeskCardProduct,
  type DeskFonts,
} from "@/components/shop/storefront/desk/desk-textures";

type Three = typeof import("three");

/** Rendering quality. "high" adds photographic post-processing; "low" drops shadows, AA and dust. */
export type DeskTier = "high" | "medium" | "low";

export type StationKind = "hero" | "best" | "categories" | "steps" | "service";

/** Where a station's window sits on screen when the page is scrolled to it. */
export type StationLayout = {
  kind: StationKind;
  /** Scroll offset at which the window's centre meets the viewport's centre. */
  scroll: number;
  /** Window centre minus canvas centre, in px. */
  offsetX: number;
  /** Window size as a fraction of the canvas. */
  fw: number;
  fh: number;
};

export type DeskSceneInput = {
  THREE: Three;
  container: HTMLElement;
  kinds: StationKind[];
  cards: DeskCardProduct[];
  categories: { name: string; count: number }[];
  fonts: DeskFonts;
  paperImage: HTMLImageElement | null;
  paperTexture: T.Texture | null;
  /** Optional RoomEnvironment class so metals and glass have something to reflect. */
  Environment?: new () => T.Scene;
  sealTexture: T.Texture | null;
  tier: DeskTier;
  /** Called when even the lowest tier cannot keep up; the page should drop the 3D scene. */
  onGiveUp: () => void;
  reduced: boolean;
  onCardChange: (index: number) => void;
};

export type DeskScene = {
  layout: (stations: StationLayout[], width: number, height: number) => void;
  scroll: (value: number) => void;
  pointer: (x: number, y: number) => void;
  heroHover: (on: boolean) => void;
  showCard: (index: number) => void;
  setVisible: (visible: boolean) => void;
  dispose: () => void;
};

const SPACING = 10;
const CYCLE_SECONDS = 7;

/** Camera direction (target → camera), framing radius and target height for each station. */
const STATION: Record<StationKind, { dir: [number, number, number]; radius: number; lift: number }> = {
  hero: { dir: [0.08, 0.5, 0.86], radius: 2.75, lift: 0.75 },
  best: { dir: [-0.05, 0.86, 0.5], radius: 3.05, lift: 0 },
  categories: { dir: [-0.28, 0.3, 0.91], radius: 2.05, lift: 1.15 },
  steps: { dir: [0.12, 0.8, 0.59], radius: 2.75, lift: 0.1 },
  service: { dir: [0.16, 0.66, 0.73], radius: 2.75, lift: 0.2 },
};

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (value: number) => {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
};
const easeOut = (value: number) => 1 - (1 - clamp01(value)) ** 3;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function createDeskScene(input: DeskSceneInput): DeskScene {
  const { Environment, THREE, container, kinds, cards, categories, fonts, paperImage, paperTexture, sealTexture, reduced } = input;
  let tier: DeskTier = input.tier;
  const pixelRatioFor = (level: DeskTier) => Math.min(window.devicePixelRatio || 1, level === "high" ? 1.5 : level === "medium" ? 1.25 : 1);

  const renderer = new THREE.WebGLRenderer({ antialias: tier !== "low", alpha: false, powerPreference: tier === "high" ? "high-performance" : "low-power" });
  renderer.setPixelRatio(pixelRatioFor(tier));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = tier !== "low";
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.setAttribute("aria-hidden", "true");
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const night = new THREE.Color(0x120c08);
  scene.background = night;
  scene.fog = new THREE.Fog(night, 15, 36);

  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 90);
  const tanV = Math.tan(THREE.MathUtils.degToRad(16));
  let focusDistance = 10;

  // ---- Photographic finish (desktop only): contact shadows, depth of field, flame bloom, film grain ----
  let composer: EffectComposer | null = tier === "high" ? new EffectComposer(renderer) : null;
  let bokeh: BokehPass | null = null;
  let film: ShaderPass | null = null;
  // Glass, glows and dust live on layer 1: drawn in the photo, ignored by the depth-based passes.
  const SOFT_LAYER = 1;
  camera.layers.enable(SOFT_LAYER);
  const solidCamera = camera.clone();
  const syncSolidCamera = () => {
    solidCamera.copy(camera);
    solidCamera.layers.set(0);
  };
  if (composer) {
    composer.addPass(new RenderPass(scene, camera));
    const gtao = new GTAOPass(scene, solidCamera, 1, 1);
    gtao.blendIntensity = 0.95;
    gtao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.4, thickness: 1, scale: 1.1 });
    composer.addPass(gtao);
    bokeh = new BokehPass(scene, solidCamera, { focus: 10, aperture: 0.00035, maxblur: 0.006 });
    composer.addPass(bokeh);
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.6, 2.2));
    composer.addPass(new OutputPass());
    film = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, time: { value: 0 } },
      vertexShader: `varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform sampler2D tDiffuse;
        uniform float time;
        varying vec2 vUv;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main() {
          vec2 d = vUv - 0.5;
          float r = dot(d, d);
          vec4 color = texture2D(tDiffuse, vUv);
          color.r = texture2D(tDiffuse, vUv + d * r * 0.012).r;
          color.b = texture2D(tDiffuse, vUv - d * r * 0.012).b;
          color.rgb *= mix(0.62, 1.0, smoothstep(0.55, 0.08, r));
          color.rgb += (hash(vUv * 1000.0 + fract(time) * 37.0) - 0.5) * 0.045;
          gl_FragColor = color;
        }`,
    });
    composer.addPass(film);
  }

  const disposables: { dispose: () => void }[] = [];
  const track = <D extends { dispose: () => void }>(item: D) => {
    disposables.push(item);
    return item;
  };
  if (Environment) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new Environment();
    const environment = pmrem.fromScene(room, 0.04).texture;
    scene.environment = environment;
    scene.environmentIntensity = 0.22;
    disposables.push(environment);
    pmrem.dispose();
  }

  const canvasTexture = (element: HTMLCanvasElement, anisotropy = 4) => {
    const texture = track(new THREE.CanvasTexture(element));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = anisotropy;
    return texture;
  };

  // ---- Materials ----
  const paper = (color: number) =>
    track(new THREE.MeshStandardMaterial({ color, map: paperTexture ?? undefined, bumpMap: paperTexture ?? undefined, bumpScale: 0.6, roughness: 0.92, metalness: 0 }));
  const brass = track(new THREE.MeshStandardMaterial({ color: 0xb48a48, metalness: 0.85, roughness: 0.32 }));
  const darkWoodMap = canvasTexture(paintWood(3));
  const lightWoodMap = canvasTexture(paintWood(9));
  const darkWood = track(new THREE.MeshStandardMaterial({ color: 0x9a6a46, roughness: 0.55, map: darkWoodMap, bumpMap: darkWoodMap, bumpScale: 1.2 }));
  const lightWood = track(new THREE.MeshStandardMaterial({ color: 0xc8925e, roughness: 0.5, map: lightWoodMap, bumpMap: lightWoodMap, bumpScale: 1.2 }));
  const lacquer = track(new THREE.MeshStandardMaterial({ color: 0x15100d, roughness: 0.22, metalness: 0.2 }));
  const cream = track(new THREE.MeshStandardMaterial({ color: 0xefe0c4, roughness: 0.85, map: paperTexture ?? undefined, bumpMap: paperTexture ?? undefined, bumpScale: 0.5 }));
  const flameMaterial = track(new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.4, 1.5) }));
  const glowTexture = canvasTexture(paintGlow("rgba(255, 214, 150, 0.95)", "rgba(255, 150, 60, 0.35)"));

  const shadowed = <M extends T.Mesh>(mesh: M, cast = true, receive = true) => {
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    return mesh;
  };
  /** Boxes get softly rounded edges; nothing on a real desk has a perfect 90° corner. */
  const box = (w: number, h: number, d: number, material: T.Material | T.Material[]) => {
    const radius = Math.min(0.035, Math.min(w, h, d) * 0.3);
    const geometry = radius > 0.004 ? new RoundedBoxGeometry(w, h, d, 3, radius) : new THREE.BoxGeometry(w, h, d);
    return shadowed(new THREE.Mesh(track(geometry), material));
  };
  /** A sheet of paper whose edges and one corner lift off the desk. */
  const curledPlane = (w: number, h: number, lift: number) => {
    const geometry = new THREE.PlaneGeometry(w, h, 36, 26);
    const position = geometry.attributes.position as T.BufferAttribute;
    for (let i = 0; i < position.count; i += 1) {
      const x = position.getX(i) / (w / 2);
      const y = position.getY(i) / (h / 2);
      const edge = x ** 4 * 0.5 + Math.max(0, -y) ** 3 * 0.6;
      const corner = Math.max(0, x + y - 1.2) ** 2 * 1.6;
      position.setZ(i, lift * (edge + corner));
    }
    geometry.computeVertexNormals();
    return track(geometry);
  };
  const cylinder = (top: number, bottom: number, height: number, material: T.Material, segments = 28) =>
    shadowed(new THREE.Mesh(track(new THREE.CylinderGeometry(top, bottom, height, segments)), material));
  const sphere = (radius: number, material: T.Material) =>
    shadowed(new THREE.Mesh(track(new THREE.SphereGeometry(radius, 24, 16)), material));

  // ---- Lights ----
  scene.add(new THREE.HemisphereLight(0xffe2bd, 0x1a1008, 0.32));
  const moon = new THREE.DirectionalLight(0x8fa6c8, 0.28);
  moon.position.set(8, 6, -4);
  scene.add(moon);

  // A warm reading lamp that travels with the camera, so each corner of the desk gets its own pool of light.
  const lamp = new THREE.SpotLight(0xffd9a8, 150, 0, 0.62, 0.85, 1.6);
  lamp.castShadow = tier !== "low";
  lamp.shadow.mapSize.set(tier === "high" ? 2048 : 1024, tier === "high" ? 2048 : 1024);
  lamp.shadow.bias = -0.0004;
  lamp.shadow.normalBias = 0.03;
  lamp.shadow.radius = 5;
  scene.add(lamp, lamp.target);

  // ---- Desk ----
  const deskLength = SPACING * Math.max(1, kinds.length - 1) + 40;
  const woodTexture = canvasTexture(paintWood(7), 8);
  woodTexture.wrapS = THREE.RepeatWrapping;
  woodTexture.wrapT = THREE.RepeatWrapping;
  woodTexture.repeat.set(deskLength / 9, 2.2);
  const desk = new THREE.Mesh(
    track(new THREE.PlaneGeometry(deskLength, 20)),
    track(new THREE.MeshStandardMaterial({ map: woodTexture, bumpMap: woodTexture, bumpScale: 2.2, color: 0xb08870, roughness: 0.58, metalness: 0.02 })),
  );
  desk.rotation.x = -Math.PI / 2;
  desk.position.set(SPACING * (kinds.length - 1) * 0.5, 0, 0);
  desk.receiveShadow = true;
  scene.add(desk);

  // ---- Flames (lamp chimney, candle) ----
  type Flame = { light: T.PointLight; flame: T.Mesh; glow: T.Sprite; base: number; seed: number };
  const flames: Flame[] = [];
  const addFlame = (parent: T.Object3D, x: number, y: number, z: number, strength: number, scale = 1) => {
    const flame = new THREE.Mesh(track(new THREE.SphereGeometry(0.07 * scale, 12, 10)), flameMaterial);
    flame.scale.set(1, 2.3, 1);
    flame.position.set(x, y, z);
    const glow = new THREE.Sprite(
      track(new THREE.SpriteMaterial({ map: glowTexture, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })),
    );
    glow.scale.setScalar(1.5 * scale);
    glow.position.set(x, y + 0.04, z);
    glow.layers.set(SOFT_LAYER);
    flame.layers.set(SOFT_LAYER);
    const light = new THREE.PointLight(0xffa851, strength, 11, 1.7);
    light.position.set(x, y + 0.15, z);
    parent.add(flame, glow, light);
    flames.push({ light, flame, glow, base: strength, seed: flames.length * 13.7 });
  };

  // ---- Envelope (upright in its own group, facing +z) ----
  const buildEnvelope = (width: number, opts: { card?: T.Texture; open?: boolean; stamp?: T.Texture }) => {
    const height = width * (2.1 / 3.2);
    const halfW = width / 2;
    const halfH = height / 2;
    const group = new THREE.Group();

    const back = box(width, height, 0.02, paper(0xd9c2a0));
    back.position.z = -0.012;
    group.add(back);

    let card: T.Mesh | null = null;
    let cardFace: T.MeshStandardMaterial | null = null;
    const cardW = width * 0.906;
    const cardH = cardW / 1.6;
    const cardIn = -0.12 * (height / 2.1);
    const cardOut = 1.5 * (height / 2.1);
    if (opts.card) {
      const edge = track(new THREE.MeshStandardMaterial({ color: 0xeedcbc, roughness: 0.8 }));
      cardFace = track(new THREE.MeshStandardMaterial({ map: opts.card, roughness: 0.72 }));
      card = box(cardW, cardH, 0.008, [edge, edge, edge, edge, cardFace, edge]);
      card.position.set(0, cardIn, 0.012);
      group.add(card);
    }

    const pocketShape = new THREE.Shape();
    pocketShape.moveTo(-halfW, halfH);
    pocketShape.lineTo(0, -0.08 * (height / 2.1));
    pocketShape.lineTo(halfW, halfH);
    pocketShape.lineTo(halfW, -halfH);
    pocketShape.lineTo(-halfW, -halfH);
    pocketShape.closePath();
    const pocket = shadowed(
      new THREE.Mesh(track(new THREE.ExtrudeGeometry(pocketShape, { depth: 0.012, bevelEnabled: false })), paper(0xf1e0c4)),
    );
    pocket.position.z = 0.026;
    group.add(pocket);

    const crease = new THREE.LineSegments(
      track(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(-halfW, -halfH, 0),
          new THREE.Vector3(-width * 0.13, -height * 0.17, 0),
          new THREE.Vector3(halfW, -halfH, 0),
          new THREE.Vector3(width * 0.13, -height * 0.17, 0),
          new THREE.Vector3(-width * 0.13, -height * 0.17, 0),
          new THREE.Vector3(width * 0.13, -height * 0.17, 0),
        ]),
      ),
      track(new THREE.LineBasicMaterial({ color: 0x8a6a45, transparent: true, opacity: 0.35 })),
    );
    crease.position.z = 0.0395;
    group.add(crease);

    if (opts.stamp) {
      const stamp = new THREE.Mesh(
        track(new THREE.PlaneGeometry(width * 0.22, width * 0.26)),
        track(new THREE.MeshStandardMaterial({ map: opts.stamp, transparent: true, alphaTest: 0.1, roughness: 0.8 })),
      );
      stamp.position.set(halfW - width * 0.17, -halfH + width * 0.17, 0.041);
      stamp.rotation.z = 0.06;
      stamp.receiveShadow = true;
      group.add(stamp);
    }

    const hinge = new THREE.Group();
    hinge.position.set(0, halfH, 0.044);
    group.add(hinge);
    const flapShape = new THREE.Shape();
    flapShape.moveTo(-halfW, 0);
    flapShape.lineTo(halfW, 0);
    flapShape.lineTo(0, -height * 0.57);
    flapShape.closePath();
    const flapGeometry = track(new THREE.ShapeGeometry(flapShape));
    const flapOuter = shadowed(new THREE.Mesh(flapGeometry, paper(0xf6e7cc)), true, false);
    const flapInnerMaterial = paper(0xc9ad86);
    flapInnerMaterial.side = THREE.BackSide;
    const flapInner = new THREE.Mesh(flapGeometry, flapInnerMaterial);
    hinge.add(flapOuter, flapInner);

    if (sealTexture) {
      const seal = new THREE.Mesh(
        track(new THREE.PlaneGeometry(width * 0.2, width * 0.2)),
        track(new THREE.MeshStandardMaterial({ map: sealTexture, transparent: true, alphaTest: 0.05, roughness: 0.35, metalness: 0.05 })),
      );
      seal.position.set(0, -height * 0.505, 0.012);
      seal.castShadow = true;
      hinge.add(seal);
    }

    const setFlap = (amount: number) => {
      const eased = easeOut(amount);
      hinge.rotation.x = -Math.PI * 1.04 * eased;
      hinge.position.z = 0.044 - 0.08 * eased;
    };
    const setCard = (amount: number) => {
      if (!card) return;
      card.position.y = cardIn + (cardOut - cardIn) * amount;
      card.rotation.z = -0.035 * amount;
    };
    setFlap(opts.open ? 1 : 0);
    return { group, height, setFlap, setCard, cardFace };
  };

  /** Lays an upright group flat on the desk (its top edge pointing away from the viewer). */
  const layFlat = (object: T.Object3D, x: number, z: number, yaw: number, y = 0.012) => {
    const holder = new THREE.Group();
    object.rotation.x = -Math.PI / 2;
    holder.add(object);
    holder.position.set(x, y, z);
    holder.rotation.y = yaw;
    scene.add(holder);
    return holder;
  };

  const buildPen = (length: number) => {
    const pen = new THREE.Group();
    const body = cylinder(0.055, 0.06, length, lacquer, 18);
    body.rotation.z = Math.PI / 2;
    const band = cylinder(0.063, 0.063, 0.08, brass, 18);
    band.rotation.z = Math.PI / 2;
    band.position.x = length * 0.18;
    const nib = shadowed(new THREE.Mesh(track(new THREE.ConeGeometry(0.055, 0.32, 18)), brass));
    nib.rotation.z = Math.PI / 2;
    nib.position.x = length / 2 + 0.16;
    pen.add(body, band, nib);
    return pen;
  };

  // ---- Stations ----
  type Vignette = { update: (local: number, time: number, dt: number) => void };
  const vignettes: (Vignette | null)[] = [];
  const random = seeded(99);

  // Hero card state
  const cardTextures = cards.map((card, index) => canvasTexture(paintProductCard(card, paperImage, fonts, index === 0), 8));
  let heroEnvelope: ReturnType<typeof buildEnvelope> | null = null;
  let heroYaw: T.Group | null = null;
  let cardIndex = 0;
  let requestedCard: number | null = null;
  let flap = reduced ? 1 : 0;
  let out = reduced ? 1 : 0;
  let outTarget = out;
  let swapping = false;
  let pendingCard = 0;
  let nextSwapAt = 3 + CYCLE_SECONDS;
  let hovering = false;

  const showCardNow = (index: number) => {
    if (!heroEnvelope?.cardFace) return;
    cardIndex = index;
    heroEnvelope.cardFace.map = cardTextures[index] ?? null;
    heroEnvelope.cardFace.needsUpdate = true;
    input.onCardChange(index);
  };

  kinds.forEach((kind, index) => {
    const ax = index * SPACING;

    if (kind === "hero") {
      // Letter propped against a pile of books, oil lamp, inkwell and pen.
      const books = new THREE.Group();
      const bookA = box(2.9, 0.34, 2.1, track(new THREE.MeshStandardMaterial({ color: 0x23382b, roughness: 0.55 })));
      bookA.position.y = 0.17;
      const pagesA = box(2.78, 0.26, 2.0, cream);
      pagesA.position.set(0.07, 0.17, 0);
      const bookB = box(2.5, 0.3, 1.8, track(new THREE.MeshStandardMaterial({ color: 0x5a1f17, roughness: 0.5 })));
      bookB.position.set(0.1, 0.49, 0.05);
      bookB.rotation.y = 0.12;
      books.add(bookA, pagesA, bookB);
      books.position.set(ax + 0.35, 0, -1.35);
      books.rotation.y = -0.1;
      scene.add(books);

      heroEnvelope = cards.length ? buildEnvelope(3.2, { card: cardTextures[0], open: reduced }) : buildEnvelope(3.2, { open: false });
      heroEnvelope.setCard(out);
      const tilt = new THREE.Group();
      tilt.add(heroEnvelope.group);
      const lean = 0.72;
      heroEnvelope.group.rotation.x = -Math.PI / 2 + lean;
      heroEnvelope.group.position.y = Math.sin(lean) * (heroEnvelope.height / 2) + 0.01;
      heroYaw = new THREE.Group();
      heroYaw.add(tilt);
      heroYaw.position.set(ax + 0.35, 0, 0.15);
      heroYaw.rotation.y = -0.14;
      scene.add(heroYaw);

      // Oil lamp
      const oil = new THREE.Group();
      const foot = cylinder(0.5, 0.62, 0.16, brass);
      foot.position.y = 0.08;
      const font = sphere(0.5, brass);
      font.scale.set(1, 0.72, 1);
      font.position.y = 0.5;
      const collar = cylinder(0.2, 0.26, 0.16, brass);
      collar.position.y = 0.9;
      const chimney = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.17, 0.26, 1.1, 28, 1, true)),
        track(new THREE.MeshStandardMaterial({ color: 0xfff1d8, transparent: true, opacity: 0.18, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false })),
      );
      chimney.position.y = 1.5;
      chimney.layers.set(SOFT_LAYER);
      oil.add(foot, font, collar, chimney);
      addFlame(oil, 0, 1.18, 0, 9, 1.2);
      oil.position.set(ax - 2.9, 0, -1.25);
      scene.add(oil);

      // Inkwell and pen
      const ink = new THREE.Group();
      const well = cylinder(0.34, 0.4, 0.44, track(new THREE.MeshStandardMaterial({ color: 0x0e1a24, roughness: 0.12, metalness: 0.15 })));
      well.position.y = 0.22;
      const cap = cylinder(0.17, 0.2, 0.12, brass);
      cap.position.y = 0.5;
      ink.add(well, cap);
      ink.position.set(ax + 2.75, 0, 0.35);
      scene.add(ink);
      const pen = buildPen(2.0);
      pen.position.set(ax + 2.35, 0.06, 1.45);
      pen.rotation.y = 0.5;
      scene.add(pen);

      // A second, sealed letter on the desk
      const loose = buildEnvelope(2.1, {});
      layFlat(loose.group, ax - 2.0, 1.45, 0.28);

      vignettes.push({
        update: (local, time, dt) => {
          if (!heroEnvelope || !heroYaw) return;
          if (!reduced) {
            if (time > 0.7) flap = Math.min(1, flap + dt * 1.1);
            if (time > 1.5 && !swapping && cards.length) outTarget = 1;
          }
          const requested = requestedCard;
          if (requested !== null && !swapping) {
            requestedCard = null;
            if (requested !== cardIndex) {
              if (reduced) showCardNow(requested);
              else {
                swapping = true;
                pendingCard = requested;
                outTarget = 0;
              }
            }
          }
          const nearHero = Math.abs(local) < 0.5;
          if (!reduced && !swapping && !hovering && nearHero && cards.length > 1 && time >= nextSwapAt) {
            swapping = true;
            pendingCard = (cardIndex + 1) % cards.length;
            outTarget = 0;
          }
          if (swapping && out < 0.04) {
            showCardNow(pendingCard);
            swapping = false;
            outTarget = 1;
            nextSwapAt = time + CYCLE_SECONDS;
          }
          out += (outTarget - out) * (1 - Math.exp(-dt * (outTarget > out ? 4 : 7)));
          heroEnvelope.setFlap(flap);
          heroEnvelope.setCard(out);
          if (!reduced) heroYaw.rotation.y = -0.14 + Math.sin(time * 0.5) * 0.03;
        },
      });
      return;
    }

    if (kind === "best") {
      // Best sellers dealt out of a stack into a fan, each with its logo stamp.
      const tints = ["#7e3b2d", "#2f4a3a", "#2c3e5a", "#8a6a2a"];
      const letters = cards.slice(0, 4).map((card, k) => {
        const stamp = canvasTexture(paintStamp(card.logo, tints[k % tints.length]));
        const envelope = buildEnvelope(2.3, { stamp });
        const holder = layFlat(envelope.group, ax, 0, 0, 0.012 + (3 - k) * 0.014);
        return { holder, k };
      });
      const count = Math.max(1, letters.length);
      // Magnifying glass
      const glass = new THREE.Group();
      const ring = shadowed(new THREE.Mesh(track(new THREE.TorusGeometry(0.42, 0.05, 12, 40)), brass));
      ring.rotation.x = Math.PI / 2;
      const lens = new THREE.Mesh(
        track(new THREE.CircleGeometry(0.42, 40)),
        track(new THREE.MeshStandardMaterial({ color: 0xdfeaf0, transparent: true, opacity: 0.16, roughness: 0.02, metalness: 0.4 })),
      );
      lens.rotation.x = -Math.PI / 2;
      lens.layers.set(SOFT_LAYER);
      const handle = cylinder(0.05, 0.06, 0.9, darkWood, 14);
      handle.rotation.z = Math.PI / 2;
      handle.position.x = 0.9;
      glass.add(ring, lens, handle);
      glass.position.set(ax + 2.5, 0.06, 1.35);
      glass.rotation.y = -0.6;
      scene.add(glass);

      vignettes.push({
        update: (local) => {
          const deal = clamp01((local + 0.95) / 0.8);
          letters.forEach(({ holder, k }) => {
            const spread = (k - (count - 1) / 2) * 1.3;
            const t = easeOut(deal * 1.3 - k * 0.1);
            holder.position.x = ax + lerp(0.15, spread, t);
            holder.position.z = lerp(-0.1, (k % 2) * 0.7 - 0.35, t);
            holder.rotation.y = lerp(0.05 * k, spread * -0.13, t);
          });
        },
      });
      return;
    }

    if (kind === "categories") {
      // A small card-catalogue cabinet; each drawer is a category and slides out on arrival.
      const rows = Math.max(2, Math.min(3, categories.length));
      const W = 3.0;
      const H = 2.3;
      const D = 1.7;
      const wall = 0.08;
      const cabinet = new THREE.Group();
      const top = box(W + 0.12, wall, D + 0.1, darkWood);
      top.position.set(0, H - wall / 2, 0);
      const bottom = box(W, wall, D, darkWood);
      bottom.position.set(0, wall / 2 + 0.06, 0);
      const left = box(wall, H, D, darkWood);
      left.position.set(-W / 2 + wall / 2, H / 2, 0);
      const right = box(wall, H, D, darkWood);
      right.position.set(W / 2 - wall / 2, H / 2, 0);
      const backPanel = box(W, H, wall, darkWood);
      backPanel.position.set(0, H / 2, -D / 2 + wall / 2);
      const plinth = box(W + 0.16, 0.08, D + 0.14, darkWood);
      plinth.position.y = 0.04;
      cabinet.add(top, bottom, left, right, backPanel, plinth);

      const inner = H - 0.2;
      const gap = 0.06;
      const drawerH = (inner - gap * (rows - 1)) / rows;
      const interior = track(new THREE.MeshStandardMaterial({ color: 0x2a1a10, roughness: 0.8 }));
      const drawers = Array.from({ length: rows }, (_, row) => {
        const category = categories[row];
        const drawer = new THREE.Group();
        const front = box(W - 0.24, drawerH - 0.02, 0.09, lightWood);
        const tray = box(W - 0.34, drawerH * 0.72, D - 0.2, interior);
        tray.position.set(0, -drawerH * 0.1, -(D - 0.2) / 2 - 0.04);
        drawer.add(front, tray);
        for (let card = 0; card < 7; card += 1) {
          const slip = box(W - 0.55, drawerH * 0.68, 0.012, cream);
          slip.position.set(0, -drawerH * 0.02 + (random() - 0.5) * 0.05, -0.2 - card * 0.19);
          slip.rotation.x = -0.12;
          drawer.add(slip);
        }
        if (category) {
          const label = new THREE.Mesh(
            track(new THREE.PlaneGeometry(1.1, 0.38)),
            track(new THREE.MeshStandardMaterial({ map: canvasTexture(paintDrawerLabel(category.name, `${category.count} gói`, fonts)), roughness: 0.7 })),
          );
          label.position.set(0, drawerH * 0.08, 0.058);
          const frame = box(1.2, 0.46, 0.012, brass);
          frame.position.set(0, drawerH * 0.08, 0.05);
          drawer.add(frame, label);
        }
        const knob = sphere(0.075, brass);
        knob.position.set(0, -drawerH * 0.3, 0.1);
        drawer.add(knob);
        const y = H - 0.1 - drawerH / 2 - row * (drawerH + gap);
        drawer.position.set(0, y, D / 2 - 0.02);
        cabinet.add(drawer);
        return drawer;
      });
      cabinet.position.set(ax, 0, -0.4);
      cabinet.rotation.y = 0.12;
      scene.add(cabinet);

      // Loose index cards and a pencil beside the cabinet
      const pencil = buildPen(1.6);
      pencil.position.set(ax + 2.1, 0.06, 1.2);
      pencil.rotation.y = -0.7;
      scene.add(pencil);

      vignettes.push({
        update: (local) => {
          const arrive = clamp01(1 - Math.abs(local) * 1.3);
          drawers.forEach((drawer, row) => {
            const open = easeOut(arrive * 1.5 - row * 0.22) * (0.75 - row * 0.12);
            drawer.position.z = D / 2 - 0.02 + open;
          });
        },
      });
      return;
    }

    if (kind === "steps") {
      // Delivery slip with a QR code; a rubber stamp flies from the ink pad and stamps "Đã giao".
      const slip = new THREE.Mesh(
        curledPlane(3.4, 2.4, 0.09),
        track(new THREE.MeshStandardMaterial({ map: canvasTexture(paintSlip(paperImage, fonts), 8), roughness: 0.9 })),
      );
      slip.rotation.x = -Math.PI / 2;
      slip.rotation.z = -0.06;
      slip.position.set(ax + 0.45, 0.004, 0.15);
      slip.receiveShadow = true;
      scene.add(slip);

      const mark = new THREE.Mesh(
        track(new THREE.PlaneGeometry(1.35, 0.68)),
        track(new THREE.MeshBasicMaterial({ map: canvasTexture(paintStampMark(fonts)), transparent: true, opacity: 0, depthWrite: false })),
      );
      mark.rotation.x = -Math.PI / 2;
      mark.rotation.z = 0.2;
      mark.position.set(ax + 0.95, 0.008, 0.55);
      scene.add(mark);

      const pad = new THREE.Group();
      const tin = box(1.15, 0.12, 0.8, track(new THREE.MeshStandardMaterial({ color: 0x2c2b2e, metalness: 0.7, roughness: 0.35 })));
      tin.position.y = 0.06;
      const felt = box(1.0, 0.02, 0.66, track(new THREE.MeshStandardMaterial({ color: 0x5c1410, roughness: 0.95 })));
      felt.position.y = 0.125;
      pad.add(tin, felt);
      pad.position.set(ax - 2.35, 0, -0.75);
      scene.add(pad);

      const stamp = new THREE.Group();
      const base = box(1.0, 0.16, 0.6, darkWood);
      const rubber = box(0.96, 0.04, 0.56, track(new THREE.MeshStandardMaterial({ color: 0x8e2a20, roughness: 0.9 })));
      rubber.position.y = -0.1;
      const stem = cylinder(0.1, 0.13, 0.5, lightWood, 18);
      stem.position.y = 0.33;
      const knob = sphere(0.2, lightWood);
      knob.scale.set(1, 0.85, 1);
      knob.position.y = 0.68;
      stamp.add(base, rubber, stem, knob);
      scene.add(stamp);
      const rest = new THREE.Vector3(ax - 2.35, 0.25, -0.75);
      const press = new THREE.Vector3(ax + 0.95, 0.12, 0.55);

      vignettes.push({
        update: (local) => {
          const u = clamp01((local + 0.8) / 0.8);
          const lift = clamp01(local / 0.45);
          const travel = smooth(u / 0.62);
          const descend = smooth((u - 0.62) / 0.24);
          const x = lerp(rest.x, press.x, travel);
          const z = lerp(rest.z, press.z, travel);
          const hover = 0.95 + Math.sin(travel * Math.PI) * 0.55;
          let y = lerp(rest.y, hover, smooth(u / 0.18));
          if (u > 0.62) y = lerp(hover, press.y, descend);
          if (lift > 0) y = lerp(press.y, 0.85, easeOut(lift));
          stamp.position.set(x, y, z);
          stamp.rotation.y = lerp(0, 0.2, travel);
          stamp.rotation.z = Math.sin(travel * Math.PI) * 0.12;
          (mark.material as T.MeshBasicMaterial).opacity = clamp01((u - 0.84) / 0.06);
        },
      });
      return;
    }

    // service: an open ledger, candle and fountain pen.
    const book = new THREE.Group();
    const leather = track(new THREE.MeshStandardMaterial({ color: 0x5a1f17, roughness: 0.55 }));
    const leftPage = track(new THREE.MeshStandardMaterial({ map: canvasTexture(paintLedgerPage(paperImage, fonts, "left"), 8), roughness: 0.9 }));
    const rightPage = track(new THREE.MeshStandardMaterial({ map: canvasTexture(paintLedgerPage(paperImage, fonts, "right"), 8), roughness: 0.9 }));
    const leftHalf = new THREE.Group();
    const leftCover = box(1.95, 0.05, 2.6, leather);
    leftCover.position.set(-0.98, 0.025, 0);
    const leftBlock = box(1.84, 0.14, 2.48, [cream, cream, leftPage, cream, cream, cream]);
    leftBlock.position.set(-0.95, 0.12, 0);
    leftHalf.add(leftCover, leftBlock);
    leftHalf.rotation.z = -0.05;
    const rightHalf = new THREE.Group();
    const rightCover = box(1.95, 0.05, 2.6, leather);
    rightCover.position.set(0.98, 0.025, 0);
    const rightBlock = box(1.84, 0.14, 2.48, [cream, cream, rightPage, cream, cream, cream]);
    rightBlock.position.set(0.95, 0.12, 0);
    rightHalf.add(rightCover, rightBlock);
    const ribbon = box(0.08, 0.01, 0.9, track(new THREE.MeshStandardMaterial({ color: 0x9a2a22, roughness: 0.6 })));
    ribbon.position.set(0.15, 0.2, 1.55);
    book.add(leftHalf, rightHalf, ribbon);
    book.position.set(ax + 0.25, 0, 0.1);
    book.rotation.y = 0.08;
    scene.add(book);

    const candle = new THREE.Group();
    const dish = cylinder(0.5, 0.56, 0.07, brass);
    dish.position.y = 0.035;
    const wax = cylinder(0.19, 0.2, 1.05, track(new THREE.MeshStandardMaterial({ color: 0xf0e2c4, roughness: 0.6, emissive: 0x3a2008, emissiveIntensity: 0.25 })));
    wax.position.y = 0.6;
    candle.add(dish, wax);
    addFlame(candle, 0, 1.24, 0, 7, 1);
    candle.position.set(ax - 2.55, 0, -1.15);
    scene.add(candle);

    const pen = buildPen(2.0);
    pen.position.set(ax + 1.1, 0.27, 0.55);
    pen.rotation.y = 0.6;
    scene.add(pen);

    vignettes.push({
      update: (local) => {
        const open = easeOut(clamp01((local + 0.85) / 0.7));
        rightHalf.rotation.z = lerp(Math.PI - 0.06, 0.05, open);
        rightHalf.position.y = lerp(0.22, 0, open);
      },
    });
  });

  // ---- Dust in the lamp light ----
  const dustCount = tier === "high" ? 220 : tier === "medium" ? 120 : 0;
  const dustPositions = new Float32Array(dustCount * 3);
  const dustSeeds = new Float32Array(dustCount);
  const span = SPACING * Math.max(1, kinds.length - 1) + 10;
  for (let i = 0; i < dustCount; i += 1) {
    dustPositions[i * 3] = -5 + random() * span;
    dustPositions[i * 3 + 1] = 0.3 + random() * 4.2;
    dustPositions[i * 3 + 2] = -3 + random() * 6;
    dustSeeds[i] = random() * 100;
  }
  const dustGeometry = track(new THREE.BufferGeometry());
  dustGeometry.setAttribute("position", new THREE.BufferAttribute(dustPositions, 3));
  const dust = new THREE.Points(
    dustGeometry,
    track(new THREE.PointsMaterial({ color: 0xffd9a0, size: 0.035, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending })),
  );
  dust.layers.set(SOFT_LAYER);
  scene.add(dust);

  // ---- Camera rig ----
  let stations: StationLayout[] = [];
  let width = 1;
  let height = 1;
  let scrollTarget = 0;
  let scrollShown = 0;
  let pointerX = 0;
  let pointerY = 0;
  let swayX = 0;
  let swayY = 0;
  const target = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const dirB = new THREE.Vector3();

  const distanceFor = (layout: StationLayout) => {
    const radius = STATION[layout.kind].radius;
    const aspect = width / height;
    return Math.max(radius / (Math.max(0.2, layout.fh) * tanV), radius / (Math.max(0.2, layout.fw) * tanV * aspect));
  };

  /** Station index as a float plus the vertical offset to keep the object inside its window at either end. */
  const resolveScroll = (value: number) => {
    const n = stations.length;
    if (!n) return { float: 0, offsetY: 0 };
    if (value <= stations[0].scroll) return { float: 0, offsetY: stations[0].scroll - value };
    if (value >= stations[n - 1].scroll) return { float: n - 1, offsetY: stations[n - 1].scroll - value };
    for (let i = 0; i < n - 1; i += 1) {
      const a = stations[i].scroll;
      const b = stations[i + 1].scroll;
      if (value >= a && value < b) return { float: i + (value - a) / Math.max(1, b - a), offsetY: 0 };
    }
    return { float: n - 1, offsetY: 0 };
  };

  const placeCamera = (float: number, offsetY: number) => {
    if (!stations.length) return;
    const i = Math.min(stations.length - 1, Math.floor(float));
    const j = Math.min(stations.length - 1, i + 1);
    const t = smooth(float - i);
    const a = stations[i];
    const b = stations[j];
    const sa = STATION[a.kind];
    const sb = STATION[b.kind];
    const kindIndexA = kinds.indexOf(a.kind);
    const kindIndexB = kinds.indexOf(b.kind);
    const hop = Math.sin(Math.PI * t);

    target.set(lerp(kindIndexA * SPACING, kindIndexB * SPACING, t), lerp(sa.lift, sb.lift, t) + hop * 0.5, 0);
    dir.set(...sa.dir).normalize();
    dirB.set(...sb.dir).normalize();
    dir.lerp(dirB, t).normalize();
    const distance = lerp(distanceFor(a), distanceFor(b), t) * (1 + hop * 0.16);

    camera.position.copy(target).addScaledVector(dir, distance);
    camera.position.x += swayX * 0.45;
    camera.position.y += -swayY * 0.3;
    if (!reduced) {
      // A hand-held camera never sits perfectly still.
      camera.position.x += Math.sin(time * 0.37) * 0.03 + Math.sin(time * 0.91) * 0.012;
      camera.position.y += Math.sin(time * 0.53 + 1.3) * 0.022;
    }
    camera.lookAt(target);
    focusDistance = camera.position.distanceTo(target);

    const offsetX = lerp(a.offsetX, b.offsetX, t);
    camera.setViewOffset(width, height, -offsetX, -offsetY, width, height);

    lamp.position.set(target.x - 2.6, target.y + 7.5, target.z + 3.2);
    lamp.target.position.copy(target);
  };

  // ---- Loop: draws only while something moves, then sleeps ----
  let running = false;
  let visible = true;
  let frame = 0;
  let last = performance.now();
  let lastDraw = 0;
  let time = 0;
  let awakeUntil = 0;
  let swapTimer = 0;
  // Frame-time watchdog: a machine that cannot keep up gets a cheaper tier.
  // Judged over 90 drawn frames, ignoring the first seconds (texture uploads and shader compiles stall).
  const createdAt = performance.now();
  let warmup = 0;
  let measured = 0;
  let slowFrames = 0;

  const nowSeconds = () => performance.now() / 1000;

  const disposeComposer = () => {
    composer?.passes.forEach((pass) => pass.dispose());
    composer?.dispose();
    composer = null;
    bokeh = null;
    film = null;
  };

  const downgrade = () => {
    if (tier === "high") {
      tier = "medium";
      disposeComposer();
    } else if (tier === "medium") {
      tier = "low";
      renderer.shadowMap.enabled = false;
      lamp.castShadow = false;
      dust.visible = false;
      scene.traverse((object) => {
        const mesh = object as T.Mesh;
        const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
        materials.forEach((material) => {
          material.needsUpdate = true;
        });
      });
    } else {
      stop();
      input.onGiveUp();
      return;
    }
    renderer.setPixelRatio(pixelRatioFor(tier));
    renderer.setSize(width, height, false);
    measured = 0;
    slowFrames = 0;
    warmup = 0;
  };

  const heroBusy = () => swapping || Math.abs(outTarget - out) > 0.004 || (heroEnvelope !== null && flap < 1 && !reduced);

  const render = (now: number) => {
    const raw = Math.min(0.25, (now - last) / 1000);
    // The low tier draws at most 30 frames a second.
    if (tier === "low" && now - lastDraw < 31) {
      frame = window.requestAnimationFrame(render);
      return;
    }
    lastDraw = now;
    const dt = Math.min(0.05, raw);
    last = now;
    time += dt;

    if (warmup < 20 || now - createdAt < 3000) warmup += 1;
    else {
      measured += 1;
      if (raw > (tier === "low" ? 1 / 18 : 1 / 40)) slowFrames += 1;
      if (measured >= 90) {
        const tooSlow = slowFrames / measured > 0.6;
        measured = 0;
        slowFrames = 0;
        if (tooSlow) downgrade();
      }
    }

    scrollShown += (scrollTarget - scrollShown) * (1 - Math.exp(-dt * 10));
    if (Math.abs(scrollTarget - scrollShown) < 0.3) scrollShown = scrollTarget;
    swayX += (pointerX - swayX) * (1 - Math.exp(-dt * 3));
    swayY += (pointerY - swayY) * (1 - Math.exp(-dt * 3));

    const { float, offsetY } = resolveScroll(scrollShown);
    placeCamera(float, offsetY);

    // Each vignette animates from how close the scroll is to its station.
    stations.forEach((layout, stationIndex) => {
      const vignette = vignettes[kinds.indexOf(layout.kind)];
      vignette?.update(float - stationIndex, time, dt);
    });

    if (!reduced) {
      flames.forEach((flame) => {
        const flicker = 0.82 + Math.sin(time * 9.1 + flame.seed) * 0.08 + Math.sin(time * 23.7 + flame.seed * 2) * 0.06 + Math.sin(time * 3.3) * 0.04;
        flame.light.intensity = flame.base * flicker;
        flame.flame.scale.set(1, 2.3 * (0.9 + flicker * 0.12), 1);
        flame.glow.scale.setScalar(1.5 * (0.92 + flicker * 0.1));
      });
      if (dustCount && dust.visible) {
        const positions = dustGeometry.attributes.position as T.BufferAttribute;
        for (let i = 0; i < dustCount; i += 1) {
          const seed = dustSeeds[i];
          positions.setY(i, positions.getY(i) + Math.sin(time * 0.3 + seed) * 0.0012);
          positions.setX(i, positions.getX(i) + Math.cos(time * 0.2 + seed) * 0.0009);
        }
        positions.needsUpdate = true;
      }
    }

    if (composer && bokeh && film) {
      (bokeh.uniforms as Record<string, T.IUniform>).focus.value = focusDistance;
      film.uniforms.time.value = time;
      syncSolidCamera();
      composer.render(dt);
    } else {
      renderer.render(scene, camera);
    }

    if (!running) return;
    const settling =
      Math.abs(scrollTarget - scrollShown) > 0.3 || Math.abs(pointerX - swayX) > 0.01 || Math.abs(pointerY - swayY) > 0.01;
    if (settling || heroBusy() || nowSeconds() < awakeUntil) {
      frame = window.requestAnimationFrame(render);
      return;
    }
    // Nothing moves: sleep. Wake up again for the hero's next card if the hero is on screen.
    running = false;
    frame = 0;
    const nearHero = stations.length > 0 && stations[0].kind === "hero" && resolveScroll(scrollShown).float < 0.5;
    if (nearHero && cards.length > 1 && !reduced && !hovering) {
      window.clearTimeout(swapTimer);
      swapTimer = window.setTimeout(() => {
        nextSwapAt = time;
        wake(1);
      }, Math.max(500, (nextSwapAt - time) * 1000));
    }
  };

  function start() {
    if (running || !visible || document.hidden) return;
    running = true;
    warmup = 0;
    last = performance.now();
    frame = window.requestAnimationFrame(render);
  }
  function stop() {
    running = false;
    if (frame) window.cancelAnimationFrame(frame);
    frame = 0;
    window.clearTimeout(swapTimer);
  }
  function wake(seconds = 1.5) {
    awakeUntil = Math.max(awakeUntil, nowSeconds() + seconds);
    start();
  }

  // Let the intro (letter rising, flap opening, card sliding out) play once.
  wake(reduced ? 0.2 : 3.5);

  return {
    layout(next, nextWidth, nextHeight) {
      stations = next;
      width = Math.max(1, nextWidth);
      height = Math.max(1, nextHeight);
      renderer.setSize(width, height, false);
      if (composer) {
        composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
        composer.setSize(width, height);
      }
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      if (!running) render(performance.now());
      wake(0.5);
    },
    scroll(value) {
      scrollTarget = value;
      if (reduced) scrollShown = value;
      wake(reduced ? 0.1 : 1.2);
    },
    pointer(x, y) {
      if (reduced) return;
      pointerX = x;
      pointerY = y;
      wake(0.4);
    },
    heroHover(on) {
      hovering = on;
      if (!on) wake(0.5);
    },
    showCard(index) {
      requestedCard = index;
      wake(2);
    },
    setVisible(next) {
      visible = next;
      if (next) wake(0.6);
      else stop();
    },
    dispose() {
      stop();
      disposeComposer();
      disposables.forEach((item) => item.dispose());
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
