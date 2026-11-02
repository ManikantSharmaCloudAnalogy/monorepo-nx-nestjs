# Orders

## Return and exchange flow

- Customers can request a return or exchange for a delivered order within 7 days of its recorded delivery event. The API checks order ownership, delivery time, active cases, item quantity, replacement availability, and price.
- An administrator approves or rejects the request. Rejections include a customer-visible reason.
- For a return, an administrator confirms receipt and inspection before a refund starts. Returned stock is restored idempotently at that point.
- Paid COD returns wait for an administrator to confirm that the manual payout was actually made.
- For an exchange, the administrator completes the exchange after receiving and inspecting the returned item. Replacement stock is reserved, original stock is restored, and interrupted inventory updates can be retried safely. Replacements currently must have the same unit price.
- When `RAZORPAY_API_KEY` starts with `rzp_test_`, a paid online return uses a simulated refund: it stays `PROCESSING` for 15 seconds, then is marked `REFUNDED` without calling Razorpay. The scheduled completion time is stored in MongoDB and recovered by the order service after restarts.
- Production-key returns continue to use Razorpay's refund API. Order cancellation and its existing refund path are unchanged.

The admin routes for completing the inspection stage are:

- `PATCH /orders/admin/:id/return-request/receive`
- `PATCH /orders/admin/:id/return-request/manual-refund`
- `PATCH /orders/admin/:id/exchange/complete`
