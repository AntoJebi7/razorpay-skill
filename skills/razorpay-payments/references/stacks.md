# Any backend stack

The flow is the same in every language: create the order on the server, open Checkout in the browser, verify the signature on the server and confirm through the webhook. Only three things change between stacks:

1. How you read the **raw** webhook body
2. Which official SDK call verifies a signature
3. Whether that call returns a boolean or throws

Official SDKs: Node `razorpay`, Python `razorpay`, PHP `razorpay/razorpay`, Java `com.razorpay:razorpay-java`, Go `github.com/razorpay/razorpay-go`, Ruby `razorpay`, .NET `Razorpay`. Install the current version from each package registry. Rust has no official SDK; see the Rust section for plain HMAC and REST calls.

## Signature messages (same in every language)

| What | HMAC SHA256 message | Key |
|---|---|---|
| Standard Checkout | `order_id + "\|" + razorpay_payment_id` | key secret |
| Subscription Checkout | `razorpay_payment_id + "\|" + subscription_id` | key secret |
| Payment Link callback | `payment_link_id + "\|" + payment_link_reference_id + "\|" + payment_link_status + "\|" + razorpay_payment_id` | key secret |
| Webhook | the raw request body, byte for byte | webhook secret |

Take `order_id`, `subscription_id` and `payment_link_id` from **your database**, not from the browser. Every SDK helper below reads them from a field named after the Razorpay response (for example `razorpay_order_id`), so put your stored value in that field.

**A valid signature is step one, not proof of payment.** After it passes, fetch the payment (`GET /v1/payments/{id}` or the SDK's fetch call) and mark the order paid only if its `status` is `captured`, its `order_id` is yours and its `amount` matches. If it is `authorized`, answer "processing" and let the webhook finish. The Express sample shows the full flow. Every language below shows the capture check after the signature check.

## Reading the raw webhook body

| Stack | Raw body | Signature header |
|---|---|---|
| Next.js App Router | `await req.text()` | `req.headers.get("x-razorpay-signature")` |
| Express | `express.raw({ type: "application/json" })` on the webhook route, then `req.body.toString("utf8")` | `req.get("x-razorpay-signature")` |
| Django | `request.body` (bytes) | `request.headers["X-Razorpay-Signature"]` |
| Flask | `request.get_data(as_text=True)` | `request.headers["X-Razorpay-Signature"]` |
| FastAPI | `(await request.body()).decode()` | `request.headers["x-razorpay-signature"]` |
| Laravel | `$request->getContent()` | `$request->header('X-Razorpay-Signature')` |
| Plain PHP | `file_get_contents('php://input')` | `$_SERVER['HTTP_X_RAZORPAY_SIGNATURE']` |
| Spring Boot | `@RequestBody String payload` | `@RequestHeader("X-Razorpay-Signature") String signature` |
| Go `net/http` | `io.ReadAll(r.Body)` | `r.Header.Get("X-Razorpay-Signature")` |
| Rails | `request.raw_post` | `request.headers["X-Razorpay-Signature"]` |
| ASP.NET Core | `await new StreamReader(Request.Body).ReadToEndAsync()` | `Request.Headers["X-Razorpay-Signature"]` |
| Rust (axum, actix-web) | a `Bytes` body extractor | `headers.get("x-razorpay-signature")` |

Common mistakes:

- **Express:** a global `app.use(express.json())` parses the body before your route sees it. Register the webhook route with `express.raw()` **before** `express.json()`. Another option is to exclude that path from the JSON parser.
- **Django:** CSRF middleware rejects the POST. Mark the webhook view `@csrf_exempt` (the signature check replaces CSRF here).
- **Laravel:** add the webhook path to the CSRF exceptions. Do not read `$request->all()` and re-encode it.
- **ASP.NET Core:** if middleware reads the body first, call `Request.EnableBuffering()` and rewind the stream before reading it.
- **Any framework:** do not verify `json.dumps(data)`, `json_encode($data)` or `JSON.stringify(body)`. Re-encoding changes spacing and key order, so the HMAC no longer matches.

The event id for deduplication is in the `x-razorpay-event-id` header on every stack.

## Official verify helpers

| Language | Checkout signature | Webhook signature | On mismatch | Constant time |
|---|---|---|---|---|
| Node | `validatePaymentVerification({ order_id, payment_id }, signature, secret)` | `validateWebhookSignature(rawBody, signature, secret)` | returns `false` | No (`===`) |
| Python | `client.utility.verify_payment_signature({...})` | `client.utility.verify_webhook_signature(raw_body, signature, secret)` | raises `SignatureVerificationError` | Yes |
| PHP | `$api->utility->verifyPaymentSignature([...])` | `$api->utility->verifyWebhookSignature($rawBody, $signature, $secret)` | throws `SignatureVerificationError` | Yes |
| Java | `Utils.verifyPaymentSignature(json, secret)` | `Utils.verifyWebhookSignature(rawBody, signature, secret)` | returns `false` | Yes |
| Go | `utils.VerifyPaymentSignature(params, signature, secret)` | `utils.VerifyWebhookSignature(rawBody, signature, secret)` | returns `false` | Yes |
| Ruby | `Razorpay::Utility.verify_payment_signature(hash)` | `Razorpay::Utility.verify_webhook_signature(raw_body, signature, secret)` | raises `SecurityError` | Yes |
| .NET | `Utils.verifyPaymentSignature(dict)` | `Utils.verifyWebhookSignature(rawBody, signature, secret)` | throws `SignatureVerificationError` | No (`Equals`) |

Checked against each SDK's source on GitHub. Where the helper is not constant time (Node and .NET), write the HMAC yourself as shown below.

Helpers that throw must be wrapped: treat the exception as "invalid signature" and return 400. Do not let it bubble up as a 500, because Razorpay retries 5xx responses and the webhook can get disabled.

## Node with Express

```js
const express = require("express");
const crypto = require("node:crypto");
const Razorpay = require("razorpay");

const app = express();
const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});

function safeEqual(a, b) {
  const x = Buffer.from(a, "utf8");
  const y = Buffer.from(b, "utf8");
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
const hmac = (message, secret) =>
  crypto.createHmac("sha256", secret).update(message).digest("hex");

// Raw body route first, before express.json()
app.post("/api/razorpay/webhook", express.raw({ type: "application/json" }), async (req, res) => {
  const raw = req.body.toString("utf8");
  const signature = req.get("x-razorpay-signature") || "";
  if (!safeEqual(hmac(raw, process.env.RAZORPAY_WEBHOOK_SECRET), signature)) {
    return res.status(400).send("invalid signature");
  }
  const eventId = req.get("x-razorpay-event-id");
  if (!eventId) return res.status(400).send("missing event id");
  const event = JSON.parse(raw);
  try {
    // One transaction: store the event id and apply its effects together.
    // If anything throws, it rolls back and the 500 makes Razorpay retry.
    await withTransaction(async (tx) => {
      if (!(await tx.recordWebhookEvent(eventId))) return; // already processed
      await applyEvent(tx, event); // order.paid, payment.captured, payment.failed, refund.processed
    });
  } catch (err) {
    return res.status(500).send("retry later");
  }
  res.sendStatus(200);
});

app.use(express.json());

app.post("/api/razorpay/order", requireUser, rateLimit, async (req, res) => {
  const { productId } = req.body ?? {};
  if (typeof productId !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(productId)) return res.status(400).json({ error: "invalid productId" });
  const pricePaise = await getPricePaise(productId); // from your database
  if (!pricePaise) return res.status(404).json({ error: "unknown product" });
  const order = await razorpay.orders.create({
    amount: pricePaise,
    currency: "INR",
    receipt: `rcpt_${Date.now()}`,
  });
  await saveOrder(order.id, req.user.id, productId, pricePaise);
  res.json({ orderId: order.id, amount: order.amount, keyId: process.env.RAZORPAY_KEY_ID });
});

app.post("/api/razorpay/verify", requireUser, rateLimit, async (req, res) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body ?? {};
  if (typeof razorpay_payment_id !== "string" || typeof razorpay_signature !== "string") return res.status(400).json({ status: "error" });
  const order = await findOrder(razorpay_order_id); // must exist in your database
  if (!order || order.userId !== req.user.id) return res.status(404).json({ status: "error" });

  // 1. The response came from Razorpay.
  const expected = hmac(`${order.id}|${razorpay_payment_id}`, process.env.RAZORPAY_KEY_SECRET);
  if (!safeEqual(expected, razorpay_signature)) return res.status(400).json({ status: "error" });

  // 2. The money is captured, for this order and amount. A valid signature alone is not enough.
  const payment = await razorpay.payments.fetch(razorpay_payment_id);
  if (payment.order_id !== order.id || Number(payment.amount) !== order.amount) return res.status(400).json({ status: "error" });
  if (payment.status !== "captured") return res.status(202).json({ status: "processing" }); // the webhook finishes it

  // 3. Conditional update plus a fulfilment job, in one transaction.
  await withTransaction(async (tx) => {
    if (await tx.markPaid(order.id, payment.id, order.amount)) await tx.enqueueFulfilment(order.id);
  });
  res.json({ status: "paid" });
});
```

`requireUser`, `rateLimit`, `getPricePaise`, `saveOrder`, `findOrder`, `withTransaction` and `applyEvent` are your own functions. [nextjs-app-router.md](nextjs-app-router.md) defines the transaction contract (`recordWebhookEvent`, conditional `markPaid`, `enqueueFulfilment`) and the event handling; the same design applies in every language below.

## Python

```python
import razorpay
from razorpay.errors import SignatureVerificationError

client = razorpay.Client(auth=(KEY_ID, KEY_SECRET))

order = client.order.create({"amount": price_paise, "currency": "INR", "receipt": receipt})

# Checkout signature: use the order id from your database
try:
    client.utility.verify_payment_signature({
        "razorpay_order_id": stored_order_id,
        "razorpay_payment_id": payment_id,
        "razorpay_signature": signature,
    })
except SignatureVerificationError:
    ...  # reject, do not fulfil

payment = client.payment.fetch(payment_id)
if payment["status"] != "captured" or payment["order_id"] != stored_order_id or payment["amount"] != stored_amount:
    ...  # not paid yet (answer "processing") or not this order: do not mark paid

# Webhook: raw body as text
try:
    client.utility.verify_webhook_signature(raw_body, header_signature, WEBHOOK_SECRET)
except SignatureVerificationError:
    ...  # return 400
```

Django view:

```python
from django.views.decorators.csrf import csrf_exempt
from django.http import HttpResponse

@csrf_exempt
def razorpay_webhook(request):
    raw_body = request.body.decode("utf-8")
    signature = request.headers.get("X-Razorpay-Signature", "")
    try:
        client.utility.verify_webhook_signature(raw_body, signature, WEBHOOK_SECRET)
    except SignatureVerificationError:
        return HttpResponse(status=400)
    event_id = request.headers.get("X-Razorpay-Event-Id")
    # in one DB transaction: insert event_id (skip if present) and apply the event; on error roll back and return 500
    return HttpResponse(status=200)
```

## PHP and Laravel

```php
use Razorpay\Api\Api;
use Razorpay\Api\Errors\SignatureVerificationError;

$api = new Api(env('RAZORPAY_KEY_ID'), env('RAZORPAY_KEY_SECRET'));

$order = $api->order->create([
    'amount' => $pricePaise,
    'currency' => 'INR',
    'receipt' => $receipt,
]);

try {
    $api->utility->verifyPaymentSignature([
        'razorpay_order_id' => $storedOrderId,
        'razorpay_payment_id' => $paymentId,
        'razorpay_signature' => $signature,
    ]);
} catch (SignatureVerificationError $e) {
    // reject, do not fulfil
}

$payment = $api->payment->fetch($paymentId);
if ($payment->status !== 'captured' || $payment->order_id !== $storedOrderId || $payment->amount !== $storedAmount) {
    // not paid yet (answer "processing") or not this order: do not mark paid
}

// Webhook controller (Laravel)
$raw = $request->getContent();
try {
    $api->utility->verifyWebhookSignature($raw, $request->header('X-Razorpay-Signature'), env('RAZORPAY_WEBHOOK_SECRET'));
} catch (SignatureVerificationError $e) {
    return response('invalid signature', 400);
}
```

## Java and Spring Boot

```java
RazorpayClient razorpay = new RazorpayClient(keyId, keySecret);

JSONObject orderRequest = new JSONObject();
orderRequest.put("amount", pricePaise); // integer paise
orderRequest.put("currency", "INR");
orderRequest.put("receipt", receipt);
Order order = razorpay.orders.create(orderRequest);

JSONObject attrs = new JSONObject();
attrs.put("razorpay_order_id", storedOrderId);
attrs.put("razorpay_payment_id", paymentId);
attrs.put("razorpay_signature", signature);
boolean valid = Utils.verifyPaymentSignature(attrs, keySecret);
// if (!valid): reject, do not fulfil

Payment payment = razorpay.payments.fetch(paymentId);
Number amount = payment.get("amount");
boolean paid = "captured".equals(payment.get("status"))
        && storedOrderId.equals(payment.get("order_id"))
        && amount != null && amount.longValue() == storedAmount;
// if (!paid): not paid yet (answer "processing") or not this order; do not mark paid

@PostMapping("/api/razorpay/webhook")
public ResponseEntity<String> webhook(@RequestBody String payload,
                                      @RequestHeader("X-Razorpay-Signature") String signature) throws RazorpayException {
    if (!Utils.verifyWebhookSignature(payload, signature, webhookSecret)) {
        return ResponseEntity.badRequest().body("invalid signature");
    }
    // in one DB transaction: insert the event id (skip if present) and apply the event; on error return 500
    return ResponseEntity.ok("ok");
}
```

## Go

```go
import (
    razorpay "github.com/razorpay/razorpay-go"
    "github.com/razorpay/razorpay-go/utils"
)

client := razorpay.NewClient(keyID, keySecret)
order, err := client.Order.Create(map[string]interface{}{
    "amount":   pricePaise,
    "currency": "INR",
    "receipt":  receipt,
}, nil)

params := map[string]interface{}{
    "razorpay_order_id":   storedOrderID,
    "razorpay_payment_id": paymentID,
}
valid := utils.VerifyPaymentSignature(params, signature, keySecret)
// if !valid: reject, do not fulfil

payment, err := client.Payment.Fetch(paymentID, nil, nil)
status, _ := payment["status"].(string)
orderID, _ := payment["order_id"].(string)
amount, _ := payment["amount"].(float64) // JSON numbers decode as float64
paid := err == nil && status == "captured" && orderID == storedOrderID && int64(amount) == storedAmount
// if !paid: not paid yet (answer "processing") or not this order; do not mark paid

func webhook(w http.ResponseWriter, r *http.Request) {
    body, err := io.ReadAll(r.Body)
    if err != nil || !utils.VerifyWebhookSignature(string(body), r.Header.Get("X-Razorpay-Signature"), webhookSecret) {
        http.Error(w, "invalid signature", http.StatusBadRequest)
        return
    }
    // in one DB transaction: insert X-Razorpay-Event-Id (skip if present) and apply the event; on error return 500
    w.WriteHeader(http.StatusOK)
}
```

## Ruby on Rails

```ruby
Razorpay.setup(ENV["RAZORPAY_KEY_ID"], ENV["RAZORPAY_KEY_SECRET"])

order = Razorpay::Order.create(amount: price_paise, currency: "INR", receipt: receipt)

begin
  Razorpay::Utility.verify_payment_signature(
    razorpay_order_id: stored_order_id,
    razorpay_payment_id: payment_id,
    razorpay_signature: signature
  )
rescue SecurityError
  # reject, do not fulfil
end

payment = Razorpay::Payment.fetch(payment_id)
unless payment.status == "captured" && payment.order_id == stored_order_id && payment.amount == stored_amount
  # not paid yet (answer "processing") or not this order: do not mark paid
end

# Webhook controller: skip_forgery_protection for this action
begin
  Razorpay::Utility.verify_webhook_signature(request.raw_post, request.headers["X-Razorpay-Signature"], ENV["RAZORPAY_WEBHOOK_SECRET"])
rescue SecurityError
  return head(:bad_request)
end
```

## .NET

```csharp
var client = new RazorpayClient(keyId, keySecret);
var order = client.Order.Create(new Dictionary<string, object> {
    { "amount", pricePaise },
    { "currency", "INR" },
    { "receipt", receipt },
});
```

The .NET SDK compares signatures with `Equals`, so verify with your own constant time check (.NET 5 or later):

```csharp
using System.Security.Cryptography;
using System.Text;

static bool IsValid(string message, string signature, string secret)
{
    using var h = new HMACSHA256(Encoding.UTF8.GetBytes(secret));
    var expected = Convert.ToHexString(h.ComputeHash(Encoding.UTF8.GetBytes(message))).ToLowerInvariant();
    return CryptographicOperations.FixedTimeEquals(
        Encoding.UTF8.GetBytes(expected), Encoding.UTF8.GetBytes(signature ?? ""));
}

// Checkout: IsValid($"{storedOrderId}|{paymentId}", signature, keySecret)
// Webhook:  IsValid(rawBody, Request.Headers["X-Razorpay-Signature"], webhookSecret)
```

After a valid Checkout signature, confirm the capture:

```csharp
Payment payment = client.Payment.Fetch(paymentId);
bool paid = (string)payment["status"] == "captured"
    && (string)payment["order_id"] == storedOrderId
    && (long)payment["amount"] == storedAmount;
// if (!paid): not paid yet (answer "processing") or not this order; do not mark paid
```

## Rust

Razorpay has no official Rust SDK. None is needed: call the REST API with basic auth and verify signatures with the `hmac`, `sha2` and `hex` crates. `verify_slice` compares in constant time.

```toml
[dependencies]
hmac = "0.12"
sha2 = "0.10"
hex = "0.4"
```

```rust
use hmac::{Hmac, Mac};
use sha2::Sha256;

type HmacSha256 = Hmac<Sha256>;

/// Constant time HMAC SHA256 check against a hex signature from Razorpay.
pub fn is_valid_signature(message: &[u8], signature_hex: &str, secret: &str) -> bool {
    let Ok(signature) = hex::decode(signature_hex) else { return false };
    let mut mac = HmacSha256::new_from_slice(secret.as_bytes()).expect("HMAC accepts any key length");
    mac.update(message);
    mac.verify_slice(&signature).is_ok()
}

// Checkout: is_valid_signature(format!("{stored_order_id}|{payment_id}").as_bytes(), &signature, &key_secret)
// Webhook:  is_valid_signature(&raw_body, &header_signature, &webhook_secret)
```

Webhook route in axum: take the body as `Bytes` so nothing parses it first.

```rust
use axum::{body::Bytes, http::{HeaderMap, StatusCode}};

async fn razorpay_webhook(headers: HeaderMap, body: Bytes) -> StatusCode {
    let signature = headers.get("x-razorpay-signature").and_then(|v| v.to_str().ok()).unwrap_or("");
    let secret = std::env::var("RAZORPAY_WEBHOOK_SECRET").unwrap_or_default();
    if !is_valid_signature(&body, signature, &secret) {
        return StatusCode::BAD_REQUEST;
    }
    // in one DB transaction: insert x-razorpay-event-id (skip if present) and apply the event
    // parsed with serde_json::from_slice(&body); on error roll back and return 500
    StatusCode::OK
}
```

In actix-web, take `body: web::Bytes` the same way. Create orders with any HTTP client, for example reqwest:

```rust
let order: serde_json::Value = reqwest::Client::new()
    .post("https://api.razorpay.com/v1/orders")
    .basic_auth(&key_id, Some(&key_secret))
    .json(&serde_json::json!({ "amount": price_paise, "currency": "INR", "receipt": receipt }))
    .send().await?
    .error_for_status()?
    .json().await?;
let order_id = order["id"].as_str().unwrap_or_default();
```

After a valid Checkout signature, fetch the payment the same way and confirm the capture:

```rust
let payment: serde_json::Value = reqwest::Client::new()
    .get(format!("https://api.razorpay.com/v1/payments/{payment_id}"))
    .basic_auth(&key_id, Some(&key_secret))
    .send().await?
    .error_for_status()?
    .json().await?;
let paid = payment["status"] == "captured"
    && payment["order_id"] == stored_order_id
    && payment["amount"].as_i64() == Some(stored_amount);
// if !paid: not paid yet (answer "processing") or not this order; do not mark paid
```

## Frontend

Checkout is the same script on every stack: load `https://checkout.razorpay.com/v1/checkout.js`, pass `key` (the key id), `order_id`, `amount` and `currency` from your server, then post the handler response to your verify endpoint. Server rendered apps (Django templates, Blade, ERB, Thymeleaf, Razor) use the same snippet. See [orders-and-checkout.md](orders-and-checkout.md) for the options.
