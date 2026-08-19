import "server-only";
import QRCode from "qrcode";

const MAX_QR_PAYLOAD_LENGTH = 4096;

export async function renderTelegramPaymentQr(payload: string | null | undefined) {
  const value = payload?.trim();
  if (!value || value.length > MAX_QR_PAYLOAD_LENGTH) return null;

  return QRCode.toBuffer(value, {
    type: "png",
    // Telegram recompresses photos. A 1024px source with a full quiet zone
    // keeps the VietQR modules crisp enough for banking apps after delivery.
    width: 1024,
    margin: 4,
    errorCorrectionLevel: "M",
    color: { dark: "#08101f", light: "#ffffff" },
  });
}
