# payOS setup

## Env

Add these values to `.env.local`:

```env
PAYMENT_PROVIDER=PAYOS
PAYOS_CLIENT_ID=your_client_id
PAYOS_API_KEY=your_api_key
PAYOS_CHECKSUM_KEY=your_checksum_key
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

For production, set `NEXT_PUBLIC_APP_URL` to the deployed domain, for example:

```env
NEXT_PUBLIC_APP_URL=https://your-shop.vercel.app
```

Never expose `PAYOS_API_KEY` or `PAYOS_CHECKSUM_KEY` to client components.

## Webhook URL

Set this URL in the payOS dashboard after deploy:

```text
https://your-shop-domain/api/webhooks/payment/payos
```

Localhost cannot receive real payOS webhooks directly. Use a tunnel such as
ngrok or cloudflared if you need to test local webhooks:

```text
https://your-tunnel.ngrok-free.app/api/webhooks/payment/payos
```

## Test create payment link

1. Add the payOS env values.
2. Run the database migration `supabase/migrations/011_payos_integration.sql`.
3. Start the app.
4. Create an order.
5. Open `/order/{order_code}/payment`.
6. The page should show a payOS checkout button and QR if payOS returns QR data.

## Test webhook

1. Deploy or expose local app through a tunnel.
2. Set the webhook URL in payOS dashboard.
3. Create a small test order.
4. Pay the exact amount.
5. Check `/admin/payments` for a `MATCHED` event.
6. Check `/admin/orders/{order_code}` for payment details and fulfillment status.

## Notes

- Return URL never confirms payment by itself.
- Only a verified payOS webhook updates the order to `DA_THANH_TOAN`.
- Duplicate webhooks are ignored and do not trigger fulfillment again.
- If amount is lower than `orders.sell_price`, the event is stored as
  `AMOUNT_MISMATCH` and the order stays `CHO_THANH_TOAN`.
- Sumistore or other provider purchase APIs still require their real purchase
  endpoint/configuration. Do not guess provider endpoints.
