export type OrderSupportOwner = { customer_id: string | null };

export type OrderSupportAuthorization = {
  customerId?: string | null;
  accessToken?: string | null;
};

export function isOrderAuthorizedForSupport(
  order: OrderSupportOwner,
  authorization: OrderSupportAuthorization,
  hasValidAccessToken: boolean,
) {
  return Boolean(
    (authorization.customerId && order.customer_id === authorization.customerId)
    || hasValidAccessToken,
  );
}
