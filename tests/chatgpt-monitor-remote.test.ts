import { describe, expect, it } from "vitest";
import { signMonitorRequest, validMonitorSignature } from "@/lib/chatgpt-monitor/worker-auth";
import { parseFinishBody, parseHeartbeatBody } from "@/lib/chatgpt-monitor/remote-protocol";

const secret = "s".repeat(48);
const now = Date.parse("2026-12-12T05:00:00Z");
const id = "11111111-1111-4111-8111-111111111111";
const job = { accountId: id, revision: id, leaseToken: id };

describe("monitor worker signature", () => {
  const body = JSON.stringify({ hello: "world" });
  const signed = new Headers(signMonitorRequest(secret, "finish", body, now));
  it("accepts the exact action and body within the time window", () => {
    expect(validMonitorSignature(signed, secret, "finish", body, now)).toBe(true);
    expect(validMonitorSignature(signed, secret, "finish", body, now + 110_000)).toBe(true);
  });
  it("rejects a different action, body, secret, old timestamp or short secret", () => {
    expect(validMonitorSignature(signed, secret, "claim", body, now)).toBe(false);
    expect(validMonitorSignature(signed, secret, "finish", body + " ", now)).toBe(false);
    expect(validMonitorSignature(signed, "t".repeat(48), "finish", body, now)).toBe(false);
    expect(validMonitorSignature(signed, secret, "finish", body, now + 130_000)).toBe(false);
    expect(validMonitorSignature(new Headers(signMonitorRequest("short", "finish", body, now)), "short", "finish", body, now)).toBe(false);
    expect(validMonitorSignature(new Headers(), secret, "finish", body, now)).toBe(false);
  });
});

describe("monitor finish payload", () => {
  it("keeps only allow-listed result fields", () => {
    expect(parseFinishBody({ job, result: { ok: true, observation: { plan: "PLUS", periodEnd: "2027-01-12T10:00:00Z", periodKind: "RENEWAL", extra: 1 }, storageState: { cookies: [] } } }))
      .toEqual({ job, result: { ok: true, observation: { plan: "PLUS", periodEnd: "2027-01-12T10:00:00.000Z", periodKind: "RENEWAL" }, storageState: { cookies: [] } } });
    expect(parseFinishBody({ job, result: { ok: false, error: "VERIFICATION_REQUIRED", diagnostics: { stage: "EMAIL" } } }))
      .toEqual({ job, result: { ok: false, error: "VERIFICATION_REQUIRED" } });
  });
  it("rejects malformed jobs and results", () => {
    expect(parseFinishBody({ job: { ...job, accountId: "x" }, result: { ok: false, error: "TIMEOUT" } })).toBeNull();
    expect(parseFinishBody({ job, result: { ok: false, error: "DROP TABLE" } })).toBeNull();
    expect(parseFinishBody({ job, result: { ok: true, observation: { plan: "TEAM", periodEnd: null, periodKind: null }, storageState: {} } })).toBeNull();
    expect(parseFinishBody({ job, result: { ok: true, observation: { plan: "PLUS", periodEnd: "soon", periodKind: null }, storageState: {} } })).toBeNull();
    expect(parseFinishBody({ job, result: { ok: true, observation: { plan: "PLUS", periodEnd: null, periodKind: null } } })).toBeNull();
  });
  it("validates heartbeats", () => {
    expect(parseHeartbeatBody({ id: "chatgpt-DESKTOP-1", status: "READY" })).toEqual({ id: "chatgpt-DESKTOP-1", status: "READY" });
    expect(parseHeartbeatBody({ id: "a b", status: "READY" })).toBeNull();
    expect(parseHeartbeatBody({ id: "x", status: "HACKED" })).toBeNull();
  });
});
