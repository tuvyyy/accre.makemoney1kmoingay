"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { normalizePhone } from "@/lib/otp/portal-policy";
import { normalizeRegistrationEmail } from "@/lib/auth/registration-email-policy";
import { preauthCsrfHeader } from "./csrf";
import type { RegistrationAvailability } from "@/lib/auth/registration-availability";

type CheckResult = {
  key: string; phone: string | null; email: string | null;
  available: RegistrationAvailability; status: "ready" | "checking" | "error";
};
export type AvailabilityStatus = "idle" | "checking" | "available" | "duplicate" | "error";

export function useRegistrationAvailability({ active, phone, email }: { active: boolean; phone: string; email: string }) {
  const normalizedPhone = normalizePhone(phone);
  const normalizedEmail = normalizeRegistrationEmail(email);
  const key = JSON.stringify([normalizedPhone, normalizedEmail]);
  const [result, setResult] = useState<CheckResult | null>(null);
  const controller = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const check = useCallback(async (): Promise<RegistrationAvailability | null> => {
    if (!active || (!normalizedPhone && !normalizedEmail)) return null;
    if (timer.current) clearTimeout(timer.current);
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    setResult(previous => ({ key, phone: normalizedPhone, email: normalizedEmail,
      available: { phone: previous?.phone === normalizedPhone ? previous.available.phone : null, email: previous?.email === normalizedEmail ? previous.available.email : null },
      status: "checking" }));
    try {
      const payload = JSON.stringify({ ...(normalizedPhone ? { phone: normalizedPhone } : {}), ...(normalizedEmail ? { email: normalizedEmail } : {}) });
      let response = await fetch("/api/auth/register/availability", {
        method: "POST", cache: "no-store", signal: request.signal,
        headers: { "content-type": "application/json", ...(await preauthCsrfHeader(request.signal)) },
        body: payload,
      });
      if (response.status === 403 && !request.signal.aborted) {
        response = await fetch("/api/auth/register/availability", {
          method: "POST", cache: "no-store", signal: request.signal,
          headers: { "content-type": "application/json", ...(await preauthCsrfHeader(request.signal, true)) },
          body: payload,
        });
      }
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.ok || (normalizedPhone && typeof data.available?.phone !== "boolean") || (normalizedEmail && typeof data.available?.email !== "boolean"))
        throw new Error("Availability check failed");
      if (request.signal.aborted) return null;
      const available: RegistrationAvailability = { phone: normalizedPhone ? data.available.phone : null, email: normalizedEmail ? data.available.email : null };
      setResult({ key, phone: normalizedPhone, email: normalizedEmail, available, status: "ready" });
      return available;
    } catch {
      if (!request.signal.aborted) setResult({ key, phone: normalizedPhone, email: normalizedEmail, available: { phone: null, email: null }, status: "error" });
      return null;
    }
  }, [active, normalizedPhone, normalizedEmail, key]);

  useEffect(() => {
    if (active && (normalizedPhone || normalizedEmail)) timer.current = setTimeout(() => { void check(); }, 400);
    return () => { if (timer.current) clearTimeout(timer.current); controller.current?.abort(); };
  }, [active, normalizedPhone, normalizedEmail, check]);

  function fieldStatus(field: "phone" | "email", value: string | null): AvailabilityStatus {
    if (!active || !value) return "idle";
    if (result?.[field] === value && result.available[field] === false) return "duplicate";
    if (result?.key === key && result.status === "error") return "error";
    if (result?.[field] === value && result.status === "ready" && result.available[field] === true) return "available";
    return "checking";
  }

  return {
    phoneStatus: fieldStatus("phone", normalizedPhone), emailStatus: fieldStatus("email", normalizedEmail),
    validPhone: Boolean(normalizedPhone), validEmail: Boolean(normalizedEmail),
    ready: result?.key === key && result.status === "ready", failed: result?.key === key && result.status === "error", check,
  };
}
