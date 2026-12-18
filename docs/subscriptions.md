# Store subscriptions

In Store → Products create a Subscription. Use the same lower-case family code (for example `maintenance`) for mutually exclusive plans. Add localized titles, descriptions, category and media as for a service. Set the full monthly or yearly amount for each Store currency. When offering both, enter the annual total separately. Configure rights as comma-separated names, renewal, changes and optional trial days. Free plans have no trial. Publish using the normal checklist and archive to retire.

The primary amount uses the existing versioned Store price. Additional annual amounts and options live in product JSON. Each agreement snapshots the selected interval and terms. Existing orders and one-time products require no conversion. Server plugins may register additional checks with `registerPlanValidator` from the products server utility `plan-options`.

## Agreements and integrations

Subscriptions ship in the Products layer and follow its module switch, migration runner and minute reconciliation task. The unique key is client organization, Store mode and family. Revisions retain actors and previous and resulting terms, including a version digest, scheduled changes and trial use. Access ends at the exclusive UTC end timestamp. Pending and suspended plans have no rights.

Server plugins can call `organizationRights({organizationId,mode,family})` with a verified scope, or `registerSubscriptionExtension(name, { validate, changed })` from the products server utility `subscriptions`. Validate before voluntary changes. Consume ordered changes idempotently by event ID. A transaction records each pending recipient with the change and a failed recipient retries independently. A crash between delivery and acknowledgement can replay an ID. Keep callbacks short.

## Free plans

Publish the free plan first. Use its slug as the fallback for paid plans of the same family, or leave fallback empty to end access. Cancellation snapshots the destination and takes effect at the exclusive period end. The reconciliation task replaces rights without deleting customer data. Trial history survives fallback.

## Stripe Billing

Use Store mode sandbox with a Stripe test secret, matching signing secret and Stripe Tax configured. Live mode requires the corresponding live account. Subscribe the signed Store endpoint `/api/store/webhooks/stripe` to the events in `pnpm stripe:listen`. Include Checkout completion and expiry, invoice paid, failed, finalized and voided, subscription updated and deleted, credit notes and refunds. Use Stripe retry rules. Enable payment recovery emails in Stripe.

Checkout is organization-bound. The return URL grants no access. Signed events and the reconciliation worker retrieve current subscription and invoice state. The Store mirrors each Stripe invoice once by ID for display in Invoices. Stripe remains the issuer. Do not configure a second recurring invoice schedule for the same service. Monitor products.webhook.error and products.subscription.billing_error. Re-deliver failed events after restoring keys or connectivity. Check the Stripe dashboard before intervening in pending upgrades.

## Trials and reminders

Set trial days to zero for immediate billing. Otherwise, each organization can trial a family once per Store mode. Checkout confirms the applicable duration, collects a card when required and uses Stripe Billing for conversion. A missing payment method at conversion creates an invoice subject to payment recovery. Set reminder days lower than the trial duration. The portal sends one reminder per deadline and manager, plus a payment failure notice. Avoid duplicate reminders in your Stripe email settings. Sandbox email follows the existing development effects switch.

## Provider administration

Store → Subscriptions lists the current Store mode. Select an organization and plan, enter an audit reason and optionally override the paid amount in minor units before checkout. Free assignments activate immediately. A paid assignment waits for the customer to confirm and pay. Suspending access alone does not stop Stripe billing. Use cancellation to end renewal.

ARR annualizes renewable active plans without scheduled termination, using the agreed catalogue amount and tax behavior. Monthly amounts count twelve times and yearly amounts once. MRR divides ARR by twelve. Currency totals are independent. Upcoming renewals cover the next 30 days. Conversion counts trial-to-active events and churn counts paid-to-ended or free transitions over the previous 30 days. These are counts, not percentages.

## Customer self-service

Client owners and administrators open Purchases → Subscriptions. Confirm the organization, billing interval, rights, tax treatment and first payment before continuing to Stripe. Card updates use a hosted setup session. Changes with a higher annualized rate show a short-lived proration preview. Other paid changes are scheduled at the boundary. Payment and invoice links belong to the selected organization. Reload after checkout if the webhook has not arrived.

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

Use the supplied URL unchanged through login and organization selection. A link selects terms for review and never authorizes payment. On conflict reload the catalogue. Never replace a missing interval with a different price.

## Optional usage

An extension may provide `usage(context)` with a list of named metrics. Context contains the verified organization, mode, family, version, effective rights and UTC monthly start and reset. Month ends clamp to the last day and return to the original day when possible. A metric supplies a unit, consumed quantity and allowance. Use null for missing quantities and `unlimited` for no cap. Empty lists hide usage and provider failures display as unavailable.

Optional outcomes are allow, warn or block. The integration owns enforcement. A numeric threshold triggers the extension's `threshold(id, context, metric)` callback once per plan, month and metric threshold. Use the ID for retries. No usage reading authorizes additional charges.
