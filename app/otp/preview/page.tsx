import { notFound } from "next/navigation";
import { OtpPreviewHarness, type PreviewState } from "@/components/otp/OtpPreviewHarness";

export const dynamic = "force-dynamic";

const DAY = 86_400_000;

function previewSnapshot(state: string, now: number) {
  const iso = (offset: number) => new Date(now + offset).toISOString();
  const grant = { status: "ACTIVE", account_status: "ACTIVE", label: null, assigned_at: iso(-10 * DAY) };
  const grants = state === "empty" ? [] : [
    { ...grant, id: "plus", email: "plus.dang-dung@preview.test", expires_at: iso(20 * DAY),
      plus: { plan: "PLUS" as const, period_end: iso(31 * DAY), checked_at: iso(-2 * 3_600_000) } },
    { ...grant, id: "soon", email: "sap-het-han@preview.test", expires_at: iso(2 * DAY),
      plus: { plan: "PLUS" as const, period_end: null, checked_at: iso(-30 * 60_000) } },
    { ...grant, id: "free", email: "het-plus@preview.test", expires_at: iso(15 * DAY),
      plus: { plan: "FREE" as const, period_end: null, checked_at: iso(-3_600_000) } },
    { ...grant, id: "expired", email: "da-het-han@preview.test", expires_at: iso(-DAY), plus: null },
  ];
  return { now, grants };
}

// Local development only: /otp/preview?state=accounts|empty|limited|error
export default async function OtpPreviewPage(props: { searchParams: Promise<{ state?: string }> }) {
  if (process.env.NODE_ENV !== "development" || process.env.VERCEL) notFound();
  const { state: raw } = await props.searchParams;
  const state: PreviewState = raw === "empty" || raw === "limited" || raw === "error" ? raw : "accounts";
  return <OtpPreviewHarness initialState={state} snapshot={previewSnapshot("accounts", new Date().getTime())} />;
}
