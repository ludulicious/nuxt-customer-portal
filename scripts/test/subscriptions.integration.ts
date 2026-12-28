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
  const migrated = await migratePortalDatabase(config, options)
  assert.ok(migrated.includes('products/0031_subscriptions.sql'))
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
  const { reconcileBilling } = await import('../../packages/products/server/utils/subscription-billing')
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
    address: { country: 'NL', line1: 'Teststraat 1', postal_code: '1234 AB', city: 'Amsterdam' },
    expand: ['tax']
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
  for (const interval of ['month', 'year'] as const) {
    const paidScope = { ...scope, family: interval }
    const paidTerms = {
      ...terms,
      interval,
      family: interval,
      amount: interval === 'month' ? 1200 : 12000,
      trialDays: 31
    }
    const pending = await ledger.changeSubscription(paidScope, ledger.system, 'Pending checkout', async () => ({
      terms: paidTerms,
      status: 'pending',
      trialUsed: false,
      start: new Date().toISOString(),
      end: null,
      billing: { checkout: 'cs_' + interval }
    }))
    const start = Math.floor(Date.now() / 1000) - 60
    const end = start + 31 * 86400
    const remoteId = 'sub_' + interval
    const item = {
      current_period_start: start,
      current_period_end: end,
      quantity: 1,
      price: { id: 'price', unit_amount: paidTerms.amount, currency: 'eur', recurring: { interval } }
    }
    const invoice = {
      id: 'in_' + interval,
      created: start,
      status: 'paid',
      currency: 'eur',
      amount_paid: paidTerms.amount,
      total: paidTerms.amount,
      amount_remaining: 0,
      total_taxes: [{ amount: 200 }],
      pre_payment_credit_notes_amount: 0,
      post_payment_credit_notes_amount: 0,
      parent: { subscription_details: { subscription: remoteId } },
      lines: { data: [{ period: { end }, pricing: { price_details: { price: 'price' } } }] }
    }
    const remote = {
      id: remoteId,
      status: 'trialing',
      customer: 'cus',
      metadata: { portalAgreement: pending!.id },
      livemode: false,
      default_payment_method: 'pm',
      trial_start: start,
      trial_end: end,
      items: { data: [item] },
      latest_invoice: null as typeof invoice | null,
      ended_at: 0
    }
    let stops = 0
    const fixture = {
      checkout: {
        sessions: {
          retrieve: async () => ({
            metadata: { ...remote.metadata, version: '1' },
            livemode: false,
            status: 'complete',
            subscription: remoteId,
            customer: 'cus'
          })
        }
      },
      subscriptions: {
        retrieve: async () => remote,
        update: async (id: string, change: unknown) => {
          assert.equal(id, remoteId)
          assert.deepEqual(change, { cancel_at_period_end: true })
          stops++
        }
      },
      invoices: { retrieve: async () => invoice }
    }
    const sync = () =>
      reconcileBilling(pending!, undefined, fixture as unknown as Parameters<typeof reconcileBilling>[2])
    remote.default_payment_method = ''
    await assert.rejects(sync())
    assert.deepEqual(await ledger.organizationRights(paidScope), [])
    remote.default_payment_method = 'pm'
    await sync()
    assert.equal((await ledger.readSubscription(paidScope))!.data.status, 'trialing')
    remote.status = 'active'
    remote.latest_invoice = { ...invoice, parent: { subscription_details: { subscription: 'different' } } }
    await assert.rejects(sync(), /Invoice does not belong/)
    assert.equal(
      (await pool.query('SELECT id FROM products.subscription_invoice WHERE subscription_id=$1', [pending!.id]))
        .rowCount,
      0
    )
    assert.equal((await ledger.readSubscription(paidScope))!.data.status, 'trialing')
    remote.latest_invoice = invoice
    await Promise.all([sync(), sync()])
    const active = await ledger.readSubscription(paidScope)
    assert.equal(active!.data.status, 'active')
    assert.equal(active!.revision, 3)
    assert.equal(active!.data.trialUsed, true)
    remote.status = 'trialing'
    await assert.rejects(sync(), /Trial already used/)
    assert.equal((await ledger.readSubscription(paidScope))!.revision, active!.revision)
    remote.status = 'active'
    invoice.post_payment_credit_notes_amount = 100
    await sync()
    assert.equal(
      (
        await pool.query(
          "SELECT data->>'credited' AS amount FROM products.subscription_invoice WHERE subscription_id=$1",
          [pending!.id]
        )
      ).rows[0].amount,
      '100'
    )
    remote.status = 'past_due'
    remote.latest_invoice = {
      ...invoice,
      id: invoice.id + 'renew',
      status: 'open',
      amount_remaining: paidTerms.amount,
      amount_paid: 0
    }
    await sync()
    assert.equal((await ledger.readSubscription(paidScope))!.data.status, 'past_due')
    remote.status = 'active'
    remote.latest_invoice.status = 'paid'
    remote.latest_invoice.amount_paid = paidTerms.amount
    remote.latest_invoice.amount_remaining = 0
    await sync()
    await reconcileBilling(pending!, invoice.id, fixture as unknown as Parameters<typeof reconcileBilling>[2])
    assert.equal((await ledger.readSubscription(paidScope))!.data.status, 'active')
    assert.equal(
      (
        await pool.query('SELECT count(*)::int AS count FROM products.subscription_invoice WHERE subscription_id=$1', [
          pending!.id
        ])
      ).rows[0].count,
      2
    )
    await ledger.changeSubscription(paidScope, ledger.system, 'End trial or paid period', async (current) => ({
      ...current!.data,
      scheduled: { at: new Date(end * 1000).toISOString(), terms: { ...terms, family: interval }, choices: {} }
    }))
    remote.status = 'canceled'
    remote.ended_at = end
    await sync()
    assert.equal((await ledger.readSubscription(paidScope))!.data.status, 'free')
    await sync()
    assert.equal((await ledger.readSubscription(paidScope))!.data.status, 'free')
    assert.equal(stops, 0)
    const single = await ledger.changeSubscription(paidScope, ledger.system, 'One paid period', async () => ({
      ...pending!.data,
      trialUsed: true,
      terms: {
        ...paidTerms,
        renew: false,
        fallback: 'free',
        fallbackTerms: { ...terms, family: interval }
      },
      billing: { checkout: 'cs_single_' + interval }
    }))
    remote.status = 'active'
    remote.ended_at = 0
    remote.trial_start = 0
    await reconcileBilling(single!, undefined, fixture as unknown as Parameters<typeof reconcileBilling>[2])
    assert.equal(stops, 1)
    assert.equal((await ledger.readSubscription(paidScope))!.data.status, 'active')
    remote.status = 'canceled'
    remote.ended_at = end
    await reconcileBilling(single!, undefined, fixture as unknown as Parameters<typeof reconcileBilling>[2])
    const fallback = await ledger.readSubscription(paidScope)
    assert.equal(fallback!.data.status, 'free')
    assert.equal(fallback!.data.trialUsed, true)
    assert.equal(fallback!.data.billing, undefined)
  }
  console.log(
    'Simulated Stripe monthly and annual checkout, trial, missing card, renewal, credit, delayed invoices, failure, recovery and fallback passed'
  )
  console.log(
    'Passed upgrade, retained settings, orders and invoices, concurrent enrolment, isolation, extension retry, rollback and threshold deduplication'
  )
} finally {
  await pool.end()
  await core.pool.end()
  await rm(directory, { force: true, recursive: true })
}
