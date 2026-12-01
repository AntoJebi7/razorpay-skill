# Settlements and reconciliation

A captured payment is not money in your bank yet. Razorpay pays it out later as part of a **settlement**, after fees, tax and refunds. Reconciliation checks that your database, Razorpay and your bank statement agree.

## How a settlement is calculated

From Razorpay's settlements page:

```text
Amount settled = Payment ± Adjustment - Refunds - Fee - Tax - Transfer
```

- **Fee** is Razorpay's fee excluding GST. **Tax** is the GST on that fee.
- **Transfer** is money sent to linked accounts (Route), when used.
- Example: ₹1,000 in payments, ₹100 refunded, ₹20 fee and ₹3.60 GST settles ₹876.40.

## Timing

- Domestic payments: **T+2 working days** by default, where T is the capture date. International payments: T+7. The cycle on a given account can differ; the Dashboard shows the active schedule.
- Bank holidays push the settlement to the next working day.
- Only **captured** payments are settled. KYC must be approved and the bank account valid.

## Settlement states

| State | Meaning |
|---|---|
| `created` | Record created, not sent to the bank yet |
| `processed` | Sent to your bank, with a UTR. The credit can take up to 3 hours to show in the bank account |
| `failed` | The bank rejected it (inactive, frozen or wrong account) |

Webhook: `settlement.processed`, sent after Razorpay transfers the funds. The payload has the amount, fees, tax and `utr`. Match the UTR against your bank statement.

## The recon report

The settlement recon API lists every transaction settled on a day or in a month: payments, refunds, transfers and adjustments.

```ts
// Node SDK 2.9.8: the method is settlements.reports
// (some Razorpay docs show settlementRecon, which this SDK version does not have)
// The API returns a collection ({ entity, count, items }), but the SDK's TypeScript
// type describes a single row, so cast the result.
import type { Settlements } from "razorpay/dist/types/settlements";
type ReconRow = Settlements.RazorpaySettlementRecon;

const report = (await razorpay.settlements.reports({ year: 2026, month: 11, day: 30, count: 1000, skip: 0 })) as unknown as { count: number; items: ReconRow[] };
for (const row of report.items) {
  // row.type: "payment" | "refund" | "transfer" | "adjustment"
  // row.entity_id, row.amount, row.credit, row.debit, row.fee, row.tax,
  // row.settlement_id, row.settlement_utr, row.order_id, row.order_receipt, row.on_hold
}
```

- `year` and `month` are required, `day` is optional. `count` is 1 to 1000; page with `skip` until a page comes back short.
- `amount` is the gross value. `credit` and `debit` are what actually moved in or out of your balance.
- All money fields are integers in paise.

Other SDKs, as shown in Razorpay's recon API page: Python `client.settlement.report({...})`, PHP `$api->settlement->settlementRecon([...])`, Java `razorpay.settlement.reports(params)`, Go `client.Settlement.Reports(data, nil)`, Ruby `Razorpay::Settlement.reports(...)` and .NET `client.Settlement.Reports(dict)`.

## A daily reconciliation job

Run once a day for the previous day, from a cron job:

1. Page through the recon report for that day.
2. For each `payment` row, find your order by `order_id` (or `order_receipt`) and your payment by `entity_id`.
3. Save `fee`, `tax`, `settlement_id` and `settlement_utr` on your payment record.
4. Flag anything that does not line up:

| Mismatch | Likely cause | What to do |
|---|---|---|
| Settled payment with no paid order in your database | Fulfilment missed (lost verify call and webhook) | Fulfil through the idempotent path, then fix the gap |
| Order paid in your database, payment never settled after the cycle | Payment not captured, on hold or refunded | Fetch the payment and check its status |
| Amount differs from the order | Price changed after the order or a partial refund | Investigate before changing any record |
| `refund` row with no refund in your records | Refund made from the Dashboard | Record it against the order |
| `on_hold: true` | Razorpay is holding the funds | Check the Dashboard or contact support |

5. Store the run's result. Alert a person when the flagged list is not empty.

The job only reads from Razorpay and writes to your own database. It never refunds or captures by itself.

## Fees on a single payment

`razorpay.payments.fetch(paymentId)` returns `fee` and `tax` in paise for that payment. Store them when you fulfil, so your reports show net revenue without waiting for the settlement.

## Instant settlements

Instant settlements pay your available balance out 24x7, for a fee. They are on-demand: ask Razorpay support to enable them. From the docs:

- ₹100 minimum and up to ₹5 crore per settlement through the API, within a daily limit set for each account.
- International payments cannot be settled instantly.

```ts
await razorpay.settlements.createOndemandSettlement({
  amount: 500000,              // ₹5,000 in paise
  settle_full_balance: false,
  description: "Weekly payout",
});
```

This moves money and costs a fee. Confirm with the user before every call.
