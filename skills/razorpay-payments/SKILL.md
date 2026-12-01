---
name: razorpay-payments
description: Integrates Razorpay payments into Next.js and Node.js apps with server-side orders, Standard Checkout, payment signature verification, webhooks, capture settings and refunds. Use when the user mentions Razorpay, rzp_test or rzp_live keys, razorpay_signature or X-Razorpay-Signature. Use it when a web app needs to accept INR, UPI or card payments in India. Use it to review or debug a Razorpay integration, for example a webhook that fails signature checks or payments that are refunded on their own.
license: MIT
compatibility: Written for Node.js 18+ and Next.js App Router. Uses the official razorpay npm package (tested with 2.9.8). The payment flow and checks apply to any backend.
metadata:
  author: AntoJebi7
  version: "1.0.0"
---

# Razorpay payments

Unofficial guide, not affiliated with Razorpay. When something here disagrees with https://razorpay.com/docs, the official docs win.

## The flow (never skip a step)

1. **Server creates an order.** The amount comes from your database or price list, never from the browser. Amounts are integers in the smallest unit: ₹299 is `29900` paise.
2. **Browser opens Checkout** with the public `key_id` and the `order_id`. Never send `key_secret` to the browser.
3. **Server verifies the signature** sent back by Checkout before showing success.
4. **Webhook confirms the payment** (`order.paid` or `payment.captured`). Fulfil the order on whichever of steps 3 or 4 arrives first. Make fulfilment idempotent, so the second one does nothing.

Payments made without an `order_id` cannot be captured and are refunded automatically. Always create an order first.

## Before writing code

Check what exists, then read only the reference you need:

| Task | Read |
|---|---|
| Full Next.js App Router setup (files to create) | [references/nextjs-app-router.md](references/nextjs-app-router.md) |
| Orders, Checkout options, payment states | [references/orders-and-checkout.md](references/orders-and-checkout.md) |
| Signature checks and webhooks | [references/verification-and-webhooks.md](references/verification-and-webhooks.md) |
| Capture settings and refunds | [references/capture-and-refunds.md](references/capture-and-refunds.md) |
| Test mode, local webhooks, go-live checklist | [references/testing-and-go-live.md](references/testing-and-go-live.md) |
| Reviewing an existing integration | The review checklist below |

## Environment variables

```bash
RAZORPAY_KEY_ID=rzp_test_xxxxxxxxxxxxxx        # public, also exposed to the browser
RAZORPAY_KEY_SECRET=xxxxxxxxxxxxxxxxxxxxxxxx   # server only
RAZORPAY_WEBHOOK_SECRET=xxxxxxxxxxxxxxxx       # server only, set when creating the webhook
NEXT_PUBLIC_RAZORPAY_KEY_ID=rzp_test_xxxxxxxxxxxxxx
```

- `rzp_test_` keys are test mode and `rzp_live_` keys take real money. Use one mode end to end: create the order and open Checkout with keys from the same mode.
- The webhook secret is a separate value you choose in the Dashboard. It is not the key secret.
- Never commit real keys. Add them to `.env.local` and the hosting provider's env settings.

## Rules

1. **Amounts in paise, as integers.** Convert with `Math.round(rupees * 100)` once, on the server. Never multiply twice.
2. **Set the price on the server.** Look up the price from the product or plan id the client sends. Ignore any amount the client sends.
3. **Verify the Checkout signature on the server**: HMAC SHA256 of `order_id + "|" + razorpay_payment_id` with `key_secret`. Use the `order_id` you stored, not the one the browser sends back. A failed check means reject: do not fulfil and do not retry.
4. **Verify webhooks against the raw body.** Read the body as text (`await req.text()` in Next.js) and HMAC it with the webhook secret. Never verify `JSON.stringify(parsedBody)`: re-serialising changes the bytes and the check fails.
5. **Compare signatures in constant time** with `crypto.timingSafeEqual` after checking lengths match. The SDK helpers use plain `===`.
6. **Webhooks arrive at least once and out of order.** Deduplicate on the `x-razorpay-event-id` header and make every handler safe to run twice.
7. **Return 2xx fast.** Any non-2xx response counts as a failure. Razorpay retries with backoff for 24 hours, then disables the webhook. Do slow work after recording the event.
8. **Capture every payment.** Authorized payments that are never captured are refunded automatically (default timeout 3 days). Turn on auto-capture in the Dashboard or capture through the API.
9. **Keep the secret server side.** Only `key_id` and `order_id` go to the browser. Server code that uses `key_secret` must never be imported into a client component.
10. **Store every id.** Save `order_id`, `payment_id`, status and amount in your database so you can reconcile, refund and answer support questions.

## Review checklist (existing integrations)

Flag each item that fails, with file and line:

- [ ] Order created on the server with an amount the server computed
- [ ] Amount is an integer in paise; no float maths and no double conversion
- [ ] `key_secret` and `RAZORPAY_WEBHOOK_SECRET` never reach client code or logs
- [ ] Checkout signature verified on the server, using the stored `order_id`
- [ ] Webhook verified against the raw body with the webhook secret, in constant time
- [ ] Webhook handler deduplicates on `x-razorpay-event-id` and is idempotent
- [ ] Fulfilment runs once, whether the verify call or the webhook arrives first
- [ ] Webhook returns 2xx quickly and does not depend on event order
- [ ] Capture is automatic or the code captures within the timeout
- [ ] Test and live keys come from env vars, not code
- [ ] Payment failures (`payment.failed` in Checkout) are shown to the user with a retry option

## Out of scope

Subscriptions, Payment Links, Route, Smart Collect and mobile SDKs are not covered here. For those, follow https://razorpay.com/docs directly. The signature and webhook rules above still apply.
