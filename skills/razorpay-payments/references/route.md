# Route (marketplace splits)

Route splits an incoming payment between you and **linked accounts**: sellers, vendors, tutors, partners. Available in India and Malaysia, INR only.

## Before you start

- Route has eligibility rules under RBI's payment aggregator guidelines (minimum turnover and a written payer to payee declaration). Check the current list on https://razorpay.com/docs/payments/route/ before building.
- Create linked accounts in the Dashboard or through the API. **A new linked account has a 24 hour cooling period** before transfers to it work.
- Store each seller's `acc_...` id with your seller record.

## Three ways to transfer

| Method | When | Notes |
|---|---|---|
| **Transfers on the order** | You know the split before payment | Created automatically once the order is paid. API only |
| **Transfers from a payment** | The split is decided after payment | The payment must be `captured` |
| **Direct transfers** | Paying from your balance, not a payment | Must be enabled by Razorpay support |

### Split at order creation

```ts
const order = await razorpay.orders.create({
  amount: 100000,                      // ₹1,000 paid by the customer
  currency: "INR",
  receipt: "order_1043",
  transfers: [
    {
      account: seller.razorpayAccountId,  // acc_...
      amount: 85000,                       // seller gets ₹850; you keep the rest
      currency: "INR",
      notes: { orderId: "1043" },
      linked_account_notes: ["orderId"],   // note keys the seller can see
      on_hold: true,                       // hold until delivery is confirmed
    },
  ],
});
```

- The transfer total cannot exceed the order amount.
- Orders with partial payments enabled cannot carry transfers. Neither can non INR orders.
- If a transfer on an order fails, Razorpay retries it on the next days, at most 3 times.

### Split after payment

```ts
await razorpay.payments.transfer(paymentId, {
  transfers: [{ account: seller.razorpayAccountId, amount: 85000, currency: "INR", on_hold: true }],
});
```

## Holds

`on_hold: true` keeps the seller's money from settling. `on_hold_until` (Unix seconds) releases it at a set time; without it the hold lasts until you release it.

```ts
await razorpay.transfers.edit(transferId, { on_hold: false });  // release, for example after delivery
```

A hold is how a marketplace protects itself from refunds and disputes. Release only after the order can no longer be returned.

## Refunds and reversals

A refund always comes out of **your** balance first. To take the seller's share back:

| Case | How |
|---|---|
| Full refund | `razorpay.payments.refund(paymentId, { reverse_all: 1 })` reverses every transfer on that payment |
| Partial refund, one seller | `reverse_all` works |
| Partial refund, several sellers | `reverse_all` cannot be used. Reverse each transfer yourself |

```ts
await razorpay.transfers.reverse(transferId, { amount: 20000 });  // omit amount to reverse it all
```

Partial reversals are allowed, several times per transfer. Reversals and refunds move money: confirm with the user first.

## Webhooks

| Event | Use |
|---|---|
| `transfer.processed` | The seller's transfer went through. Mark the payout to the seller as done |
| `transfer.failed` | Alert someone; the seller was not paid |
| `settlement.processed` | Settlement reached a bank account |
| `product.route.under_review`, `product.route.needs_clarification`, `product.route.activated` | Linked account verification progress |

Same signature, raw body and transactional event id rules as every other webhook ([verification-and-webhooks.md](verification-and-webhooks.md)).

## Rules

- Compute every split on the server from your own commission rules, in integer paise. Make sure the parts add up to the amount you intend to move.
- Store transfer ids (`trf_...`) and reversal ids against the order and seller.
- The recon report lists `transfer` rows; reconcile them like payments ([settlements-and-reconciliation.md](settlements-and-reconciliation.md)).
- Transfer statuses: `created`, `pending`, `processed`, `failed`, `reversed` and `partially_reversed`.
