import { describe, expect, it } from "vitest";
import { renderTelegramPaymentQr } from "@/lib/telegram/payment-qr";

describe("Telegram PayOS QR", () => {
  it("renders a real PNG from the PayOS QR payload", async () => {
    const image = await renderTelegramPaymentQr("00020101021238570010A000000727012700069704220113TESTACCOUNT0208QRIBFTTA53037045405550005802VN6304ABCD");
    expect(image).toBeInstanceOf(Buffer);
    expect(image?.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    expect(image?.length).toBeGreaterThan(1_000);
  });

  it("rejects empty and oversized payloads", async () => {
    await expect(renderTelegramPaymentQr(" ")).resolves.toBeNull();
    await expect(renderTelegramPaymentQr("x".repeat(4097))).resolves.toBeNull();
  });
});
