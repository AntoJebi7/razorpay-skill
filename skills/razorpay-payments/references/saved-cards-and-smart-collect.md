# Saved cards and Smart Collect

## Saved cards (tokenisation)

Under RBI rules, merchants must not store card numbers. Razorpay saves cards as **tokens**, only with the customer's consent at Checkout. Saved cards are an on-demand feature; Razorpay support enables tokenisation (about 5 to 7 working days for the card networks).

### Integrate at Standard Checkout

1. Create a Razorpay customer once per user and store the `cust_...` id:

   ```ts
   const customer = await razorpay.customers.create({ name: user.name, email: user.email, contact: user.phone });
   ```

2. Pass `customer_id` in the Checkout options with the usual `order_id`:

   ```js
   new Razorpay({ key: keyId, order_id: orderId, customer_id: customerId, handler }).open();
   ```

3. The customer chooses whether to save the card. Next time they pick it and enter only the CVV.

Everything else (order, signature check, webhook) stays the same.

### Manage tokens

```ts
const { items } = await razorpay.customers.fetchTokens(customerId);   // card brand, last 4 digits, expiry
await razorpay.customers.deleteToken(customerId, tokenId);           // when the user removes a card
```

- RBI requires that customers can delete saved cards. Offer a "Remove card" button that calls `deleteToken` after the user confirms.
- Show only what the token returns (network, last 4 digits). Never ask for or log the full card number.
- Customers can also manage cards on Razorpay's portal at https://razorpay.com/flashcheckout/manage/ .

## Smart Collect (bank transfers and virtual UPI ids)

Smart Collect gives each customer their own **customer identifier**: a virtual bank account number with IFSC for NEFT, RTGS and IMPS. Smart Collect 2.0 adds a virtual UPI id. Money a customer sends there is matched to them automatically. Good for B2B invoices, large amounts and recurring bank transfers.

```ts
const va = await razorpay.virtualAccounts.create({
  receivers: { types: ["bank_account"] },   // or "vpa" for a virtual UPI id
  description: "Customer 1043",
  customer_id: customerId,
  notes: { customerId: "1043" },
});
// Show va.receivers to the customer (account number, IFSC or UPI id). Store va.id.
```

| Event | Meaning |
|---|---|
| `virtual_account.created` | Created |
| `virtual_account.credited` | A payment arrived. The payload carries the payment |
| `virtual_account.closed` | Closed by you or expired on its `close_by` date |

Rules:

- **Customers choose the amount** in a bank transfer. Compare what arrived with what is owed: it can be short, exact or more. Apply the payment to open invoices in your own code.
- Credit the customer from `virtual_account.credited`. Store the event id and the payment id (unique index) in the same transaction as the credit, so a duplicate is skipped and a failed handler is retried.
- `razorpay.virtualAccounts.fetchPayments(vaId)` lists payments for the reconciliation job. `close(vaId)` stops new payments.
- Smart Collect is an on-demand feature; check the current options on https://razorpay.com/docs/payments/smart-collect/ .
