import { afterEach, describe, expect, it, vi } from "vitest";
import { enforceSameOrigin } from "@/lib/security/request";
import { env } from "@/lib/env";

const originalAppUrl = env.appUrl;
afterEach(() => { env.appUrl = originalAppUrl; vi.unstubAllEnvs(); });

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

  it("accepts the local preview host even when the configured app URL is blank", () => {
    vi.stubEnv("NODE_ENV", "development");
    env.appUrl = "";
    expect(enforceSameOrigin(new Request("http://127.0.0.1:3017/api/auth/register", {
      method: "POST", headers: { host: "127.0.0.1:3017", origin: "http://127.0.0.1:3017" },
    }))).toBeNull();
    expect(enforceSameOrigin(new Request("http://127.0.0.1:3017/api/auth/register", {
      method: "POST", headers: { host: "127.0.0.1:3017", origin: "http://127.0.0.1:3018" },
    }))?.status).toBe(403);
  });

  it("keeps production bound to the configured HTTPS host", () => {
    vi.stubEnv("NODE_ENV", "production");
    env.appUrl = "https://shop.example";
    const request = (origin: string) => new Request("https://shop.example/api/auth/register", {
      method: "POST", headers: { host: "spoofed.example", origin },
    });
    expect(enforceSameOrigin(request("https://shop.example"))).toBeNull();
    for (const origin of ["http://shop.example", "https://attacker.example", "https://shop.example:444", "ftp://shop.example"])
      expect(enforceSameOrigin(request(origin))?.status).toBe(403);
    env.appUrl = "";
    expect(enforceSameOrigin(request("https://shop.example"))?.status).toBe(403);
  });

  it("allows Vercel production domains even when NEXT_PUBLIC_APP_URL defaults to localhost", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "accre.vercel.app");
    env.appUrl = "http://localhost:3000";
    expect(enforceSameOrigin(new Request("https://accre.vercel.app/api/auth/register/availability", {
      method: "POST",
      headers: { host: "accre.vercel.app", origin: "https://accre.vercel.app" },
    }))).toBeNull();
    expect(enforceSameOrigin(new Request("https://accre.vercel.app/api/auth/register/availability", {
      method: "POST",
      headers: { host: "accre.vercel.app", origin: "https://attacker.example" },
    }))?.status).toBe(403);
  });
});
