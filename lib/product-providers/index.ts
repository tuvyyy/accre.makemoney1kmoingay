import { blackhatworldProvider } from "@/lib/product-providers/blackhatworld-provider";
import { canbosoProvider } from "@/lib/product-providers/canboso-provider";
import { hatdeProvider } from "@/lib/product-providers/hatde-provider";
import { hsoulzProvider } from "@/lib/product-providers/hsoulz-provider";
import { gptGiaReProvider } from "@/lib/product-providers/gpt-gia-re-provider";
import { manualProvider } from "@/lib/product-providers/manual-provider";
import { hitMeowProvider } from "@/lib/product-providers/hit-meow-provider";
import { lehaiPremiumProvider } from "@/lib/product-providers/lehai-premium-provider";
import { quanCanbosoProvider } from "@/lib/product-providers/quan-canboso-provider";
import { vhCanbosoProvider } from "@/lib/product-providers/vh-canboso-provider";
import { sumistoreProvider } from "@/lib/product-providers/sumistore-provider";
import { viotpProvider } from "@/lib/product-providers/viotp-provider";
import type { ProductProviderAdapter } from "@/lib/product-providers/types";

export function getProductProviderAdapter(
  providerCode: string,
): ProductProviderAdapter {
  const normalized = providerCode.trim().toUpperCase();

  if (normalized === "MANUAL") {
    return manualProvider;
  }

  if (normalized === "SUMISTORE") {
    return sumistoreProvider;
  }

  if (normalized === "HATDE" || normalized === "HATDESHOP") {
    return hatdeProvider;
  }

  if (normalized === "CANBOSO") {
    return canbosoProvider;
  }

  if (normalized === "QUAN_CANBOSO") {
    return quanCanbosoProvider;
  }

  if (normalized === "VH_CANBOSO") {
    return vhCanbosoProvider;
  }

  if (normalized === "GPT_GIA_RE") {
    return gptGiaReProvider;
  }

  if (normalized === "HIT_MEOW") {
    return hitMeowProvider;
  }

  if (normalized === "LEHAI_PREMIUM") {
    return lehaiPremiumProvider;
  }

  if (normalized === "VIOTP") {
    return viotpProvider;
  }

  if (normalized === "BLACKHATWORLD" || normalized === "BHW") {
    return blackhatworldProvider;
  }

  if (normalized === "HSOULZ") {
    return hsoulzProvider;
  }

  throw new Error(`Không hỗ trợ provider ${providerCode}`);
}

export type {
  FulfillmentInput,
  FulfillmentResult,
  ProductProviderAdapter,
} from "@/lib/product-providers/types";
