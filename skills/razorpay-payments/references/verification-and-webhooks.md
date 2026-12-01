# Signature verification and webhooks

## 1. Checkout signature (after payment)

Checkout returns `razorpay_payment_id`, `razorpay_order_id` and `razorpay_signature`. On the server:

```
expected = hmac_sha256(order_id + "|" + razorpay_payment_id, key_secret)  // hex digest
valid    = constant_time_equal(expected, razorpay_signature)
```

- Use the `order_id` your server created and stored. Look it up first; reject unknown orders.
- If the check fails, reject the payment entirely: do not fulfil and do not retry.
- If it passes, the response came from Razorpay, but the money may not be captured yet. Fetch the payment and mark the order paid only when it is `captured` for this order and amount (section 6).
- SDK helper (plain `===` compare):
  ```js
  const { validatePaymentVerification } = require("razorpay/dist/utils/razorpay-utils");
  validatePaymentVerification({ order_id, payment_id }, signature, keySecret); // true or false
  ```
- A constant-time version with `node:crypto` is in [nextjs-app-router.md](nextjs-app-router.md).

## 2. Webhook signature

Every webhook has an `X-Razorpay-Signature` header: HMAC SHA256 of the **raw request body**, hex encoded, keyed with the **webhook secret** you set in the Dashboard (not the API key secret).

```
expected = hmac_sha256(raw_body, webhook_secret)
valid    = constant_time_equal(expected, header["x-razorpay-signature"])
```

Getting the raw body:

| Framework | Raw body |
|---|---|
| Next.js App Router | `const raw = await req.text()` |
| Next.js Pages Router | `export const config = { api: { bodyParser: false } }`, then read the stream into a string |
| Express | `app.post("/webhook", express.raw({ type: "application/json" }), ...)`, then `req.body.toString("utf8")` |

Never verify `JSON.stringify(parsedBody)`. Re-serialising can change spacing, key order or number formatting. The signature check then fails even for genuine events. Some official examples show `JSON.stringify(webhookBody)`; use the raw body instead.

SDK helper (also plain `===` compare):

```js
const Razorpay = require("razorpay");
Razorpay.validateWebhookSignature(rawBody, signature, webhookSecret); // true or false
```

If you changed the webhook secret, events signed with the old secret will fail. Update the env var everywhere the handler runs.

## 3. Delivery rules

From Razorpay's webhook documentation:

- **At least once.** The same event can arrive more than once. Each event has a unique `x-razorpay-event-id` header. Store it with a unique index **in the same database transaction as the event's effects**. If processing fails, the transaction rolls back, the id is not stored, you return 5xx and Razorpay's retry runs it again. Storing the id first and processing after can lose a payment: the retry would be skipped as a duplicate.
- **Out of order.** Events may not arrive in the order they happened. Never let a late event undo a newer state: for example, do not mark a paid order as failed because a `payment.failed` event from an earlier attempt arrived afterwards.
- **2xx means delivered.** Any non-2xx response is a failure. Failed deliveries are retried with exponential backoff for 24 hours from event creation. If they keep failing for 24 hours, the webhook is disabled and an alert email is sent. Fix the bug, then re-enable it in the Dashboard.
- **TLS 1.2 or newer** is required in production.

## 4. Event payload shape

```json
{
  "entity": "event",
  "event": "order.paid",
  "contains": ["payment", "order"],
  "payload": {
    "payment": { "entity": { "id": "pay_...", "order_id": "order_...", "amount": 29900, "status": "captured" } },
    "order":   { "entity": { "id": "order_...", "status": "paid" } }
  },
  "created_at": 1700000000
}
```

The entity objects hold the full payment, order or refund. Read ids from there.

## 5. Events for one-time payments

| Event | Use it to |
|---|---|
| `order.paid` | Mark the order paid and fulfil (recommended main trigger) |
| `payment.captured` | Same, when you do not subscribe to `order.paid`; read `payload.payment.entity.order_id` |
| `payment.authorized` | Know a payment is waiting for capture, including late authorisations |
| `payment.failed` | Record the failure for support; the customer may retry |
| `refund.processed` | Mark the refund complete |
| `refund.failed` | Alert someone; the customer was not refunded |

## 6. Fulfil exactly once

Both the verify call and the webhook can arrive, in any order, more than once. Use one conditional update as the gate, allowed only from the states that may become paid:

```sql
UPDATE orders SET status = 'paid', payment_id = $2, paid_at = now()
WHERE id = $1 AND amount = $3 AND status IN ('created', 'failed')
RETURNING id;
```

- `failed` is included because a bank can authorize a payment late. `refunded` is not, so a late event never turns a refunded order back into a paid one.
- Every other transition is conditional too: `created` to `failed` only from `created`; `paid` to `refunded` only from `paid` or `partially_refunded`.
- Only the call that gets a row back queues fulfilment, by inserting a job in the same transaction (an outbox). A worker sends the email or grants access and retries on failure, so fulfilment must be safe to run twice.
- Before marking paid from the verify call, fetch the payment and require `status: "captured"`. Webhook events `order.paid` and `payment.captured` already mean captured.
