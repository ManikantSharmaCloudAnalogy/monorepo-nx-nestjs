# Orders

## Checkout stock safety

- Order creation reserves every poster's stock and writes the order in one MongoDB transaction. The database must be a replica set; the root Docker Compose configuration initializes a single-node `rs0` replica set automatically.
- When running the API against an external or locally installed MongoDB, configure a replica set and include its name in `DB_URL` (for example, `?replicaSet=rs0`). A standalone MongoDB server cannot provide this guarantee.
- Online payment verification is idempotent by payment ID. The API ensures a unique sparse index for this key at startup. If MongoDB reports an uncertain transaction commit, retry the same verified payment callback; do not make a second payment.
- If an order definitively fails after payment verification, the controller attempts a refund. If refund processing also fails, the response includes the payment ID for support follow-up.

## Return and exchange flow

- Customers can request a return or exchange for a delivered order within 7 days of its recorded delivery event. The API checks order ownership, delivery time, active cases, item quantity, replacement availability, and price.
- An administrator approves or rejects the request. Rejections include a customer-visible reason.
- For a return, an administrator confirms receipt and inspection before a refund starts. Returned stock is restored idempotently at that point.
- Paid COD returns wait for an administrator to confirm that the manual payout was actually made.
- For an exchange, administrator acceptance reserves replacement stock, restores the returned item's stock, and moves the replacement order into processing so it can proceed through shipping and delivery. Interrupted inventory updates can be retried safely. Replacements currently must have the same unit price.
- When `RAZORPAY_API_KEY` starts with `rzp_test_`, a paid online return uses a simulated refund: it stays `PROCESSING` for 15 seconds, then is marked `REFUNDED` without calling Razorpay. The scheduled completion time is stored in MongoDB and recovered by the order service after restarts.
- Production-key returns continue to use Razorpay's refund API. Order cancellation and its existing refund path are unchanged.

The admin routes for processing returns and retrying an interrupted exchange are:

- `PATCH /orders/admin/:id/return-request/receive`
- `PATCH /orders/admin/:id/return-request/manual-refund`
- `PATCH /orders/admin/:id/exchange/complete`
