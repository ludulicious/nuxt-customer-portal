# Store subscriptions

In Store → Products create a Subscription. Use the same lower-case family code (for example `maintenance`) for mutually exclusive plans. Add localized titles, descriptions, category and media as for a service. Set the full monthly or yearly amount for each Store currency. When offering both, enter the annual total separately. Configure rights as comma-separated names, renewal, changes and optional trial days. Free plans have no trial. Publish using the normal checklist and archive to retire.

The primary amount uses the existing versioned Store price. Additional annual amounts and options live in product JSON. Each agreement snapshots the selected interval and terms. Existing orders and one-time products require no conversion. Server plugins may register additional checks with `registerPlanValidator` from the products server utility `plan-options`.
