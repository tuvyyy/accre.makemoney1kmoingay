import { canbosoProvider } from "@/lib/product-providers/canboso-provider";
import { manualProvider } from "@/lib/product-providers/manual-provider";
import { sunnycapcutProvider } from "@/lib/product-providers/sunnycapcut-provider";
import { nasteleProvider } from "@/lib/product-providers/nastele-provider";
import { roboticvnProvider } from "@/lib/product-providers/roboticvn-provider";
import { isProviderDisconnected } from "@/lib/product-providers/disconnected";
import type { ProductProviderAdapter } from "@/lib/product-providers/types";

export function getProductProviderAdapter(
  providerCode: string,
): ProductProviderAdapter {
  const normalized = providerCode.trim().toUpperCase();
  if (isProviderDisconnected(normalized)) throw new Error(`Kết nối API kho ${normalized} đã được gỡ.`);

  if (normalized === "MANUAL") {
    return manualProvider;
  }

  if (normalized === "CANBOSO") {
    return canbosoProvider;
  }

  if (normalized === "SUNNYCAPCUT") return sunnycapcutProvider;
  if (normalized === "NASTELE") return nasteleProvider;
  if (normalized === "ROBOTICVN") return roboticvnProvider;
  throw new Error(`Không hỗ trợ provider ${providerCode}`);
}

export type {
  FulfillmentInput,
  FulfillmentResult,
  ProductProviderAdapter,
} from "@/lib/product-providers/types";
