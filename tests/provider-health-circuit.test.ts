import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({
  env: {
    providerFulfillmentEnabled: true,
    providerFulfillmentAllowedCodes: [],
  },
}));

import { getProviderFulfillmentBlock } from "@/lib/services/provider-fulfillment-readiness";

describe("provider health_status and circuit breaker readiness", () => {
  it("allows fulfillment when provider is DEGRADED (< 5 consecutive failures)", () => {
    expect(
      getProviderFulfillmentBlock({
        provider_code: "CANBOSO",
        provider_is_active: true,
        provider_health_status: "DEGRADED",
        provider_circuit_open_until: null,
      }),
    ).toBeNull();
  });

  it("blocks fulfillment while circuit breaker cooldown is still active", () => {
    const future = new Date(Date.now() + 10 * 60_000).toISOString();
    expect(
      getProviderFulfillmentBlock({
        provider_code: "CANBOSO",
        provider_is_active: true,
        provider_health_status: "FAIL",
        provider_circuit_open_until: future,
      }),
    ).toMatchObject({ code: "PROVIDER_UNAVAILABLE" });
  });

  it("allows half-open retry automatically once circuit breaker cooldown has expired", () => {
    const past = new Date(Date.now() - 60_000).toISOString();
    expect(
      getProviderFulfillmentBlock({
        provider_code: "CANBOSO",
        provider_is_active: true,
        provider_health_status: "FAIL",
        provider_circuit_open_until: past,
      }),
    ).toBeNull();
  });

  it("still blocks manual hard FAIL without circuit_open_until until admin resets it", () => {
    expect(
      getProviderFulfillmentBlock({
        provider_code: "CANBOSO",
        provider_is_active: true,
        provider_health_status: "FAIL",
        provider_circuit_open_until: null,
      }),
    ).toMatchObject({ code: "PROVIDER_UNAVAILABLE" });
  });
});
