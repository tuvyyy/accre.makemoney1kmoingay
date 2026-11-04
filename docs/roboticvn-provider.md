# RoboticVN

- Docs: https://api.roboticvn.com/api/v2/docs
- Server environment: `ROBOTICVN_API_KEY`; optional `ROBOTICVN_API_BASE_URL` defaults to `https://api.roboticvn.com` (only this HTTPS origin is accepted).
- The configured provider registers as `ROBOTICVN` when the admin opens sources/products. The key stays in environment variables, not the provider row or browser.
- Admin → Sản phẩm → nguồn RoboticVN → Đồng bộ. Each variant becomes a separate product with a VND price and stock. Newly imported items remain hidden for review; existing visibility settings stay unchanged.
- Local CLI: `npm run sync:roboticvn` with a configured local database/key. Catalog calls are spaced 550 ms apart, with at most three detail requests in flight. Sync runs in the background and has a bounded deadline; a partial download never finalizes stale products.
- Wallet balance uses `GET /api/v2/wallet/balance` and the `vnd` field, including a legitimate zero balance.
- Fulfillment quotes the exact product/variant/quantity in VND, then purchases using the wallet. Existing automation switches/allowed provider codes still apply. The API does not document idempotent purchase requests: ambiguous purchase outcomes require admin reconciliation rather than automatic repurchase.
- Successful purchase returns a source order checkpoint before delivery polling. Subsequent attempts read that order and its delivery only. If delivery remains incomplete after 15 minutes, the order moves to admin handling. Delivered credentials use the existing encrypted delivery storage.
- No real wallet purchase is required to validate this integration. Unit tests mock purchase/delivery; live verification uses account, balance, and catalog GET endpoints only.
