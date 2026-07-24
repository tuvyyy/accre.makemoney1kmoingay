import { NextResponse } from "next/server";
import {
  verifyPayOSWebhook,
} from "@/lib/payments/payos-service";
import { enforceRequestBodyLimit } from "@/lib/security/request";
import { confirmPaymentAndCreateFulfillmentJob } from "@/lib/services/payment-processing-service";

export async function POST(request: Request) {
  const tooLarge = enforceRequestBodyLimit(request, 64 * 1024);
  if (tooLarge) return tooLarge;
  let payload: unknown;

  try {
    payload = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, message: "Invalid JSON body." },
      { status: 400 },
    );
  }

  let verifiedData;

  try {
    verifiedData = await verifyPayOSWebhook(payload);
  } catch (error) {
    console.error("payOS webhook verify failed", error);

    return NextResponse.json(
      { ok: false, message: "Invalid payOS webhook signature." },
      { status: 400 },
    );
  }

  try {
    const result = await confirmPaymentAndCreateFulfillmentJob({
      amount: verifiedData.amount,
      description: verifiedData.description,
      payosOrderCode: verifiedData.orderCode,
      providerCode: "PAYOS",
      rawPayload: payload,
      transactionId: verifiedData.reference,
      verifiedPayOSData: verifiedData,
    });

    return NextResponse.json({
      ok: true,
      result,
    });
  } catch (error) {
    console.error("payOS webhook processing failed", error);

    return NextResponse.json(
      { ok: false, message: "Webhook processing failed." },
      { status: 500 },
    );
  }
}
