# Testing and go-live

## Test mode

- Generate test keys in the Dashboard with test mode on. They start with `rzp_test_`.
- Test mode shows a mock bank page with **Success** and **Failure** buttons. No real money moves.
- Test card numbers and test UPI details change over time. Use the current list on Razorpay's page: https://razorpay.com/docs/payments/payments/test-card-details/ . Do not hardcode test card numbers into the app or into tests.
- Test three cases: a successful payment, a failed one (Failure button) and closing the form without paying.

## Webhooks in development

Razorpay needs a public HTTPS URL; it cannot reach `localhost`.

- Many common tunnelling services are blocked for webhook URLs, including `ngrok.io` domains and `localhost` addresses. Razorpay's docs suggest a `zrok` tunnel.
- Another reliable option is a preview deployment (for example on Vercel) with test keys and a test-mode webhook.
- Set up the webhook while the Dashboard is in **Test** mode so it receives test events. Razorpay's docs give a default OTP of `754081` for adding, editing or deleting webhooks in test mode.
- Test the duplicate path: replaying the same event (same `x-razorpay-event-id`) must not fulfil twice.
- Test the failure path: make the handler throw after the event id insert. It must return 5xx, store nothing and succeed when Razorpay retries.
- Test the state rules: an `order.paid` event for an order already refunded must leave it refunded. An `authorized` payment must not be marked paid by the verify route.

## Go-live checklist

- [ ] Complete account activation (KYC) in the Dashboard
- [ ] Generate **live** keys and set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `NEXT_PUBLIC_RAZORPAY_KEY_ID` in production env vars
- [ ] Create a **live mode** webhook with its own secret; set `RAZORPAY_WEBHOOK_SECRET` in production
- [ ] Payment capture setting chosen (auto-capture recommended)
- [ ] One real low-value payment made end to end, then refunded
- [ ] Order shows as paid in your database after both the verify call and the webhook
- [ ] Logs contain no key secret, webhook secret or full card data
- [ ] Support contact and refund policy visible on the site
- [ ] Alert email set on the webhook, so you know if it gets disabled

## Debugging

| Symptom | Likely cause |
|---|---|
| Webhook signature always invalid | Verifying re-stringified JSON instead of the raw body. Also check that the webhook secret (not the key secret) is used and that test and live secrets are not swapped |
| Checkout signature invalid | Wrong key secret (test vs live). Or `payment_id` and `order_id` are swapped in the HMAC message, which must be `order_id|payment_id` |
| Payments refunded on their own after a few days | Payments were never captured. Turn on auto-capture or capture through the API |
| Payment refunded and order never paid | Payment was made without an `order_id` |
| Customer charged ₹2.99 instead of ₹299 | Amount sent in rupees instead of paise |
| Order fulfilled twice | No idempotency. Both the verify call and the webhook fulfilled the order. A duplicate webhook can cause the same |
| Paid order never fulfilled after a server error | The event id was stored before processing, so Razorpay's retry was skipped as a duplicate. Store it in the same transaction |
| Refunded order shows as paid again | The paid update is not conditional on the current state. Allow it only from `created` or `failed` |
| Webhook stopped arriving | It was disabled after 24 hours of failed deliveries. Fix the handler, then re-enable it in the Dashboard |
