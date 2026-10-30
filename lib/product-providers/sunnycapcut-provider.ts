import { env } from "@/lib/env";
import { createBuyerV2Provider } from "./buyer-v2-provider";

export const sunnycapcutProvider = createBuyerV2Provider({
  code: "SUNNYCAPCUT", name: "Sunnycapcut", apiKey: env.sunnycapcutApiKey, baseUrl: env.sunnycapcutApiBaseUrl,
});
