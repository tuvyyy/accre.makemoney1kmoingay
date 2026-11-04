import "server-only";

const PROVIDER_HOSTS: Record<string, ReadonlySet<string>> = {
  SUMISTORE: new Set(["sumistore.me"]),
  HATDE: new Set(["hatdeshop.store"]),
  CANBOSO: new Set(["canboso.com"]),
  SUNNYCAPCUT: new Set(["canboso.com"]),
  ROBOTICVN: new Set(["api.roboticvn.com"]),
  GPT_GIA_RE: new Set(["telegram-shop-bot.giaixomdong.workers.dev"]),
  HIT_MEOW: new Set(["canboso.com"]),
  LEHAI_PREMIUM: new Set(["api.lehaipremium.me"]),
  VIOTP: new Set(["api.viotp.com"]),
};

export async function secureProviderFetch(providerCode: string, input: URL, init: RequestInit) {
  const code = providerCode.toUpperCase();
  const hosts = PROVIDER_HOSTS[code];
  if (input.protocol !== "https:" || !hosts?.has(input.hostname.toLowerCase())) {
    throw new Error(`Provider ${code} URL is not in the HTTPS allowlist`);
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(new Error("Provider response timeout")), 15_000);
  try { return await fetch(input, { ...init, redirect: "error", signal: init.signal ? AbortSignal.any([controller.signal, init.signal]) : controller.signal }); }
  finally { clearTimeout(timeout); }
}

export async function readLimitedProviderText(response: Response, maxBytes = 1024 * 1024) {
  const declared = Number(response.headers.get("content-length") ?? "0");
  if (declared > maxBytes) throw new Error("Provider response exceeds size limit");
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) { await reader.cancel(); throw new Error("Provider response exceeds size limit"); }
    chunks.push(value);
  }
  const combined = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { combined.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(combined);
}
