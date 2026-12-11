import { describe, expect, it } from "vitest";
import { soldLabel, stockLabel } from "@/lib/product-stats";

describe("soldLabel", () => {
  it("hides zero or unknown sales", () => {
    expect(soldLabel(0)).toBeNull();
    expect(soldLabel(null)).toBeNull();
    expect(soldLabel(undefined)).toBeNull();
  });
  it("formats counts", () => {
    expect(soldLabel(7)).toBe("Đã bán 7");
    expect(soldLabel(1000)).toBe("Đã bán 1k");
    expect(soldLabel(1250)).toBe("Đã bán 1,3k");
    expect(soldLabel(15400)).toBe("Đã bán 15k");
  });
});

describe("stockLabel", () => {
  const base = { stock_known: true, stock_status: "AVAILABLE" };
  it("hides unknown or sold-out stock", () => {
    expect(stockLabel({ ...base, stock_known: false, stock_quantity: 4 })).toBeNull();
    expect(stockLabel({ ...base, stock_quantity: null })).toBeNull();
    expect(stockLabel({ ...base, stock_quantity: 0 })).toBeNull();
    expect(stockLabel({ ...base, stock_status: "OUT_OF_STOCK", stock_quantity: 9 })).toBeNull();
  });
  it("highlights low stock and caps large numbers", () => {
    expect(stockLabel({ ...base, stock_quantity: 3 })).toEqual({ text: "Chỉ còn 3", low: true });
    expect(stockLabel({ ...base, stock_quantity: 12 })).toEqual({ text: "Còn 12", low: false });
    expect(stockLabel({ ...base, stock_quantity: 450 })).toEqual({ text: "Còn 99+", low: false });
  });
});
