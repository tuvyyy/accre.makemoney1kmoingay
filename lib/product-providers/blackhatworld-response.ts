export type BuyerDeliveredAccount = {
  productItemId?: unknown;
  user?: unknown;
  password?: unknown;
  verifyEmail?: unknown;
  deliveredAt?: unknown;
};

export type BuyerPurchaseResponse = {
  success?: boolean;
  message?: string;
  orderCode?: string;
  productType?: string;
  productTypeRaw?: string;
  quantity?: number;
  finalQuantity?: number;
  amount?: number;
  amountText?: string;
  accounts?: unknown;
  deliveredAccounts?: BuyerDeliveredAccount[];
};

function structuredAccountToLine(account: BuyerDeliveredAccount) {
  const user = typeof account.user === "string" ? account.user.trim() : "";
  const password = typeof account.password === "string" ? account.password.trim() : "";
  const verifyEmail = typeof account.verifyEmail === "string" ? account.verifyEmail.trim() : "";
  return [user, password, verifyEmail].filter(Boolean).join("|");
}

export function buyerAccountLines(payload: BuyerPurchaseResponse) {
  const direct = Array.isArray(payload.accounts)
    ? payload.accounts.filter((item): item is string => typeof item === "string").map((item) => item.trim()).filter(Boolean)
    : [];
  const structured = Array.isArray(payload.deliveredAccounts)
    ? payload.deliveredAccounts.map(structuredAccountToLine).filter(Boolean)
    : [];
  return Array.from(new Set([...direct, ...structured]));
}
