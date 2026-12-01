# Changelog

All notable changes to this skill are listed here. Versions follow [Semantic Versioning](https://semver.org).

## 1.3.3 (2026-12-01)

### Fixed

- Java, Go, .NET and Rust samples now fetch the payment and require `captured` for the stored order and amount after the signature check, like every other language.

## 1.3.2 (2026-12-01)

Applies the 1.3.1 payment rules to every other product guide.

### Fixed

- Python, PHP and Ruby samples now fetch the payment and require `captured` for the stored order and amount after the signature check.
- The reconciliation job also checks orders marked `failed`, so late authorisations are completed.
- QR code, Subscription, Payment Link, Smart Collect, Route and payout webhooks store the event id in the same transaction as their effects.
- Payment Links check `amount_paid` against the invoice. Payout events never move a `processed` payout backwards.
- The Checkout signature section and the common mistakes list say a valid signature alone is not proof of payment.

## 1.3.1 (2026-12-01)

Fixes from a security review of the samples.

### Fixed

- The verify routes no longer mark an order paid on a valid signature alone. They fetch the payment and require `captured` with a matching order and amount; an authorized payment returns `processing`.
- Webhooks store the event id in the same transaction as the event's effects. A processing error rolls back and returns 500, so Razorpay's retry is not skipped.
- Status changes are conditional on the current state. A refunded order can no longer become paid. A failed order can still become paid after a late authorisation.
- Order and verify routes check the signed in user, validate input and mark where rate limiting goes. Fulfilment runs from an outbox job.
- The MCP setup pins `mcp-remote@0.17.2` and `razorpay/mcp:v1.3.0`, recommends the local read only server and warns that the remote server exposes write tools.

### Added

- A "How it is verified" section in the README, new test cases and debugging rows.

## 1.3.0 (2026-12-01)

The skill now covers every Razorpay payment and payout product a typical app needs.

### Added

- Route: splits on the order or after payment, holds, `reverse_all` refunds, transfer reversals and Route webhooks.
- RazorpayX payouts: contacts, fund accounts, payouts over REST with a stored `X-Payout-Idempotency` key, IP allowlisting, payout states and webhooks.
- Saved cards (tokenisation) with `customer_id` at Checkout and token management, plus Smart Collect customer identifiers.
- Mobile apps: the server first flow for Android, iOS, React Native and Flutter with React Native and Flutter samples.
- Rust: constant time HMAC verification, an axum webhook route and REST order creation.

### Changed

- Rule 11 also covers payouts and transfers. Two new review checklist items.
- The banner shows Claude, Codex and Cursor.

## 1.2.0 (2026-12-01)

### Added

- UPI QR codes: single use and multiple use codes, the current expiry rules (2 minutes to 2 hours, single use only), QR webhooks and confirming payment from `qr_code.credited`.
- Settlements and reconciliation: the settlement formula, T+2 timing, settlement states and UTRs, the recon report with a daily reconciliation job, fees per payment and instant settlements.
- Two SDK traps: the Node recon method is `settlements.reports` (not `settlementRecon`) and its TypeScript type describes a single row while the API returns a collection.
- Review checklist item for a daily reconciliation job.

### Changed

- Rule 11 also covers instant settlements.
- New banner image with the supported agents and languages.

## 1.1.0 (2026-12-01)

### Added

- Every backend stack: raw webhook body handling and the official SDK verify calls for Express, Python (Django, Flask and FastAPI), PHP and Laravel, Java and Spring Boot, Go, Ruby on Rails and .NET.
- Subscriptions: plans, Checkout with `subscription_id`, the reversed signature message, states, retries and webhooks.
- Payment Links: creation, the callback signature, statuses and webhooks.
- Errors and recovery: the API error format, investigating before a retry, late authorisation, a reconciliation job for missed webhooks and disputes.
- The official Razorpay MCP server: remote and local setup, read only mode and the tools that move money.
- Rules 11 and 12: confirm before moving money and investigate before retrying.

### Changed

- The skill description and compatibility cover any backend, not only Next.js and Node.js.
- `payment.failed` is no longer treated as final, because a bank can authorize the payment up to 3 days later.
- The banner shows v1.1.0, the new topics and a logo for each supported language.

## 1.0.0 (2026-12-01)

### Added

- `razorpay-payments` skill: payment flow, 10 rules and a review checklist.
- References: Next.js App Router setup, orders and Checkout, signature verification and webhooks, capture and refunds, testing and go-live.
- Claude Code plugin and marketplace manifests.
- Validation script and GitHub Actions workflow.
