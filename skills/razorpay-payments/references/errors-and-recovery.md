# Errors, recovery and disputes

What to do when something goes wrong: an API call fails, a webhook never arrives, a payment changes state late or a customer disputes a charge.

## API errors

Failed API calls return a JSON error. The SDKs pass it through:

```json
{
  "error": {
    "code": "BAD_REQUEST_ERROR",
    "description": "Authentication failed due to incorrect otp",
    "field": null,
    "source": "customer",
    "step": "payment_authentication",
    "reason": "invalid_otp",
    "metadata": { "payment_id": "pay_...", "order_id": "order_..." }
  }
}
```

| Field | Use |
|---|---|
| `code` | Error type: `BAD_REQUEST_ERROR`, `GATEWAY_ERROR` or `SERVER_ERROR` |
| `description` | Text for your logs. Do not show it to customers as is |
| `field` | The request parameter that caused the error, when there is one |
| `source` | Where it failed: for example the customer, the bank or Razorpay |
| `step` | The payment stage, such as `payment_authentication` |
| `reason` | A stable value to branch on in code |
| `metadata` | Ids such as `payment_id` and `order_id` |

How to react:

| Code | Meaning | Action |
|---|---|---|
| `BAD_REQUEST_ERROR` | The request is wrong (bad amount, unknown id, already captured, wrong keys) | Fix the request. Retrying the same request gives the same error |
| `GATEWAY_ERROR` | The bank or network failed | Investigate first (below). Let the customer try again with a new attempt |
| `SERVER_ERROR` | Razorpay failed | Investigate first. Retry later with backoff |

In Node, SDK calls reject with `{ statusCode, error: { code, description, ... } }`. Log `statusCode`, `error.code`, `error.reason` and `error.field`. Map `reason` to a plain message for the customer.

Per method `source`, `step` and `reason` values are listed at https://razorpay.com/docs/errors/ .

## Investigate before retrying

A timeout or 5xx does not tell you whether the call worked. Retrying blindly can create a second order, capture twice or refund twice.

1. **Look up the current state** before any retry: `orders.fetch(orderId)`, `orders.fetchPayments(orderId)`, `payments.fetch(paymentId)` or `payments.fetchMultipleRefund(paymentId)`.
2. **Act only on what is missing.** If the refund already exists, record it and stop.
3. **Make your own side idempotent.** Store one order per cart or invoice and reuse it while it is `created`. Allow one refund request per support ticket. Use `receipt` (orders) and `receipt` or `notes` (refunds) to tie Razorpay objects to your records.
4. **Never retry a failed signature check.** It means reject, not try again.

## Late authorisation

If the bank does not answer in time, the payment stays `created` and is marked `failed` after about 10 minutes. Razorpay keeps polling the bank for 3 days. If the bank later confirms the debit, the payment moves to `authorized`. This is a late authorisation.

What it means for your code:

- **`payment.failed` is not always final.** Do not cancel the order or release stock for good on the first failure. Keep the order open so a later `payment.authorized`, `payment.captured` or `order.paid` can still complete it.
- With auto-capture on, the late payment is captured and `order.paid` arrives. Fulfil it. If the order is no longer valid, refund it (stock gone, customer already paid another way).
- If it is never captured, Razorpay refunds it automatically after the capture window.
- Subscribe to `payment.authorized` so you see late payments.

## Missed webhooks and reconciliation

Webhooks can be delayed, fail on your side or be disabled after 24 hours of failures. The Checkout verify call is also lost if the customer closes the tab. Run a reconciliation job so no paid order stays unpaid in your database:

```ts
// Run every 10 to 15 minutes from a cron job, not from a page request.
// "failed" is included: a bank can still authorize those payments late.
const pending = await findOrdersWithStatus(["created", "failed"], { olderThanMinutes: 15, newerThanDays: 4 });

for (const order of pending) {
  const rzpOrder = await razorpay.orders.fetch(order.razorpayOrderId);
  if (rzpOrder.status === "paid") {
    const { items } = await razorpay.orders.fetchPayments(order.razorpayOrderId);
    const captured = items.find((p) => p.status === "captured");
    if (captured) {
      await withTransaction(async (tx) => { // same transaction contract as the webhook
        if (await tx.markPaid(order.razorpayOrderId, captured.id, order.amount)) await tx.enqueueFulfilment(order.razorpayOrderId);
      });
    }
  }
}
```

- Use the same conditional `markPaid` and fulfilment queue as the verify route and the webhook, so the three paths never fulfil twice.
- A 4 day window covers the 3 day late authorisation period.
- Keep it gentle: page through results and stop on rate limit errors instead of hammering the API.
- After fixing a broken webhook handler, re-enable the webhook in the Dashboard. Do not count on the missed events arriving later: run the reconciliation job over the whole outage.

## Disputes

A dispute is raised when the customer's bank challenges a payment (fraud, item not received and similar).

Phases: retrieval, chargeback, pre-arbitration, arbitration and fraud. Statuses: `open`, `under_review`, `won`, `lost` and `closed`.

| Webhook | Meaning |
|---|---|
| `payment.dispute.created` | The bank raised a dispute on a payment |
| `payment.dispute.under_review` | You contested and submitted evidence |
| `payment.dispute.action_required` | The evidence is insufficient or unreadable; add more before contesting again |
| `payment.dispute.won` | You won |
| `payment.dispute.lost` | You lost; the amount goes back to the customer |
| `payment.dispute.closed` | The dispute is closed |

What to build:

- On `payment.dispute.created`, flag the order, alert a person and record the dispute's `respond_by` deadline.
- Keep evidence linked to each order: invoice, delivery proof, access logs and customer messages. That is what wins disputes.
- `razorpay.disputes.fetch(id)`, `disputes.all()`, `disputes.accept(id)` and `disputes.contest(id, {...})` exist in the Node SDK. **Accepting or contesting is a financial decision.** An agent must never call them without the user's explicit approval for that dispute.
