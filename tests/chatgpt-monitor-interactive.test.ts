import { describe, expect, it } from "vitest";
import { parseInteractiveControl } from "@/lib/chatgpt-monitor/interactive-control";

describe("interactive connection handoff", () => {
  it("accepts standard JSON and PowerShell UTF-8 BOM signals", () => {
    expect(parseInteractiveControl('{"action":"check","nonce":"first"}')).toBe("check");
    expect(parseInteractiveControl('\uFEFF{"action":"check","nonce":"windows"}\r\n')).toBe("check");
    expect(parseInteractiveControl('{"action":"cancel"}')).toBe("cancel");
  });
  it("ignores partial, malformed, oversized and unknown messages", () => {
    for (const value of ["", "{", "\uFEFF", "null", "[]", "true", '{"action":"unknown"}', 'x'.repeat(1025)]) expect(parseInteractiveControl(value)).toBeNull();
  });
});
