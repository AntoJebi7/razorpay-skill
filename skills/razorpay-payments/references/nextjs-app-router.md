# Next.js App Router setup

A complete one-time payment flow. Adapt the database and session calls to the project's own stack; keep every check.

```bash
npm i razorpay server-only
```

Files:

```
lib/razorpay.ts                       # server-only client and signature helpers
lib/session.ts                        # who is signed in (your auth library)
lib/orders.ts                         # your database calls (stubs to implement)
app/api/razorpay/order/route.ts       # creates an order
app/api/razorpay/verify/route.ts      # verifies the Checkout response, then the payment
app/api/razorpay/webhook/route.ts     # receives webhooks
components/pay-button.tsx             # opens Checkout
```

How an order becomes paid:

1. A valid **Checkout signature** proves the response came from Razorpay. It does **not** prove the money is captured.
2. The order is marked paid only when Razorpay reports the payment as **`captured`**, for this order and this amount. That comes from fetching the payment (verify route) or from `order.paid` / `payment.captured` (webhook). Razorpay's integration guide says to deliver only after the payment is captured.
3. Marking paid and queueing fulfilment happen in **one database transaction**. Fulfilment runs from a job queue (outbox), so a crash after payment never loses the order.

## lib/razorpay.ts

```ts
import "server-only";
import crypto from "node:crypto";
import Razorpay from "razorpay";

const keyId = process.env.RAZORPAY_KEY_ID;
const keySecret = process.env.RAZORPAY_KEY_SECRET;
if (!keyId || !keySecret) throw new Error("RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must be set");

export const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });

function hmacHex(secret: string, message: string): string {
  return crypto.createHmac("sha256", secret).update(message).digest("hex");
}

// Constant-time comparison. timingSafeEqual throws on different lengths, so check first.
function safeEqual(expected: string, received: string): boolean {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(received, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Checkout signature: HMAC SHA256 of "order_id|payment_id" with the key secret.
export function isValidPaymentSignature(orderId: string, paymentId: string, signature: string): boolean {
  return safeEqual(hmacHex(keySecret!, `${orderId}|${paymentId}`), signature);
}

// Webhook signature: HMAC SHA256 of the RAW request body with the webhook secret.
export function isValidWebhookSignature(rawBody: string, signature: string): boolean {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) throw new Error("RAZORPAY_WEBHOOK_SECRET must be set");
  return safeEqual(hmacHex(secret, rawBody), signature);
}
```

## lib/session.ts

```ts
import "server-only";

// Return the signed-in user's id or null. Use your auth library here
// (Auth.js, Clerk, Supabase, Lucia or your own session cookie).
export async function getSessionUserId(req: Request): Promise<string | null> {
  throw new Error("implement getSessionUserId");
}
```

## lib/orders.ts

Replace the bodies with the project's database. Two things matter:

- **Every status change is conditional** on the states it may come from, so a late or repeated event can never move an order backwards. A refunded order never becomes paid again.
- **Writes that belong together run in one transaction**: the webhook event id, the status change and the fulfilment job.

```ts
import "server-only";

export type OrderStatus = "created" | "failed" | "paid" | "partially_refunded" | "refunded";
export type StoredOrder = { id: string; userId: string; productId: string; amount: number; status: OrderStatus };

export type Tx = {
  // INSERT INTO webhook_events (event_id) VALUES ($1) ON CONFLICT DO NOTHING
  // Return false when the id already exists (the event was processed and committed before).
  recordWebhookEvent(eventId: string): Promise<boolean>;

  // UPDATE orders SET status = 'paid', payment_id = $2, paid_at = now()
  //  WHERE id = $1 AND amount = $3 AND status IN ('created', 'failed') RETURNING id;
  // 'failed' is allowed because a bank can authorize a payment up to 3 days late.
  // Return true only when this call changed the row.
  markPaid(orderId: string, paymentId: string, amountPaise: number): Promise<boolean>;

  // UPDATE orders SET status = 'failed' WHERE id = $1 AND status = 'created';
  markFailed(orderId: string): Promise<void>;

  // UPDATE orders SET status = $2 WHERE id = $1 AND status IN ('paid', 'partially_refunded');
  markRefunded(orderId: string, status: "partially_refunded" | "refunded"): Promise<void>;

  // INSERT INTO fulfilment_jobs (order_id) VALUES ($1) ON CONFLICT DO NOTHING  (the outbox)
  enqueueFulfilment(orderId: string): Promise<void>;
};

// Run fn inside one database transaction. Commit if it resolves, roll back if it throws.
export async function withTransaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  throw new Error("implement withTransaction");
}

export async function getPricePaise(productId: string): Promise<number | null> {
  // Look up the price on the server, e.g. from your products table. Integer paise.
  throw new Error("implement getPricePaise");
}

export async function saveOrder(order: StoredOrder): Promise<void> {
  throw new Error("implement saveOrder");
}

export async function findOrder(orderId: string): Promise<StoredOrder | null> {
  throw new Error("implement findOrder");
}

// Called by a cron job or queue worker: take pending fulfilment_jobs, call fulfil, mark each done.
// Leave failed jobs pending and retry them with backoff.
export async function runFulfilmentJobs(): Promise<void> {
  throw new Error("implement runFulfilmentJobs");
}

// Send the email, give course access and so on. Must be safe to run twice
// (a job can be retried after a crash), for example by recording what was already sent.
export async function fulfil(orderId: string): Promise<void> {}
```

## app/api/razorpay/order/route.ts

```ts
import crypto from "node:crypto";
import { razorpay } from "@/lib/razorpay";
import { getSessionUserId } from "@/lib/session";
import { getPricePaise, saveOrder } from "@/lib/orders";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const userId = await getSessionUserId(req);
  if (!userId) return Response.json({ error: "Sign in first" }, { status: 401 });
  // Add rate limiting here too (per user and per IP), so nobody can create orders in a loop.

  const body = (await req.json().catch(() => null)) as { productId?: unknown } | null;
  const productId = body?.productId;
  if (typeof productId !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(productId)) {
    return Response.json({ error: "Invalid productId" }, { status: 400 });
  }

  const amount = await getPricePaise(productId); // never trust an amount from the client
  if (!amount) return Response.json({ error: "Unknown product" }, { status: 404 });

  const order = await razorpay.orders.create({
    amount,
    currency: "INR",
    receipt: `rcpt_${crypto.randomUUID().replace(/-/g, "").slice(0, 32)}`, // max 40 characters
    notes: { productId, userId },
  });

  await saveOrder({ id: order.id, userId, productId, amount, status: "created" });
  return Response.json({ orderId: order.id, amount, currency: "INR" });
}
```

## app/api/razorpay/verify/route.ts

```ts
import { isValidPaymentSignature, razorpay } from "@/lib/razorpay";
import { getSessionUserId } from "@/lib/session";
import { findOrder, withTransaction } from "@/lib/orders";

export const runtime = "nodejs";

const isId = (v: unknown, prefix: string): v is string =>
  typeof v === "string" && v.startsWith(prefix) && v.length <= 64;

export async function POST(req: Request) {
  const userId = await getSessionUserId(req);
  if (!userId) return Response.json({ status: "error", error: "Sign in first" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const orderId = body?.razorpay_order_id;
  const paymentId = body?.razorpay_payment_id;
  const signature = body?.razorpay_signature;
  if (!isId(orderId, "order_") || !isId(paymentId, "pay_") || typeof signature !== "string") {
    return Response.json({ status: "error", error: "Invalid fields" }, { status: 400 });
  }

  // The order must be one this server created, for this user.
  const order = await findOrder(orderId);
  if (!order || order.userId !== userId) return Response.json({ status: "error", error: "Unknown order" }, { status: 404 });
  if (order.status === "paid") return Response.json({ status: "paid" });

  // 1. The response really came from Razorpay.
  if (!isValidPaymentSignature(order.id, paymentId, signature)) {
    return Response.json({ status: "error", error: "Invalid signature" }, { status: 400 });
  }

  // 2. The money is really captured, for this order and this amount.
  const payment = await razorpay.payments.fetch(paymentId);
  if (payment.order_id !== order.id || Number(payment.amount) !== order.amount || payment.currency !== "INR") {
    return Response.json({ status: "error", error: "Payment does not match the order" }, { status: 400 });
  }
  if (payment.status !== "captured") {
    // Usually "authorized": capture is still pending (auto-capture or your capture call).
    // Do not deliver yet. The webhook marks the order paid once it is captured.
    return Response.json({ status: "processing" }, { status: 202 });
  }

  // 3. Mark paid and queue fulfilment together.
  await withTransaction(async (tx) => {
    if (await tx.markPaid(order.id, payment.id, order.amount)) await tx.enqueueFulfilment(order.id);
  });
  return Response.json({ status: "paid" });
}
```

## app/api/razorpay/webhook/route.ts

Create the webhook in the Dashboard (Account & Settings, Webhooks) pointing at `https://your-domain/api/razorpay/webhook`, subscribe to `order.paid`, `payment.captured`, `payment.failed` and `refund.processed`. Set a secret there too.

```ts
import { isValidWebhookSignature } from "@/lib/razorpay";
import { withTransaction } from "@/lib/orders";

export const runtime = "nodejs";

type PaymentEntity = {
  id: string;
  order_id: string | null;
  status: string;
  amount: number;
  amount_refunded?: number;
  refund_status?: "partial" | "full" | null;
};
type RazorpayEvent = {
  event: string;
  payload: {
    payment?: { entity: PaymentEntity };
    order?: { entity: { id: string; amount_paid: number; status: string } };
    refund?: { entity: { id: string; payment_id: string } };
  };
};

export async function POST(req: Request) {
  const rawBody = await req.text(); // raw text: never JSON.parse before verifying
  const signature = req.headers.get("x-razorpay-signature");
  const eventId = req.headers.get("x-razorpay-event-id");

  if (!signature || !isValidWebhookSignature(rawBody, signature)) {
    return new Response("Invalid signature", { status: 400 });
  }
  if (!eventId) return new Response("Missing event id", { status: 400 });

  const evt = JSON.parse(rawBody) as RazorpayEvent;
  const payment = evt.payload.payment?.entity;

  try {
    // The event id is stored in the same transaction as its effects. If anything below throws,
    // everything rolls back, we answer 500 and Razorpay's retry processes the event again.
    await withTransaction(async (tx) => {
      if (!(await tx.recordWebhookEvent(eventId))) return; // processed and committed before

      switch (evt.event) {
        case "order.paid": {
          const order = evt.payload.order?.entity;
          if (order && payment?.status === "captured" && (await tx.markPaid(order.id, payment.id, order.amount_paid))) {
            await tx.enqueueFulfilment(order.id);
          }
          break;
        }
        case "payment.captured": {
          if (payment?.order_id && (await tx.markPaid(payment.order_id, payment.id, payment.amount))) {
            await tx.enqueueFulfilment(payment.order_id);
          }
          break;
        }
        case "payment.failed": {
          // Only a 'created' order becomes 'failed'; a paid order is never touched.
          if (payment?.order_id) await tx.markFailed(payment.order_id);
          break;
        }
        case "refund.processed": {
          if (payment?.order_id) {
            await tx.markRefunded(payment.order_id, payment.refund_status === "full" ? "refunded" : "partially_refunded");
          }
          break;
        }
      }
    });
  } catch (err) {
    console.error("razorpay webhook failed", eventId, err);
    return new Response("Retry later", { status: 500 });
  }

  return new Response("OK", { status: 200 });
}
```

The transaction holds only database writes, so it is fast. Slow work (emails, PDFs, access grants) happens later in `runFulfilmentJobs`, which retries on its own. That keeps the webhook well inside Razorpay's timeout and stops a failed email from causing a lost or doubled order.

## components/pay-button.tsx

```tsx
"use client";

import { useState } from "react";

type CheckoutSuccess = { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string };
type CheckoutFailure = { error: { code: string; description: string; reason: string; metadata: { order_id: string; payment_id: string } } };
type RazorpayInstance = { open(): void; on(event: "payment.failed", cb: (r: CheckoutFailure) => void): void };

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

function loadCheckout(): Promise<boolean> {
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function PayButton({ productId }: { productId: string }) {
  const [status, setStatus] = useState<"idle" | "loading" | "processing" | "paid" | "failed">("idle");
  const [message, setMessage] = useState("");

  async function pay() {
    setStatus("loading");
    setMessage("");
    if (!(await loadCheckout()) || !window.Razorpay) {
      setStatus("failed");
      setMessage("Could not load the payment form. Check your connection and try again.");
      return;
    }

    const res = await fetch("/api/razorpay/order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId }),
    });
    if (!res.ok) {
      setStatus("failed");
      setMessage("Could not start the payment. Please try again.");
      return;
    }
    const { orderId, amount, currency } = (await res.json()) as { orderId: string; amount: number; currency: string };

    const rzp = new window.Razorpay({
      key: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
      order_id: orderId,
      amount,
      currency,
      name: "Your business name",
      description: "Order payment",
      handler: async (response: CheckoutSuccess) => {
        const verify = await fetch("/api/razorpay/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(response),
        });
        const result = (await verify.json()) as { status: "paid" | "processing" | "error" };
        if (result.status === "paid") {
          setStatus("paid");
        } else if (result.status === "processing") {
          setStatus("processing");
          setMessage("Payment received. We are confirming it and will update your order shortly.");
        } else {
          setStatus("failed");
          setMessage("We could not confirm this payment. If money was deducted, contact support.");
        }
      },
      modal: { ondismiss: () => setStatus("idle") },
    });

    rzp.on("payment.failed", (r) => {
      setStatus("failed");
      setMessage(r.error.description || "Payment failed. Please try again.");
    });
    rzp.open();
  }

  return (
    <div>
      <button type="button" onClick={pay} disabled={status === "loading" || status === "processing" || status === "paid"}>
        {status === "paid" ? "Paid" : status === "loading" ? "Opening..." : "Pay now"}
      </button>
      {message && <p role="alert">{message}</p>}
    </div>
  );
}
```

Notes:
- The source of truth is your database, updated by the verify route and the webhook. A page that shows order status should read it from the server; in the `processing` case, check it again after a few seconds.
- `prefill: { name, email, contact }` and `theme: { color }` are optional Checkout options. Pass only data you already have.

## Before production

These samples show the payment logic. Add the rest of a production API around them:

- [ ] Real authentication on the order and verify routes, with each order tied to the user who created it
- [ ] Rate limiting on order creation and verification (per user and per IP)
- [ ] Input validation on every route (the samples check types and id formats; a schema library such as zod is fine)
- [ ] `withTransaction`, the conditional updates and a unique index on `webhook_events.event_id` in your real database
- [ ] A worker or cron job running `runFulfilmentJobs`, with alerts when jobs keep failing
- [ ] The reconciliation job from [errors-and-recovery.md](errors-and-recovery.md) for payments whose webhook never arrived
- [ ] Error monitoring on the webhook route, so repeated 500s are noticed before Razorpay disables the webhook
