export type SumistoreAccount = {
  email?: unknown;
  password?: unknown;
  raw?: unknown;
  secret?: unknown;
  totp?: unknown;
  two_factor?: unknown;
  twofa?: unknown;
};

export type SumistoreDeliveryPayload = {
  accounts?: SumistoreAccount[];
  raw_accounts?: unknown[];
};

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function accountBlock(account: SumistoreAccount, rawOverride?: string) {
  const raw = text(rawOverride) || text(account.raw);
  const parts = raw ? raw.split("|").map((value) => value.trim()) : [];
  const email = text(account.email) || parts[0] || "";
  const password = text(account.password) || parts[1] || "";
  const twoFactor = text(account.two_factor) || text(account.twofa) || text(account.totp) || text(account.secret) || parts[2] || "";
  const lines = [
    email ? `Email: ${email}` : "",
    password ? `Mật khẩu: ${password}` : "",
    twoFactor ? `2FA: ${twoFactor}` : "",
    raw ? `TXT: ${raw}` : "",
  ].filter(Boolean);

  return lines.join("\n");
}

export function sumistoreDeliveryContent(payload: SumistoreDeliveryPayload) {
  const rawAccounts = Array.isArray(payload.raw_accounts)
    ? payload.raw_accounts.filter((item): item is string => typeof item === "string" && item.trim() !== "")
    : [];

  if (rawAccounts.length > 0) {
    return rawAccounts
      .map((raw, index) => accountBlock(payload.accounts?.[index] ?? {}, raw))
      .filter(Boolean)
      .join("\n\n");
  }

  return (payload.accounts ?? [])
    .map((account) => accountBlock(account))
    .filter(Boolean)
    .join("\n\n");
}
