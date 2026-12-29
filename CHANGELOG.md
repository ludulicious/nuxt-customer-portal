# Changelog

## Unreleased

## 0.16.0 - 2026-12-29

### Store subscriptions

- Store → Overview shows order value, average order size, recurring revenue and upcoming renewals. The dashboard shows only the sections that apply to published products and keeps currencies and test data separate. Select an order status to see the matching orders in that environment (#290).
- Store administrators can review past and upcoming renewals per subscription or across customers, filter by date, product, customer and status, and inspect payment attempts, reminders, deadlines and invoices (#290, #292).
- After a temporary decline, the portal retries eligible payments on the configured days. Customers receive reminders and move to the agreed free plan at the grace deadline if payment is still outstanding. Without a fallback their access is suspended (#289, #292).
- Providers can select payment retry days and reminder days separately for each subscription product. New products default to a seven-day grace period (#288).
- Upgrade invoices name both plans and explain the price difference for the remaining billing period in the customer's invoice language (#294).
- **Change plan** shows the current subscription and alternatives in the order currency. Customers can review the prorated upgrade cost or switch to a cheaper plan or another billing interval at renewal (#294).
- The subscription overview shows each plan’s price, next payment and included benefits. Customer invoice lists now show only invoices issued by the portal (#294).

### Billing and checkout

- The portal now manages new subscriptions and renewals. Stripe processes card payments. The existing invoice module issues paid invoices, PDFs and credit notes (#292).
- Trial periods run in the portal. Customers can save a card without an initial charge, pay an outstanding balance or review an upgrade before paying (#293, #294).
- Checkout shows the total including VAT and requests permission for automatic payments. Customers can open each paid invoice from its subscription (#295).
- Subscription checkout reuses billing details in Stripe. The overview checks payment status on return (#295).
- New subscribers can enter billing details, create an account and verify their email on the checkout page when registration is open. Returning customers can sign in and review the billing details for their selected account (#295).
- Visitors can review the terms before signing in. **Subscribe** and **Join free** open a public checkout with the chosen price and billing period. Customers can sign in, select an account and confirm on the same page. External Store offer links use this checkout too.
- Providers can describe each included feature in English and Dutch in Product Information. Customers see these descriptions when comparing plans, reviewing terms and managing their subscriptions.
- Customers can switch organizations without losing a subscription offer. Checkout flags changed terms, separates immediate charges from future payments and explains how to cancel before a trial converts.
- Annual revenue reporting keeps the current amount during a scheduled paid switch. Trial reminders use the scheduled price. Pending upgrades retain the free plan’s usage period.
- Billing checks the invoice owner, billing interval and tax treatment before applying payments. Scheduled changes protect their fallback plans from retirement.

### Plans and integrations

- Providers can publish free, monthly and yearly plans, set trial and fallback terms, manage organization agreements and report recurring revenue by currency.
- The product editor remembers monthly and annual prices separately and lists eligible free fallback plans. Public subscription pages show product images, descriptions, trial terms and tax treatment.
- Providers can restore access during a payment grace period and customize rights on free assignments. Subscription actions now reflect the current status. The portal loads membership roles together when switching organizations.
- Client managers can review and change plans, manage payment methods and see portal invoices. The external Store API supports opt-in subscription listings. Extensions can report usage and receive lifecycle events.

### Portal

- Choosing **Set active** keeps you on My Organizations. The mobile menu now opens a single organization switcher.
- Clients, invoices, organization settings, planning synchronization, products, marketing preferences and timesheet administration now wait for their initial data before showing results. Returning to the media library loads the saved page once.

### Ludu Services

- Ludu Services pages now wait for their initial data before displaying counts or empty states. The overview no longer briefly shows 0 / 0 healthy services while loading.

### Upgrade notes

- Back up the database and application configuration before upgrading. Apply Products migrations 0031–0035. The Docker entrypoint runs the migrations at startup.
- If you tested an earlier subscription build, migration 0034 removes legacy sandbox Stripe Billing history and the separate subscription invoice table. It preserves portal invoices and stops if live Stripe Billing agreements still need reconciliation.
- Before accepting subscription payments, enable Products, Invoices and Invoice Products. Configure Stripe payment webhooks and check that the scheduled billing task runs. See the [subscription guide](docs/subscriptions.md#installation-verification-and-rollback).

## 0.15.0 - 2026-12-13

### Ludu Services

- Portal administrators can sync organizations with Ludu Management, browse services, register applications and issue or revoke API keys. When creating a key, select its application and choose permissions grouped by service.
- Owners and administrators of linked client organizations can register their own applications and create or revoke API keys from **Ludu Services** in the client portal.

### Upgrade notes

- No database migrations are required. Ludu Services is disabled by default. To use it, [configure the Ludu Management connection](packages/ludu-management/README.md#configuration) and enable **Ludu Services** in **Portal settings → Modules**.

## 0.14.0 - 2026-12-11

### Email delivery

- Support configuring an **SMTP server** (`STARTTLS`, `SSL/TLS`, or unencrypted local relay, with optional username and encrypted password) as an alternative to Resend in both **Admin → Email → Provider** (portal transactional emails, invitations, invoices, timesheets, orders, and appointment reminders) and **Marketing management → Sender** (mailings, downloads, and automated sequences). Apply Core migration `0009_portal_email_smtp.sql` and Marketing migration `0019_smtp_sender.sql`.

### Marketing workspace

- Browse a curated **Visual style themes** gallery (11 ready-to-use themes including 5 photo-based themes with neutral replaceable imagery — **Photo Journal**, **Visual Event & Launch**, **Split Feature Spotlight**, **Illustrated Workbook & Guide**, and **Warm Coffee Digest** — alongside **Editorial Magazine**, **Modern Studio**, **Personal Letter**, **Bold Announcement**, **Guide & Download**, and **Calm Minimal**) with live portal-branded desktop/mobile previews in English and Dutch, allowing administrators to add ready-made visual styles in one click or load any theme into the visual style editor to customize and swap out images. Also render marketing email footer **Manage preferences** and **Unsubscribe** actions as underlined brand-colored links on their own row in live emails, test emails, and previews.

- Style all badges across the Marketing module with semantic colours (contact roles and opt-in states, sequence and signup form states, delivery log statuses, email template kinds, and visual style fields) and let administrators assign a custom badge colour (preset palette or hex picker) to each **Group** and **Subscription topic**, displayed consistently across lists, contact profiles, sequences, signup forms, and mailings. Apply Marketing migration `0022_segment_purpose_colors.sql`.

- Manage reusable **Visual styles** (`Banner`, `Cover`, `Simple header`, and custom named styles) in **Marketing management → Visual styles** with a Monaco HTML editor, live preview, and drag-and-drop customizable fields (`Text`, `Image`, `Colour` with custom labels, placeholder keys, and optional default values) that templates and mailings inherit and can override per email. Redesign **Email templates** into a clean single-row list with preview-first detail screens, add **Archive / Restore / Delete** for both Email templates and Visual styles, simplify **Automated sequences** with clearer **Sequence type** cards and a unified **When this sequence starts** card (combining subscription topic and optional automatic triggers), add the **Marketing management** back link on Sender settings, and use standard toast notifications for test-email confirmations. Apply Marketing migrations `0020_template_archive.sql` and `0021_visual_styles.sql`.

- Edit sequence emails directly inside both subscription and appointment automated sequences (with a **Start from template** picker and optional **Also save to Email templates** toggle), keeping sequence-owned step emails out of the **Email templates** gallery and keeping **Mailings** strictly for one-off broadcasts. Apply Marketing migration `0018_sequence_step_emails.sql`.

- Manage unlimited named marketing templates from one unified **Email templates** gallery (combining built-in starters, reusable email copy, decoupled Banner/Cover/Simple header styles, optional per-template HTML, and optional defaults for new mailings, download sequences, and appointment sequences). Legacy `/admin/marketing/emails` links redirect to `/admin/marketing/templates`. Apply Marketing migration `0017_email_templates.sql`.

- Edit the starting text, artwork and download buttons for each portal’s marketing templates in the shared Markdown editor. Switch to HTML source when changing the layout. Apply Marketing migration `0016_template_content.sql`.

- Edit the HTML of each marketing email template per portal with a live preview. Save a custom layout or restore the default. Apply Marketing migration `0015_email_layouts.sql`.

- Design download emails, newsletters and appointment preparation messages in the visual editor. Set per-portal artwork and signatures in Marketing management, choose a button label for each storage file, and send a proof to one address. Apply Marketing migration `0014_marketing_templates.sql`.
- Resume mailing drafts from the overview, choose a subscription topic and optional group, then review the eligible audience before sending.
- Create download sequences with a signup page and one branded email containing one or more files. Marketing also supports choosing and uploading files directly inside an email using the portal’s S3-compatible or Bunny storage.
- Prepare appointment follow-ups with editable emails, timing previews and booking progress. Marketing management brings together groups, subscription topics, sender settings and searchable delivery results.
- Find existing appointment reminders under **Prepare for an appointment** in Automated sequences. Existing subscription workflows that deliver files can be moved to **Download sequences** from their detail page.
- Apply Products migration `0030_standalone_downloads.sql` and Marketing migrations `0012_marketing_workspace.sql` and `0013_workflow_download_section.sql` before using the workspace.

### Scheduled offer purchase limits

- Set an optional maximum number of purchases on a scheduled offer, including free offers. New checkouts return to regular pricing when all places are used or reserved.
- Reserve places during online checkout for 30 minutes; completed free purchases and accepted invoice orders count permanently. Refunds do not restore places. Sandbox and live allowances are separate.
- Show purchase, reservation, and remaining counts to administrators. Counting starts when a limit is first enabled; changing or removing the limit does not reset history.
- Apply Products migration `0028_offer_purchase_limits.sql` before deploying. Keep the existing `products:reconcile` task running every minute to close abandoned checkouts safely; uncertain or processing payments retain their places until reconciled.

### Checkout forms

- Add reusable bilingual checkout forms with product defaults, scheduled offer overrides, and private answers in Store order administration.
- Edit checkout questions in Markdown and collect checkbox, slider, and multiple-select answers.
- Preview draft checkout questions and try the answer fields in each enabled Store language before saving.
- Apply the Products checkout forms migration before deploying the editor.

### Marketing

- Add an optional Marketing layer for confirmed checkout opt-ins, reusable segments, timed workflows, and one-off emails. Configure a dedicated Resend sender before enabling checkout sign-ups.
- Show Marketing navigation only when the module is enabled in Portal settings.
- Align Marketing empty states and alerts with the portal and move Sender settings to a tab under Marketing Workspace settings.
- Create reusable multilingual Marketing email texts with placeholders. Select one for a one-off segment email or for each email action in a visual workflow.
- Apply Marketing migration `0001_email_definitions.sql`. Existing workflow messages become reusable email texts and previously published copy is preserved.
- Configure multiple checkout start triggers on a workflow and let buyers choose Yes or No on individual marketing signup questions.
- Apply Marketing migration `0002_workflow_checkout_triggers.sql` to migrate existing form-to-workflow links and preserve consent records.
- Define bilingual consent purposes and match checkout opt-ins, workflow enrollment, and one-off sends to the same topic. Confirm several new topics together and unsubscribe from individual topics or all marketing.
- Link individual clients to Marketing contacts by email. A client link grants no subscriptions.
- Apply Marketing migration `0003_consent_purposes.sql`. Earlier consent history is preserved and queued messages without a topic are skipped. Assign purposes to existing signup questions and republish workflows before accepting new enrollments.
- Invite an existing contact to confirm a marketing topic from Contacts. Invitations expire after 48 hours and use the Marketing delivery queue. Apply migration `0005_topic_invitations.sql`.
- Select a reusable bilingual invitation email text for each consent purpose. The portal adds the confirmation link and keeps a copy for each queued invitation. Apply migration `0006_topic_invitation_email_texts.sql`.
- Use the portal email template for topic invitations and their previews. Edit the confirmation link or button directly in the email text with `{{confirmation_url}}` and use friendlier default copy.
- Manage segment membership, consent, and workflow enrollment from a contact’s Actions dialog. Select multiple segments and save the changes together.
- Filter Marketing contacts by segment and opt-in status.
- Add the public unsubscribe and email preferences links to every marketing email footer, including checkout confirmations. Clarify the opt-out choices on the public page.
- Use an invoice-style Contacts action menu with a dedicated edit form, self-edit protection, consent history, and per-email workflow progress. Apply migration `0007_contact_history.sql`.
- Keep validation prompts out of unselected contact topic and workflow pickers until a selection changes or the form is submitted.
- Create and preview standalone Marketing signup forms for a name and email address. Confirmed signups can start matching workflows. Apply migration `0008_signup_forms.sql`.
- Share the bilingual question editor, Markdown rendering, and answer validation between signup and checkout forms. Match signup workflow triggers to field answers and add contacts to a segment as a timed workflow action. Apply Marketing migration `0009_signup_questions_and_segment_actions.sql`.
- Add appointment workflows with booking-time emails and reminders scheduled before the appointment. Pending reminders follow rescheduling and stop when a booking is cancelled. Appointment emails use the portal sender.
- Preview appointment workflow send times using an example date, time, and time zone. Simulate a late booking to see which reminders would be skipped. Open any scheduled email to preview the branded English or Dutch message with the example appointment details.
- Edit workflow timings in days, hours, and minutes. Apply Marketing migration `0004_appointment_workflows.sql` before using appointment triggers.
- Reorder Marketing signup workflow actions and standalone waits with the Store media library’s drag preview. Place waits before, between, or after actions, with an action separating each pair of waits.
- Open contacts, workflows, signup forms, segments, email texts, consent purposes, and one-off emails on dedicated detail pages. Edit records or preview and compose emails from their own pages.
- Choose a consent purpose directly from the workflow start triggers panel to find matching forms. Save workflows as drafts before choosing a consent purpose or email text, and complete the setup before publishing. Saving edits to published or paused workflows preserves their status. Apply Marketing migration `0010_workflow_drafts.sql`.
- Delete empty workflows or archive workflows with actions from the detail action menu. Archived workflows stop processing, retain their history, and are available through the Archived filter. Apply Marketing migration `0011_workflow_archive.sql`.
- Show one language at a time for Marketing email texts, signup forms, consent purposes, and previews. Lists and detail pages follow the portal language.
- Offer optional yes/no marketing questions on signup forms. Each selected topic has its own confirmation, consent history, and workflow triggers.

### Translations

- Add singular and plural English and Dutch forms across planning, products, timesheets, and marketing counters.

### Upgrade from 0.13.4

- Run `pnpm db:migrate` (or apply pending PostgreSQL migrations) before deploying:
  - Core: `0009_portal_email_smtp.sql`
  - Products: `0028_offer_purchase_limits.sql`, `0029_checkout_forms.sql`, `0030_standalone_downloads.sql`
  - Marketing: `0000_marketing.sql` through `0022_segment_purpose_colors.sql`
- Enable the optional Marketing module in **Portal settings** when you want Marketing navigation and workspace features to appear, and configure either a Resend sending domain or an SMTP server in **Marketing management → Sender** (and optionally **Admin → Email → Provider**).
- Keep the existing `products:reconcile` task running every minute when using scheduled offer purchase limits.
- Use source tag `v0.14.0` or the verified `ghcr.io/ludulicious/nuxt-customer-portal:0.14.0` image. Publication does not deploy production or migrate a production database.

## 0.13.4 - 2026-12-09

### Client timesheet approvals layout and unified review flow

- Replace the split period-request and historical-archive sections on `/timesheets/approvals` with a single unified, auto-paginated list matching the Invoices master-detail pattern, surfacing items awaiting review first and fixing the page padding and vertical scrolling.
- Move client timesheet approval details to a dedicated `/timesheets/approvals/[id]` page (preserving list filters and scroll position on back navigation and redirecting legacy `?request=` and `?review=` links).
- Share one `TimesheetsClientTimesheetDetail` component across period review requests (client and provider views) and historical/supplier timesheet details so all detail views use the same grouped daily layout and approval timeline.

### Upgrade from 0.13.3

- No database migration is required. Existing `/timesheets/approvals?request=<id>` and `/timesheets/approvals?review=<id>` links automatically redirect to `/timesheets/approvals/<id>`.
- Existing client approval and period review request API endpoints remain available alongside the new unified client approval feed, detail, and filter endpoints.
- Use source tag `v0.13.4` or the verified `ghcr.io/ludulicious/nuxt-customer-portal:0.13.4` image. Publication does not deploy production or migrate a production database.

## 0.13.3 - 2026-11-16

### Approval and startup performance

- Return versioned thumbnail URLs for embedded portal branding, organization selector images, permissions, and approval cards. Use public caching for public branding and authenticated private caching for organization and review images; preserve originals for editing and documents.
- Load approval cards from compact summaries, filter provider requests by month in PostgreSQL, and fetch entry snapshots and history when opening time details. Start the request list and available review periods together.
- Build client dashboard approval totals from summaries without loading entry snapshots, histories, or branding, alongside the other dashboard queries.
- Keep existing detailed collection API responses available; summary consumers can request `summary=true` and an optional `month=YYYY-MM`. No database migration is required.

### Container health checks

- Run portal and documentation Docker health checks every 30 seconds.

### Upgrade from 0.13.2

- No database or image migration is required. Existing embedded organization and portal branding images use versioned thumbnails; original uploads remain available for editing and documents.
- Approval collection APIs retain their detailed response by default. Consumers can request compact summaries with `summary=true`, use `month=YYYY-MM` for month-scoped results, and fetch a single request's details by ID.
- Use source tag `v0.13.3` or the verified `ghcr.io/ludulicious/nuxt-customer-portal:0.13.3` image. Publication does not deploy production or migrate a production database.

## 0.13.2 - 2026-11-16

### Profile photos and startup performance

- Return authenticated avatar URLs in session and profile JSON, including for existing large uploads, and serve cached 96-pixel WebP thumbnails.
- Accept embedded JPG, PNG, GIF and WebP uploads up to 5 MB. Resize new profile photos to at most 256 pixels and 32 KiB of WebP data, with inline English and Dutch validation errors.
- Reuse the reactive startup session request instead of fetching the session separately first.
- Render avatars directly without IPX to fix private image authorization errors. Preserve stored photos when unchanged or stale avatar references are submitted through profile or Better Auth updates.

### Upgrade from 0.13.1

- No database or image migration is required. Existing embedded photos use thumbnail URLs immediately; new uploads use the smaller storage format. External image URLs remain supported.
- Use source tag `v0.13.2` or the verified `ghcr.io/ludulicious/nuxt-customer-portal:0.13.2` image. Publication does not deploy production or migrate a production database.

## 0.13.1 - 2026-11-16

### Portal navigation performance

- Serve embedded avatars and organization logos through authenticated, versioned WebP thumbnails with private browser caching and ETags. Preserve stored originals for editing and invoice documents.
- Return client summaries without member or invitation graphs, and sales invoice summaries without document logos, lines or histories.
- Load sales invoice collections independently of filter options and the invoice wizard. Start Timesheets Projects and Activities list requests alongside section-specific supporting data, and show loading and error states without blocking navigation.
- Apply sales invoice search, filters, totals, overdue calculation, natural number sorting and pagination in PostgreSQL with organization scoping.

### Upgrade from 0.13.0

- No database or image migration is required. Existing image uploads and external image URLs remain supported.
- API consumers that need client members/invitations or invoice document fields should use the corresponding detail endpoints instead of collection responses.
- Use source tag `v0.13.1` or the verified `ghcr.io/ludulicious/nuxt-customer-portal:0.13.1` image. Publication does not deploy production or migrate a production database.

## 0.13.0 ? 2026-11-13

### SaaS portal as the main application

- Keep apps/saas-portal as the sole portal application and apps/docs as the documentation website. Retain business and platform modules as separate private pnpm workspaces under packages/ with their existing internal imports.
- Support installation by source checkout or the Docker image. pnpm 10.30.2 is the only supported package manager; other managers require a fork. Node.js 22.19 or newer on a supported Nuxt-compatible LTS release is required for source development.
- Remove the kit, generated-project installer, preset composition package, alternate Apex/Brutal apps, npm publishing/consumer checks and package Changesets. Use one root product version and changelog for source and Docker releases.
- Preserve migrations, diagnostics, provider/admin setup and Harvest import as repository operations. Core exports the configuration helpers; the main app composes its modules explicitly.
- Rewrite setup, customization, architecture, module development and release documentation around the repository code. Add source/Docker Compose examples and keep the documentation catalog and source references aligned.
- Normalize CRLF line endings when checking documentation metadata, so the content tests work in Windows checkouts as well as Linux CI.

### Integrated demo

- Run the same app and Docker image in a separate demo deployment with seven fictional identities, business fixtures and daily resets.
- Seed completed onboarding and enabled modules. Branding, appearance, content and module settings are read-only; visitor-specific settings remain deferred.
- Gate requests until initialization completes. Refuse mismatched demo flags, non-demo databases and populated databases without reset metadata. Preserve role/tenant checks and restrictions on account/access changes and external effects.

### Upgrade from 0.12.5

- Back up PostgreSQL and file storage. There are no new SQL migrations in this release relative to 0.12.5, and existing migration filenames, checksums and journal columns are preserved.
- Source users should use the repository checkout instead of a generated host or installed official packages. Port host customizations into apps/saas-portal and retain the existing database and secrets. Internal workspace imports keep their names.
- Replace old kit commands with repository-root commands: pnpm db:doctor, pnpm db:status, pnpm db:migrate and pnpm portal for provider/admin and Harvest operations. Docker startup calls the same scripts automatically.
- Docker users should pin ghcr.io/ludulicious/nuxt-customer-portal:0.13.0 or its immutable digest. Startup applies any outstanding migrations before serving traffic; keep existing persistent data and storage configuration.
- Demo deployments must use their own database ending in _demo and set both NUXT_PORTAL_DEMO_ENABLED=true and NUXT_PUBLIC_PORTAL_DEMO_ENABLED=true. Both flags remain disabled for normal installations. Retire old Apex/Brutal app deployments after moving to the main image.
- Private modules no longer have independent versions or releases. The historical package_version migration-journal column remains compatible and records the product version for new entries.

## 0.12.2?0.12.5 ? Historical Docker releases

These releases previously advanced the Docker image while the root/package version stayed at 0.12.1. The pending notes below describe changes already delivered in that series; they are retained here as product history rather than presented as new 0.13.0 features.

- 0.12.2: Invoice attachment selection, handle-only line sorting and connected website support.
- 0.12.3: Source-code verification and verification-gated Docker release automation.
- 0.12.4: Portal favicons, client approval clarity and consolidated workspace settings.
- 0.12.5: Recurring invoice schedules, submitted-only monthly client approval preparation and disabled-module navigation filtering.

Clarify client approvals with one month filter for both hours to send and approval requests, compact review periods, hidden empty periods, explicit sending blockers, and no historical archive on the monthly screen.

Use the client’s Track hours module switch for new time entry, project choices, and review preparation, while preserving historical time and sent requests.

Allow an arbitrary starting month for review intervals when no recorded time or approval requests exist in that month or later, with transactional conflict protection and preservation of earlier schedules.

Show active hour-tracking clients as tags on the approvals page, with administrator controls to enable or disable tracking in place.

Include earlier submission-based approval decisions and unsubmitted hours in the selected monthly view, without duplicating already approved hours as unsent.

Show company avatars on monthly hours and approval request cards, falling back to logos or initials.

Send client approval requests only after an explicit manual action; internal approvals and submissions never create or email client requests automatically.

Show internally approved hours as Auto approved when the client does not require review, without duplicating them under hours to send.

Scope empty periods to active tracked clients and add a shared monthly client filter, with icons for both approval sections.

Reduce repetitive page explanations and shorten labels and empty states in English and Dutch.

Prepare each selected month in async setup and retain the previous view with Suspense to avoid intermediate loading layout shifts.

Hide Planning and Store navigation, dashboard widgets, and other feature contributions when their modules are disabled in portal settings. Apply the same module filtering to product invoicing integrations.

Make the invoice Attach file action open the file chooser directly and upload the selected file, with busy-state protection and same-file retry support.

Restrict invoice line dragging to the left handle and disable drag and keyboard reordering while a line editor is open.

Add recurring invoice schedules with daily, weekly, monthly, quarterly and yearly periods, inclusive start/end dates, timezone-aware draft generation with same-run catch-up, localized current- and previous-period placeholders for billing in advance or arrears, and pause/resume administration.

Only include submitted or internally approved timesheets in client approval preparation and sending. Draft, reopened, and rejected timesheets no longer appear as awaiting internal approval or block sending other submitted work.

Default client approval periods to monthly when no interval is configured, grouping submitted weeks and partial weeks by work date. Preserve explicitly configured weekly, fortnightly, and monthly intervals.

Align Workspace settings labels and icons across Timesheets, Planning, and Store. Place Timesheets settings after Reports and move internal approval configuration into a Workspace settings tab, retaining redirects for existing links.

Keep time entry available independently of internal approvals, and correctly restrict the internal approval queue to assigned approvers while approvals are enabled.

Move client tracking into the Clients tab of Timesheets Workspace settings. Show all active clients with search, tracking filters and labelled switches, plus inline editing of client access, approval interval and its protected starting month.

Move Team rates into the Team members tab after Clients, and add icons to each settings tab.

## 0.12.1

Fix invoice line editor type checking in clean generated portal installations
without changing draft editing or sorting behavior. Keep Yarn consumer verification
compatible with the supported Node 22.19 baseline by selecting the workspace-tested
Nuxt development dependency rather than a newer incompatible transitive release.

Run full verification before merging release-infrastructure and package-version
changes, and retain browser failure reports, screenshots, and traces for diagnosis.

All 16 public packages and the three portal apps use `0.12.1`. This patch carries
the `0.12.0` features forward without moving its published tag. No new database
migrations are required. npm and Docker publication still require every release
verification job to succeed.

## 0.12.0

Configure trusted connected websites in General settings for credentialed account
session checks and sign-out. Access stays opt-in and limited to explicitly allowed
origins; custom hosts can use `PORTAL_AUTH_WEBSITE_ORIGINS`.

Restore draft invoice line editing and direct New invoice navigation. Add and
remove lines, edit one line at a time, drag to reorder with keyboard support, and
focus the new description automatically. Display VAT as a percentage and use the
workspace default for new draft lines without changing existing rates. Skip
disabled invoice sources and the source-selection step when only free-form
invoicing is available. Open duplicated invoices and credits in draft edit mode.

Restore native Nuxt UI defaults instead of the legacy blue/slate skin, retaining
neutral surfaces, primary-colored interaction states, explicit appearance
overrides, and the separate Brutal theme. Keep light/dark live previews isolated
from saved custom surfaces. Align the primary color controls and remove the logo
fallback sublabel.

Suggest editable client slugs from display names and use `/clients/<slug>` for
details. Preserve saved slugs when names change, show duplicate-slug errors
inline, redirect legacy ID links, and retain list return state after slug edits.
Previously used slugs are not retained as aliases.

All 16 public packages and the three portal apps use `0.12.0`. No new database
migrations are required when upgrading from `0.11.0`. Review connected website
origins, custom appearance overrides, client detail links, and invoice editing
before deployment. npm and Docker publication remain blocked until full release
verification succeeds; a GitHub release alone does not establish availability.

## 0.11.0

Add Duplicate invoice and Credit invoice actions that create drafts without
sending emails. Full credit notes reference the original invoice and reverse its
rounded amounts and exact tax, with protection against multiple active credits.
Allow administrators to permanently delete unissued drafts after confirmation,
releasing linked timesheets for invoicing again. Preview and refresh draft
recipient details from current client data, including the billing contact, while
preserving issued invoice snapshots and organization boundaries.

Use the portal's light-mode full logo on invoice details and PDFs, falling back
to the provider organization logo. Support uploaded PNG, JPEG, and WebP branding
in PDF output. Explain email-provider encryption configuration failures in email
settings and log server failures with secret-safe structured diagnostics.

All 16 public packages and the three portal apps use `0.11.0`. No new database
migrations are required when upgrading from `0.10.3`. Review draft invoice
actions, credit notes, recipient refresh, invoice branding, and email-provider
configuration before deployment. Keep the existing encryption key when one is
already configured; do not replace it as a troubleshooting step.

## 0.10.0

Add separate desktop and mobile authentication backgrounds with upload, preview,
removal, and single-image fallback controls. Keep existing branding compatible
and position sign-in forms near the top on mobile.

Send the portal home route to `/dashboard` and logout directly to `/login`.
Improve sign-in welcome and required-field messages in English and Dutch. Remove
redundant main-navigation links, clarify Account Settings labels, and use the
standard portal background for account settings. Personal client avatars use the
account owner's profile image when available.

Notify store owners of paid or accepted orders and appointment hosts of bookings,
updates, and cancellations with customizable English/Dutch emails and retry-safe
delivery. Silence calendar synchronization notices while preserving conflict
alerts and customer appointment notifications.

All 16 public packages and the three portal apps use `0.10.0`. No new database
migrations are required when upgrading from `0.9.1`. Review the home-route and
logout changes in custom integrations and the new internal notification templates
before deployment.

## 0.9.1

Include the media library, product image selection, and unified sidebar from
`0.9.0`, whose full verification failed before npm or Docker publication.

Avoid generated API route type-inference limits when loading timesheet navigation
capabilities and switching demo users. Keep the invoice sender form compatible
with current Vue template type checking. Let consumer modules resolve their required Nuxt Kit versions during
release verification instead of forcing an incompatible older version.

All 16 public packages and the three portal apps use `0.9.1`. Apply the same
Products migrations `0024_media_library.sql`, `0025_media_variants.sql`, and
`0026_product_media.sql` when upgrading from `0.8.9`.

## 0.9.0

Add a store media library with Studio-style image editing, batch review, retained
originals, configurable variants and independent crops. Select shared media for
product images, reorder cards with drag or keyboard controls, and protect images
used by products from deletion. Existing product images and purchased files are
preserved.

Add opt-in unified sidebar navigation with nested module pages, collapsed flyouts,
global search entries and footer collapse controls. SaaS Portal enables this layout.

All 16 public packages and the three portal apps use `0.9.0`. Apply Products
migrations `0024_media_library.sql`, `0025_media_variants.sql`, and
`0026_product_media.sql` before deploying. Keep all official packages aligned.

## 0.8.9

Show scheduled appointment dates, time ranges, and customer timezones on thank-you
and order details pages. Rescheduled times and cancellation status stay current.
Store texts previews can include a sample appointment with an adjustable UTC date,
time, and display timezone.

Resolve Google and GitHub sign-in button visibility from the running server’s
opt-in settings and credentials, including in prebuilt portal images.

All 16 public packages and the three portal apps use `0.8.9`. No new database
migrations are required when upgrading from `0.8.8`.

## 0.8.8

Avoid generated API route type-inference limits by retrieving admin order details
through the existing authenticated orders endpoint. Includes the portal branding
and admin order detail improvements from `0.8.7`.

All 16 public packages and the three portal apps use `0.8.8`. Release `0.8.7`
failed full verification before npm packages or a portal image were published.
No new database migrations are required when upgrading from `0.8.6`.

## 0.8.7

Purchase pages inherit the portal logo unless a checkout-specific logo is defined.
Order and thank-you logos and their return links align left, and store settings
have more space below their tabs.

Admin order cards open a regular portal page with a customer and client overview,
payment and invoice information, and a **Client order details** card showing the
customer-facing content without its logo header. Public client links remain available.

All 16 public packages and the three portal apps use `0.8.7`. No new database
migrations are required when upgrading from `0.8.6`.

## 0.8.6

Fix the starter wizard rejecting valid module selections that include invoice
integrations. Saved setup metadata can be normalized again when resuming setup.

All 16 public packages and the three portal apps use `0.8.6`. No new database
migrations are required when upgrading from `0.8.5`. Use `0.8.6` for new portals.

## 0.8.5

Make manual fulfillment an explicit product setting, off by default for digital
products and services. New orders retain the setting from the time of purchase.

Open customer-facing details and individual invoices from order cards, and return
to the same search, filters, sorting, page and scroll position. Disable Invoice
when no invoice exists. Reduce email status lookups by caching attempts, skipping
resolved deliveries and backing off checks for older unresolved messages.

Share the branded product receipt layout across thank-you and order pages, and
clearly identify test orders using the saved purchase mode.

All 16 public packages and the three portal apps use `0.8.5`. No new database
migrations are required when upgrading from `0.8.4`.

## 0.8.2

Use neutral order confirmation wording for free, paid, and invoiced orders.
Align checkout result sections and improve download actions on mobile. Preserve
localized download filenames and extensions across storage delivery paths.

All public packages and portal apps use `0.8.2`. No new database migrations are
required beyond those included in `0.8.0`.

## 0.8.1

Show every required store currency when editing product prices. Validate positive
amounts before saving, including on draft products, and display actionable
validation messages instead of incorrectly reporting that a price is already in use.

All public packages and portal apps use `0.8.1`. No new database migrations are
required beyond those included in `0.8.0`.

## 0.8.0

Accept purchases with online payment, later invoicing, or both. Deferred orders
release files and confirm appointments immediately while creating one unsent
invoice draft. Review the tax breakdown without changing the agreed total, then
use the existing invoice sending, payment recording, and reminder tools.

Add unlisted products with server-generated unguessable slugs. They remain
available through individual product pages and checkout while being excluded
from catalogs and appointment discovery. Existing prices and scheduled offers
also apply to unlisted products.

Provide permanent purchase-file links in emails and checkout results, with
tracked delivery requests and refund/dispute checks. Add validated conditional
email sections and previews with or without downloads.

Keep PR checks lightweight and move compatibility, packaging, browser, and
Docker verification to the shared release gate. npm and Docker publication both
wait for the full suite and use the same verified commit.

Apply Products migrations `0019_purchase_downloads.sql` and
`0020_deferred_payments.sql`, plus Invoices migration
`0004_deferred_invoice_review.sql`, before deploying. Apply all earlier pending
migrations as usual. Existing stores retain online payment and listed products.
Deferred checkout requires inclusive prices and the invoice integration. Deploy
the portal before the companion Shannon storefront update.

All public packages and portal apps use `0.8.0`.

## 0.6.1

Add reusable Harvest export and one-time import commands with read-only previews,
explicit member/client mappings, atomic imports, duplicate protection, and a
retained source journal.

Preserve historical people, credit notes, signed payments, written-off invoices,
invoice lifecycle events, and original source attribution. Protect externally
billed time against edits and rebilling, even without an invoice link.

Apply `timesheets/0008_imported_history.sql` and
`invoices/0003_imported_history.sql` before importing, and deploy the matching
Invoice Timesheets bridge. Includes English and Dutch import history labels and
migration documentation. Preview reports rounding and approximate invoice-line
associations; PDFs, attachments, and original emails are outside migration scope.

Pin Sharp to `0.35.3` across the workspace.

All public packages and portal apps use `0.6.1`.

## 0.6.0

Add weekly, two-weekly, and monthly client timesheet review periods while keeping
internal submissions and approvals weekly. Providers send combined requests once
all recorded time is ready; clients approve or dispute the whole period.

Preserve request snapshots and history through withdrawal, corrections, replacement
requests, and supplementary requests for late time. Require client approval before
invoicing review-enabled client time from the rollout date.

Apply `timesheets/0007_client_review_requests.sql` before deploying the new code.
The migration stores the first day of the following calendar month as the work-date
cutover. Earlier time retains its existing reviews and invoice eligibility.
Interval changes also take effect next month.

Include English and Dutch settings, request screens, dashboard counts, notifications,
and approval documentation.

All public packages and portal apps use `0.6.0`.

## 0.5.1

Track timesheet approval email recipients, send times, messages and delivery status.
Resend pending client and internal approval requests to current approvers with an
editable message generated from the configured email template.

Apply the new timesheet approval email migration before deployment. Earlier emails
are not reconstructed in the history.

All public packages and portal apps use `0.5.1`.

## 0.5.0

Add visual Markdown editing with a raw Markdown mode for product summaries and
descriptions and email bodies and footers. Preserve existing HTML and special
Markdown as protected source blocks.

Let email authors insert available placeholders at the cursor in either mode.
Keep placeholder names intact through visual edits, including underscores.

All public packages and portal apps use `0.5.0`.

## 0.4.9

Let developers select business modules during `init`, automatically include
required modules and integration layers, and generate only the selected portal
dependencies and configuration.

Hide email text settings for inactive modules.

All public packages and portal apps use `0.4.9`.

## 0.4.8

Control Google Calendar availability synchronization with a provider preference,
independently of the store environment, and synchronize current and future
availability when providers enable it.

All public packages and portal apps use `0.4.8`.

## 0.4.7

Keep Google Calendar settings recoverable when stored authorization expires and
offer reconnection after Google rejects a refresh token.

All public packages and portal apps use `0.4.7`.

## 0.4.6

Restore Google Calendar push notifications, retain provider-returned availability
event IDs, and expose those identifiers in planning synchronization diagnostics.

All public packages and portal apps use `0.4.6`.

## 0.4.5

Allow providers to save a primary calendar without selecting any additional
conflict calendars.

All public packages and portal apps use `0.4.5`.

## 0.4.4

Improve product administration with a dedicated detail route, safer lifecycle
and deletion actions, unsaved-change protection, and streamlined image
management.

Show every configured store currency in the product price editor, including
currencies without an active product price.

Keep authenticated OpenAPI schema loading reliable when the portal frontend is
served over HTTPS.

All 16 public packages use `0.4.4`.

## 0.4.3

Add a single portal-wide encryption key that derives isolated credentials for
Portal Core, Products, and Planning, while preserving module-specific key
overrides and legacy ciphertext compatibility.

Initialize a disabled sandbox Products store during fresh portal setup so
Planning works immediately when Products is enabled.

Keep shared validation schemas compatible with the Zod runtime resolved by
Nuxt production bundles.

All 16 public packages use `0.4.3`.

## 0.4.2

Split portal configuration into focused General settings and Appearance
workflows. Add explicit Business and Soft Editorial starting styles, preserve
legacy onboarding progress and stored themes, and keep long setup forms fully
scrollable.

All 16 public packages use `0.4.2`.

## 0.4.1

Keep fresh SaaS portal registration on the organization bootstrap flow instead
of treating the first administrator as a self-registering private client.
Personal clients remain available through invitations, while public personal
self-registration is disabled by default in the deployable SaaS portal.

All 16 public packages use `0.4.1`.

## 0.4.0

Add the Products and Planning modules, including a localized storefront,
multi-currency pricing, Stripe checkout, digital delivery, appointment booking,
provider availability, calendar synchronization, Zoom meetings, cancellations,
refunds, and customer purchase history.

Extend the shared portal with personal clients, invitation-based onboarding,
user timezones, configurable interface and store languages, appearance presets,
organization API keys, product media storage, and planning dashboard and repair
workflows. Invoice integration now creates immutable order-based invoice lines,
credit notes, localized purchase references, and delayed automated delivery.

The demo layer includes sample products, purchases, appointments, providers, and
planning policies. Documentation covers the new modules, storefront setup,
payments, storage, booking, and deployment configuration.

All 16 public packages use `0.4.0`. Keep the official packages on the same
version when upgrading and apply the package migrations before starting the
portal.

## 0.3.3

Generate lint-clean standalone portals with ESLint and Prettier configuration,
dependencies, and working format commands. Packed starter verification now
checks linting, formatting, and repeatable formatting fixes.

Allow interactive setup to copy optional website pages into the host project,
where they can be customized independently of package updates. A safe
`page copy` command can copy individual package-provided pages later without
overwriting existing files.

All 13 official packages use `0.3.3`.

## 0.3.2

Add the shared interactive demo with seven sample identities, avatars, seeded
timesheets and invoices, and daily resets. Demo deployments restrict account
changes and outgoing email. The Apex Docker image enables demo mode by default
and applies migrations before startup.

Polish Service Requests with a unified permission-aware workspace, consistent
filters and pagination, repaired editing and deletion, and working management
controls. Prioritize time and invoices on the dashboard and in navigation.

Make header branding link to the public home page, reserve space for the demo
bar, and improve PostgreSQL URL guidance in interactive setup.

All 13 official packages use `0.3.2`. Demo mode remains opt-in for regular
installations. See the [screenshot guide](docs/issue-4-demo-screenshots.md).

## 0.3.1

Fix starter generation on Node 24. Template files now copy into new or existing
empty project directories without triggering `ERR_FS_CP_EEXIST`; existing user
files remain protected. CI checks the starter on Node 22 and Node 24.

All official packages use `0.3.1` to preserve matching versions.

## 0.3.0

The first npm release of the configurable customer portal and its 13 public
packages. Official packages now share version `0.3.0`, without an alpha suffix.

### Create a portal from one command

```sh
npx @nuxt-customer-portal/kit@0.3.0 init my-portal
```

The interactive setup creates a standalone Nuxt application, generates secrets,
installs dependencies, prepares an empty PostgreSQL database, and creates a
verified administrator. Choose Docker or an existing empty database, then finish
branding, modules, homepage content, and legal pages in the browser.

Timesheets, Invoices, and their integration start enabled. Client access is part
of the shared platform. Service Requests remains an optional example module.

### Packages and documentation

- Publish the configurable portal layer and its themes as
  `@nuxt-customer-portal/saas-configuration`.
- Resolve preset dependencies correctly in pnpm's isolated installations.
- Document installation, the first agency workflow, client access, and module
  development, with manual installation available for existing Nuxt hosts.
- Include package changelogs and keep portal manifests aligned with package versions.

### Upgrade notes

Invoices are an independent module. Integrating approved time into invoices
requires `@nuxt-customer-portal/invoice-timesheets` alongside Timesheets and Invoices.
Legacy `/timesheets/invoices`, `/admin/timesheets/invoices`, and Timesheets invoice
API routes have been removed. Use `/invoices`, `/admin/invoices`, `/api/invoices`,
and `/api/invoice-timesheets` instead.

Keep every official package on the same version. Before `1.0`, minor releases may
contain documented breaking changes; patch releases preserve compatibility.
