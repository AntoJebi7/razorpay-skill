# RazorpayX payouts

Payouts send money **out**: vendor payments, salaries, cashback, refunds to a bank account. They run on RazorpayX (Razorpay's business banking product), which needs its own activation and KYC. This is outgoing money, so every rule here is stricter than for incoming payments.

## The model

1. **Contact**: who you pay (`POST /v1/contacts`).
2. **Fund account**: where the money goes, a bank account or a UPI id, linked to the contact (`POST /v1/fund_accounts`).
3. **Payout**: the transfer from your RazorpayX account to that fund account (`POST /v1/payouts`).

The official Node SDK (2.9.8) has no payouts or contacts resource. Call the REST API with basic auth (key id and key secret), as below.

## Create a payout

```ts
import { randomUUID } from "node:crypto";

const auth = "Basic " + Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString("base64");

async function rzpx(path: string, body: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    method: "POST",
    headers: { Authorization: auth, "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data?.error?.description ?? "RazorpayX error"), { status: res.status, data });
  return data;
}

const contact = await rzpx("/contacts", { name: vendor.name, type: "vendor", reference_id: vendor.id });
const fundAccount = await rzpx("/fund_accounts", {
  contact_id: contact.id,
  account_type: "bank_account",
  bank_account: { name: vendor.accountName, ifsc: vendor.ifsc, account_number: vendor.accountNumber },
});

// 1. Create the idempotency key and save it with your payout record BEFORE calling the API.
const payoutRecord = await savePayoutRequest({ vendorId: vendor.id, amountPaise: 250000, idempotencyKey: randomUUID() });

// 2. Send it. On a timeout, retry with the SAME key and the SAME body.
const payout = await rzpx(
  "/payouts",
  {
    account_number: process.env.RAZORPAYX_ACCOUNT_NUMBER, // your RazorpayX account, not the vendor's
    fund_account_id: fundAccount.id,
    amount: payoutRecord.amountPaise,                     // paise, minimum 100
    currency: "INR",
    mode: "IMPS",                                         // IMPS, NEFT, RTGS or UPI, upper case
    purpose: "vendor bill",
    queue_if_low_balance: true,
    reference_id: payoutRecord.id,
  },
  { "X-Payout-Idempotency": payoutRecord.idempotencyKey },
);
```

## Rules that prevent double payouts

- **`X-Payout-Idempotency` is mandatory** on Create Payout (since March 15, 2025). The key is 4 to 36 characters: letters, numbers, hyphens, underscores and spaces. A random UUID fits.
- **One key per payout, stored before the first call.** A retry must reuse the same key with an identical body; a different body is rejected as `BAD_REQUEST`.
- Never generate a new key because a call timed out. That is exactly how a vendor gets paid twice.
- **Allowlist your server IPs** in the RazorpayX Dashboard or payout calls fail. Serverless platforms with changing IPs need a fixed egress IP.
- `account_number` is **your** RazorpayX account number (Dashboard, Banking, Customer Identifier). It differs between test and live mode.
- `mode` is case sensitive. Use `UPI` with a `vpa` fund account.

## Payout states

`pending` (waiting for approval, if approval workflow is on), `queued` (low balance), `scheduled`, `processing`, `processed`, `reversed` (failed, money returned), `cancelled`, `rejected` and `failed`.

Only `processed` means the beneficiary's bank accepted it. A payout in `processing` is not done yet.

## Webhooks

Set them up in the RazorpayX Dashboard. Verify them exactly like payment webhooks: raw body, webhook secret, constant time compare, event id stored in the same transaction as the status change. Payout events can arrive out of order: never move a `processed` payout back to `processing`.

| Event | Meaning |
|---|---|
| `payout.pending` | Waiting for approval |
| `payout.queued` | Waiting for balance |
| `payout.initiated` | Sent for processing |
| `payout.processed` | Done. Mark it paid |
| `payout.updated` | Something changed, for example the UTR arrived |
| `payout.reversed` | Failed after sending; the money came back |
| `payout.failed` | Failed |
| `payout.rejected` | Rejected by your team |

## Agent rules

- **Never create a payout without the user's explicit approval** for that payout: show the beneficiary name, the masked account, the amount in rupees and the mode.
- Build in test mode first. Test and live use different keys and different `account_number` values.
- Consider turning on the RazorpayX approval workflow so a person approves every payout the code creates.
- The official MCP server can only read payouts (`fetch_all_payouts`, `fetch_payout_by_id`).
