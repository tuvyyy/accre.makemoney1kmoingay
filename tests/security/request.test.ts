import { describe, expect, it } from "vitest";
import { enforceSameOrigin } from "@/lib/security/request";

describe("request origin protection", () => {
  it("blocks a cross-origin state-changing request", () => {
    const request = new Request("http://localhost:3000/api/orders", {
      method: "POST",
      headers: { host: "localhost:3000", origin: "https://attacker.example" },
    });
    expect(enforceSameOrigin(request)?.status).toBe(403);
  });

  it("allows a matching development origin", () => {
    const request = new Request("http://localhost:3000/api/orders", {
      method: "POST",
      headers: { host: "localhost:3000", origin: "http://localhost:3000" },
    });
    expect(enforceSameOrigin(request)).toBeNull();
  });
});
