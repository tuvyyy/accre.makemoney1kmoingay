import { describe, expect, it } from "vitest";
// Local script is ESM JavaScript; it has no application/runtime dependencies.
// @ts-expect-error Standalone local .mjs helper has no declaration file.
import { inspectSessionMetadata, assessCandidates } from "../scripts/chatgpt-session-lab-core.mjs";

describe("experimental session evidence", () => {
  const secret = "test-run-only";
  const metadata = (current: string) => ({ sessions: ["a", "b", "owner"].map((id) => ({
    id, is_current: id === current,
    browser: "Chrome", login_time: "same-time", accessToken: "must-not-be-recorded",
    email: "private@example.invalid",
  })) });
  const snapshot = (role: string) => inspectSessionMetadata(metadata(role), secret).snapshots[0];

  it("uses distinct identifiers rather than identical browser/time labels and remains a candidate", () => {
    const result = assessCandidates({ A: snapshot("a"), B: snapshot("b"), OWNER: snapshot("owner") });
    expect(result.state).toBe("CANDIDATE_ONLY");
    expect(result.candidates.A).not.toBe(result.candidates.B);
  });

  it("does not retain raw IDs, tokens, or email values", () => {
    const output = JSON.stringify(inspectSessionMetadata(metadata("a"), secret));
    expect(output).not.toContain('"a"');
    expect(output).not.toContain("must-not-be-recorded");
    expect(output).not.toContain("private@example.invalid");
    expect(output).not.toContain("same-time");
  });

  it("will not accept a shared account identifier as a per-context identity", () => {
    const common = snapshot("a");
    expect(assessCandidates({ A: common, B: common, OWNER: common }).state).toBe("INCONCLUSIVE");
  });

  it("rejects lists from different accounts or incomplete observations", () => {
    const owner = snapshot("owner");
    expect(assessCandidates({ A: snapshot("a"), B: snapshot("b"), OWNER: { ...owner, ids: [...owner.ids, "extra"] } }).state).toBe("INCONCLUSIVE");
    expect(assessCandidates({ A: snapshot("a") }).state).toBe("INCONCLUSIVE");
  });

  it.each([
    { sessions: [{ id: "a", is_current: true }, { id: "b", is_current: true }] },
    { sessions: [{ id: "a", is_current: true }, { id: "a", is_current: false }] },
    { sessions: [{ id: "a", is_current: true }, { id: "b" }] },
    { sessions: [{ id: "a", is_current: "true" }] },
    { sessions: [{ id: "a", is_current: false }] },
    { user: { id: "account-id" }, accessToken: "secret" },
  ])("fails closed for ambiguous or unsupported payloads", (payload) => {
    expect(inspectSessionMetadata(payload, secret).snapshots).toEqual([]);
  });

  it("uses a different hash for each experiment, preventing cross-run identifiers", () => {
    expect(inspectSessionMetadata(metadata("a"), "run-one").snapshots[0].current)
      .not.toBe(inspectSessionMetadata(metadata("a"), "run-two").snapshots[0].current);
  });
});
