import { describe, expect, it } from "vitest";
import { parseProviderBalancePayload } from "@/lib/services/provider-balance-parser";

describe("provider balance parser", () => {
  it("maps a documented VND wallet balance to vndAmount", () => {
    expect(parseProviderBalancePayload({
      balance: 12_852,
      balanceText: "12.852 VND",
      walletCurrency: "VND",
    })).toEqual({ amount: 12_852, amountText: "12.852 VND", currency: "VND", vndAmount: 12_852 });
  });

  it("keeps a USDT wallet separate from VND", () => {
    expect(parseProviderBalancePayload({
      balance: 1.8,
      balanceText: "1.80 USDT",
      walletCurrency: "USDT",
    })).toEqual({ amount: 1.8, amountText: "1.80 USDT", currency: "USDT", vndAmount: undefined });
  });

  it("recognizes an explicit secondary VND balance", () => {
    expect(parseProviderBalancePayload({
      balance: 2,
      balanceText: "2.00 USDT",
      balance_vnd: 35_000,
      walletCurrency: "USDT",
    })).toMatchObject({ amount: 2, currency: "USDT", vndAmount: 35_000 });
  });

  it("can recover a VND-only display response", () => {
    expect(parseProviderBalancePayload({ balanceText: "21.252 VND" })).toEqual({
      amount: undefined,
      amountText: "21.252 VND",
      currency: "VND",
      vndAmount: 21_252,
    });
  });
});
