import assert from 'node:assert/strict'
import test from 'node:test'
import { readdir, readFile } from 'node:fs/promises'
import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import { registerHooks } from 'node:module'
import { randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { emptyProduct } from '../shared/validation'

test(
  'scheduled offer storage, catalog, concurrency and checkout',
  { skip: !process.env.PRODUCTS_OFFERS_TEST_DATABASE_URL },
  async (t) => {
    const url = process.env.PRODUCTS_OFFERS_TEST_DATABASE_URL!
    assert.match(new URL(url).pathname, /^\/codex_products_test_offers(?:_[a-z0-9]+)?$/)
    process.env.DATABASE_URL = url
    process.env.BETTER_AUTH_URL = 'http://localhost:3059'
    process.env.BETTER_AUTH_SECRET = 'products-offers-test-secret-at-least-thirty-two-characters'
    process.env.IS_DEVELOPMENT = 'false'
    const hook = registerHooks({
      resolve(specifier, context, nextResolve) {
        return nextResolve(
          specifier,
          specifier === 'h3'
            ? { ...context, parentURL: new URL('../../core/package.json', import.meta.url).href }
            : context
        )
      }
    })
    const h3 = await import('h3')
    Object.assign(globalThis, {
      createError: h3.createError,
      useRuntimeConfig: () => ({
        public: { clients: { allowedTypes: ['person', 'organization'], personalSelfRegistration: false } },
        portalAuth: { registrationMode: 'invitation-only', githubEnabled: false, googleEnabled: false },
        portalDemo: { enabled: false },
        portalEmail: {}
      })
    })
    const db = new Client({ connectionString: url })
    await db.connect()
    let pool: { end(): Promise<void> } | undefined
    try {
      for (const name of ['core', 'clients', 'invoices', 'products', 'invoice-products']) {
        const directory = new URL(`../../${name}/migrations/`, import.meta.url)
        for (const file of (await readdir(directory)).filter((n) => n.endsWith('.sql')).sort()) {
          await db.query(await readFile(new URL(file, directory), 'utf8'))
        }
      }
      await db.query(
        `INSERT INTO public.organization(id,name,slug,created_at,organization_type) VALUES('store','Store','store',now(),'PROVIDER'),('other','Other','other',now(),'CLIENT')`
      )
      await db.query(
        `INSERT INTO public."user"(id,name,email,email_verified) VALUES('owner','Owner','owner@example.test',true)`
      )
      await db.query(
        `INSERT INTO public.member(id,organization_id,user_id,role,created_at) VALUES('owner-membership','store','owner','owner',now())`
      )
      await db.query(
        `INSERT INTO products.store(organization_id,actor_id,enabled,currencies) VALUES('store','owner',true,ARRAY['EUR','USD'])`
      )
      const catalog = await import('../server/utils/catalog')
      const offers = await import('../server/utils/offers')
      const { createCheckout } = await import('../server/utils/orders')
      const { transaction } = await import('../server/utils/database')
      pool = (await import('@nuxt-customer-portal/core/server/utils/db')).pool
      const product = await catalog.saveProduct('store', {
        ...emptyProduct(),
        slug: 'offers-product',
        type: 'service',
        status: 'draft',
        content: {
          en: { title: 'Offers', summary: '', description: '' },
          nl: { title: '', summary: '', description: '' }
        },
        prices: [
          { currency: 'EUR', amount: 1000, taxBehavior: 'inclusive' },
          { currency: 'USD', amount: 1200, taxBehavior: 'inclusive' }
        ]
      })
      await db.query(
        "UPDATE products.product SET data=jsonb_set(data,'{status}', '\"published\"'::jsonb) WHERE id=$1",
        [product.id]
      )
      const start = new Date(Date.now() - 60000).toISOString(),
        end = new Date(Date.now() + 3600000).toISOString()
      const input = {
        startsAt: start,
        endsAt: end,
        isFree: false,
        prices: [
          { currency: 'EUR', amount: 500, taxBehavior: 'inclusive' },
          { currency: 'USD', amount: 600, taxBehavior: 'inclusive' }
        ]
      }
      function event() {
        const req = new IncomingMessage(new Socket())
        req.headers = { origin: 'http://localhost:3059' }
        req.method = 'POST'
        req.url = '/'
        return h3.createEvent(req, new ServerResponse(req))
      }
      const purchase = (priceId: string, requestId = randomUUID()) => ({
        productId: product.id,
        priceId,
        locale: 'en',
        requestId,
        billing: {
          type: 'person',
          firstName: 'Test',
          lastName: 'Buyer',
          name: 'Test Buyer',
          email: 'buyer@example.test',
          company: '',
          address: 'Street 1',
          country: 'NL',
          registrationNumber: '',
          vatNumber: ''
        }
      })
      await t.test('validates ownership, currencies, reductions and concurrent overlap', async () => {
        await assert.rejects(offers.saveOffer('other', product.id, input), { statusCode: 404 })
        await assert.rejects(offers.saveOffer('store', 'missing', input), { statusCode: 404 })
        await assert.rejects(offers.saveOffer('store', product.id, { ...input, prices: input.prices.slice(0, 1) }), {
          statusCode: 400
        })
        await assert.rejects(
          offers.saveOffer('store', product.id, {
            ...input,
            prices: input.prices.map((p) => ({ ...p, amount: 2000 }))
          }),
          { statusCode: 400 }
        )
        const results = await Promise.allSettled([
          offers.saveOffer('store', product.id, input),
          offers.saveOffer('store', product.id, input)
        ])
        assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
        assert.equal(results.filter((r) => r.status === 'rejected').length, 1)
      })
      let offer = (await offers.productOffers(product.id))[0]!
      await t.test('catalog list/detail retain original values and filter currencies', async () => {
        const detail = await catalog.getProduct('store', product.id)
        assert.equal(detail.prices[0]!.amount, 1000)
        const at = new Date(start)
        const direct = await catalog.publicProduct(detail, 'en', 'EUR', at)
        const page = await catalog.listProducts('store', {}, true)
        const listed = await catalog.publicProduct(page.items[0]!, 'en', 'EUR', at)
        assert.deepEqual(listed.prices, direct.prices)
        assert.deepEqual(
          direct.prices.map((p) => [p.amount, p.originalAmount, p.offer?.id]),
          [[500, 1000, offer.id]]
        )
        assert.equal(direct.pricingComplete, true)
        const ended = await catalog.publicProduct(detail, 'en', 'EUR', new Date(end))
        assert.equal(ended.prices[0]!.amount, 1000)
        assert.equal(ended.prices[0]!.offer, null)
      })
      await t.test('checkout uses the active offer form and preserves the submitted question wording', async () => {
        const forms = await import('../server/utils/checkout-forms')
        const questionId = randomUUID()
        const question = {
          id: questionId,
          type: 'short',
          required: true,
          label: { en: '**Original** question', nl: '**Oorspronkelijke** vraag' }
        }
        const checkbox = {
          id: randomUUID(),
          type: 'checkbox',
          required: false,
          label: { en: 'Do you need help?', nl: 'Hulp nodig?' }
        }
        const slider = {
          id: randomUUID(),
          type: 'slider',
          required: true,
          scale: { min: 0, max: 10, step: 2 },
          label: { en: 'Your [score](javascript:alert%281%29)', nl: 'Je [score](javascript:alert%281%29)' }
        }
        const multiple = {
          id: randomUUID(),
          type: 'multiple',
          required: true,
          label: { en: 'Select interests', nl: 'Kies je interesses' },
          options: [
            { id: randomUUID(), label: { en: 'First', nl: 'Eerste' } },
            { id: randomUUID(), label: { en: 'Second', nl: 'Tweede' } }
          ]
        }
        const regular = await forms.saveCheckoutForm('store', {
          name: 'Regular form',
          questions: [question],
          marketing: null
        })
        const promotion = await forms.saveCheckoutForm('store', {
          name: 'Offer form',
          questions: [question, checkbox, slider, multiple],
          marketing: null
        })
        await assert.rejects(forms.setProductCheckoutForm('other', product.id, { checkoutFormId: regular.id }), {
          statusCode: 404
        })
        await forms.setProductCheckoutForm('store', product.id, { checkoutFormId: regular.id })
        offer = await offers.saveOffer(
          'store',
          product.id,
          { ...input, checkoutForm: { mode: 'replace', formId: promotion.id } },
          offer.id
        )
        await assert.rejects(forms.setCheckoutFormArchived('store', promotion.id, true), { statusCode: 409 })
        const current = await catalog.getProduct('store', product.id)
        const localized = await forms.resolveCheckoutForm('store', current, 'nl', offer.id)
        assert.equal(localized?.form.id, promotion.id)
        assert.match(localized?.publicForm.questions[0]?.labelHtml ?? '', /<strong>Oorspronkelijke<\/strong>/)
        assert.doesNotMatch(localized?.publicForm.questions[2]?.labelHtml ?? '', /javascript:/)
        assert.equal((await forms.resolveCheckoutForm('store', current, 'nl'))?.form.id, regular.id)
        const purchaseInput = { ...purchase(offer.prices[0]!.id), locale: 'nl' }
        const submitted = {
          ...purchaseInput,
          checkoutForm: { revision: localized!.publicForm.revision, optIn: false, answers: {} }
        }
        await assert.rejects(createCheckout(event(), submitted), { statusCode: 400 })
        await assert.rejects(
          createCheckout(event(), { ...purchaseInput, checkoutForm: { ...submitted.checkoutForm, revision: 'old' } }),
          { statusCode: 409 }
        )
        const valid = {
          ...submitted,
          checkoutForm: {
            ...submitted.checkoutForm,
            answers: {
              [questionId]: 'Antwoord',
              [checkbox.id]: false,
              [slider.id]: 0,
              [multiple.id]: [multiple.options[1]!.id, multiple.options[0]!.id]
            }
          }
        }
        const response = await createCheckout(event(), valid)
        await forms.saveCheckoutForm(
          'store',
          {
            name: 'Offer form',
            questions: [{ ...question, label: { en: 'Changed question', nl: 'Gewijzigde vraag' } }],
            marketing: null
          },
          promotion.id
        )
        assert.equal((await createCheckout(event(), valid)).url, response.url)
        const [saved] = (
          await db.query("SELECT snapshot->'checkoutForm' AS form FROM products.orders WHERE request_id=$1", [
            valid.requestId
          ])
        ).rows
        assert.deepEqual(
          saved.form.answers.map(({ questionId, value }: { questionId: string; value: unknown }) => ({
            questionId,
            value
          })),
          [
            { questionId, value: 'Antwoord' },
            { questionId: checkbox.id, value: false },
            { questionId: slider.id, value: 0 },
            { questionId: multiple.id, value: ['Eerste', 'Tweede'] }
          ]
        )
        assert.equal(saved.form.answers[0].label, '**Oorspronkelijke** vraag')
        assert.match(saved.form.answers[0].labelHtml, /<strong>Oorspronkelijke<\/strong>/)
        offer = await offers.saveOffer('store', product.id, { ...input, checkoutForm: { mode: 'none' } }, offer.id)
        assert.equal(
          await forms.resolveCheckoutForm('store', await catalog.getProduct('store', product.id), 'en', offer.id),
          undefined
        )
        await forms.setProductCheckoutForm('store', product.id, { checkoutFormId: null })
        await forms.setCheckoutFormArchived('store', promotion.id, true)
        await db.query(
          'DELETE FROM products.order_line WHERE order_id=(SELECT id FROM products.orders WHERE request_id=$1)',
          [valid.requestId]
        )
        await db.query('DELETE FROM products.orders WHERE request_id=$1', [valid.requestId])
      })
      await t.test('regular and store currency changes cannot invalidate outstanding offers', async () => {
        await assert.rejects(catalog.saveProductPricing('store', product.id, { isFree: false, prices: input.prices }), {
          statusCode: 409
        })
        await assert.rejects(catalog.saveProductPricing('store', product.id, { isFree: true, prices: [] }), {
          statusCode: 409
        })
        await assert.rejects(
          transaction((tx) => offers.validateOutstandingOffers(product.id, product, ['EUR', 'USD', 'GBP'], tx)),
          { statusCode: 409 }
        )
      })
      await t.test('checkout rejects regular or edited quotes and keeps created-order snapshots', async () => {
        await assert.rejects(createCheckout(event(), purchase(product.prices[0]!.id)), { statusCode: 409 })
        const quote = offer.prices[0]!
        const body = purchase(quote.id)
        const first = await createCheckout(event(), body)
        assert.match(first.url, /sandbox-checkout/)
        offer = await offers.saveOffer(
          'store',
          product.id,
          { ...input, prices: input.prices.map((p) => ({ ...p, amount: 400 })) },
          offer.id
        )
        await assert.rejects(createCheckout(event(), purchase(quote.id)), { statusCode: 409 })
        assert.equal((await createCheckout(event(), body)).url, first.url)
        const line = (
          await db.query('SELECT snapshot,unit_amount FROM products.order_line WHERE price_id=$1', [quote.id])
        ).rows[0]!
        assert.equal(line.unit_amount, 500)
        assert.equal(line.snapshot.price.originalAmount, 1000)
        assert.equal(
          (await db.query('SELECT active FROM products.price WHERE id=$1', [quote.id])).rows[0]!.active,
          false
        )
      })
      await t.test('free offers work in all currencies and finalize without payment', async () => {
        offer = await offers.saveOffer('store', product.id, { ...input, isFree: true, prices: [] }, offer.id)
        const free = await catalog.publicProduct(await catalog.getProduct('store', product.id), 'en', 'USD')
        assert.equal(free.isFree, true)
        assert.equal(free.prices.length, 1)
        assert.equal(free.prices[0]!.originalAmount, 1200)
        const body = purchase(free.prices[0]!.id)
        const result = await createCheckout(event(), body)
        assert.doesNotMatch(result.url, /sandbox-checkout/)
        const order = (
          await db.query('SELECT id,status,total FROM products.orders WHERE request_id=$1', [body.requestId])
        ).rows[0]!
        assert.equal(order.status, 'paid')
        assert.equal(order.total, 0)
        await assert.rejects(offers.cancelOffer('other', product.id, offer.id), { statusCode: 404 })
        await offers.cancelOffer('store', product.id, offer.id)
        await assert.rejects(createCheckout(event(), purchase(free.prices[0]!.id)), { statusCode: 409 })
        assert.equal((await createCheckout(event(), body)).url, result.url)
        const restored = await catalog.publicProduct(await catalog.getProduct('store', product.id), 'en', 'USD')
        assert.equal(restored.isFree, false)
        assert.equal(restored.prices[0]!.amount, 1200)
        assert.equal((await offers.productOffers(product.id))[0]!.enabled, false)
        assert.equal(
          (await db.query('SELECT price_id FROM products.order_line WHERE order_id=$1', [order.id])).rows[0]!.price_id,
          free.prices[0]!.id
        )
      })
      await t.test('adjacent offers are accepted and cancelled offers do not block new periods', async () => {
        const next = await offers.saveOffer('store', product.id, input)
        const adjacent = await offers.saveOffer('store', product.id, {
          ...input,
          startsAt: end,
          endsAt: new Date(Date.parse(end) + 3600000).toISOString()
        })
        assert.ok(adjacent.id)
        await offers.cancelOffer('store', product.id, next.id)
        await offers.cancelOffer('store', product.id, adjacent.id)
      })
      await t.test('archiving validates input and ownership and rejects active or scheduled offers', async () => {
        const active = await offers.saveOffer('store', product.id, input)
        assert.equal(active.archived, false)
        await assert.rejects(offers.setOfferArchived('store', product.id, active.id, {}), { statusCode: 400 })
        await assert.rejects(offers.setOfferArchived('store', product.id, active.id, { archived: 'true' }), {
          statusCode: 400
        })
        await assert.rejects(offers.setOfferArchived('other', product.id, active.id, { archived: true }), {
          statusCode: 404
        })
        await assert.rejects(offers.setOfferArchived('store', 'missing', active.id, { archived: true }), {
          statusCode: 404
        })
        await assert.rejects(offers.setOfferArchived('store', product.id, 'missing', { archived: true }), {
          statusCode: 404
        })
        await assert.rejects(offers.setOfferArchived('store', product.id, active.id, { archived: true }), {
          statusCode: 409
        })
        const scheduled = await offers.saveOffer('store', product.id, {
          ...input,
          startsAt: end,
          endsAt: new Date(Date.parse(end) + 3600000).toISOString()
        })
        await assert.rejects(offers.setOfferArchived('store', product.id, scheduled.id, { archived: true }), {
          statusCode: 409
        })
        await offers.cancelOffer('store', product.id, active.id)
        await offers.cancelOffer('store', product.id, scheduled.id)
      })
      await t.test(
        'archiving and restoring cancelled purchased offers preserves prices and order history',
        async () => {
          const history = async () => ({
            prices: (await db.query('SELECT * FROM products.price WHERE offer_id=$1 ORDER BY id', [offer.id])).rows,
            lines: (
              await db.query(
                'SELECT l.* FROM products.order_line l JOIN products.price p ON p.id=l.price_id WHERE p.offer_id=$1 ORDER BY l.id',
                [offer.id]
              )
            ).rows
          })
          const before = await history()
          assert.ok(before.lines.length > 0)
          await offers.setOfferArchived('store', product.id, offer.id, { archived: true })
          await offers.setOfferArchived('store', product.id, offer.id, { archived: true })
          const archived = (await catalog.getProduct('store', product.id)).offers!.find(
            (entry) => entry.id === offer.id
          )!
          assert.equal(archived.archived, true)
          assert.equal(archived.enabled, false)
          assert.deepEqual(await history(), before)
          await assert.rejects(offers.saveOffer('store', product.id, input, offer.id), { statusCode: 409 })
          await offers.setOfferArchived('store', product.id, offer.id, { archived: false })
          const restored = (await offers.productOffers(product.id)).find((entry) => entry.id === offer.id)!
          assert.equal(restored.archived, false)
          assert.equal(restored.enabled, false)
          assert.deepEqual(await history(), before)
        }
      )
      await t.test('enabled ended offers can be archived and restored without reactivating their price', async () => {
        const ended = await offers.saveOffer('store', product.id, input)
        await db.query(
          "UPDATE products.offer SET starts_at=now()-interval '2 hours',ends_at=now()-interval '1 hour' WHERE id=$1",
          [ended.id]
        )
        await offers.setOfferArchived('store', product.id, ended.id, { archived: true })
        const archived = (await offers.productOffers(product.id)).find((entry) => entry.id === ended.id)!
        assert.equal(archived.archived, true)
        assert.equal(archived.enabled, true)
        const current = await catalog.publicProduct(await catalog.getProduct('store', product.id), 'en', 'EUR')
        assert.equal(current.prices[0]!.offer, null)
        assert.equal(current.prices[0]!.amount, 1000)
        await offers.setOfferArchived('store', product.id, ended.id, { archived: false })
        const restored = (await offers.productOffers(product.id)).find((entry) => entry.id === ended.id)!
        assert.equal(restored.archived, false)
        assert.equal(restored.enabled, true)
        assert.deepEqual(restored.prices, archived.prices)
        assert.equal(
          (await catalog.publicProduct(await catalog.getProduct('store', product.id), 'en', 'EUR')).prices[0]!.offer,
          null
        )
      })
      const { getOrder, closeOfferCheckout, reconcileOfferReservations } = await import('../server/utils/orders')
      const { stripeProvider } = await import('../server/utils/payments')
      async function freshOffer(maxPurchases: number | null = 1, isFree = false) {
        await db.query('UPDATE products.offer SET enabled=false WHERE product_id=$1', [product.id])
        return offers.saveOffer('store', product.id, {
          ...input,
          maxPurchases,
          isFree,
          prices: isFree ? [] : input.prices
        })
      }
      const usage = async (id: string) => (await offers.productOffers(product.id)).find((o) => o.id === id)!
      const orderFor = async (requestId: string) =>
        (await db.query('SELECT * FROM products.orders WHERE request_id=$1', [requestId])).rows[0]!
      await t.test(
        'caps serialize competing currencies, retain retries, and release abandoned sandbox places',
        async () => {
          const limited = await freshOffer()
          const bodies = limited.prices.map((p) => purchase(p.id))
          const results = await Promise.allSettled(bodies.map((body) => createCheckout(event(), body)))
          assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
          assert.equal(results.filter((r) => r.status === 'rejected' && r.reason.statusCode === 409).length, 1)
          const winning = bodies[results.findIndex((r) => r.status === 'fulfilled')]!
          const original = results.find((r) => r.status === 'fulfilled')!
          assert.deepEqual(await createCheckout(event(), winning), original.value)
          assert.equal((await usage(limited.id)).reservedCount, 1)
          assert.equal((await usage(limited.id)).remainingPurchases, 0)
          const publicPrice = (await catalog.publicProduct(await catalog.getProduct('store', product.id), 'en', 'EUR'))
            .prices[0]!
          assert.equal(publicPrice.amount, 1000)
          assert.equal(publicPrice.offer, null)
          const order = await orderFor(winning.requestId)
          await db.query("UPDATE products.offer_purchase SET expires_at=now()-interval '1 second' WHERE order_id=$1", [
            order.id
          ])
          assert.deepEqual(await reconcileOfferReservations(false), { failed: 0 })
          assert.equal((await usage(limited.id)).reservedCount, 0)
          assert.equal((await usage(limited.id)).remainingPurchases, 1)
          assert.equal((await getOrder(order.id))!.status, 'expired')
          await assert.rejects(createCheckout(event(), winning), { statusCode: 409 })
        }
      )
      await t.test('free purchases consume once and refunds and cancellation never replenish the offer', async () => {
        const limited = await freshOffer(1, true)
        const body = purchase(limited.prices[0]!.id)
        await createCheckout(event(), body)
        await createCheckout(event(), body)
        const order = await orderFor(body.requestId)
        assert.equal(order.status, 'paid')
        assert.equal((await usage(limited.id)).purchaseCount, 1)
        await db.query("UPDATE products.orders SET status='expired',refunded=100,disputed=true WHERE id=$1", [order.id])
        assert.equal((await usage(limited.id)).purchaseCount, 1)
        assert.equal((await usage(limited.id)).remainingPurchases, 0)
        await assert.rejects(createCheckout(event(), purchase(limited.prices[0]!.id)), { statusCode: 409 })
        await db.query("UPDATE products.store SET mode='live'")
        assert.equal((await usage(limited.id)).purchaseCount, 0)
        assert.equal((await usage(limited.id)).remainingPurchases, 1)
        assert.equal(
          (await catalog.publicProduct(await catalog.getProduct('store', product.id), 'en', 'EUR')).isFree,
          true
        )
        await db.query("UPDATE products.store SET mode='sandbox'")
      })
      await t.test('an exhausted free offer falls back to the product’s default checkout form', async () => {
        const forms = await import('../server/utils/checkout-forms')
        const question = { id: randomUUID(), type: 'short', required: true, label: { en: 'Question', nl: 'Vraag' } }
        const regular = await forms.saveCheckoutForm('store', {
          name: 'Default after cap',
          questions: [question],
          marketing: null
        })
        const promo = await forms.saveCheckoutForm('store', {
          name: 'Capped offer form',
          questions: [question],
          marketing: null
        })
        await forms.setProductCheckoutForm('store', product.id, { checkoutFormId: regular.id })
        const limited = await freshOffer(1, true)
        const assigned = await offers.saveOffer(
          'store',
          product.id,
          { ...input, maxPurchases: 1, isFree: true, prices: [], checkoutForm: { mode: 'replace', formId: promo.id } },
          limited.id
        )
        const priceId = assigned.prices[0]!.id
        const before = await catalog.getProduct('store', product.id)
        const resolved = await forms.resolveCheckoutForm('store', before, 'en', assigned.id)
        const body = {
          ...purchase(priceId),
          checkoutForm: { revision: resolved!.publicForm.revision, optIn: false, answers: {} }
        }
        await assert.rejects(createCheckout(event(), body), { statusCode: 400 })
        assert.equal((await usage(assigned.id)).remainingPurchases, 1)
        await createCheckout(event(), {
          ...body,
          checkoutForm: { ...body.checkoutForm, answers: { [question.id]: 'Answer' } }
        })
        assert.equal((await usage(assigned.id)).remainingPurchases, 0)
        const exhausted = await catalog.getProduct('store', product.id)
        const catalogQuote = await catalog.publicProduct(exhausted, 'en', 'EUR')
        assert.equal(catalogQuote.prices[0]!.offer, null)
        assert.equal(
          (await forms.resolveCheckoutForm('store', exhausted, 'en', catalogQuote.prices[0]!.offer?.id))?.form.id,
          regular.id
        )
        await forms.setProductCheckoutForm('store', product.id, { checkoutFormId: null })
      })
      await t.test('invoice orders consume their place atomically at acceptance', async () => {
        await db.query('UPDATE products.store SET invoice_payment=true')
        const limited = await freshOffer()
        const body = { ...purchase(limited.prices[0]!.id), paymentMethod: 'invoice' }
        await createCheckout(event(), body)
        const order = await orderFor(body.requestId)
        assert.equal(order.status, 'accepted')
        assert.equal((await usage(limited.id)).purchaseCount, 1)
        assert.equal((await usage(limited.id)).reservedCount, 0)
        assert.equal((await getOrder(order.id))!.lines[0]!.total, 500)
        await createCheckout(event(), body)
        assert.equal((await usage(limited.id)).purchaseCount, 1)
      })
      await t.test(
        'counting starts on first enablement and persists through price edits and unlimited periods',
        async () => {
          let limited = await freshOffer(null, true)
          await createCheckout(event(), purchase(limited.prices[0]!.id))
          limited = await offers.saveOffer(
            'store',
            product.id,
            { ...input, maxPurchases: 2, isFree: true, prices: [] },
            limited.id
          )
          assert.ok(limited.purchaseLimitStartedAt)
          assert.equal(limited.purchaseCount, 0)
          const started = limited.purchaseLimitStartedAt
          await createCheckout(event(), purchase(limited.prices[0]!.id))
          limited = await offers.saveOffer(
            'store',
            product.id,
            { ...input, maxPurchases: null, isFree: true, prices: [] },
            limited.id
          )
          assert.equal(limited.purchaseLimitStartedAt, started)
          await createCheckout(event(), purchase(limited.prices[0]!.id))
          assert.equal((await usage(limited.id)).purchaseCount, 2)
          await assert.rejects(
            offers.saveOffer('store', product.id, { ...input, maxPurchases: 1, isFree: true, prices: [] }, limited.id),
            { statusCode: 409 }
          )
          limited = await offers.saveOffer(
            'store',
            product.id,
            { ...input, maxPurchases: 2, isFree: true, prices: [] },
            limited.id
          )
          assert.equal(limited.remainingPurchases, 0)
          limited = await offers.saveOffer(
            'store',
            product.id,
            { ...input, maxPurchases: 3, isFree: true, prices: [] },
            limited.id
          )
          assert.equal(limited.remainingPurchases, 1)
          await db.query("UPDATE products.store SET mode='live'")
          await assert.rejects(
            offers.saveOffer('store', product.id, { ...input, maxPurchases: 1, isFree: true, prices: [] }, limited.id),
            { statusCode: 409 }
          )
          await db.query("UPDATE products.store SET mode='sandbox'")
        }
      )
      await t.test(
        'interrupted provider creation, transient failures, and delayed payments retain capacity safely',
        async () => {
          const limited = await freshOffer()
          const body = purchase(limited.prices[0]!.id)
          await createCheckout(event(), body)
          const order = await orderFor(body.requestId)
          await db.query(
            "UPDATE products.orders SET checkout_id=NULL,snapshot=jsonb_set(snapshot,'{storeMode}', '\"live\"') WHERE id=$1",
            [order.id]
          )
          await db.query(
            "UPDATE products.offer_purchase SET mode='live',expires_at=now()-interval '1 second' WHERE order_id=$1",
            [order.id]
          )
          const original = { ...stripeProvider }
          let lostResponse = true
          let createCalls = 0
          const session = {
            id: `cs_${order.id}`,
            url: 'https://checkout.example.test',
            status: 'open',
            payment_status: 'unpaid',
            client_reference_id: order.id,
            metadata: { orderId: order.id },
            currency: 'eur'
          }
          try {
            stripeProvider.checkout = async () => {
              createCalls++
              if (lostResponse) {
                lostResponse = false
                throw new Error('Provider accepted session but response was lost')
              }
              return session
            }
            stripeProvider.lookupCheckout = async () => session as never
            stripeProvider.expireCheckout = async () => {
              session.status = 'expired'
            }
            await assert.rejects(closeOfferCheckout(order.id), /response was lost/)
            assert.equal(
              (await db.query('SELECT state FROM products.offer_purchase WHERE order_id=$1', [order.id])).rows[0]!
                .state,
              'reserved'
            )
            assert.equal((await getOrder(order.id))!.checkout_id, null)
            await closeOfferCheckout(order.id)
            assert.equal(createCalls, 2)
            assert.equal((await getOrder(order.id))!.checkout_id, session.id)
            assert.equal((await getOrder(order.id))!.status, 'expired')
            assert.equal(
              (await db.query('SELECT state FROM products.offer_purchase WHERE order_id=$1', [order.id])).rows[0]!
                .state,
              'released'
            )
          } finally {
            Object.assign(stripeProvider, original)
          }
        }
      )
      await t.test(
        'payment winning the expiry race consumes the final place and duplicate reconciliation does not release it',
        async () => {
          const limited = await freshOffer()
          const body = purchase(limited.prices[0]!.id)
          await createCheckout(event(), body)
          const order = await orderFor(body.requestId)
          await db.query(
            "UPDATE products.orders SET checkout_id=$2,snapshot=jsonb_set(snapshot,'{storeMode}', '\"live\"') WHERE id=$1",
            [order.id, `cs_${order.id}`]
          )
          await db.query(
            "UPDATE products.offer_purchase SET mode='live',expires_at=now()-interval '1 second' WHERE order_id=$1",
            [order.id]
          )
          const original = { ...stripeProvider }
          const session = {
            id: `cs_${order.id}`,
            status: 'open',
            payment_status: 'unpaid',
            client_reference_id: order.id,
            metadata: { orderId: order.id },
            currency: 'eur',
            amount_total: 500,
            payment_intent: `pi_${order.id}`,
            line_items: { data: [{ quantity: 1, price: { unit_amount: 500 }, amount_total: 500 }] }
          }
          try {
            stripeProvider.lookupCheckout = async () => session as never
            stripeProvider.lookupPayment = async () => ({ refunded: 0, disputed: false })
            stripeProvider.expireCheckout = async () => {
              session.status = 'complete'
              session.payment_status = 'paid'
            }
            // Post-payment invoice processing is intentionally absent from this isolated Products test.
            await assert.rejects(closeOfferCheckout(order.id), /invoice-products/)
            assert.equal((await getOrder(order.id))!.status, 'paid')
            const record = (
              await db.query('SELECT state,consumed_at FROM products.offer_purchase WHERE order_id=$1', [order.id])
            ).rows[0]!
            assert.equal(record.state, 'consumed')
            assert.ok(record.consumed_at)
            await closeOfferCheckout(order.id)
            assert.equal(
              (await db.query('SELECT state FROM products.offer_purchase WHERE order_id=$1', [order.id])).rows[0]!
                .state,
              'consumed'
            )
          } finally {
            Object.assign(stripeProvider, original)
          }
        }
      )
      await t.test(
        'provider failures and processing sessions keep the final place and old unknown requests fail closed',
        async () => {
          const limited = await freshOffer()
          const body = purchase(limited.prices[0]!.id)
          await createCheckout(event(), body)
          const order = await orderFor(body.requestId)
          await db.query(
            "UPDATE products.orders SET checkout_id=$2,snapshot=jsonb_set(snapshot,'{storeMode}', '\"live\"') WHERE id=$1",
            [order.id, `cs_${order.id}`]
          )
          await db.query(
            "UPDATE products.offer_purchase SET mode='live',expires_at=now()-interval '1 second' WHERE order_id=$1",
            [order.id]
          )
          const original = { ...stripeProvider }
          try {
            stripeProvider.lookupCheckout = async () => {
              throw new Error('Provider unavailable')
            }
            assert.equal((await reconcileOfferReservations(true)).failed, 1)
            stripeProvider.lookupCheckout = async () =>
              ({
                id: `cs_${order.id}`,
                status: 'complete',
                payment_status: 'unpaid',
                client_reference_id: order.id,
                metadata: { orderId: order.id },
                currency: 'eur'
              }) as never
            stripeProvider.expireCheckout = async () => {}
            assert.equal((await reconcileOfferReservations(true)).failed, 0)
            assert.equal(
              (await db.query('SELECT state FROM products.offer_purchase WHERE order_id=$1', [order.id])).rows[0]!
                .state,
              'reserved'
            )
            await db.query(
              "UPDATE products.orders SET checkout_id=NULL,created_at=now()-interval '25 hours' WHERE id=$1",
              [order.id]
            )
            stripeProvider.checkout = async () => {
              throw new Error('Must not create another session')
            }
            await assert.rejects(closeOfferCheckout(order.id), /requires payment reconciliation/)
            assert.equal(
              (await db.query('SELECT state FROM products.offer_purchase WHERE order_id=$1', [order.id])).rows[0]!
                .state,
              'reserved'
            )
          } finally {
            Object.assign(stripeProvider, original)
          }
        }
      )
    } finally {
      await db.end()
      await pool?.end()
      hook.deregister()
    }
  }
)
