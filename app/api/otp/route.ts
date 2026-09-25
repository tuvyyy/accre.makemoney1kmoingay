import { NextResponse } from "next/server";
import { requestPublicOtp } from "@/lib/otp/authorization";
import { clientAddress, enforceRequestBodyLimit } from "@/lib/security/request";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const sizeFailure = enforceRequestBodyLimit(request, 10_000);
  if (sizeFailure) return sizeFailure;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "INVALID_INPUT", message: "Dữ liệu gửi lên không hợp lệ." },
      {
        status: 400,
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
          "Pragma": "no-cache",
        },
      },
    );
  }

  const rawEmail = (body as { email?: unknown })?.email;
  const ip = clientAddress(request);
  const userAgent = request.headers.get("user-agent");

  const result = await requestPublicOtp({
    rawEmail,
    context: { ip, userAgent },
  });

  if (!result.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: result.error,
        message: result.message,
        retryAfter: result.retryAfter,
      },
      {
        status: result.status,
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
          "Pragma": "no-cache",
        },
      },
    );
  }

  return NextResponse.json(
    {
      code: result.code,
      secondsRemaining: result.secondsRemaining,
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
        "Pragma": "no-cache",
      },
    },
  );
}
