import assert from 'node:assert/strict'
import { mkdtemp, copyFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createJiti } from 'jiti'
import { Pool } from 'pg'
import { migratePortalDatabase, resolvePortalManifests } from '../portal/runtime.mjs'
import { newPlan } from '../../packages/products/shared/subscriptions'
import { freeAgreement } from '../../packages/products/shared/agreement'

const databaseUrl = process.env.PORTAL_TEST_DATABASE_URL
assert.ok(
  databaseUrl && new URL(databaseUrl).pathname.endsWith('_upgrade_test'),
  'Use an empty disposable _upgrade_test database'
)
process.env.DATABASE_URL = databaseUrl
const pool = new Pool({ connectionString: databaseUrl })
const cwd = resolve('apps/saas-portal')
const config = await createJiti(import.meta.url, { interopDefault: true }).import(resolve(cwd, 'portal.config.ts'), {
  default: true
})
const directory = await mkdtemp(resolve(tmpdir(), 'portal-upgrade-'))
const ledger = await import('../../packages/products/server/utils/subscription-ledger')
const { subscriptionUsage } = await import('../../packages/products/server/utils/subscription-usage')
const core = await import('../../packages/core/server/utils/db')
try {
  const before = await resolvePortalManifests(config, cwd)
  const store = before.find((m) => m.id === 'products')!
  const source = resolve(store.root, store.migrations)
  for (const name of await readdir(source)) {
    if (name.endsWith('.sql') && name < '0031') {
      await copyFile(resolve(source, name), resolve(directory, name))
    }
  }
  const options = { cwd, databaseUrl }
  const initial = {
    layers: before.map((m) => ({
      ...m,
      source: m.root,
      includes: [],
      migrations: m.id === 'products' ? directory : m.migrations
    }))
  }
  await migratePortalDatabase(initial, options)
  const exists = await pool.query("SELECT to_regclass('products.subscription') AS table_name")
  assert.equal(exists.rows[0].table_name, null)
  await pool.query(`
 INSERT INTO public.organization(id,name,slug,organization_type,created_at) VALUES ('provider','Provider','provider','PROVIDER',now()),('customer','Customer','customer','CLIENT',now()),('other','Other','other','CLIENT',now());
 INSERT INTO public."user"(id,name,email) VALUES('owner','Owner','owner@example.test');
 INSERT INTO products.store(organization_id,actor_id,enabled) VALUES('provider','owner',true);
 INSERT INTO products.product(id,store_id,slug,data) VALUES ('old','provider','service','{"type":"service"}');
 INSERT INTO products.orders(id,store_id,request_id,request_hash,email,snapshot,status) VALUES('order','provider','request','hash','buyer@example.test','{"price":1200}','paid');
 INSERT INTO invoices.recurring_invoice(id,organization_id,created_by_id,name,template) VALUES('schedule','provider','owner','Maintenance','{}');
 INSERT INTO invoices.invoice(id,organization_id,number,currency,issue_date,due_date,sender_name,sender_address,recipient_name,recipient_address,created_by_id,recurring_invoice_id) VALUES('draft','provider','D','EUR',current_date,current_date,'A','A','B','B','owner','schedule'),('once','provider','I','EUR',current_date,current_date,'A','A','B','B','owner',null);
 `)
  const legacy = async () =>
    Promise.all(
      [
        'public.organization',
        'products.store',
        'products.product',
        'products.orders',
        'invoices.invoice',
        'invoices.recurring_invoice'
      ].map(async (name) => (await pool.query('SELECT * FROM ' + name + ' ORDER BY id')).rows)
    )
  const snapshot = await legacy()
  for (const name of await readdir(source)) {
    if (name.endsWith('.sql') && name >= '0031' && name < '0034') {
      await copyFile(resolve(source, name), resolve(directory, name))
    }
  }
  assert.ok((await migratePortalDatabase(initial, options)).includes('products/0031_subscriptions.sql'))
  // The same family can be purchased again after a Stripe Billing cancellation.
  await pool.query(`
    INSERT INTO products.subscription(id,organization_id,mode,family,revision,data)
      VALUES('mixed','other','sandbox','studio',5,'{"billing":{"portal":{"invoiceId":"doc"}}}');
    INSERT INTO products.subscription_event(id,subscription_id,revision,actor,reason,previous,current_state,pending)
      SELECT 'revision-'||n,'mixed',n,'{}','Migration fixture',lag(state) OVER (ORDER BY n),state,'{}'
      FROM (VALUES
        (1,'{"billing":{"checkout":"old"}}'::jsonb),
        (2,'{"billing":{"remote":"sub_old"}}'),
        (3,'{"status":"cancelled"}'),
        (4,'{"billing":{"portal":{"invoiceId":"doc"}}}'),
        (5,'{"billing":{"portal":{"invoiceId":"doc"}}}')
      ) AS revisions(n,state);
    INSERT INTO products.subscription_invoice(id,subscription_id,remote,data,created_at) VALUES
      ('in_old','mixed','sub_old','{"id":"in_old"}',now()),
      ('pi_keep','mixed','pi_keep','{"id":"doc","url":"/invoices/doc"}',now());
  `)
  await pool.query("UPDATE products.subscription SET mode='live' WHERE id='mixed'")
  await assert.rejects(migratePortalDatabase(config, options), /live Stripe Billing/)
  assert.equal((await pool.query('SELECT id FROM products.subscription_invoice')).rowCount, 2)
  await pool.query("UPDATE products.subscription SET mode='sandbox' WHERE id='mixed'")
  const migrated = await migratePortalDatabase(config, options)
  assert.ok(migrated.includes('products/0034_portal_subscription_payments.sql'))
  assert.equal((await pool.query("SELECT to_regclass('products.subscription_invoice') AS old")).rows[0].old, null)
  assert.deepEqual(
    (
      await pool.query(`
    SELECT revision, payment_id, receipt->>'id' AS invoice, previous IS NULL AS initial
    FROM products.subscription_event WHERE subscription_id='mixed' ORDER BY revision`)
    ).rows,
    [
      { revision: 4, payment_id: 'pi_keep', invoice: 'doc', initial: true },
      { revision: 5, payment_id: null, invoice: null, initial: false }
    ]
  )
  assert.deepEqual(await legacy(), snapshot)
  assert.deepEqual(await migratePortalDatabase(config, options), [])
  const scope = { organizationId: 'customer', mode: 'sandbox' as const, family: 'care' }
  const terms = {
    ...newPlan(),
    family: 'care',
    productId: 'free',
    version: '1',
    title: 'Care',
    amount: 0,
    currency: 'EUR',
    taxBehavior: 'inclusive' as const,
    taxCode: 'txcd_10000000',
    interval: 'free' as const,
    rights: ['support']
  }
  const attempts: string[] = []
  let notifications = 0
  const unregister = ledger.registerSubscriptionExtension('test', {
    changed: async (e) => {
      attempts.push(e.id)
      if (attempts.length === 1) {
        throw new Error('test retry')
      }
    },
    usage: async (c) => {
      assert.equal(c.organizationId, 'customer')
      return [{ name: 'Support', unit: 'hours', consumed: 5, allowance: 10, threshold: 5 }]
    },
    threshold: async () => {
      notifications++
    }
  })
  await Promise.all(
    Array.from({ length: 8 }, () =>
      ledger.changeSubscription(scope, ledger.system, 'Enrol', async (current) =>
        current ? null : freeAgreement(undefined, terms, Date.now())
      )
    )
  )
  const first = await ledger.readSubscription(scope)
  assert.equal(first?.revision, 1)
  assert.deepEqual(await ledger.organizationRights(scope), ['support'])
  assert.deepEqual(await ledger.organizationRights({ ...scope, organizationId: 'other' }), [])
  assert.deepEqual(await ledger.organizationRights({ ...scope, mode: 'live' }), [])
  await ledger.deliverSubscriptionEvents()
  await Promise.all([ledger.deliverSubscriptionEvents(), ledger.deliverSubscriptionEvents()])
  assert.equal(attempts.length, 2)
  assert.equal(attempts[0], attempts[1])
  await Promise.all([subscriptionUsage(first!, true), subscriptionUsage(first!, true)])
  const checkout = {
    ...first!,
    data: {
      ...first!.data,
      status: 'pending' as const,
      previousFree: first!.data,
      terms: { ...first!.data.terms, version: 'pending' }
    }
  }
  await subscriptionUsage(checkout, true)
  assert.equal(notifications, 1)
  unregister()
  assert.deepEqual(await subscriptionUsage(first!), [])
  await assert.rejects(
    ledger.changeSubscription(scope, ledger.system, 'Rollback', async () => {
      throw new Error('Interrupted')
    })
  )
  assert.equal((await ledger.readSubscription(scope))?.revision, 1)
  const { reconcileBilling, retryBilling } = await import('../../packages/products/server/utils/subscription-billing')
  const { subscriptionCustomer } = await import('../../packages/products/server/utils/subscription-customer')
  await pool.query('INSERT INTO clients.client_profile(organization_id,official_name,address) VALUES($1,$2,$3)', [
    'customer',
    'Example BV',
    'Teststraat 1, 1234 AB Amsterdam\nNL'
  ])
  const buyer = { organizationId: 'customer', userId: 'owner', email: 'owner@example.test' }
  const existing = { id: 'cus_existing', email: buyer.email, currency: 'eur', livemode: false }
  const customers = {
    retrieve: async (id: string) => {
      assert.equal(id, existing.id)
      return existing
    },
    create: async (input: object) => ({ ...input, id: 'cus_new' })
  }
  const customerProvider = { customers } as unknown as Parameters<typeof subscriptionCustomer>[0]
  const lookup = (overrides = {}, mode: 'sandbox' | 'live' = 'sandbox', currency = 'EUR') =>
    subscriptionCustomer(customerProvider, mode, { ...buyer, ...overrides }, currency, 'test')
  assert.deepEqual(await lookup(), {
    id: 'cus_new',
    email: buyer.email,
    name: 'Example BV',
    address: { country: 'NL', line1: 'Teststraat 1', postal_code: '1234 AB', city: 'Amsterdam' }
  })
  const billingScope = { ...scope, family: 'saved-customer' }
  await ledger.changeSubscription(
    billingScope,
    { effective: 'owner', original: 'owner' },
    'Stripe Checkout',
    async () => ({
      ...first!.data,
      status: 'pending',
      terms: { ...terms, family: billingScope.family, amount: 1500, interval: 'month' },
      billing: { checkout: 'cs_saved', customer: existing.id, payer: buyer.userId }
    })
  )
  assert.equal((await lookup()).id, existing.id)
  assert.equal((await lookup({ organizationId: 'other' })).id, 'cus_new')
  assert.equal((await lookup({ userId: 'different' })).id, 'cus_new')
  assert.equal((await lookup({ email: 'different@example.test' })).id, 'cus_new')
  assert.equal((await lookup({}, 'live')).id, 'cus_new')
  assert.equal((await lookup({}, 'sandbox', 'USD')).id, 'cus_new')
  // Portal-managed agreements use only payment APIs. No Stripe Billing fixtures
  // are installed here, so any accidental subscription/invoice call fails.
  Object.assign(globalThis, {
    useRuntimeConfig: () => ({ portalAuth: {}, portalDemo: { enabled: false }, portalEmail: {} })
  })
  const { registerOrderIntegration } = await import('../../packages/products/server/utils/contracts')
  const { subscriptionInvoice, subscriptionTotals } =
    await import('../../packages/invoice-products/server/utils/subscription-invoice')
  const { creditPayment, previewUpgrade, collectPayment } =
    await import('../../packages/products/server/utils/subscription-payments')
  await pool.query(`INSERT INTO invoices.settings(organization_id,enabled,address,country,registration_number,vat_number,invoice_email)
   VALUES('provider',true,'Teststraat 1','NL','00000000','NL000000000B00','owner@example.test') ON CONFLICT(organization_id) DO NOTHING`)
  const unexpected = async (): Promise<never> => {
    throw new Error('Unexpected order callback')
  }
  registerOrderIntegration({
    subscriptionInvoice,
    subscriptionTotals,
    assertReady: async () => {},
    invoice: unexpected,
    notify: unexpected,
    refund: unexpected
  })
  const portalScope = { ...scope, family: 'portal' }
  const localTerms = {
    ...terms,
    interval: 'month' as const,
    family: 'portal',
    version: 'starter',
    title: 'Marpos Studio Starter',
    amount: 1500
  }
  const profile = {
    storeId: 'provider',
    locale: 'nl' as const,
    name: 'Test BV',
    address: 'Amsterdam\nNL',
    email: buyer.email,
    issueInvoices: true,
    rate: 2100
  }
  const local = await ledger.changeSubscription(portalScope, ledger.system, 'Payment fixture', async () => ({
    terms: localTerms,
    status: 'pending',
    start: new Date().toISOString(),
    end: null,
    trialUsed: false,
    billing: { payer: 'owner', customer: 'cus_local', checkout: 'cs_local', portal: profile }
  }))
  const { renewalReport } = await import('../../packages/products/server/utils/subscription-renewals')
  const renewals = async (extra: Partial<Parameters<typeof renewalReport>[1]> = {}) =>
    renewalReport('sandbox', { subscription: local!.id, page: 1, customer: '', product: '', status: 'all', ...extra })
  const metadata = { portalPayment: local!.id, version: localTerms.version }
  const payment = {
    id: 'pi_local',
    metadata,
    livemode: false,
    customer: 'cus_local',
    currency: 'eur',
    amount: 1500,
    amount_received: 1500,
    payment_method: 'pm_test',
    created: Math.floor(Date.now() / 1000),
    status: 'succeeded',
    latest_charge: { amount_refunded: 0 }
  }
  const session = {
    id: 'cs_local',
    metadata,
    customer: payment.customer,
    livemode: false,
    mode: 'payment',
    status: 'complete',
    payment_status: 'paid',
    payment_intent: payment
  }
  let creates = 0,
    confirms = 0,
    decline = false
  const charge = {
    ...payment,
    id: 'pi_renew',
    status: 'requires_confirmation',
    last_payment_error: null as null | { decline_code: string }
  }
  const provider = {
    checkout: { sessions: { retrieve: async () => session } },
    paymentIntents: {
      create: async (input: { amount: number; payment_method: string }) => {
        assert.equal(input.amount, 1500)
        assert.equal(input.payment_method, 'pm_test')
        charge.status = 'requires_confirmation'
        charge.id = 'pi_renew' + ++creates
        return charge
      },
      retrieve: async (id: string) => (id === payment.id ? payment : charge),
      confirm: async (id: string, options: { off_session: boolean }) => {
        assert.equal(id, charge.id)
        assert.equal(options.off_session, true)
        confirms++
        charge.status = decline
          ? charge.last_payment_error
            ? 'requires_payment_method'
            : 'requires_action'
          : 'succeeded'
        return charge
      },
      cancel: async () => {
        charge.status = 'canceled'
        return charge
      }
    }
  } as unknown as NonNullable<Parameters<typeof reconcileBilling>[1]>
  const check = async () => reconcileBilling(local!, provider)
  const currentLocal = async () => (await ledger.readSubscription(portalScope))!.data
  const invoices = async () =>
    (
      await pool.query(`SELECT i.document_type,i.subject,l.description,p.amount_minor,l.exact_tax_minor
    FROM invoices.invoice i JOIN invoices.invoice_line l ON l.invoice_id=i.id JOIN invoices.invoice_payment p ON p.invoice_id=i.id
    WHERE i.external_reference LIKE 'subscription:%' ORDER BY i.created_at`)
    ).rows
  payment.amount_received = 1499
  await assert.rejects(check)
  assert.equal((await currentLocal()).status, 'pending')
  payment.amount_received = 1500
  await Promise.all([check(), check()])
  const starter = await currentLocal()
  assert.equal(starter.status, 'active')
  const starterTitle = `Marpos Studio Starter · ${starter.start.slice(0, 10)} – ${starter.end!.slice(0, 10)}`
  assert.deepEqual(await invoices(), [
    {
      document_type: 'invoice',
      subject: starterTitle,
      description: starterTitle,
      amount_minor: 1500,
      exact_tax_minor: 260
    }
  ])
  payment.latest_charge.amount_refunded = 750
  await Promise.all([creditPayment(provider, payment.id, 'sandbox'), creditPayment(provider, payment.id, 'sandbox')])
  assert.equal((await invoices()).length, 2)
  assert.equal((await invoices())[1].amount_minor, -750)
  assert.equal((await invoices())[1].exact_tax_minor, -130)
  const due = async () => {
    const end = new Date(Date.now() - 1000).toISOString()
    return ledger.changeSubscription(portalScope, ledger.system, 'Advance test time', async (record) => ({
      ...record!.data,
      end,
      scheduled: record!.data.scheduled && { ...record!.data.scheduled, at: end }
    }))
  }
  await due()
  await Promise.all([check(), check()])
  assert.equal(confirms, 1)
  assert.equal(creates, 1)
  assert.equal((await invoices()).length, 3)
  const payments = await pool.query(
    `SELECT receipt->>'credited' AS credited, receipt->>'total' AS total
     FROM products.subscription_event WHERE subscription_id=$1 AND payment_id IS NOT NULL ORDER BY revision`,
    [local!.id]
  )
  assert.deepEqual(payments.rows, [
    { credited: '750', total: '1500' },
    { credited: '0', total: '1500' }
  ])
  const history = await renewals()
  assert.equal(history.total, 4)
  assert.equal(history.items.filter((r) => r.status === 'scheduled').length, 3)
  const paid = history.items.find((r) => r.status === 'paid')!
  assert.equal(paid.amount, 1500)
  assert.ok(paid.invoice?.number)
  assert.deepEqual(
    paid.activity.map((a) => a.kind),
    ['paid']
  )
  assert.equal((await renewals({ product: 'other' })).total, 0)
  assert.equal((await renewals({ customer: 'other' })).total, 0)
  assert.equal(
    (
      await renewals({
        product: 'STARTER',
        customer: 'Customer',
        status: 'paid',
        from: paid.due.slice(0, 10),
        through: paid.due.slice(0, 10)
      })
    ).total,
    1
  )
  assert.equal((await renewalReport('live', { page: 1, customer: '', product: '', status: 'all' })).total, 0)
  decline = true
  await due()
  await check()
  await check()
  assert.equal((await currentLocal()).status, 'past_due')
  assert.equal((await currentLocal()).billing?.portal?.recovery?.nextAttempt, undefined)
  assert.equal(confirms, 2)
  assert.equal((await invoices()).length, 3)
  // The card issuer requested action. Reconfirm in a new hosted payment,
  // then replay the return without duplicating access or the invoice.
  await ledger.changeSubscription(portalScope, ledger.system, 'Retry payment', async (record) => {
    const data = record!.data
    data.billing!.setup = 'cs_retry'
    data.billing!.portal!.action = { kind: 'recover', start: data.end!, amount: 1500 }
    return data
  })
  session.id = 'cs_retry'
  session.payment_intent = { ...payment, id: 'pi_retry' }
  await Promise.all([check(), check()])
  const recovered = await currentLocal()
  assert.equal(recovered.status, 'active')
  assert.equal(recovered.graceEnd, undefined)
  assert.equal((await invoices()).length, 4)
  const upgraded = { ...localTerms, version: 'professional', title: 'Marpos Studio Professional', amount: 3900 }
  const halfway = Math.floor((Date.parse(recovered.start) + Date.parse(recovered.end!)) / 2000)
  const difference = previewUpgrade(recovered, upgraded, halfway)
  assert.equal(difference, 1200)
  await ledger.changeSubscription(portalScope, ledger.system, 'Upgrade', async (record) => {
    const data = record!.data
    data.billing!.setup = 'cs_upgrade'
    data.billing!.portal!.action = {
      kind: 'upgrade',
      start: new Date(halfway * 1000).toISOString(),
      amount: difference
    }
    data.upgrade = upgraded
    return data
  })
  session.id = 'cs_upgrade'
  session.payment_intent = {
    ...payment,
    id: 'pi_upgrade',
    metadata: { ...metadata, version: upgraded.version },
    amount: difference,
    amount_received: difference
  }
  await check()
  assert.equal((await currentLocal()).terms.version, upgraded.version)
  assert.equal((await currentLocal()).end, recovered.end)
  assert.equal((await renewals({ status: 'paid' })).total, 2)
  assert.deepEqual(
    (await renewals({ status: 'scheduled' })).items.map((r) => r.amount),
    [3900, 3900, 3900]
  )
  const upgradeInvoice = (await invoices())[4]
  const upgradeTitle =
    'Upgrade van Marpos Studio Starter naar Marpos Studio Professional – prijsverschil voor de resterende abonnementsperiode' +
    ` · ${new Date(halfway * 1000).toISOString().slice(0, 10)} – ${recovered.end!.slice(0, 10)}`
  assert.equal(upgradeInvoice.subject, upgradeTitle)
  assert.equal(upgradeInvoice.description, upgradeTitle)
  assert.equal(upgradeInvoice.amount_minor, 1200)
  await ledger.changeSubscription(portalScope, ledger.system, 'Schedule downgrade', async (record) => ({
    ...record!.data,
    scheduled: { at: record!.data.end!, terms: localTerms, choices: {} }
  }))
  await check()
  assert.equal((await currentLocal()).terms.version, upgraded.version)
  assert.equal((await invoices()).length, 5)
  assert.deepEqual(
    (await renewals({ status: 'scheduled' })).items.map((r) => r.amount),
    [1500, 1500, 1500]
  )
  decline = false
  await due()
  await check()
  assert.equal((await currentLocal()).terms.version, localTerms.version)
  assert.equal((await currentLocal()).scheduled, undefined)
  const renewal = (await invoices())[5]
  assert.equal(renewal.amount_minor, 1500)
  assert.match(renewal.description, /^Marpos Studio Starter · /)
  await due()
  await ledger.changeSubscription(portalScope, ledger.system, 'Trial deadline', async (record) => ({
    ...record!.data,
    status: 'trialing',
    trialUsed: true,
    scheduled: { at: record!.data.end!, terms: { ...terms, family: 'portal' }, choices: {} }
  }))
  await check()
  assert.equal((await currentLocal()).status, 'free')
  assert.equal((await currentLocal()).trialUsed, true)
  assert.equal(creates, 3)

  // Use the real scheduler and a new fixture with custom retry days. A rejected
  // card must not generate an invoice or charge again before the next attempt.
  const { subscriptionNotices } = await import('../../packages/products/server/utils/subscription-notices')
  process.env.IS_DEVELOPMENT = 'true'
  process.env.BETTER_AUTH_URL = 'https://saas.izzi.nl'
  await pool.query(`UPDATE products.store SET mode='sandbox',default_locale='nl';
    INSERT INTO member(id,organization_id,user_id,role,created_at) VALUES('qa','customer','owner','owner',now());
    INSERT INTO products.product(id,store_id,slug,data) VALUES('paid','provider','monthly',
    '{"type":"subscription","subscription":{"family":"portal","retryDays":[1,3],"paymentReminderDays":[3,6]}}')`)
  const day = 86400000
  const renewalTime = Date.now() - 1000
  const at = (days: number) => new Date(renewalTime + days * day).toISOString()
  const base = {
    ...recovered,
    start: at(-30),
    end: at(0),
    terms: { ...localTerms, productId: 'paid', fallbackTerms: { ...terms, family: 'portal' } }
  }
  await ledger.changeSubscription(portalScope, ledger.system, 'Missed payment fixture', async () =>
    structuredClone(base)
  )
  decline = true
  charge.last_payment_error = { decline_code: 'insufficient_funds' }
  await pool.query('UPDATE products.subscription SET checked_at=NULL WHERE id=$1', [local!.id])
  await Promise.all([retryBilling(provider), retryBilling(provider)])
  assert.equal(creates, 4)
  assert.equal((await currentLocal()).billing?.portal?.recovery?.nextAttempt, at(1))
  const messages: string[] = []
  const tick = async (offset: number) => {
    const now = renewalTime + offset * day
    for (let pass = 0; pass < 3; pass++) {
      await ledger.changeSubscription(
        portalScope,
        ledger.system,
        'Simulate worker',
        async (record, tx) => collectPayment(provider, tx, record!, now),
        {},
        false
      )
      await subscriptionNotices(now, async (input) => {
        assert.equal(input.subjectPrefix, '[TEST] ')
        messages.push(input.values.action!)
      })
    }
  }
  const renewalNotices = async () =>
    (
      await pool.query(
        'SELECT renewal_kind FROM products.subscription_notice WHERE subscription_id=$1 AND renewal_at=$2 ORDER BY created_at',
        [local!.id, at(0)]
      )
    ).rows.map((row) => row.renewal_kind)
  await tick(0)
  assert.deepEqual(await renewalNotices(), ['failure'])
  const unpaid = (await renewals({ status: 'past_due' })).items[0]!
  assert.equal(unpaid.nextAttempt, at(1))
  assert.equal(unpaid.deadline, at(7))
  assert.deepEqual(
    unpaid.activity.map((a) => a.kind),
    ['failed', 'failure']
  )
  assert.equal(creates, 4)
  await pool.query(
    `UPDATE products.product SET data=jsonb_set(data,'{subscription,retryDays}','[2,4]') WHERE id='paid'`
  )
  await tick(1)
  assert.equal((await currentLocal()).billing?.portal?.recovery?.nextAttempt, at(3))
  assert.equal(creates, 5)
  await tick(3)
  await tick(6)
  assert.equal(creates, 6)
  assert.equal((await currentLocal()).status, 'past_due')
  assert.equal((await currentLocal()).graceEnd, at(7))
  await tick(7)
  await tick(8)
  assert.equal((await currentLocal()).status, 'free')
  assert.equal((await currentLocal()).billing, undefined)
  assert.equal((await invoices()).length, 6)
  assert.equal(creates, 6)
  assert.deepEqual(await renewalNotices(), ['failure', 'reminder', 'final', 'free'])
  const closed = (await renewals({ status: 'free' })).items.find((r) => r.due === at(0))!
  assert.equal(closed.product, localTerms.title)
  assert.deepEqual(
    closed.activity.map((a) => a.kind),
    ['failed', 'failure', 'failed', 'failed', 'reminder', 'final', 'free']
  )
  assert.equal((await renewals({ status: 'scheduled' })).total, 0)
  assert.deepEqual(
    messages.map((m) => m.split(' ')[0]),
    ['Betaling', 'Betalingsherinnering.', 'Laatste', 'We']
  )
  await ledger.changeSubscription(portalScope, ledger.system, 'Successful retry fixture', async () =>
    structuredClone(base)
  )
  await check()
  assert.equal((await currentLocal()).billing?.portal?.recovery?.nextAttempt, at(2))
  decline = false
  charge.last_payment_error = null
  await tick(2)
  await tick(7)
  assert.equal((await currentLocal()).status, 'active')
  assert.equal((await currentLocal()).billing?.portal?.recovery, undefined)
  assert.equal(creates, 8)
  const settled = (await renewals({ status: 'paid' })).items.find((r) => r.due === at(0))!
  assert.equal(settled.amount, 1500)
  assert.equal(settled.nextAttempt, undefined)
  assert.ok(settled.invoice?.number)
  assert.equal(
    (await renewals({ status: 'free' })).items.some((r) => r.due === at(0)),
    false
  )
  assert.equal((await invoices()).length, 7)
  assert.equal(messages.length, 4)
  const abandoned = {
    ...structuredClone(base),
    status: 'past_due' as const,
    graceEnd: at(7)
  }
  abandoned.billing!.setup = 'cs_abandoned'
  abandoned.billing!.portal!.action = { kind: 'recover', start: at(0), amount: 1500 }
  await ledger.changeSubscription(portalScope, ledger.system, 'Abandoned checkout', async () => abandoned)
  let expired = 0
  const pending = {
    checkout: {
      sessions: {
        retrieve: async () => ({ ...session, id: 'cs_abandoned', status: 'open' }),
        expire: async () => {
          expired++
        }
      }
    }
  } as unknown as typeof provider
  for (const offset of [6, 7, 8]) {
    await ledger.changeSubscription(
      portalScope,
      ledger.system,
      'Close unpaid checkout at deadline',
      async (record, tx) => collectPayment(pending, tx, record!, renewalTime + offset * day),
      {},
      false
    )
    assert.equal((await currentLocal()).status, offset < 7 ? 'past_due' : 'free')
  }
  assert.equal(expired, 1)
  console.log('Custom retry schedule, deduplicated notices, fallback and successful retry passed')
  console.log('Portal invoices, duplicate settlement, credit, renewal, failed collection and trial cancellation passed')
  console.log(
    'Passed upgrade, retained settings, orders and invoices, concurrent enrolment, isolation, extension retry, rollback and threshold deduplication'
  )
} finally {
  await pool.end()
  await core.pool.end()
  await rm(directory, { force: true, recursive: true })
}
