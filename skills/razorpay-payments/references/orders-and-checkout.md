# Orders and Checkout

## Create an order (server)

Every payment needs an order. Payments made without an `order_id` cannot be captured and are refunded automatically.

```ts
const order = await razorpay.orders.create({
  amount: 29900,          // ₹299 in paise, integer
  currency: "INR",
  receipt: "rcpt_1042",   // your reference, max 40 characters
  notes: { productId: "course-basic" }, // optional key-value pairs for your own use
});
// order.id looks like "order_XXXXXXXXXXXXXX"; order.status is "created"
```

REST equivalent: `POST https://api.razorpay.com/v1/orders` with HTTP Basic auth (`key_id:key_secret`) and a JSON body.

Optional fields worth knowing:
- `partial_payment: true` with `first_payment_min_amount` lets the customer pay in parts.
- `payment: { capture: "automatic" | "manual", capture_options: { ... } }` overrides the Dashboard capture settings for this order. See [capture-and-refunds.md](capture-and-refunds.md).

## Order and payment states

| Stage | Order status | Payment status | Meaning |
|---|---|---|---|
| 1 | `created` | `created` | Order exists; no payment processed yet |
| 2 | `attempted` | `authorized` or `failed` | A payment was tried. The order stays `attempted` until a payment is captured |
| 3 | `paid` | `captured` | Money captured. No more payments are allowed on this order. It stays `paid` even after a refund |

Payment status can also become `refunded`. Treat only `captured` (or the `order.paid` event) as money received.

## Open Checkout (browser)

Load `https://checkout.razorpay.com/v1/checkout.js`, then:

```js
const rzp = new Razorpay({
  key: "rzp_test_xxxxxxxxxxxxxx",  // key_id only, never the secret
  order_id: "order_XXXXXXXXXXXXXX",
  amount: 29900,                   // same paise amount as the order
  currency: "INR",
  name: "Your business name",
  description: "Order payment",
  handler(response) {
    // response.razorpay_payment_id, response.razorpay_order_id, response.razorpay_signature
    // Send all three to your server to verify. Do not show success before that.
  },
  prefill: { name: "", email: "", contact: "" }, // optional
  theme: { color: "#2563eb" },                   // optional
  modal: { ondismiss() { /* customer closed the form */ } },
});

rzp.on("payment.failed", (response) => {
  // response.error.code, .description, .source, .step, .reason,
  // response.error.metadata.order_id, response.error.metadata.payment_id
});

rzp.open();
```

## handler versus callback_url

- Standard web integration: use the `handler` function. It receives the three fields in the browser.
- `callback_url` (with `redirect: true`) is for WebView and redirect flows: Razorpay posts the fields to that URL instead. The domain must be allowlisted.
- Neither is the webhook. `callback_url` and the webhook URL are different things.

## Common mistakes

- Passing rupees (`299`) instead of paise (`29900`).
- Creating the order or computing the amount in the browser.
- Reusing an old order for a new purchase. Create a new order for each attempt at a new purchase.
- Showing "payment successful" from the `handler` before the server has checked the signature and confirmed the payment is captured.
- Using `Number(price) * 100` on a float like `19.99` without `Math.round`, which gives `1998.9999999999998`.
