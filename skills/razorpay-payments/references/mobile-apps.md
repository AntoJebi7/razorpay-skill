# Mobile apps

Native and cross platform apps use Razorpay's Checkout SDKs. The server side does not change: **your backend creates the order, verifies the signature and handles webhooks.** The app only opens Checkout.

| Platform | Official package |
|---|---|
| Android | `com.razorpay:checkout` (Maven Central) |
| iOS | `razorpay-pod` (CocoaPods) or Swift Package Manager |
| React Native | `react-native-razorpay` (npm) |
| Flutter | `razorpay_flutter` (pub.dev) |

Install the current version from each registry and follow the platform's setup page on https://razorpay.com/docs/payments/payment-gateway/ .

## The flow

1. The app asks **your** server to create an order (`POST /api/razorpay/order`). The server sets the amount.
2. The server returns `order_id`, `amount` and the public `key_id`.
3. The app opens Checkout with those values.
4. On success, the app sends `razorpay_payment_id`, `razorpay_order_id` and `razorpay_signature` to your verify endpoint.
5. The server verifies the signature, fetches the payment and returns `paid` only if it is captured, otherwise `processing`. The webhook completes processing orders.

## React Native

```ts
import RazorpayCheckout from "react-native-razorpay";

const { orderId, amount, keyId } = await api.post("/api/razorpay/order", { productId });
try {
  const data = await RazorpayCheckout.open({ key: keyId, order_id: orderId, amount, currency: "INR", name: "Your app" });
  await api.post("/api/razorpay/verify", data); // razorpay_payment_id, razorpay_order_id, razorpay_signature
} catch (e) {
  // The customer closed Checkout or the payment failed. Offer a retry.
}
```

## Flutter

```dart
final _razorpay = Razorpay();

_razorpay.on(Razorpay.EVENT_PAYMENT_SUCCESS, (PaymentSuccessResponse r) async {
  await api.verify(r.paymentId, r.orderId, r.signature); // your server checks the signature
});
_razorpay.on(Razorpay.EVENT_PAYMENT_ERROR, (PaymentFailureResponse r) { /* offer a retry */ });

_razorpay.open({'key': keyId, 'order_id': orderId, 'amount': amount, 'currency': 'INR', 'name': 'Your app'});
// Call _razorpay.clear() in dispose().
```

## Rules for apps

- **Never put `key_secret` or the webhook secret in the app.** Anything shipped in an APK or IPA can be extracted. Only `key_id` belongs in the app.
- **Never mark an order paid from the app.** The success callback is a hint; your server's capture check and the webhook are the proof. Show "processing" when the server says so.
- Apps get killed mid payment (low memory, user switches to a UPI app and never returns). The webhook and the reconciliation job ([errors-and-recovery.md](errors-and-recovery.md)) complete those orders, so show the latest order status from your server when the app reopens.
- UPI intent flows leave your app for the UPI app. Do not treat leaving the app as failure.
- Test on real devices with test keys: success, failure, back button during payment and killing the app after paying.
