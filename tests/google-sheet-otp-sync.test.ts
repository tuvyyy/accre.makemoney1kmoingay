import { describe, expect, it } from "vitest";
import {
  GoogleSheetSyncInputError,
  isAccShareType,
  normalizeSheetAccountStatus,
  normalizeSheetDate,
  normalizeSheetPhone,
  parseGoogleSheetSyncPayload,
} from "@/lib/otp/google-sheet-sync";

describe("google-sheet-otp-sync helpers", () => {
  it("matches only ACC SHARE account types", () => {
    expect(isAccShareType("ACC SHARE")).toBe(true);
    expect(isAccShareType("  acc   share ")).toBe(true);
    expect(isAccShareType("BHF")).toBe(false);
    expect(isAccShareType("BH7D")).toBe(false);
    expect(isAccShareType("")).toBe(false);
    expect(isAccShareType(null)).toBe(false);
  });

  it("normalizes Vietnamese and ISO dates", () => {
    expect(normalizeSheetDate("26/10/2026")).toBe("2026-10-26");
    expect(normalizeSheetDate("3/11/2026")).toBe("2026-11-03");
    expect(normalizeSheetDate("2026-11-22")).toBe("2026-11-22");
    expect(normalizeSheetDate("31/02/2026")).toBeNull();
    expect(normalizeSheetDate("not-a-date")).toBeNull();
  });

  it("normalizes Vietnam phone numbers including leading-zero stripped by Sheets", () => {
    expect(normalizeSheetPhone("0901234567")).toBe("0901234567");
    expect(normalizeSheetPhone("+84 901 234 567")).toBe("0901234567");
    expect(normalizeSheetPhone("84901234567")).toBe("0901234567");
    expect(normalizeSheetPhone(901234567)).toBe("0901234567");
    expect(normalizeSheetPhone("901234567")).toBe("0901234567");
    expect(normalizeSheetPhone("Bích Nhi - 0901.234.567")).toBe("0901234567");
    expect(normalizeSheetPhone("Bích Nhi")).toBeNull();
  });

  it("maps Sống / Đi status labels cleanly", () => {
    expect(normalizeSheetAccountStatus("Sống")).toBe("ACTIVE");
    expect(normalizeSheetAccountStatus("Đi")).toBe("DEAD");
    expect(normalizeSheetAccountStatus("Die")).toBe("DEAD");
    expect(normalizeSheetAccountStatus("Tạm dừng")).toBe("DISABLED");
    expect(normalizeSheetAccountStatus("")).toBe("ACTIVE");
  });

  it("validates payload structure and rejects invalid shapes", () => {
    expect(() => parseGoogleSheetSyncPayload(null)).toThrow(GoogleSheetSyncInputError);
    expect(() => parseGoogleSheetSyncPayload({ accounts: "bad" })).toThrow(GoogleSheetSyncInputError);

    const parsed = parseGoogleSheetSyncPayload({
      sheetName: "GPT PLUS",
      revokeMissingGrants: true,
      accounts: [
        {
          email: "share@example.com",
          accountType: "ACC SHARE",
          status: "Sống",
          recordedOn: "26/10/2026",
          grants: [{ customerName: "Trang", phone: "0901234567", startsOn: "2026-11-19", endsOn: "2026-12-19" }],
        },
      ],
    });
    expect(parsed.sheetName).toBe("GPT PLUS");
    expect(parsed.revokeMissingGrants).toBe(true);
    expect(parsed.accounts).toHaveLength(1);
    expect(parsed.accounts[0].grants[0].phone).toBe("0901234567");
  });
});
