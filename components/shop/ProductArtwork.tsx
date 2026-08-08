"use client";

/* eslint-disable @next/next/no-img-element */

import { useState } from "react";
import { cn } from "@/lib/utils";
import type { Product } from "@/types";

type Artwork = { src: string; label: string; kind: "logo" | "photo" };

const FALLBACK_ARTWORK: Artwork = {
  src: "/catalog/digital-workspace.jpg",
  label: "Digital workspace",
  kind: "photo",
};

const artworkRules: Array<{ pattern: RegExp; src: string; label: string }> = [
  { pattern: /\b(grok|x premium|twitter)\b/i, src: "/catalog/x.svg", label: "xAI / X" },
  { pattern: /\b(chat ?gpt|gpt|codex|openai)\b/i, src: "/catalog/openai.svg", label: "OpenAI" },
  { pattern: /\b(claude|anthropic)\b/i, src: "/catalog/anthropic.svg", label: "Anthropic Claude" },
  { pattern: /\b(gemini|veo3?|google ai)\b/i, src: "/catalog/gemini.svg", label: "Google Gemini" },
  { pattern: /\bcapcut\b/i, src: "/catalog/capcut.svg", label: "CapCut" },
  { pattern: /\b(adobe|creative cloud)\b/i, src: "/catalog/adobe.svg", label: "Adobe Creative Cloud" },
  { pattern: /\b(outlook|hotmail)\b/i, src: "/catalog/outlook.svg", label: "Microsoft Outlook" },
  { pattern: /\b(office|microsoft 365|micro 365|micro off|windows 10|windows 11)\b/i, src: "/catalog/microsoft.svg", label: "Microsoft 365" },
  { pattern: /\bgmail\b/i, src: "/catalog/gmail.svg", label: "Gmail" },
  { pattern: /\byoutube\b/i, src: "/catalog/youtube.svg", label: "YouTube" },
  { pattern: /\bnetflix\b/i, src: "/catalog/netflix.svg", label: "Netflix" },
  { pattern: /\b(canva|cavan)\b/i, src: "/catalog/canva.svg", label: "Canva" },
  { pattern: /\bduolingo\b/i, src: "/catalog/duolingo.svg", label: "Duolingo" },
  { pattern: /\belevenlabs\b/i, src: "/catalog/elevenlabs.svg", label: "ElevenLabs" },
  { pattern: /\bcursor\b/i, src: "/catalog/cursor.svg", label: "Cursor" },
  { pattern: /\btiktok\b/i, src: "/catalog/tiktok.svg", label: "TikTok" },
  { pattern: /\btelegram\b/i, src: "/catalog/telegram.svg", label: "Telegram" },
  { pattern: /\bzoom\b/i, src: "/catalog/zoom.svg", label: "Zoom" },
  { pattern: /\bspotify\b/i, src: "/catalog/spotify.svg", label: "Spotify" },
  { pattern: /\bdiscord\b/i, src: "/catalog/discord.svg", label: "Discord" },
  { pattern: /\bgithub\b/i, src: "/catalog/github.svg", label: "GitHub" },
  { pattern: /\bfigma\b/i, src: "/catalog/figma.svg", label: "Figma" },
  { pattern: /\bnotion\b/i, src: "/catalog/notion.svg", label: "Notion" },
  { pattern: /\bperplexity\b/i, src: "/catalog/perplexity.svg", label: "Perplexity" },
  { pattern: /\b(google drive|drive 2tb|drive 5tb)\b/i, src: "/catalog/google-drive.svg", label: "Google Drive" },
  { pattern: /\bgoogle cloud\b/i, src: "/catalog/google-cloud.svg", label: "Google Cloud" },
  { pattern: /\bgoogle\b/i, src: "/catalog/google-cloud.svg", label: "Google" },
  { pattern: /\b(kiro|aws|amazon web services)\b/i, src: "/catalog/aws.svg", label: "Amazon Web Services" },
  { pattern: /\bscribd\b/i, src: "/catalog/scribd.svg", label: "Scribd" },
  { pattern: /\bxbox\b/i, src: "/catalog/xbox.svg", label: "Xbox" },
  { pattern: /\bpicsart\b/i, src: "/catalog/picsart.svg", label: "Picsart" },
  { pattern: /\b(icloud|apple)\b/i, src: "/catalog/apple.svg", label: "Apple iCloud" },
  { pattern: /\b(facebook|meta)\b/i, src: "/catalog/meta.svg", label: "Meta" },
  { pattern: /\bproton\s?(mail|vpn)?\b/i, src: "/catalog/protonvpn.svg", label: "Proton" },
];

export function resolveProductArtwork(product: Pick<Product, "name" | "category" | "image_url">): Artwork {
  const supplied = product.image_url?.trim();
  if (supplied?.startsWith("/")) return { src: supplied, label: product.name, kind: "photo" };
  const searchable = `${product.name} ${product.category ?? ""}`;
  const match = artworkRules.find((rule) => rule.pattern.test(searchable));
  return match ? { src: match.src, label: match.label, kind: "logo" } : FALLBACK_ARTWORK;
}

export function ProductArtwork({
  className,
  product,
  tone = "overlay",
}: {
  className?: string;
  product: Pick<Product, "name" | "category" | "image_url" | "warehouse_color">;
  tone?: "media" | "overlay";
}) {
  const primary = resolveProductArtwork(product);
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const artwork = failedSource === primary.src ? FALLBACK_ARTWORK : primary;

  return (
    <div
      className={cn(
        "pointer-events-none absolute inset-0 overflow-hidden bg-[#d8d2c6]",
        className,
      )}
      style={{
        backgroundColor: `color-mix(in srgb, ${product.warehouse_color ?? "#64748b"} 14%, #dcd5c8)`,
      }}
    >
      <img
        alt={`${artwork.label} artwork`}
        className={cn(
          "h-full w-full transition duration-300 group-hover:scale-[1.012]",
          artwork.kind === "logo" ? "object-contain p-[14%]" : "object-cover",
        )}
        decoding="async"
        loading="lazy"
        onError={() => setFailedSource(artwork.src)}
        src={artwork.src}
      />
      <div className={tone === "media" ? "absolute inset-0 bg-[#0a0f1c]/[0.07]" : "absolute inset-0 bg-[linear-gradient(180deg,rgba(10,15,28,0.08)_0%,rgba(10,15,28,0.22)_42%,rgba(10,15,28,0.94)_100%)]"} />
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-0 z-20 w-1.5 shadow-[2px_0_12px_rgba(0,0,0,0.24)]"
        style={{ backgroundColor: product.warehouse_color ?? "#64748b" }}
      />
    </div>
  );
}
