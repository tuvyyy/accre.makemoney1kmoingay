"use client";

import { useEffect, useRef, type MutableRefObject, type RefObject } from "react";
import { resolveProductArtwork } from "@/components/shop/ProductArtwork";
import type { DeskScene, DeskTier, StationKind, StationLayout } from "@/components/shop/storefront/desk/desk-scene";
import { cssFont, loadImage } from "@/components/shop/storefront/desk/desk-textures";
import styles from "@/components/shop/storefront/desk/home-desk.module.css";
import type { VintageProductPresentation } from "@/components/vintage/ProductCatalogueCard";
import { formatCurrency } from "@/lib/utils";

const PAPER = "/envelope-textures/paper-light.webp";
const SEAL = "/envelope/acc-re-wax-seal.webp";

/**
 * Picks a rendering tier from what the browser tells us about the machine. Software renderers,
 * Save-Data and 2 GB devices get no 3D at all; phones, small laptops and basic Intel graphics get
 * the light tier. The scene still steps down on its own if frames turn out slow.
 */
function pickTier(gl: WebGLRenderingContext | WebGL2RenderingContext): DeskTier | "off" {
  // Manual override for comparing tiers: ?desk=high|medium|low|off
  const forced = new URLSearchParams(window.location.search).get("desk");
  if (forced === "high" || forced === "medium" || forced === "low" || forced === "off") return forced;
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  if (nav.connection?.saveData) return "off";
  const memory = nav.deviceMemory ?? 8;
  const cores = nav.hardwareConcurrency ?? 8;
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const gpu = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
  if (memory <= 2) return "off";
  // A software renderer (e.g. Windows without a GPU driver) on a strong CPU still
  // draws the light tier smoothly; the frame watchdog drops the scene if it cannot.
  if (/swiftshader|llvmpipe|software|basic render/i.test(gpu)) return memory >= 8 && cores >= 8 ? "low" : "off";
  const phone = window.matchMedia("(max-width: 767px), (pointer: coarse)").matches;
  if (phone || memory <= 4 || cores <= 4) return "low";
  if (/intel/i.test(gpu) && !/iris|arc/i.test(gpu)) return "low";
  if (/nvidia|geforce|rtx|gtx|radeon rx|radeon pro|apple m\d/i.test(gpu) && memory >= 8 && cores >= 8) return "high";
  return "medium";
}

/** Resolves once the browser is idle, so the 3D never competes with the first paint. */
function whenIdle() {
  return new Promise<void>((resolve) => {
    const idle = (window as Window & { requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number }).requestIdleCallback;
    if (idle) idle(() => resolve(), { timeout: 2500 });
    else window.setTimeout(resolve, 1200);
  });
}

export type DeskStatus = "loading" | "ready" | "off";
export type DeskControls = Pick<DeskScene, "showCard" | "heroHover">;

/**
 * The night desk behind the home page: one sticky WebGL canvas. Each `[data-desk-station]` section
 * holds an empty `[data-desk-window]`; the camera flies between stations as the page scrolls and
 * frames that station's objects inside its window.
 */
export function DeskBackdrop({
  categories,
  controlsRef,
  deskRef,
  kinds,
  onCardChange,
  onStatus,
  products,
}: {
  categories: { name: string; count: number }[];
  controlsRef: MutableRefObject<DeskControls | null>;
  deskRef: RefObject<HTMLDivElement | null>;
  kinds: StationKind[];
  onCardChange: (index: number) => void;
  onStatus: (status: DeskStatus) => void;
  products: VintageProductPresentation[];
}) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onCardChange, onStatus });

  useEffect(() => {
    callbacks.current = { onCardChange, onStatus };
  }, [onCardChange, onStatus]);

  const key = `${kinds.join(",")}|${products.map((product) => product.id).join(",")}|${categories.map((category) => `${category.name}:${category.count}`).join(",")}`;

  useEffect(() => {
    const host = canvasRef.current;
    const desk = deskRef.current;
    const scroller = document.getElementById("customer-content-scroller");
    if (!host || !desk || !scroller) return;

    let disposed = false;
    let cleanup = () => {};

    const setDeskHeight = () => desk.style.setProperty("--desk-h", `${scroller.clientHeight}px`);
    setDeskHeight();

    (async () => {
      if (document.readyState !== "complete") {
        await new Promise<void>((resolve) => window.addEventListener("load", () => resolve(), { once: true }));
      }
      await whenIdle();
      if (disposed) return;

      const probe = document.createElement("canvas");
      const gl = probe.getContext("webgl2") ?? probe.getContext("webgl");
      const tier = gl ? pickTier(gl) : "off";
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
      if (tier === "off") {
        callbacks.current.onStatus("off");
        return;
      }

      const [THREE, sceneModule, environmentModule] = await Promise.all([
        import("three"),
        import("@/components/shop/storefront/desk/desk-scene"),
        import("three/examples/jsm/environments/RoomEnvironment.js").catch(() => null),
      ]);
      if (disposed) return;

      const loader = new THREE.TextureLoader();
      const [paperTexture, sealTexture, paperImage, logos] = await Promise.all([
        loader.loadAsync(PAPER).catch(() => null),
        loader.loadAsync(SEAL).catch(() => null),
        loadImage(PAPER),
        Promise.all(products.map((product) => loadImage(resolveProductArtwork(product).src))),
        document.fonts?.ready,
      ]);
      if (disposed) {
        paperTexture?.dispose();
        sealTexture?.dispose();
        return;
      }
      if (paperTexture) {
        paperTexture.colorSpace = THREE.SRGBColorSpace;
        paperTexture.wrapS = THREE.RepeatWrapping;
        paperTexture.wrapT = THREE.RepeatWrapping;
        paperTexture.repeat.set(0.34, 0.34);
      }
      if (sealTexture) sealTexture.colorSpace = THREE.SRGBColorSpace;

      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const finePointer = window.matchMedia("(pointer: fine)").matches;

      // Even the light tier was too slow: drop the 3D and keep the plain page.
      const giveUp = () => {
        window.setTimeout(() => {
          if (disposed) return;
          cleanup();
          cleanup = () => {};
          callbacks.current.onStatus("off");
        }, 0);
      };

      let scene: DeskScene;
      try {
        scene = sceneModule.createDeskScene({
          THREE,
          Environment: environmentModule?.RoomEnvironment,
          container: host,
          kinds,
          cards: products.map((product, index) => ({
            name: product.name,
            category: product.displayCategory,
            price: formatCurrency(product.sell_price),
            logo: logos[index] ?? null,
          })),
          categories,
          fonts: {
            heading: cssFont("--font-vintage-heading", "Georgia, serif"),
            mono: cssFont("--font-vintage-mono", "Consolas, monospace"),
          },
          paperImage,
          paperTexture,
          sealTexture,
          tier,
          reduced,
          onGiveUp: () => giveUp(),
          onCardChange: (index) => callbacks.current.onCardChange(index),
        });
      } catch {
        paperTexture?.dispose();
        sealTexture?.dispose();
        callbacks.current.onStatus("off");
        return;
      }
      controlsRef.current = { showCard: scene.showCard, heroHover: scene.heroHover };

      // ---- Measure where every station's window sits ----
      const measure = () => {
        setDeskHeight();
        const viewportH = scroller.clientHeight;
        const scrollerRect = scroller.getBoundingClientRect();
        const hostRect = host.getBoundingClientRect();
        const stations: StationLayout[] = [];
        desk.querySelectorAll<HTMLElement>("[data-desk-station]").forEach((section) => {
          const kind = section.dataset.deskStation as StationKind;
          const frame = section.querySelector<HTMLElement>("[data-desk-window]");
          if (!frame || !kinds.includes(kind)) return;
          const rect = frame.getBoundingClientRect();
          if (!rect.width || !rect.height) return;
          const top = rect.top - scrollerRect.top + scroller.scrollTop;
          stations.push({
            kind,
            scroll: top + rect.height / 2 - viewportH / 2,
            offsetX: rect.left + rect.width / 2 - (hostRect.left + hostRect.width / 2),
            fw: rect.width / hostRect.width,
            fh: rect.height / hostRect.height,
          });
        });
        scene.layout(stations, hostRect.width, hostRect.height);
        scene.scroll(scroller.scrollTop);
      };

      const onScroll = () => scene.scroll(scroller.scrollTop);
      const onPointer = (event: PointerEvent) => {
        if (!finePointer) return;
        scene.pointer((event.clientX / window.innerWidth - 0.5) * 2, (event.clientY / window.innerHeight - 0.5) * 2);
      };

      let visible = true;
      const sync = () => scene.setVisible(visible && !document.hidden);
      const intersection = new IntersectionObserver(
        ([entry]) => {
          visible = Boolean(entry?.isIntersecting);
          sync();
        },
        { root: scroller },
      );
      intersection.observe(host);
      const resize = new ResizeObserver(() => measure());
      resize.observe(scroller);
      resize.observe(desk);

      scroller.addEventListener("scroll", onScroll, { passive: true });
      scroller.addEventListener("pointermove", onPointer, { passive: true });
      document.addEventListener("visibilitychange", sync);

      measure();
      // Fonts and images can shift the layout after first paint.
      const settle = window.setTimeout(measure, 600);
      sync();
      callbacks.current.onStatus("ready");

      cleanup = () => {
        window.clearTimeout(settle);
        intersection.disconnect();
        resize.disconnect();
        scroller.removeEventListener("scroll", onScroll);
        scroller.removeEventListener("pointermove", onPointer);
        document.removeEventListener("visibilitychange", sync);
        controlsRef.current = null;
        scene.dispose();
        paperTexture?.dispose();
        sealTexture?.dispose();
      };
    })().catch(() => {
      if (!disposed) callbacks.current.onStatus("off");
    });

    return () => {
      disposed = true;
      cleanup();
    };
    // `key` summarises kinds, products and categories; their array identities change on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return <div aria-hidden="true" className={styles.backdrop} ref={canvasRef} />;
}
