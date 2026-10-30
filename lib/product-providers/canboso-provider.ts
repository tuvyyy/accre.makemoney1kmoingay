import { env } from "@/lib/env";
import { createBuyerV2Provider } from "./buyer-v2-provider";

export const canbosoProvider = createBuyerV2Provider({
  code: "CANBOSO", name: "Bảo Thắng", apiKey: env.canbosoApiKey, baseUrl: env.canbosoApiBaseUrl,
});
