import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { nextSceneProducts } from "@/components/shop/storefront/desk/scene-snapshot";

const a = { id: "a" }, b = { id: "b" }, c = { id: "c" };

describe("home 3D desk keeps its scene across live updates", () => {
  it("keeps the built letters when stock or best-seller order changes", () => {
    const scene = [a, b];
    expect(nextSceneProducts(scene, [b, c], new Set(["a", "b", "c"]))).toBe(scene);
  });

  it("takes the new list when a letter's product left the catalogue", () => {
    const featured = [b, c];
    expect(nextSceneProducts([a, b], featured, new Set(["b", "c"]))).toBe(featured);
  });

  it("fills an empty scene once products arrive", () => {
    const featured = [a];
    expect(nextSceneProducts([], featured, new Set(["a"]))).toBe(featured);
    const empty: { id: string }[] = [];
    expect(nextSceneProducts(empty, [], new Set())).toBe(empty);
  });

  it("drives the 3D scene from the stable list, not the live one", () => {
    const home = readFileSync("components/shop/storefront/HomeLanding.tsx", "utf8");
    expect(home).toContain("products={sceneProducts}");
    expect(home).toContain("categories={sceneCategories.list}");
  });

  it("does not blur or grain over the live canvas", () => {
    const css = readFileSync("components/shop/storefront/desk/home-desk.module.css", "utf8");
    expect(css).not.toContain("backdrop-filter");
    expect(css).toContain(':global(body):has(.desk[data-state="ready"]) :global(.vintage-grain)');
  });
});
