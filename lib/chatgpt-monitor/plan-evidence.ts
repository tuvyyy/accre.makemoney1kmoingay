import type { PlanObservation } from "./types";

// Evidence must come from the signed-in Account settings, not a marketing/upgrade screen.
// Fail closed when wording changes; an unknown screen is never evidence of losing Plus.
export function parsePlanEvidence(text: string, expectedEmail: string): PlanObservation | null {
  const normalized = text.replace(/\u00a0/g, " ").replace(/\r/g, "");
  const emails = normalized.match(/[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || [];
  if (!emails.some((email) => email.toLowerCase() === expectedEmail.toLowerCase())) return null;
  const lines = normalized.split("\n").map((line) => line.trim()).filter(Boolean);
  const plans = new Set<PlanObservation["plan"]>();
  // Account settings also show the paid plan as a heading plus this confirmation.
  // Requiring both avoids counting an upsell card or a feature comparison.
  for (const paid of ["Plus", "Pro"] as const) {
    if (lines.some((line) => new RegExp(`^ChatGPT ${paid}$`, "i").test(line))
      && new RegExp(`Thanks for subscribing to ChatGPT ${paid}[! .]`, "i").test(normalized)) plans.add(paid.toUpperCase() as "PLUS" | "PRO");
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const marker = /^(?:(?:your|current) plan|subscription(?: plan)?|gói (?:của bạn|hiện tại)|đăng ký)$/i;
    const planName = /^(?:ChatGPT\s+)?(Plus|Pro|Free)(?:\s+plan)?$/i;
    let candidate: string | undefined;
    if (marker.test(line)) candidate = lines[i + 1]?.match(planName)?.[1];
    const inline = line.match(/^(?:(?:your|current) plan|subscription(?: plan)?|gói (?:của bạn|hiện tại))\s*[:：]\s*(?:ChatGPT\s+)?(Plus|Pro|Free)$/i);
    candidate ??= inline?.[1];
    if (planName.test(line) && /^(?:your current plan|current plan|gói hiện tại)$/i.test(lines[i + 1] || "")) candidate = line.match(planName)?.[1];
    if (candidate) plans.add(candidate.toUpperCase() as PlanObservation["plan"]);
  }
  if (plans.size !== 1) return null;
  const plan = [...plans][0];
  let periodEnd: string | null = null;
  let periodKind: PlanObservation["periodKind"] = null;
  if (plan !== "FREE") {
    for (const line of lines) {
      // Only an explicit dated billing sentence. No token expiry or assumed month length.
      const match = line.match(/^(?:your (?:plan|subscription)\s+)?(renews on|next billing date|expires on|ends on)\s*:?\s*((?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},?\s+\d{4}|\d{4}-\d{2}-\d{2})\.?$/i);
      if (!match) continue;
      const parsed = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(match[2]) ? `${match[2]}T00:00:00.000Z` : `${match[2]} UTC`);
      if (!Number.isFinite(parsed)) continue;
      periodEnd = new Date(parsed).toISOString();
      periodKind = /renew|billing/i.test(match[1]) ? "RENEWAL" : "EXPIRY";
      break;
    }
  }
  return { plan, periodEnd, periodKind };
}

export function isPlanLost(previous: string | null, next: string) {
  return (previous === "PLUS" || previous === "PRO") && next === "FREE";
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

// Reads the signed-in account's own entitlement JSON (the data behind Settings →
// Account/Billing). Only a personal account whose session email matches counts;
// anything unexpected returns null so the caller falls back to the settings UI.
export function parseEntitlement(raw: unknown, expectedEmail: string): PlanObservation | null {
  if (!isRecord(raw) || typeof raw.email !== "string" || raw.email.toLowerCase() !== expectedEmail.toLowerCase()) return null;
  const accounts = isRecord(raw.accounts) && isRecord(raw.accounts.accounts) ? raw.accounts.accounts : null;
  if (!accounts) return null;
  const entries = Object.entries(accounts).filter((entry): entry is [string, Record<string, unknown>] => isRecord(entry[1]));
  const personal = entries.filter(([, value]) => isRecord(value.account) && value.account.structure === "personal");
  const chosen = (personal.length === 1 ? personal[0] : entries.find(([key]) => key === "default"))?.[1];
  if (!chosen || !isRecord(chosen.account) || !isRecord(chosen.entitlement)) return null;
  const planType = String(chosen.account.plan_type ?? "").toLowerCase();
  const entitlement = chosen.entitlement;
  const subscription = String(entitlement.subscription_plan ?? "").toLowerCase();
  const active = entitlement.has_active_subscription;
  if (typeof active !== "boolean") return null;
  let plan: PlanObservation["plan"] | null = null;
  if (active && (planType === "pro" || /pro/.test(subscription))) plan = "PRO";
  else if (active && (planType === "plus" || /plus/.test(subscription))) plan = "PLUS";
  else if (!active && (planType === "free" || planType === "")) plan = "FREE";
  if (!plan) return null; // Team/enterprise/unknown plans are not guessed.
  if (plan === "FREE") return { plan, periodEnd: null, periodKind: null };
  const end = typeof entitlement.expires_at === "string" ? Date.parse(entitlement.expires_at) : NaN;
  const renew = isRecord(chosen.last_active_subscription) ? chosen.last_active_subscription.will_renew : entitlement.will_renew;
  return {
    plan,
    periodEnd: Number.isFinite(end) ? new Date(end).toISOString() : null,
    periodKind: !Number.isFinite(end) ? null : renew === true ? "RENEWAL" : renew === false ? "EXPIRY" : null,
  };
}
