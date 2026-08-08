# Envelope Material Asset Checklist

Implementation must remain paused until all seven approved assets are available.
Do not generate placeholders, procedural textures, or substitute existing files.

## Shared Requirements

- [ ] All assets are approved final artwork.
- [ ] All assets use WebP with transparent backgrounds.
- [ ] All assets use exactly the same pixel dimensions.
- [ ] All assets use exactly the same canvas origin and coordinate system.
- [ ] Layers align without per-file cropping, scaling, or positional correction.
- [ ] Material texture, grain, fibers, stains, edge wear, folds, and lighting are baked into the artwork.
- [ ] Assets contain physical envelope graphics only; no product names, prices, logos, buttons, or customer data.
- [ ] Transparency contains no matte fringe or checkerboard background.
- [ ] Color profiles and alpha rendering are consistent across all seven files.
- [ ] Artwork remains clear at the normal four-column product-card size.
- [ ] Files are optimized without visibly damaging grain or edge detail.

## Required Files

- [ ] `public/envelope-material/envelope-back.webp`
  - Base envelope body and rear material.
  - Defines the shared canvas and alignment reference.

- [ ] `public/envelope-material/flap-closed.webp`
  - Closed top flap only.
  - Includes baked fold depth and contact shadow.

- [ ] `public/envelope-material/flap-open.webp`
  - Open flap only.
  - Aligns with the closed flap hinge and sits behind the letter.

- [ ] `public/envelope-material/front-pocket.webp`
  - Front pocket only.
  - Includes baked lower folds and sits above the lower portion of the letter.

- [ ] `public/envelope-material/wax-seal.webp`
  - Wax seal only.
  - Transparent outside the irregular seal silhouette.

- [ ] `public/envelope-material/postage-frame.webp`
  - Postage frame only.
  - Leaves its product-logo area transparent and unobstructed.

- [ ] `public/envelope-material/letter-paper.webp`
  - Letter sheet only.
  - Keeps the dynamic-content safe area readable.

## Approval Checks

- [ ] Composite the seven files in an image editor and confirm pixel-perfect alignment.
- [ ] Check the closed-state stack at desktop, tablet, and mobile card sizes.
- [ ] Check the open-state stack with the letter above the open flap and behind the front pocket.
- [ ] Confirm no layer contains dynamic product content.
- [ ] Confirm aged texture remains visible after browser downscaling.
- [ ] Record the approved canvas width and height before implementation resumes.
