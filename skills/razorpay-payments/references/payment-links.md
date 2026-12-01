# Payment Links

A Payment Link is a Razorpay hosted payment page with its own short URL. Use it when there is no checkout page: invoices, WhatsApp or email requests, payments collected by support staff. Razorpay can send the link by SMS, email or WhatsApp.

## Create a link

```ts
const link = await razorpay.paymentLink.create({
  amount: 150000,                       // ₹1,500 in paise, set by your server
  currency: "INR",
  description: "Invoice 1043",
  reference_id: "inv_1043",             // your own unique id; it is part of the signature
  customer: { name: "Customer name", email: "customer@example.com", contact: "+910000000000" },
  notify: { sms: true, email: true },
  reminder_enable: true,
  expire_by: Math.floor(Date.now() / 1000) + 7 * 24 * 3600, // Unix seconds
  callback_url: "https://example.com/pay/return",
  callback_method: "get",
  notes: { invoiceId: "1043" },
});
// Save link.id (plink_...) and link.short_url against your invoice.
```

Options from the SDK types (razorpay 2.9.8):

- `upi_link: true` creates a UPI only link.
- `accept_partial: true` with `first_min_partial_amount` lets the customer pay in parts. Partial payments are available on standard links only.
- Methods: `fetch(id)`, `all()`, `cancel(id)`, `edit(id, {...})` and `notifyBy(id, "sms" | "email")`.

Always set `reference_id` and store `link.id`. You need both to verify the callback.

## Statuses

`created`, `partially_paid`, `paid`, `expired` and `cancelled`. Only `paid` means the full amount has arrived.

## Callback after payment

When `callback_url` is set, Razorpay redirects the customer there with these query parameters:

```text
razorpay_payment_id
razorpay_payment_link_id
razorpay_payment_link_reference_id
razorpay_payment_link_status
razorpay_signature
```

Verify on the server. The message joins four values with `|`, in this order:

```ts
// linkId and referenceId come from your database, not from the query string
const message = `${linkId}|${referenceId}|${query.razorpay_payment_link_status}|${query.razorpay_payment_id}`;
const expected = crypto.createHmac("sha256", process.env.RAZORPAY_KEY_SECRET!).update(message).digest("hex");
const valid = safeEqual(expected, query.razorpay_signature ?? "");
```

- The key is the **key secret**, as for Checkout.
- The Node SDK's `validatePaymentVerification({ payment_link_id, payment_link_reference_id, payment_link_status, payment_id }, signature, secret)` builds the same message. Python, PHP, Ruby, Java and Go have `verify_payment_link_signature` style helpers; see [stacks.md](stacks.md).
- A redirect can be lost (closed tab, bad network) and a status of `partially_paid` is not full payment. Show a thank you page from the callback, but **mark the invoice paid from the webhook**.

## Webhooks

| Event | Meaning |
|---|---|
| `payment_link.paid` | The link is fully paid (standard and UPI links) |
| `payment_link.partially_paid` | A partial payment was made (standard links) |
| `payment_link.expired` | The link expired unpaid |
| `payment_link.cancelled` | You cancelled the link |

Handle them with the same raw body check, transactional event id and fast 2xx rules as order webhooks ([verification-and-webhooks.md](verification-and-webhooks.md)). Find the invoice by the stored link id or `reference_id`, never by amount. Check that the link's `amount_paid` equals the invoice amount before marking it paid. Make the update conditional, so a cancelled or refunded invoice is not reopened.

## Rules

- Set the amount on the server from your invoice record. Never build a link from an amount typed into a public form.
- One link per invoice. Before creating a new link for the same invoice, fetch the old one. If it is still `created`, reuse it or cancel it first so the customer cannot pay twice.
- Creating, sending and cancelling links in a live account sends real messages to real customers. Confirm with the user before doing it from an agent session.
