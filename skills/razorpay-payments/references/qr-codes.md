# QR codes

Razorpay QR codes take UPI payments by scan: a counter display, a delivery driver's phone or a QR shown on screen for one order. QR codes are an on-demand feature in India; ask Razorpay support to enable them on the account first.

## Choose the kind

| Use | Settings |
|---|---|
| One order, one payment (checkout screen, invoice, kiosk) | `usage: "single_use"`, `fixed_amount: true`, `payment_amount` set |
| A shop counter that takes any amount | `usage: "multiple_use"`, `fixed_amount: false` |

A single use code closes itself after one payment. Creating one fails unless `fixed_amount` is `true`.

## Create one per order

```ts
const qr = await razorpay.qrCode.create({
  type: "upi_qr",
  name: "Order 1043",
  usage: "single_use",
  fixed_amount: true,
  payment_amount: 29900,                              // paise, from your database
  description: "Order 1043",
  close_by: Math.floor(Date.now() / 1000) + 15 * 60,  // single use only
  notes: { orderId: "1043" },
});
// Save qr.id with the order. Show qr.image_url to the customer.
// Use qr.close_by from the response as the real expiry.
```

Expiry rules from the current Create QR Code API docs:

- `close_by` works **only** for `single_use` codes. Sending it for `multiple_use` returns an error.
- The expiry must be between 2 minutes and 2 hours from now. If you leave it out, the API sets 2 hours. If you ask for more, the API cuts it to 2 hours. Read `close_by` from the response.
- The SDK's TypeScript comment (razorpay 2.9.8) still says 15 minutes minimum and lists `bharat_qr`. The API docs list only `upi_qr`. Follow the API docs.

After expiry, create a new code. Do not reuse an expired one.

## Confirm the payment

There is no Checkout signature for QR payments. **The webhook is the proof of payment.**

| Event | Meaning |
|---|---|
| `qr_code.created` | A code was created |
| `qr_code.credited` | A payment came in through a code |
| `qr_code.closed` | A code was closed **manually**. Not sent when a code expires on its own |

`qr_code.credited` carries both `payload.qr_code.entity` and `payload.payment.entity`. In the handler:

1. Verify the raw body signature. Open one database transaction and store `x-razorpay-event-id` in it; if the id is already there, stop ([verification-and-webhooks.md](verification-and-webhooks.md)).
2. Find the order by the stored `qr_code` id, not by amount.
3. Check the payment amount equals what the order expects and the payment status is `captured`.
4. In the same transaction, mark the order paid with the same conditional update as your other payment paths (only from `created` or `failed`) and queue fulfilment. On any error, roll back and return 500 so Razorpay retries.

For a `multiple_use` code, record every `payment.entity.id` once; one code receives many payments.

## While the customer is on the page

Show a "waiting for payment" state and ask your own server for the order status every few seconds, stopping after `close_by`. Your server answers from its database (updated by the webhook). Do not call the Razorpay API from every browser poll.

If the webhook has not arrived, a server side check can call `razorpay.qrCode.fetchAllPayments(qrId)` for that one code. Do it from the reconciliation job ([errors-and-recovery.md](errors-and-recovery.md)), not on every page poll.

## Close and refund

- `razorpay.qrCode.close(qrId)` closes a code. Close single use codes the customer abandoned if you do not want them paid later.
- Closing a code and refunding a QR payment change what the customer pays. Confirm with the user before doing either on a live account.
- Refunds work as for any captured payment ([capture-and-refunds.md](capture-and-refunds.md)).

## Other SDK calls

`qrCode.fetch(id)`, `qrCode.all({ customer_id, payment_id })` and `qrCode.fetchAllPayments(id)`. The official MCP server exposes the same reads; its `close_qr_code` tool runs only on the local server ([mcp-server.md](mcp-server.md)).
