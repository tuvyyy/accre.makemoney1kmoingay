// Remembers where the clicked product card sits on screen, so the detail
// envelope can grow out of that card instead of appearing from nowhere.
export type EnvelopeOrigin = { x: number; y: number; width: number };

// The detail envelope mounts a few hundred ms after the click; older origins are stale.
const ORIGIN_TTL_MS = 1500;

let pending: { origin: EnvelopeOrigin; at: number } | null = null;

export function rememberEnvelopeOrigin(element: Element) {
  const rect = element.getBoundingClientRect();
  pending = {
    origin: {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
      width: rect.width,
    },
    at: Date.now(),
  };
}

/** Returns the origin of a card clicked moments ago, or null. Safe to call twice (StrictMode). */
export function takeEnvelopeOrigin(): EnvelopeOrigin | null {
  if (!pending || Date.now() - pending.at > ORIGIN_TTL_MS) return null;
  return pending.origin;
}
