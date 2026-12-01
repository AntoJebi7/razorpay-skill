# Changelog

All notable changes to this skill are listed here. Versions follow [Semantic Versioning](https://semver.org).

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
