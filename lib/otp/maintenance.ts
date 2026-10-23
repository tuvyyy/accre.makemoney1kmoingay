import "server-only";
import { cache } from "react";
import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import { hasAdminPermission } from "@/lib/auth/rbac";

export function otpMaintenanceEnabled() {
  return process.env.OTP_MAINTENANCE_MODE === "true";
}

export const otpMaintenanceAccess = cache(
  async (): Promise<"open" | "preview" | "blocked"> => {
    if (!otpMaintenanceEnabled()) return "open";
    try {
      const admin = await getAdminSession();
      if (
        admin &&
        admin.sessionId !== "dev-bypass" &&
        admin.mfaVerified &&
        hasAdminPermission(admin.role, "settings.write")
      )
        return "preview";
    } catch {
      // An unavailable admin session must never open the customer OTP endpoint.
    }
    return "blocked";
  },
);

export async function requireOtpAvailability() {
  if ((await otpMaintenanceAccess()) !== "blocked") return null;
  return NextResponse.json(
    {
      ok: false,
      error: "OTP_MAINTENANCE",
      message: "Hệ thống đang bảo trì. Vui lòng quay lại sau.",
    },
    {
      status: 503,
      headers: { "Cache-Control": "no-store", "Retry-After": "60" },
    },
  );
}
