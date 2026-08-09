import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  statements: [] as Array<{ text: string; values: unknown[] }>,
  handler: (() => []) as (text: string, values: unknown[]) => unknown[],
}));

vi.mock("@/lib/database", () => ({
  database: () => {
    const sql = async (strings: TemplateStringsArray, ...values: unknown[]) => {
      const text = strings.join("?").replace(/\s+/g, " ").trim();
      mocks.statements.push({ text, values });
      return mocks.handler(text, values);
    };
    return sql;
  },
}));

import { privacyHash } from "@/lib/security/audit";
import { resolveTrackingContext, trackingCookieNames } from "@/lib/tracking/visitor";

const VISITOR_ID = "11111111-1111-4111-8111-111111111111";
const SESSION_ID = "22222222-2222-4222-8222-222222222222";

describe("visitor identity lifecycle", () => {
  beforeEach(() => {
    mocks.statements.length = 0;
    mocks.handler = () => [];
  });

  it("creates one visitor and one session on an anonymous first visit", async () => {
    const result = await resolveTrackingContext(new Request("http://localhost/products", {
      headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0) Chrome/124.0", "x-forwarded-for": "203.0.113.10" },
    }), { landingPath: "/products" });

    expect(result.context.visitorId).toMatch(/^[0-9a-f-]{36}$/);
    expect(result.context.sessionId).toMatch(/^[0-9a-f-]{36}$/);
    expect(mocks.statements.filter((item) => item.text.includes("insert into private.visitors"))).toHaveLength(1);
    expect(mocks.statements.filter((item) => item.text.includes("insert into private.visitor_sessions"))).toHaveLength(1);
  });

  it("reuses an active visitor and session", async () => {
    mocks.handler = (text) => {
      if (text.includes("update private.visitors")) return [{ id: VISITOR_ID }];
      if (text.includes("update private.visitor_sessions") && text.includes("set last_seen_at")) return [{ id: SESSION_ID }];
      return [];
    };
    const result = await resolveTrackingContext(new Request("http://localhost/products", {
      headers: { cookie: `${trackingCookieNames.visitor}=${VISITOR_ID}; ${trackingCookieNames.session}=${SESSION_ID}` },
    }));
    expect(result.context).toMatchObject({ visitorId: VISITOR_ID, sessionId: SESSION_ID });
    expect(mocks.statements.some((item) => item.text.includes("insert into private.visitors"))).toBe(false);
    expect(mocks.statements.some((item) => item.text.includes("insert into private.visitor_sessions"))).toBe(false);
  });

  it("creates a new session for the same visitor after inactivity", async () => {
    mocks.handler = (text) => text.includes("update private.visitors") ? [{ id: VISITOR_ID }] : [];
    const result = await resolveTrackingContext(new Request("http://localhost/products", {
      headers: { cookie: `${trackingCookieNames.visitor}=${VISITOR_ID}; ${trackingCookieNames.session}=${SESSION_ID}` },
    }));
    expect(result.context.visitorId).toBe(VISITOR_ID);
    expect(result.context.sessionId).not.toBe(SESSION_ID);
    expect(mocks.statements.some((item) => item.text.includes("set ended_at"))).toBe(true);
    expect(mocks.statements.some((item) => item.text.includes("insert into private.visitor_sessions"))).toBe(true);
  });

  it("persists only hashes rather than the raw IP address", async () => {
    const rawIp = "203.0.113.77";
    await resolveTrackingContext(new Request("http://localhost/products", {
      headers: { "x-forwarded-for": rawIp, "user-agent": "test-agent" },
    }));
    const values = mocks.statements.flatMap((item) => item.values);
    expect(values).not.toContain(rawIp);
    expect(values).toContain(privacyHash(rawIp));
    expect(values).toContain(privacyHash("test-agent"));
  });
});
