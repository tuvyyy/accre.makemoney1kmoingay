export type AdminOrderSummary = {
  attention: number;
  latestCreatedAt: string | null;
  latestUpdatedAt: string | null;
  total: number;
};

export type AdminCustomerSummary = {
  total: number;
  pending: number;
};
