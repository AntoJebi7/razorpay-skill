# Subscriptions

Recurring payments on a schedule: a **plan** sets the price and frequency, a **subscription** ties a customer to a plan for a number of billing cycles.

## Flow

1. **Create a plan once** (or per price change), on the server or in the Dashboard. Store the `plan_id`.
2. **Create a subscription** on the server when the customer picks a plan. Store the `subscription_id` against your user.
3. **Open Checkout with `subscription_id`** instead of `order_id`. The customer makes the authentication payment.
4. **Verify the signature** on the server.
5. **Grant and renew access from webhooks**, not from the Checkout response.

## Create a plan and a subscription

```ts
const plan = await razorpay.plans.create({
  period: "monthly",            // "daily" | "weekly" | "monthly" | "yearly"
  interval: 1,                  // with period, sets the cycle: 2 and "monthly" bill every 2 months
  item: { name: "Pro plan", amount: 49900, currency: "INR" }, // paise
});

const subscription = await razorpay.subscriptions.create({
  plan_id: plan.id,
  total_count: 12,              // number of billing cycles
  customer_notify: true,        // Razorpay emails or texts the customer
  notes: { userId: user.id },
});
// Save subscription.id with the user. Send only subscription.id to the browser.
```

Optional fields include `quantity`, `start_at` (Unix seconds, for a future start), `expire_by`, `offer_id` and `addons` (a one-time upfront charge). Field names match the SDK's TypeScript types (razorpay 2.9.8).

## Checkout

```js
const rzp = new Razorpay({
  key: keyId,
  subscription_id: subscriptionId,   // from your server
  name: "Your app",
  handler: async (response) => {
    // response.razorpay_payment_id, response.razorpay_subscription_id, response.razorpay_signature
    await fetch("/api/razorpay/subscription/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(response),
    });
  },
});
rzp.open();
```

Do not pass `amount` or `order_id` for subscriptions. The plan sets the amount.

## Verify the signature

The message order is reversed compared with orders: **payment id first**.

```ts
// subscriptionId comes from your database, not from response.razorpay_subscription_id
const expected = crypto
  .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET!)
  .update(`${response.razorpay_payment_id}|${subscriptionId}`)
  .digest("hex");
const valid = safeEqual(expected, response.razorpay_signature);
```

The Node SDK's `validatePaymentVerification({ subscription_id, payment_id }, signature, secret)` builds the same message. For other languages see [stacks.md](stacks.md).

A valid signature proves the authentication payment came from Razorpay. It does not mean the first billing cycle is paid; that depends on the start date.

## Authentication payment

| Start date | Upfront amount | What the customer pays at Checkout |
|---|---|---|
| Immediate | No | Plan amount |
| Future | No | ₹5, refunded automatically |
| Immediate | Yes | Upfront amount plus plan amount |
| Future | Yes | Upfront amount |

Subscription payments are **captured automatically**. The ₹5 authorisation payment is refunded automatically. You do not create a customer first; Razorpay creates one during the authentication payment.

## States

| Status | Meaning | What your app should do |
|---|---|---|
| `created` | Subscription exists, no authentication yet | No access |
| `authenticated` | Customer completed the authentication payment; billing has not started | Access if your product starts at sign up, else wait |
| `active` | Billing cycle running, charges succeeding | Full access |
| `pending` | A charge failed; Razorpay keeps retrying | Keep access for a grace period and ask the customer to update the payment method |
| `halted` | All retries failed; no more automatic charges | Suspend access. Invoices keep being generated but are not charged |
| `paused` | Paused by you | Pause access |
| `cancelled` | Cancelled by you or the customer | End access at the date you promised |
| `completed` | All billing cycles done | End access or offer renewal |
| `expired` | Not authenticated by the `start_at` time | No access. The subscription cannot be reused |

When a subscription moves from `pending` or `halted` back to `active`, only invoices generated **after** that are charged. Older unpaid invoices stay unpaid unless the customer or you charge them.

## Retries

From Razorpay's payment retries page:

- **UPI:** charge on day T. If it fails, the subscription goes `pending` and Razorpay retries on T+1, T+2 and T+3. If all fail, it goes `halted`.
- **Cards and emandate:** after a failure Razorpay retries the next day, then moves to `halted` once retries run out. If the charge day is a bank holiday, the charge happens earlier.
- If the customer changes the card while `pending`, the last invoice is charged automatically. In `halted`, the customer must change the card or an older invoice must be charged manually.

## Webhooks

| Event | Use it to |
|---|---|
| `subscription.authenticated` | Record that the authentication payment succeeded |
| `subscription.activated` | Start access (from `authenticated`, `pending` or `halted`) |
| `subscription.charged` | Extend access by one billing cycle. Sent on every successful charge |
| `subscription.pending` | Start a grace period and email the customer |
| `subscription.halted` | Suspend access |
| `subscription.paused` / `subscription.resumed` | Pause or resume access |
| `subscription.cancelled` | Schedule the end of access |
| `subscription.completed` | End access or offer renewal |
| `subscription.updated` | Sync plan or quantity changes (no state change) |

Rules:

- **Set access from the subscription's own fields** (`status`, `current_end`, `paid_count`) after each event. Do not add one month per `subscription.charged` event, because events can arrive twice and out of order. Re-fetch with `razorpay.subscriptions.fetch(id)` when unsure.
- Store `x-razorpay-event-id` in the same transaction as the access change, as for one-time payments, so a failed handler is retried. Record each charge's `payment_id` once (unique index).
- The signature check, raw body and fast 2xx rules from [verification-and-webhooks.md](verification-and-webhooks.md) apply unchanged.

## Changes and cancellation

```ts
await razorpay.subscriptions.update(id, { plan_id: newPlanId, schedule_change_at: "cycle_end" });
await razorpay.subscriptions.pause(id, { pause_at: "now" });
await razorpay.subscriptions.resume(id, { resume_at: "now" });
await razorpay.subscriptions.cancel(id, true);   // true: cancel at the end of the current cycle
await razorpay.subscriptions.cancel(id);         // default: cancel immediately
```

Cancelling, pausing and changing a plan affect what the customer pays. Confirm with the user before running these against a live account (see the confirm rule in `SKILL.md`).

## Test mode

Subscriptions work in test mode with test keys. Check the current recurring test details on https://razorpay.com/docs/payments/payments/test-card-details/ . Test a successful authentication, a failed renewal that moves to `pending` and a cancellation at cycle end.
