# Store subscriptions

In Store → Products create a Subscription. Use the same lower-case family code (for example `maintenance`) for mutually exclusive plans. Add localized titles, descriptions, category and media as for a service. Set the full monthly or yearly amount for each Store currency. Enter each annual total separately. Switching intervals retains the other prices for later editing, even after saving. Only the selected intervals appear on the public page, alongside localized descriptions, images, tax treatment and trial terms. Configure rights as comma-separated names, renewal, changes and optional trial days. Free plans have no trial. Publish using the normal checklist and archive to retire.

After saving the rights, select a language in **Product Information**, edit the product and fill in **What’s included**. Repeat for the other language. Each description is stored with the product copy in the database and matched by the exact right, including any limit. A missing translation falls back to the other language, then to the original right. Updating descriptions leaves access and offer links intact. New agreements retain the descriptions shown at signup.

The primary amount uses the existing versioned Store price. Additional annual amounts and options live in product JSON. Each agreement snapshots the selected interval and terms. Existing orders and one-time products require no conversion. Server plugins may register additional checks with `registerPlanValidator` from the products server utility `plan-options`.

## Agreements and integrations

Subscriptions ship in the Products layer and follow its module switch, migration runner and minute reconciliation task. The unique key is client organization, Store mode and family. Revisions retain actors and previous and resulting terms, including a version digest, scheduled changes and trial use. Access ends at the exclusive UTC end timestamp. Suspension removes access. A pending upgrade from Free retains only the previous free rights until checkout settles. Other pending assignments grant no access.

Server plugins can call `organizationRights({organizationId,mode,family})` with a verified scope, or `registerSubscriptionExtension(name, { validate, changed })` from the products server utility `subscriptions`. Validate before voluntary changes. Consume ordered changes idempotently by event ID. A transaction records each pending recipient with the change and a failed recipient retries independently. A crash between delivery and acknowledgement can replay an ID. Keep callbacks short.

## Free plans

Publish the free plan first. Select it in the fallback menu on each paid plan in that family, or choose no fallback to end access. Before retiring a free plan, check which products and active agreements still depend on it. Cancellation snapshots the destination and takes effect at the exclusive period end. Plans that end after one paid period record the fallback when the customer accepts the terms. The reconciliation task replaces rights without deleting customer data. Trial history survives fallback.

## Portal billing and Stripe payments

The portal manages renewal dates, plan changes and invoices. Enable Products, Invoices and Invoice Products. Complete the provider’s invoice profile and email settings. Use a matching Stripe secret and signing secret for the Store mode. Configure the signed endpoint `/api/store/webhooks/stripe` for Checkout completion and expiry and `charge.refunded`. Use the payment, Checkout and dispute events listed in `pnpm stripe:listen` for subscriptions and one-time purchases.

The client’s billing address must end with an ISO country code on its own line. The portal uses the invoice sender’s default VAT rate for domestic sales. To support additional countries, configure `PRODUCTS_SUBSCRIPTION_VAT_RATES` as a JSON object with ISO country codes and rates in basis points. A value of 2100 means 21%. Review the applicable rates before enabling sales. This simple rate table does not determine exemptions, reverse charge or regional taxes. Missing rates block new paid checkout. The agreement keeps a snapshot of the billing profile and rate. Review existing agreements separately when details or rates change.

The customer confirms the total and authorizes future payments. Hosted Checkout handles a single card payment or saves a card for a trial. The portal verifies payment status, customer, agreement, amount, currency and mode before activating paid access. The return page, webhook handler and minute task share the same verification path. The portal stores the renewal payment ID before confirming it. If the connection fails, reconciliation retrieves that payment again. A decline or required customer authentication leads to payment recovery in **Subscriptions**. Access lasts through the agreed grace period.

### Failed payments

Open **Store → Products**, select the paid subscription, then choose **Edit prices**. Set the grace period, retry days, reminder days and free fallback. Count days from the original due time in 24-hour steps. A blank list disables extra attempts or reminders. New plans use seven days of grace. Existing agreements keep their agreed grace period and fallback. The first failed payment reads the product's current retry and reminder days and keeps them for that unpaid period. Days on or after the deadline are excluded.

| Default day | Action                                                                                                                              |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| 0           | Attempt the renewal. If it fails, notify the customer organization’s owners and administrators. Paid access continues during grace. |
| 2           | Retry an eligible card payment.                                                                                                     |
| 4           | Retry again. Send a reminder if the payment is still outstanding.                                                                   |
| 6           | Send a final reminder with the deadline and link to Subscriptions.                                                                  |
| 7           | Change access and notify the customer.                                                                                              |

The minute task checks the stored payment before starting a new attempt. A temporary decline can be retried. Missing payment details, a request for authentication, a permanent decline or an instruction from the issuer to stop require customer action. The original payer can use **Pay outstanding amount** during grace. A successful payment stops retries and reminders, creates one paid invoice when invoicing is enabled and retains the original renewal date. Failed attempts produce no invoice. The task skips missed retry slots after an outage and does not start a second payment while a checkout is open.

At the end of an unpaid grace period, the portal switches the subscription to its agreed free fallback. It removes the paid billing instructions, preserves trial history and publishes the change to registered extensions. Existing renewable subscriptions that only recorded a fallback slug use the published free product in the same store and family. Without a valid fallback the subscription is suspended. A manual suspension remains under provider control.

### Invoices

Each successful charge creates a paid invoice and payment entry through Invoice Products. **Subscriptions** lists all issued portal invoices under the corresponding plan with dates, tax and payment status. **Invoices** provides the full portal history and PDFs. The subscription event queue delivers the invoice email. Partial refunds create incremental credit notes against the original invoice. Refunds alone leave the renewal schedule in place. Sandbox invoicing and email require the existing development effects setting (`IS_DEVELOPMENT=true` outside production).

### Retiring Stripe Billing

Products migration 0034 removes the local Stripe Billing sandbox history and drops the former subscription invoice table and remote subscription index. It keeps existing portal invoices and associates each payment with the subscription event that issued the invoice. The payment identifier prevents duplicate settlement and links refunds to the original charge. The subscription, event and notice tables still support access, renewals, email and reminders.

Check for old Stripe subscriptions before upgrading. The migration stops if it finds live Stripe Billing data or cannot match an existing portal payment. Resolve those records before retrying. This migration makes no requests to Stripe. Check any remaining remote renewals separately to avoid overlapping charges.

## Trials and reminders

Set trial days to zero for immediate billing. Each organization can trial a family once per Store mode. A required card uses a setup session. A trial without a required card starts in the portal. The first charge is due at the end of the trial unless the customer cancels. A missing card leads to payment recovery. Set reminder days lower than the trial duration. The portal sends one reminder per deadline and manager, plus a payment failure notice. Invoices are issued after successful payment.

## Provider administration

Store → Subscriptions lists the current Store mode. Select an organization and plan, enter an audit reason and optionally override the paid amount in minor units before checkout. Free assignments activate immediately with the rights entered in the form. To change a plan within the same family, open the existing subscription. Restore suspended access before changing plans. For past-due accounts, restoration is available until the grace deadline and does not extend it. A paid assignment waits for the customer to confirm and pay. Manual suspension pauses collection on portal agreements. Use cancellation to end renewal.

### Store overview

Open **Store → Overview** to see figures for the current Store mode. The dashboard follows the published catalogue. A store selling only subscriptions shows only subscription figures. A store selling only services or digital products shows only regular orders. A mixed catalogue shows both. Draft and archived products do not activate sections. Historical records remain available under **Orders** and **Subscriptions**.

Select an order status to open the corresponding list in the same Store environment. **All orders** keeps the environment filter. Use the environment selector in **Orders** to switch between sandbox, live and all orders.

Order value includes all paid orders and accepted orders on invoice, including tax and less refunds. The average divides that amount by the number of confirmed orders in the same currency. An accepted order on invoice can still await payment. The 30-day count uses the creation date of confirmed orders.

Subscription figures include recurring revenue by currency, current subscriptions, and trial conversions and losses over the past 30 days. Each status links to the filtered subscription list. Select the next renewal to open the full schedule. The date uses UTC and can fall outside the 30-day count.

ARR annualizes renewable active plans without scheduled termination, using the agreed catalogue amount and tax behavior. A scheduled switch to another paid plan keeps the current amount until the switch takes effect. Trials stop counting at their deadline. Monthly amounts count twelve times and yearly amounts once. MRR divides ARR by twelve. Currency totals are independent. Upcoming renewals cover the next 30 days. Conversion counts trial-to-active events and churn counts paid-to-ended or free transitions over the previous 30 days. These are counts, not percentages.

### Reviewing renewals

Open **Store → Subscriptions** and expand **Renewals** on a subscription, or select the **Renewals** tab to see all customers in the current Store mode. Filter by customer name, product title, status and inclusive UTC date range. Open a row to see the billing period, payment attempts, sent notices, next retry and payment deadline when available. Select an invoice number to open the corresponding provider invoice.

The list shows outstanding and processing payments first, then up to three scheduled dates per subscription, then completed periods with the most recent first. Scheduled amounts include applicable tax and assume successful payments. The forecast follows scheduled plan changes and keeps the original billing day across short months. Cancellation or a move to Free stops the forecast. A failed renewal stays on one row during retries and recovery. The initial checkout and mid-period upgrades remain in **Subscription invoices**. Only payment notices recorded since migration 0035 appear in the timeline.

## Customer self-service

Visitors can open **Review terms** on a public subscription page without signing in. Choose **Subscribe** beside a price or **Join free** for a free plan. The public checkout at `/store/checkout/<slug>` shows the chosen price, interval, tax treatment and trial terms. Existing links to `/subscriptions` still open the signed-in portal.

- When portal registration is open, a new customer fills in the regular checkout billing fields, chooses a password and enters the six-digit email code on the same page. The portal creates the first client profile for the verified account using the client types enabled in portal settings. The customer owns this new profile. An outstanding invitation must be accepted before continuing with that client.
- Returning customers can sign in on the page and select a client account they manage. **Back to checkout** restores the billing form with the details entered so far. Checkout shows its saved billing details. With registration disabled or restricted to invitations, checkout only offers sign-in.
- Creating the profile does not start a subscription. The portal checks the selected offer and trial eligibility again. The customer reviews the terms and confirms. Free plans activate immediately after confirmation. For paid plans, the portal sends the verified email, billing name and available address to Stripe. It reuses a Stripe customer for the same payer, client, currency and Store mode. Stripe may still ask for the cardholder name and missing address details for tax or payment processing.

Client owners and administrators open Purchases → Subscriptions. Confirm the organization, billing interval, rights, tax treatment and first payment before continuing to Stripe. Card updates use a hosted setup session. Payment and invoice links belong to the selected organization. After checkout, the overview checks the payment automatically. Use Refresh to check again.

Select **Change plan** on a subscription to see the agreed price and alternatives in the same family and currency. Free plans have no currency restriction. **Choose a plan** lists families without a current subscription. Select a plan to review the amount due today, the start date and any recurring charge before confirming.

- A higher price with the same billing interval takes effect after payment. The portal prorates the difference between the two tax-inclusive totals over the remaining fraction of the current period and rounds once. Halfway through a €15 month, moving to €39 costs €12. The portal invoices that payment and the next €39 payment falls on the original renewal date.
- Lower prices, a switch to Free and changes between monthly and yearly billing take effect at renewal. The current plan remains available until then. During a trial, changes start when the trial ends. If there is too little time left to complete payment or the difference rounds to zero, the preview also shows a switch at renewal.

## External storefront

From a trusted server call GET `/api/store/v1/products?type=subscription&locale=nl&currency=EUR` with a provider Bearer key scoped to `products.catalog:read`. Without the subscription type the collection retains one-time results. Each published product has localized content and a `plans` array. Use each interval's full minor-unit amount and tax behavior. The free interval costs zero. An advertised trial is subject to eligibility.

```ts
const response = await fetch(new URL('/api/store/v1/products?type=subscription&locale=en&currency=EUR', portal), {
  headers: { Authorization: 'Bearer ' + serverOnlyKey }
})
if (!response.ok) throw new Error('Store unavailable')
for (const item of (await response.json()).items) {
  for (const offer of item.plans) {
    const action = offer.interval === 'free' ? 'Join free' : offer.trialDays ? 'Check trial eligibility' : 'Subscribe'
    renderLink(item.title, action, offer.interval, offer.amount, offer.currency, offer.purchaseUrl)
  }
}
```

Display each offer’s `benefits` as plain text in the storefront. Keep `rights` for integrations. Use the supplied URL unchanged through login and organization selection. A link selects terms for review and never authorizes payment. On conflict reload the catalogue. Never replace a missing interval with a different price.

## Optional usage

An extension may provide `usage(context)` with a list of named metrics. Context contains the verified organization, mode, family, version, effective rights and UTC monthly start and reset. Month ends clamp to the last day and return to the original day when possible. A metric supplies a unit, consumed quantity and allowance. Use null for missing quantities and `unlimited` for no cap. Empty lists hide usage and provider failures display as unavailable.

Optional outcomes are allow, warn or block. The integration owns enforcement. A numeric threshold triggers the extension's `threshold(id, context, metric)` callback once per plan, month and metric threshold. Use the ID for retries. No usage reading authorizes additional charges.

## Installation, verification and rollback

Use the standard source or Docker release with Products, Invoices and Invoice Products enabled. No separate subscription package or service-specific catalogue is needed. A Store without published subscriptions can keep selling one-time products.

1. Back up the database and application configuration. Run `pnpm portal doctor`, `pnpm db:status`, `pnpm db:migrate` and `pnpm db:status` with the target database configured. The Docker entrypoint performs these checks on startup. Products 0031–0034 install the subscription tables and migrate portal payments to the event history. Products 0035 records the renewal date and message type for new payment notices once the mail provider accepts them. Historical notice keys cannot reliably identify the message type.
2. Keep sandbox and live keys separate. Confirm that the minute task runs, checkout uses the expected account, and the Stripe signing secret matches the endpoint. Test an eligible organization and a second organization before enabling sales.
3. Check failed webhooks, billing errors and events with pending recipients. Reconcile from the provider card after an outage. A retry retrieves Stripe state. A completed browser redirect alone is insufficient. Verify the payment ID, invoice number, amount and period before taking any manual action.
4. To roll back, first stop new sales and record pending payments, active portal agreements and outstanding deliveries. An earlier release cannot collect portal renewals. Coordinate a pause and reconcile payments before restarting the worker. Archiving a product leaves renewals in place. Keep processing webhook deliveries or retain them for replay. Restore the earlier application only after reconciling outstanding agreements. Older code that requires the removed subscription invoice table needs the matching pre-upgrade schema. Restore a database backup only with a plan for replaying financial events since that backup.

## Marpos Studio sandbox walkthrough

1. Use a new client account with a Dutch billing address. Select **Starter** at €15 per month. Check the €15 total including €2.60 VAT when the invoice rate is 21%. Confirm and complete Stripe Sandbox checkout.
2. On return, check **Active**, the next renewal date and the linked invoice under **Subscription invoices**. After a renewal, open both invoice numbers from that plan. Verify the paid invoices and PDFs in **Invoices** with development effects enabled. Refresh and reconcile again. Expect one charge and one invoice.
3. Preview **Professional** immediately after signup. The difference is approximately €24 for the unexpired first month. Dismiss the preview to keep Starter.
4. Cancel Starter. Verify the paid rights until the deadline and **Free** afterwards. Use another eligible test account for the **Agency** trial. Saving the card starts 31 days of trial access with no payment or invoice.

## Testing by issue

All issues are on one branch. Test at the branch tip for the complete UI. Individual commits identify the implementation steps and depend on earlier commits. Use `git log --reverse --oneline origin/master..HEAD` for the revision list.

| Issue | What to check                                                                                                                       | Automated coverage                                                    |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| #288  | Create a maintenance family in English and Dutch. Publish a free plan, a monthly plan and a yearly option. Change the annual total. | Subscription product validation and portal browser test               |
| #289  | Switch organizations, suspend and restore access, retry an interrupted delivery.                                                    | Lifecycle and upgrade integration tests                               |
| #290  | Search by customer and status, compare MRR and ARR by currency, review change reasons.                                              | Reporting fixtures and provider page load                             |
| #291  | Enrol twice, cancel and confirm the free fallback on expiry.                                                                        | Free plan, concurrent enrolment and browser tests                     |
| #292  | Test one portal invoice per successful payment, duplicate returns, refunds, failure and recovery.                                   | Signature tests and simulated Stripe reconciliation with PostgreSQL   |
| #293  | Check first charge, reminders and cancellation before a 31-day trial ends.                                                          | Simulated time, eligibility and reconciliation fixtures               |
| #294  | Check the current plan and currency, preview a prorated upgrade, schedule a downgrade and verify member restrictions.               | Desktop and mobile Playwright tests and simulated invoice payments    |
| #295  | Test sign-up, a wrong code, verification, returning customer sign-in and an old link after a price change.                          | Public projection, stale version and authentication checks            |
| #296  | Run with no extension, then supply monthly metrics on an annual plan.                                                               | Monthly boundary, concurrent threshold and unavailable provider tests |
| #297  | Run fresh and upgrade verification before releasing.                                                                                | Release workflow, portal doctor, build and E2E tests                  |

Run `pnpm test`, `pnpm typecheck`, `pnpm format:check` and `pnpm verify:saas-boundary`. Use a disposable database ending in `_test` for `PORTAL_TEST_DATABASE_URL` with `pnpm test:db`. Point the same variable at a **separate empty** database ending in `_upgrade_test` for `pnpm test:subscriptions`. Run `pnpm build` then `pnpm test:e2e` with `E2E_DATABASE_URL` pointing to an isolated database named `portal_subscriptions_e2e`. Never use a customer database for these commands.

### Verification record for #297

The checks below used the application at `44696687` on `feat/298-subscriptions` with the additional browser test in the #297 follow-up. The follow-up also adds braces to two early returns to satisfy linting. The desktop and mobile runs used Chromium with isolated PostgreSQL databases. The standard test uses a maintenance plan. A separate local run used copies of the four published sandbox plans.

| Issue | Revision                 | Result and manual retest                                                                                                                                                                                 |
| ----- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| #290  | `e733f428`               | Search and status filters, empty results, EUR and USD revenue, rights exceptions and audit history passed. Compare €15 monthly and $390 yearly with €180 and $390 ARR in an otherwise empty store.       |
| #291  | `2646f4f2`               | Duplicate enrolment, reactivation and fallback passed. Cancel a paid plan and verify its current rights remain until the boundary. Then check Free and the retained trial history.                       |
| #292  | `14e9e633`               | Simulated provider responses passed for signed events, duplicate delivery, setup, renewal failure, recovery, credits, and delayed events. Reconcile twice and check one invoice per provider invoice ID. |
| #293  | `9116fe72`               | A 31-day trial showed its first charge and cancellation instructions. The simulated mail service accepted one reminder with the scheduled plan price after a failed attempt and concurrent retries.      |
| #294  | `5aa43e8e`               | Owner and member permissions, invoice isolation, failure handling and keyboard dismissal passed. Compare the immediate upgrade amount with the next charge and date.                                     |
| #295  | `c7ab0897`               | The authenticated catalog, sign-in and organization switch preserved the selected yearly offer. Changing its price blocked the old link and checkout.                                                    |
| #296  | `44696687`               | Monthly resets, threshold deduplication and pending Free usage passed with a test extension. Both views rendered simulated summaries and cleared them when switching accounts.                           |
| #297  | This verification commit | Fresh install, migration replay, upgrade and Docker startup passed. The local image reported healthy with Products migrations applied. No image was published.                                           |

`pnpm test:db` and `pnpm test:subscriptions` passed on separate disposable databases. `pnpm db:doctor` and `pnpm db:status` reported a healthy installation with no pending migrations. `pnpm verify:saas-boundary`, `pnpm test`, `pnpm typecheck`, `pnpm format:check`, `pnpm build` and `pnpm test:e2e` passed. The browser suite ran 14 applicable tests and skipped 14 cases specific to other projects. The local Docker check used `git archive 44696687 | docker build -f apps/saas-portal/Dockerfile -t portal-subscription-check -` and an empty PostgreSQL 16 database.

The simulated billing fixture exercises reconciliation without credentials. Before release also complete hosted Stripe test-mode sessions, advance the billing clock, verify proration and payment-method replacement, and confirm reminder delivery with a controlled mailbox. Docker publication remains gated by source release verification.
