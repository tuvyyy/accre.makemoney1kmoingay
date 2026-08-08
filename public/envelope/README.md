# Envelope layer placeholders

The four WebP files in this directory are alignment placeholders, not production
artwork. Replace them with transparent assets exported from one source canvas.

Required shared canvas:

- Size: 1450 x 1000 pixels
- Transparent background
- Identical origin and coordinates
- WebP with alpha

Files to replace:

- `envelope-shadow.webp`
- `envelope-body.webp`
- `envelope-flap-closed.webp`
- `envelope-postage-frame.webp`

Do not crop individual layers during export. The component overlays every asset
at `inset: 0` with `object-fit: contain`.
