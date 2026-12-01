# Capture and refunds

## Capture

A successful payment first becomes `authorized`: the customer's bank has approved it, but the money is not yours yet. It becomes yours when it is `captured`.

**Authorized payments that are not captured in time are refunded automatically.** From Razorpay's capture settings:

| Setting | Behaviour |
|---|---|
| Auto-capture all payments | Payments authorized within 3 days of creation are captured automatically |
| Auto-capture timeout | Custom window. Minimum 12 minutes, maximum (default) 3 days |
| Manual capture timeout | Window for capturing through the API or Dashboard. Minimum 12 minutes, maximum (default) 3 days |
| Auto-refund speed | Payments still authorized after the timeout are refunded with a normal refund, 5 to 7 working days |

Configure this once in the Dashboard (Account & Settings, Payment Capture). For most shops and course sites, auto-capture is the right choice.

Per order override:

```ts
await razorpay.orders.create({
  amount: 29900,
  currency: "INR",
  receipt: "rcpt_1043",
  payment: {
    capture: "automatic",
    capture_options: {
      automatic_expiry_period: 12,  // minutes to auto-capture; minimum 12
      manual_expiry_period: 4320,   // minutes you can still capture manually (here 3 days)
      refund_speed: "normal",       // for payments that end up not captured
    },
  },
});
```

These three fields match the SDK's TypeScript types (razorpay 2.9.8). Check the official Orders API docs for the allowed ranges before changing them.

Manual capture (when you need to check stock or approve first):

```ts
// amount must match the authorized amount, in paise
await razorpay.payments.capture(paymentId, 29900, "INR");
```

Listen for `payment.authorized` to know when a payment is waiting. Capture it before the timeout.

## Refunds

Refunds work on **captured** payments.

```ts
// Full refund
await razorpay.payments.refund(paymentId, {});

// Partial refund with your own reference
await razorpay.payments.refund(paymentId, {
  amount: 10000,                 // ₹100 in paise; omit for a full refund
  speed: "normal",               // "normal" or "optimum"
  receipt: "refund_1042_1",
  notes: { reason: "Customer request" },
});
```

- The refund response has `status`: `pending`, `processed` or `failed`. Wait for the `refund.processed` webhook before telling the customer the money is on its way. Alert someone on `refund.failed`.
- `speed: "optimum"` asks for an instant refund where possible. The response's `speed_processed` says whether it was `instant` or `normal`. Instant refunds may carry a fee; check the pricing on your account.
- Multiple partial refunds are allowed until the total reaches the captured amount.
- Store refund ids against the order. Make the refund action idempotent (for example, one refund request per support ticket) so a double click does not refund twice.

## Errors

SDK calls reject with an object shaped like:

```ts
{ statusCode: 400, error: { code: "BAD_REQUEST_ERROR", description: "...", field: "amount", source: "...", step: "...", reason: "..." } }
```

Log `error.code`, `error.description` and `error.field`. Show the customer a plain message, never the raw error.
