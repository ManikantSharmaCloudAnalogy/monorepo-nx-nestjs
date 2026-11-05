# Email notifications foundation

The notification module is an additional service. It does not change order or
payment behavior. Successful order events enqueue transactional emails into
the outbox; email sending remains independent of the order/payment response.

## SMTP configuration

SMTP delivery is disabled by default. To enable it, set these variables in the
environment configuration used by the API (`libs/config/src/env/development.env`
or `libs/config/src/env/production.env`) or in the deployment secret manager:

| Variable | Required | Description |
| --- | --- | --- |
| `SMTP_ENABLED` | Yes | Set to `true` to enable delivery. |
| `SMTP_HOST` | When enabled | SMTP server hostname. |
| `SMTP_PORT` | When enabled | Server port, normally `465` for implicit TLS or `587` for STARTTLS. |
| `SMTP_FROM` | When enabled | Verified sender address/name. |
| `SMTP_USER` | Optional | SMTP username; must be supplied with the password. |
| `SMTP_PASS` | Optional | SMTP password; must be supplied with the username. |
| `SMTP_ADMIN_EMAIL` | Optional | Recipient for new-order and return-request admin alerts. |

Never commit SMTP credentials or paste them into source control. Port 465 uses
implicit TLS; other ports use the SMTP transport's normal STARTTLS behavior.
SMTP is not verified during API startup, so a temporary provider outage does
not prevent the API from starting.

The provided Compose setup passes `api/.env.docker` into the API container.
Set the SMTP variables there (or in the platform's secret configuration) when
using that deployment path; the local development env file does not configure
the container unless it is explicitly loaded.

## Order email triggers

The order service queues customer emails only after successful state changes:

| Successful event | Email |
| --- | --- |
| COD or verified online order placed | Order received |
| Admin accepts a pending order | Order being prepared |
| Admin ships an order | Shipped; includes available tracking number/location |
| Admin adds a tracking update containing “out for delivery” or “out of delivery” | Out-for-delivery email with the tracking message, location, and app map instructions |
| Admin marks an order delivered | Delivered |
| Order cancellation | Cancellation and current refund status |
| Cancellation refund succeeds or fails | Refund outcome |
| Return/exchange request submitted | Request received |
| Return/exchange request approved or rejected | Decision |
| Returned items received | Receipt and refund status |
| Return refund succeeds or fails | Refund outcome |
| Exchange completes | Exchange processed |
| COD payment recorded | Payment received |

Admin alerts are queued for new orders and return/exchange requests only when
`SMTP_ADMIN_EMAIL` is configured. Other tracking-only updates do not send email
to avoid noisy notifications. Out-for-delivery notices are deduplicated by the
tracking event identity. Email bodies include a plain-text alternative and an
HTML version with user-provided text escaped before rendering.
Return-received notices are triggered by a persisted marker written only after
the existing stock-restoration step succeeds, so a failed restock does not
produce a premature customer email.

Repeated order callbacks and repeated notification enqueue attempts use stable
event keys; return/exchange events include the request timestamp so a new case
after a rejected request can notify again.

Order state changes remain authoritative: invalid transitions do not queue
emails, and a failure to enqueue is logged without changing the order/payment
result. The outbox retries delivery after a message is successfully enqueued.

An order change-stream worker closes the crash gap between an order write and
its notification enqueue: it handles committed order changes, writes the
idempotent outbox item, and only then persists the MongoDB resume token. If the
process crashes before enqueueing, the change is replayed after restart. If it
crashes after enqueueing but before saving the token, replay returns the same
outbox item instead of creating a duplicate. A renewable MongoDB lease
coordinates multiple API instances so only one instance advances the shared
checkpoint at a time. Existing synchronous notification hooks remain as a
fast path and are safe to run alongside change-stream recovery.

This recovery requires MongoDB change streams (a replica set or sharded
cluster) and enough oplog history to cover the longest API outage. If the
resume token ages out of the oplog, the worker logs an error and does not
silently jump to the latest event; operator recovery is required. On the first
deployment with no saved checkpoint, the stream starts from that point onward;
it does not guess or resend historical notifications that may have been missed
before the worker was installed. Order writes do not wait for SMTP delivery or
for the change-stream consumer.

## Outbox behavior

Emails are persisted in MongoDB's `notification_outbox` collection with a
deterministic document ID derived from the event key. MongoDB's built-in unique
`_id` index prevents duplicate enqueueing even when production auto-indexing is
disabled. Re-enqueueing the same event key returns the existing item. The
worker claims due items atomically, retries
transient failures with exponential backoff, and marks an item failed after
eight unsuccessful attempts. A worker crash leaves a time-limited claim that
another worker can recover.

The API's MongoDB account needs permission to create/insert/update this
collection. The worker creates its polling index at startup; if that index
cannot be created, the API continues running and logs the issue, but delivery
may be slower. Ensure the collection can be created before enabling event
triggers in production.

If SMTP is disabled, queued messages remain pending and are not discarded.
After SMTP is configured and the API restarted, the worker can deliver them.
Email content is stored in this collection; apply the deployment's normal
database access, backup, and retention controls accordingly.

SMTP cannot guarantee exactly-once delivery. If a provider accepts a message
but the API cannot persist the sent status, the message may be retried after
the claim expires. Event-key deduplication prevents duplicate enqueueing, but
does not eliminate this provider acknowledgement ambiguity.

## Retry and operations

The worker claims one due message at a time every five seconds. Failed sends
are retried with exponential delays (starting at 10 seconds, capped at six
hours), up to eight attempts. SMTP error messages and credentials are not
stored in logs; the outbox records only a sanitized error code. After the last
attempt, an item is marked `FAILED` and is not retried automatically.

For a failed item, first fix the SMTP/configuration issue and inspect the
specific outbox document. An authorized operator can explicitly requeue that
single item in `mongosh` after verifying it is safe to resend:

```javascript
db.notification_outbox.updateOne(
  { _id: "<exact-event-key>", status: "FAILED" },
  {
    $set: { status: "QUEUED", attempts: 0, nextAttemptAt: new Date() },
    $unset: { lockUntil: 1, lastErrorCode: 1 }
  }
)
```

Only requeue one exact event key at a time. A provider may have accepted a
message even when the API could not record `SENT`, so manually retrying can
send a duplicate.

## Release smoke test

1. Configure SMTP only through the local ignored environment file or a
   deployment secret manager; never commit or paste credentials into logs.
2. Restart the API and confirm logs say the email worker is enabled. If it is
   disabled, check `SMTP_ENABLED`, host, numeric port, sender, and paired
   username/password values.
3. Place a test COD order and confirm one order-received message arrives.
4. Accept and ship it; confirm the preparation and shipment messages arrive.
   Check Spam/Promotions and verify tracking data only when supplied.
5. In MongoDB, confirm each matching outbox item advances from `QUEUED` to
   `SENT`; do not inspect or export message bodies/recipients unnecessarily.
6. With SMTP intentionally unavailable in a non-production environment,
   confirm the order action still succeeds, the message retries, and the
   failure is visible by sanitized code. Restore SMTP and verify eventual
   delivery.
7. Repeat a payment callback/order event and confirm the same event key does
   not enqueue another copy.
8. In a non-production environment, stop the API after an order change is
   committed but before its email appears in the outbox, then restart it while
   the change remains in the MongoDB oplog. Confirm the change-stream worker
   resumes and queues the message exactly once.

Live provider delivery, spam placement, and provider-side throttling must be
verified with the deployment's actual SMTP account; automated tests use a
mock transport and do not claim to verify those external behaviors. Change
stream crash recovery is covered with deterministic tests; the restart smoke
test should also be run against the production MongoDB topology before release.
