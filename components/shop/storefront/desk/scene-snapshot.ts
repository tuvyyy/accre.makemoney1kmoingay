/**
 * Rebuilding the 3D desk means new textures, geometry and shaders, which stalls slow machines.
 * Live stock updates arrive every few seconds, so the scene keeps the letters it was built with
 * and only takes a new list when it has none yet or one of its products left the catalogue.
 */
export function nextSceneProducts<P extends { id: string }>(scene: P[], featured: P[], liveIds: ReadonlySet<string>): P[] {
  if (scene.length === 0) return featured.length > 0 ? featured : scene;
  return scene.some((product) => !liveIds.has(product.id)) ? featured : scene;
}
