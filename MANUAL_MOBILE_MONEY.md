# Manual Mobile Money checkout

This checkout does not use a payment gateway. It does not automatically debit a customer's wallet and it cannot verify a transfer by itself.

## Configure the merchant accounts

Set these backend environment variables in the actual hosting provider (not in frontend environment variables):

- `MTN_MERCHANT_NUMBER`: the shop's registered MTN MoMo merchant/pay number.
- `AIRTEL_MERCHANT_NUMBER`: the shop's registered Airtel Money merchant/pay number.
- `MTN_USSD_DIAL`: optional carrier-supported merchant payment dial string, only after confirming the exact code with MTN. You may use `{amount}`, `{phone}`, `{orderId}`, and `{merchant}` placeholders if the provider's merchant flow supports them.
- `AIRTEL_USSD_DIAL`: optional carrier-supported merchant payment dial string, only after confirming the exact code with Airtel. You may use `{amount}`, `{phone}`, `{orderId}`, and `{merchant}` placeholders if the provider's merchant flow supports them.

Do not copy a personal wallet number or invent a USSD string. USSD menus and merchant payment codes differ by account type and operator. On a phone, checkout attempts to open the dialer after the customer submits the order. The `tel:` link can only request that a supported device open its dialer; the customer must confirm the USSD session and enter their PIN. Desktop browsers may not support the link.

## Payment lifecycle

1. Checkout creates an order with payment status `pending`.
2. Customer transfers the exact order total to the configured merchant account.
3. Customer submits the transaction reference. Status changes to `reported`, not paid.
4. An administrator verifies the transfer against the actual MTN/Airtel merchant statement and calls the protected endpoint:
   `POST /api/payments/manual/:orderId/verify`
   with the administrator's bearer token.
5. Only successful verification changes payment status to `completed` and confirms a pending order.

Never mark an order paid based only on the customer clicking the button or submitting a reference.

## Required deployment actions

After setting merchant environment variables, redeploy the backend and frontend. Test a low-value real transaction on both providers, including incorrect reference, duplicate report, cancellation, and admin verification. Do not advertise the USSD shortcut until the provider confirms that the configured dial string is valid for the shop's merchant account.
