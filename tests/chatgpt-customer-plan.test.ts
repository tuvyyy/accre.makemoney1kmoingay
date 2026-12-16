import { describe, expect, it } from "vitest";
import { customerPlanDisplay } from "@/lib/chatgpt-monitor/customer-plan-display";

const now = Date.parse("2026-12-12T03:00:00Z");
const checked_at = "2026-12-12T01:30:00Z";

describe("customer Plus status", () => {
  it("shows the Plus end date and last update in Vietnam time", () => {
    const display = customerPlanDisplay({ plan: "PLUS", period_end: "2027-01-12T00:00:00Z", checked_at }, now);
    expect(display).toMatchObject({ title: "Gói ChatGPT Plus", value: "Đến 12/01/2027", tone: "active" });
    expect(display?.checked).toBe("Cập nhật 08:30 12/12");
  });
  it("shows an active plan without a date when the page gave none", () => {
    expect(customerPlanDisplay({ plan: "PLUS", period_end: null, checked_at }, now)?.value).toBe("Đang hoạt động");
    expect(customerPlanDisplay({ plan: "PRO", period_end: null, checked_at }, now)?.title).toBe("Gói ChatGPT Pro");
  });
  it("only reports lost Plus when a check confirmed Free", () => {
    expect(customerPlanDisplay({ plan: "FREE", period_end: null, checked_at }, now)).toMatchObject({ value: "Đã hết", tone: "expired" });
    expect(customerPlanDisplay({ plan: "PLUS", period_end: "2026-12-01T00:00:00Z", checked_at }, now)).toMatchObject({ value: "Đang cập nhật", tone: "muted" });
  });
  it("hides the row until a check has succeeded", () => {
    expect(customerPlanDisplay(null, now)).toBeNull();
    expect(customerPlanDisplay({ plan: null, period_end: null, checked_at: null }, now)).toBeNull();
    expect(customerPlanDisplay({ plan: "PLUS", period_end: null, checked_at: null }, now)).toBeNull();
  });
});
