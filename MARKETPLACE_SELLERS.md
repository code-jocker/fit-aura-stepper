# Marketplace seller operations

## Seller onboarding and trial

1. Sign in and open **Sell on marketplace** from the desktop or mobile navigation.
2. Submit the shop name, unique shop URL, contact email, phone and physical address.
3. A platform administrator reviews the application in `/admin/marketplace`.
4. Approving a shop starts its 30-day free trial automatically.
5. During trial, the seller can create up to 50 Starter-plan products, upload images, submit listings for moderation, and manage seller fulfillment.
6. New marketplace products are drafts and remain hidden until a marketplace administrator approves them.

A rejected seller application can be resubmitted. A seller account can have one shop.

## Seller subscription plans

| Plan | Default monthly price | Product limit |
|---|---:|---:|
| Starter | 5,000 RWF | 50 |
| Growth | 15,000 RWF | 500 |

New approved shops receive a 30-day trial of Starter. Prices are currently application defaults in `backend/routes/sellers.js`; update the plans there before publicly changing pricing.

After the trial, sellers choose a plan and submit the Mobile Money transaction reference. Subscription access is restored only after an administrator checks the actual merchant statement and verifies the reference. This is manual billing; no subscription payment gateway is connected.

## Platform commission and delivery settings

Marketplace defaults:
- Platform commission: 10% of seller item subtotal after coupon discount (free-shipping coupons do not reduce item revenue).
- Standard delivery fee: 5,000 RWF.
- Free delivery areas: Kigali.
- Free delivery threshold: 50,000 RWF.

Administrators can change the commission, delivery fee, free-delivery threshold/areas and seller subscription payment instructions in `/admin/marketplace`.

Commission is calculated per seller fulfillment. Seller net earnings, marketplace commission and pending payout are recorded on the order. The platform can record manual seller payouts only after that seller's fulfillment is delivered and the customer payment is verified. Recording a payout reference does not transfer money.

## Seller operations

- Shop pages: `/shop/:slug`
- Seller workspace: `/seller/dashboard`
- Marketplace admin: `/admin/marketplace`
- Product listing workflow: create draft → submit for review → admin approval → published
- Fulfillment workflow: pending → confirmed → shipped → delivered
- Seller cancellation is permitted only while the payment is still pending; paid or reported-payment cancellation must go through support/refund handling.
- Inventory is reserved atomically when checkout is submitted and restored on failed order creation or eligible cancellation.
- Seller order views are scoped to that seller's shop items; fulfillment status is stored per seller within a multi-seller order.

## Returns and refunds

Customers can request returns from `/returns` for delivered, paid orders within 30 days. Administrators approve/reject requests and record the actual refund reference after completing the refund manually. The platform does not automatically transfer refund funds.

## Render deployment

The existing Render service `mbabazi-closet` is connected to this repository's `main` branch with auto-deploy enabled. Pushes trigger deployments. Confirm the newest deploy is **Live** in Render before announcing the release.

The marketplace uses the existing MongoDB connection; no new database service or external payment gateway is required. Configure the official subscription merchant account and instructions in the marketplace admin settings after deployment. Do not enter a personal wallet number unless it is the approved business collection account.

## Important payment limitation

Customer MTN MoMo/Airtel Money and seller subscription payments are manual transfer flows. A phone may open a carrier USSD/dialer shortcut only when a valid operator/account-specific dial string is configured. The customer confirms the carrier prompt and enters their own PIN. A submitted reference is not proof of payment; administrators must verify it against the merchant statement.
