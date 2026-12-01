# Next.js App Router setup

A complete one-time payment flow. Adapt the database calls to the project's own data layer; keep every check.

```bash
npm i razorpay server-only
```

Files:

```
lib/razorpay.ts                       # server-only client and signature helpers
lib/orders.ts                         # your database calls (stubs to implement)
app/api/razorpay/order/route.ts       # creates an order
app/api/razorpay/verify/route.ts      # verifies the Checkout response
app/api/razorpay/webhook/route.ts     # receives webhooks
components/pay-button.tsx             # opens Checkout
```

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

## lib/orders.ts

Replace the bodies with the project's database. The important part is `markPaid`: it must update only an order that is not already paid and report whether this call did the update. That is what makes fulfilment run exactly once.

```ts
import "server-only";

export type StoredOrder = { id: string; productId: string; amount: number; status: "created" | "paid" | "failed" | "refunded" };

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

// SQL example: UPDATE orders SET status = 'paid', payment_id = $2
//              WHERE id = $1 AND status <> 'paid' RETURNING id;
// Return true only when a row was updated.
export async function markPaid(orderId: string, paymentId: string): Promise<boolean> {
  throw new Error("implement markPaid");
}

// Store the event id with a unique index. Return false if it was already stored.
export async function recordWebhookEvent(eventId: string): Promise<boolean> {
  throw new Error("implement recordWebhookEvent");
}

export async function fulfil(orderId: string): Promise<void> {
  // Send the email, give course access and so on. Runs once per order, after markPaid returns true.
}
```

## app/api/razorpay/order/route.ts

```ts
import crypto from "node:crypto";
import { razorpay } from "@/lib/razorpay";
import { getPricePaise, saveOrder } from "@/lib/orders";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const { productId } = (await req.json()) as { productId?: string };
  if (!productId) return Response.json({ error: "productId is required" }, { status: 400 });

  const amount = await getPricePaise(productId); // never trust an amount from the client
  if (!amount) return Response.json({ error: "Unknown product" }, { status: 404 });

  const order = await razorpay.orders.create({
    amount,
    currency: "INR",
    receipt: `rcpt_${crypto.randomUUID().replace(/-/g, "").slice(0, 32)}`, // max 40 characters
    notes: { productId },
  });

  await saveOrder({ id: order.id, productId, amount, status: "created" });
  return Response.json({ orderId: order.id, amount, currency: "INR" });
}
```

## app/api/razorpay/verify/route.ts

```ts
import { isValidPaymentSignature } from "@/lib/razorpay";
import { findOrder, fulfil, markPaid } from "@/lib/orders";

export const runtime = "nodejs";

type CheckoutResponse = {
  razorpay_order_id?: string;
  razorpay_payment_id?: string;
  razorpay_signature?: string;
};

export async function POST(req: Request) {
  const body = (await req.json()) as CheckoutResponse;
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = body;
  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
    return Response.json({ ok: false, error: "Missing fields" }, { status: 400 });
  }

  // The order must be one this server created.
  const order = await findOrder(razorpay_order_id);
  if (!order) return Response.json({ ok: false, error: "Unknown order" }, { status: 404 });

  if (!isValidPaymentSignature(order.id, razorpay_payment_id, razorpay_signature)) {
    // Possible tampering. Do not fulfil and do not retry.
    return Response.json({ ok: false, error: "Invalid signature" }, { status: 400 });
  }

  if (await markPaid(order.id, razorpay_payment_id)) await fulfil(order.id);
  return Response.json({ ok: true });
}
```

## app/api/razorpay/webhook/route.ts

Create the webhook in the Dashboard (Account & Settings, Webhooks) pointing at `https://your-domain/api/razorpay/webhook`, subscribe to `order.paid`, `payment.captured`, `payment.failed` and `refund.processed`. Set a secret there too.

```ts
import { isValidWebhookSignature } from "@/lib/razorpay";
import { fulfil, markPaid, recordWebhookEvent } from "@/lib/orders";

export const runtime = "nodejs";

type RazorpayEvent = {
  event: string;
  payload: {
    payment?: { entity: { id: string; order_id: string | null; status: string } };
    order?: { entity: { id: string } };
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

  // At-least-once delivery: skip events already handled.
  if (eventId && !(await recordWebhookEvent(eventId))) return new Response("Duplicate", { status: 200 });

  const evt = JSON.parse(rawBody) as RazorpayEvent;

  switch (evt.event) {
    case "order.paid":
    case "payment.captured": {
      const orderId = evt.payload.order?.entity.id ?? evt.payload.payment?.entity.order_id;
      const paymentId = evt.payload.payment?.entity.id;
      if (orderId && paymentId && (await markPaid(orderId, paymentId))) await fulfil(orderId);
      break;
    }
    case "payment.failed":
      // Record the failure for support. Do not mark a paid order as failed:
      // events can arrive out of order and the customer may retry and succeed.
      break;
    case "refund.processed":
      // Mark the order refunded in your database.
      break;
  }

  return new Response("OK", { status: 200 }); // any non-2xx makes Razorpay retry
}
```

If the handler does slow work (emails, PDFs), record the event and return 2xx first, then process it in a queue or background job. If recording fails, return 5xx so Razorpay retries.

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
  const [status, setStatus] = useState<"idle" | "loading" | "paid" | "failed">("idle");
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
        const result = (await verify.json()) as { ok: boolean };
        setStatus(result.ok ? "paid" : "failed");
        if (!result.ok) setMessage("We could not confirm this payment. If money was deducted, contact support.");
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
      <button type="button" onClick={pay} disabled={status === "loading" || status === "paid"}>
        {status === "paid" ? "Paid" : status === "loading" ? "Opening..." : "Pay now"}
      </button>
      {message && <p role="alert">{message}</p>}
    </div>
  );
}
```

Notes:
- Showing "Paid" after the verify call is fine for the user, but the source of truth is your database, which the webhook also updates. A page that shows order status should read it from the server.
- `prefill: { name, email, contact }` and `theme: { color }` are optional Checkout options. Pass only data you already have.
