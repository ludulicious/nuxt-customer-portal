import assert from 'node:assert/strict'
import { createHmac, randomUUID } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import test from 'node:test'
import { Client } from 'pg'

const url = process.env.MARKETING_TEST_DATABASE_URL
test('completed order consent, workflow enrollment, broadcasts and delivery', { skip: !url }, async () => {
  assert.match(new URL(url!).pathname, /^\/portal_marketing_[a-z0-9]+_test$/)
  process.env.DATABASE_URL = url!
  process.env.BETTER_AUTH_URL = 'https://saas.izzi.nl'
  process.env.BETTER_AUTH_SECRET = 'fixture-auth-secret-at-least-thirty-two-characters'
  process.env.PORTAL_ENCRYPTION_KEY = Buffer.alloc(32, 1).toString('base64')
  Object.assign(globalThis, {
    useRuntimeConfig: () => ({
      public: { clients: { allowedTypes: ['person', 'organization'], personalSelfRegistration: false } },
      portalDemo: { enabled: false },
      portalAuth: { registrationMode: 'invitation-only', githubEnabled: false, googleEnabled: false },
      portalEmail: {}
    })
  })
  const db = new Client({ connectionString: url })
  await db.connect()
  let pool: { end(): Promise<void> } | undefined
  try {
    for (const name of ['core', 'clients', 'products', 'marketing']) {
      const directory = new URL(`../../${name}/migrations/`, import.meta.url)
      for (const file of (await readdir(directory)).filter((entry) => entry.endsWith('.sql')).sort()) {
        await db.query(await readFile(new URL(file, directory), 'utf8'))
      }
    }
    await db.query(
      "INSERT INTO public.organization(id,name,slug,created_at,organization_type) VALUES('store','Store','store',now(),'PROVIDER'),('other','Other','other',now(),'CLIENT')"
    )
    pool = (await import('@nuxt-customer-portal/core/server/utils/db')).pool
    const consent = await import('../server/utils/consent')
    const repository = await import('../server/utils/repository')
    const { handleMarketingWebhook, processDelivery } = await import('../server/utils/delivery')
    const { encryptPortalSecret } = await import('@nuxt-customer-portal/core/server/utils/portal-encryption')

    const segment = await repository.saveSegment('store', 'Guide readers')
    const other = await repository.saveSegment('other', 'Other customers')
    const copy = { nl: { subject: '', body: '' }, en: { subject: 'Guide follow-up', body: 'How is your guide?' } }
    const workflow = await repository.saveWorkflow('store', {
      name: 'Guide follow-up',
      steps: [
        { waitMinutes: 0, copy },
        { waitMinutes: 1440, copy }
      ]
    })
    const order = async (
      status: string,
      mode: string,
      email = 'buyer@example.test',
      total = 0,
      optIn = true,
      change = false
    ) => {
      const id = randomUUID()
      const snapshot = {
        locale: 'nl',
        storeMode: mode,
        billing: { name: 'Buyer' },
        planningChangeAppointmentId: change ? 'appointment' : undefined,
        checkoutForm: {
          revision: 'form:1:nl:1',
          consent: optIn
            ? {
                wording: 'Stuur mij aanbiedingen',
                at: new Date().toISOString(),
                segmentId: segment.id,
                workflowId: workflow.id
              }
            : undefined
        }
      }
      await db.query(
        'INSERT INTO products.orders(id,store_id,request_id,request_hash,email,snapshot,status,total) VALUES($1,$2,$1,$1,$3,$4,$5,$6)',
        [id, 'store', email, snapshot, status, total]
      )
      return id
    }
    await order('pending', 'live')
    await order('expired', 'live')
    await order('failed', 'live')
    await order('paid', 'sandbox')
    await order('paid', 'live', 'change@example.test', 1, true, true)
    await order('paid', 'live')
    assert.equal(await consent.collectCompletedOrderConsents('store'), 1)
    assert.equal(await consent.collectCompletedOrderConsents('store'), 0)

    let buyer = (await repository.listContacts('store', { page: 1, search: '' })).items[0]!
    assert.equal(buyer.status, 'pending')
    assert.equal(buyer.customer, false)
    await assert.rejects(repository.enrollManually('store', workflow.id, buyer.id), { statusCode: 409 })
    const [tokens] = (
      await db.query('SELECT confirmation_token,unsubscribe_token FROM marketing.contact WHERE id=$1', [buyer.id])
    ).rows
    assert.equal((await consent.confirmContact(tokens.confirmation_token)).success, true)
    assert.equal((await consent.confirmContact(tokens.confirmation_token)).success, false)
    await assert.rejects(repository.setMembership('other', other.id, buyer.id, true), { statusCode: 404 })
    assert.equal((await repository.listContacts('other', { page: 1, search: '' })).total, 0)
    await order('accepted', 'live', buyer.email, 3900)
    await consent.collectCompletedOrderConsents('store')
    buyer = (await repository.listContacts('store', { page: 1, search: '' })).items[0]!
    assert.equal(buyer.customer, true)
    assert.deepEqual(buyer.workflows, [workflow.id])
    assert.deepEqual(buyer.segments, [segment.id])
    assert.equal((await repository.enrollManually('store', workflow.id, buyer.id)).enrolled, false)

    await repository.saveWorkflow(
      'store',
      {
        name: 'Guide follow-up',
        steps: [{ waitMinutes: 0, copy: { ...copy, en: { ...copy.en, subject: 'Revised' } } }]
      },
      workflow.id
    )
    const send = async (_apiKey: string, _id: string, payload: { subject: string; text: string }) => {
      assert.equal(payload.subject, 'Guide follow-up')
      assert.match(payload.text, /Afmelden.*\/marketing\/unsubscribe/)
      return { id: 'resend-message', status: 200 }
    }
    const sender = {
      api_key: '',
      webhook_secret: '',
      sender_email: 'hello@example.test',
      sender_name: 'Shop',
      address: 'Store address'
    }
    const workflowJob = (await db.query("SELECT id FROM marketing.delivery WHERE kind='workflow'")).rows[0].id
    await repository.setWorkflowPaused('store', workflow.id, true)
    assert.equal(await processDelivery(workflowJob, sender, '', 'en', send), false)
    await repository.setWorkflowPaused('store', workflow.id, false)
    assert.equal(await processDelivery(workflowJob, sender, '', 'en', async () => ({ status: 429 })), false)
    await db.query('UPDATE marketing.delivery SET due_at=now() WHERE id=$1', [workflowJob])
    const results = await Promise.all([
      processDelivery(workflowJob, sender, '', 'en', send),
      processDelivery(workflowJob, sender, '', 'en', send)
    ])
    assert.deepEqual(results.toSorted(), [false, true])
    assert.equal(
      (await db.query("SELECT count(*)::int AS count FROM marketing.delivery WHERE kind='workflow'")).rows[0].count,
      2
    )

    const requestId = randomUUID()
    const broadcast = { name: 'Guide update', segmentId: segment.id, copy, requestId, expectedCount: 1 }
    assert.deepEqual(await repository.queueBroadcast('store', broadcast), { id: requestId, recipients: 1 })
    assert.deepEqual(await repository.queueBroadcast('store', broadcast), { id: requestId, recipients: 1 })
    const broadcastJob = (await db.query("SELECT id FROM marketing.delivery WHERE kind='broadcast'")).rows[0].id
    assert.equal((await consent.unsubscribeContact(tokens.unsubscribe_token)).success, true)
    assert.equal(
      await processDelivery(broadcastJob, sender, '', 'en', async () =>
        assert.fail('Unsubscribed contact must not receive email')
      ),
      false
    )

    // Reconfirming later must not revive queued broadcasts from before withdrawal.
    const secondBroadcast = { ...broadcast, requestId: randomUUID() }
    await db.query("UPDATE marketing.contact SET status='confirmed',withdrawn_at=NULL WHERE id=$1", [buyer.id])
    await repository.queueBroadcast('store', secondBroadcast)
    await consent.unsubscribeContact(tokens.unsubscribe_token)
    await db.query("UPDATE marketing.contact SET status='confirmed' WHERE id=$1", [buyer.id])
    const oldBroadcast = (
      await db.query('SELECT id FROM marketing.delivery WHERE broadcast_id=$1', [secondBroadcast.requestId])
    ).rows[0].id
    assert.equal(
      await processDelivery(oldBroadcast, sender, '', 'en', async () => assert.fail('Old broadcast was revoked')),
      false
    )

    const key = Buffer.from('signed-test-secret')
    await db.query(
      'INSERT INTO marketing.settings(store_id,api_key,webhook_secret,sender_email,sender_name,address) VALUES($1,$2,$3,$4,$5,$6)',
      [
        'store',
        encryptPortalSecret('re_test', { purpose: 'marketing/resend' }),
        encryptPortalSecret(`whsec_${key.toString('base64')}`, { purpose: 'marketing/resend' }),
        sender.sender_email,
        sender.sender_name,
        sender.address
      ]
    )
    const body = JSON.stringify({
      type: 'email.complained',
      data: { email_id: 'resend-message', from: sender.sender_email, to: [buyer.email] }
    })
    const id = 'msg_test'
    const timestamp = String(Math.floor(Date.now() / 1000))
    const signature = 'v1,' + createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest('base64')
    await assert.rejects(handleMarketingWebhook('store', body, { id, timestamp, signature: 'invalid' }), {
      statusCode: 400
    })
    await handleMarketingWebhook('store', body, { id, timestamp, signature })
    await handleMarketingWebhook('store', body, { id, timestamp, signature })
    assert.equal((await repository.listContacts('store', { page: 1, search: '' })).items[0]?.status, 'suppressed')
    assert.equal((await db.query('SELECT count(*)::int AS count FROM marketing.webhook')).rows[0].count, 1)
  } finally {
    await pool?.end()
    await db.end()
  }
})
