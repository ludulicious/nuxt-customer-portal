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
      const migrationFiles = (await readdir(directory)).filter((entry) => entry.endsWith('.sql')).sort()
      for (const file of name === 'marketing' ? ['0000_marketing.sql'] : migrationFiles) {
        await db.query(await readFile(new URL(file, directory), 'utf8'))
      }
    }
    await db.query(
      "INSERT INTO public.organization(id,name,slug,created_at,organization_type) VALUES('store','Store','store',now(),'PROVIDER'),('other','Other','other',now(),'CLIENT')"
    )
    const legacyCopy = {
      en: { subject: 'Legacy subject', body: 'Literal {{old_token}}' },
      nl: { subject: '', body: '' }
    }
    const legacyWorkflow = randomUUID()
    await db.query("INSERT INTO marketing.workflow(id,store_id,name,revision) VALUES($1,'other','Legacy',2)", [
      legacyWorkflow
    ])
    const legacySteps = JSON.stringify([{ waitMinutes: 30, copy: legacyCopy }])
    await db.query('INSERT INTO marketing.workflow_version(workflow_id,revision,steps) VALUES($1,1,$2),($1,2,$2)', [
      legacyWorkflow,
      legacySteps
    ])
    await db.query(await readFile(new URL('../migrations/0001_email_definitions.sql', import.meta.url), 'utf8'))
    const legacyForm = randomUUID()
    const legacyWording = { en: 'Email me updates', nl: 'Stuur mij updates' }
    await db.query(
      "INSERT INTO products.checkout_form (id,store_id,name,definition) VALUES($1,'other','Legacy signup',$2)",
      [
        legacyForm,
        { questions: [], marketing: { wording: legacyWording, segmentId: null, workflowId: legacyWorkflow } }
      ]
    )
    const legacyOrder = randomUUID()
    const legacyContact = randomUUID()
    await db.query(
      "INSERT INTO products.orders(id,store_id,request_id,request_hash,email,snapshot) VALUES($1,'other',$1,$1,'legacy@example.test','{}')",
      [legacyOrder]
    )
    await db.query(
      "INSERT INTO marketing.contact(id,store_id,email,name,locale,unsubscribe_token) VALUES($1,'other','legacy@example.test','Legacy','en',$2)",
      [legacyContact, randomUUID()]
    )
    await db.query(
      "INSERT INTO marketing.source(order_id,store_id,contact_id,wording,locale,form_revision,consent_at,workflow_id) VALUES($1,'other',$2,$3,'en','legacy:1:en:1',now(),$4)",
      [legacyOrder, legacyContact, legacyWording.en, legacyWorkflow]
    )
    await db.query(
      await readFile(new URL('../migrations/0002_workflow_checkout_triggers.sql', import.meta.url), 'utf8')
    )
    pool = (await import('@nuxt-customer-portal/core/server/utils/db')).pool
    const consent = await import('../server/utils/consent')
    const repository = await import('../server/utils/repository')
    const forms = await import('@nuxt-customer-portal/products/server/utils/checkout-forms')
    const { transaction } = await import('@nuxt-customer-portal/products/server/utils/database')
    forms.registerCheckoutMarketing({
      options: repository.marketingOptions,
      ready: async () => true,
      workflowMatches: repository.checkoutWorkflowMatches
    })
    const { handleMarketingWebhook, processDelivery } = await import('../server/utils/delivery')
    const { encryptPortalSecret } = await import('@nuxt-customer-portal/core/server/utils/portal-encryption')
    const migrated = (await repository.listWorkflows('other', { page: 1, search: '' })).items[0]!
    const [migratedQuestion] = (await forms.getCheckoutForm('other', legacyForm)).questions
    assert.equal(migratedQuestion?.type, 'marketing')
    assert.deepEqual(migratedQuestion?.label, legacyWording)
    assert.deepEqual(migrated.triggers, [
      { type: 'checkout-opt-in', formId: legacyForm, questionId: migratedQuestion!.id }
    ])
    assert.deepEqual(
      (await db.query('SELECT question_id,workflow_ids,wording FROM marketing.source WHERE order_id=$1', [legacyOrder]))
        .rows,
      [{ question_id: '', workflow_ids: [legacyWorkflow], wording: legacyWording.en }]
    )
    assert.equal(migrated.steps[0]?.waitMinutes, 30)
    const [migratedEmail] = (await repository.listMarketingEmails('other', { page: 1, search: '' })).items
    assert.deepEqual(migrated.steps[0]?.action, { type: 'email', emailId: migratedEmail!.id })
    assert.deepEqual(migratedEmail?.copy, legacyCopy)
    assert.deepEqual(
      (
        await db.query('SELECT steps FROM marketing.workflow_version WHERE workflow_id=$1 AND revision=1', [
          legacyWorkflow
        ])
      ).rows[0].steps,
      JSON.parse(legacySteps)
    )

    const segment = await repository.saveSegment('store', 'Guide readers')
    const other = await repository.saveSegment('other', 'Other customers')
    const copy = {
      nl: { subject: '', body: '' },
      en: { subject: 'Guide follow-up', body: '**Hello {{contact_name}}**, how is your guide?' }
    }
    const email = await repository.saveMarketingEmail('store', { name: 'Guide email', copy })
    const action = { type: 'email' as const, emailId: email.id }
    await assert.rejects(repository.saveMarketingEmail('other', { name: 'Cross-store', copy }, email.id), {
      statusCode: 404
    })
    await assert.rejects(
      repository.saveWorkflow('other', { name: 'Cross-store', steps: [{ waitMinutes: 0, action }] }),
      { statusCode: 404 }
    )
    assert.deepEqual(await repository.listMarketingEmailOptions('store'), [{ id: email.id, name: email.name }])
    const signup = {
      type: 'marketing' as const,
      id: randomUUID(),
      required: false as const,
      segmentId: segment.id,
      label: { en: 'Email me guide tips', nl: 'Stuur mij tips over de gids' }
    }
    const events = {
      ...signup,
      id: randomUUID(),
      segmentId: null,
      label: { en: 'Email me workshop updates', nl: 'Stuur mij updates over workshops' }
    }
    const form = await forms.saveCheckoutForm('store', { name: 'Guide opt-ins', questions: [signup, events] })
    const alternate = await forms.saveCheckoutForm('store', { name: 'Workshop opt-in', questions: [events] })
    const first = { type: 'checkout-opt-in' as const, formId: form.id, questionId: signup.id }
    const second = { ...first, questionId: events.id }
    const alternateTrigger = { ...second, formId: alternate.id }
    const workflow = await repository.saveWorkflow('store', {
      name: 'Guide follow-up',
      triggers: [first, second, alternateTrigger],
      steps: [
        { waitMinutes: 0, action },
        { waitMinutes: 1440, action }
      ]
    })
    const followUp = await repository.saveWorkflow('store', {
      name: 'Second guide follow-up',
      triggers: [first],
      steps: [{ waitMinutes: 1440, action }]
    })
    assert.equal((await repository.checkoutTriggerForms('store')).length, 2)
    await assert.rejects(
      repository.saveWorkflow('other', {
        name: 'Foreign trigger',
        steps: [{ waitMinutes: 0, action: { type: 'email', emailId: migratedEmail!.id } }],
        triggers: [first]
      }),
      { statusCode: 409 }
    )
    await assert.rejects(forms.saveCheckoutForm('store', { name: form.name, questions: [events] }, form.id), {
      statusCode: 409
    })
    await forms.setCheckoutFormArchived('store', alternate.id, true)
    await assert.rejects(
      repository.saveWorkflow('store', {
        name: 'Archived trigger',
        steps: [{ waitMinutes: 0, action }],
        triggers: [alternateTrigger]
      }),
      { statusCode: 409 }
    )
    const product = { checkoutFormId: form.id } as import('@nuxt-customer-portal/products/shared/types').Product
    const capture = await transaction(async (tx) => {
      const resolved = await forms.resolveCheckoutForm('store', product, 'nl', undefined, tx)
      return forms.captureCheckoutForm(resolved, {
        revision: resolved!.publicForm.revision,
        answers: { [signup.id]: true, [events.id]: true }
      })
    })
    assert.deepEqual(
      (await forms.resolveCheckoutForm('store', product, 'nl', undefined, undefined, false))?.publicForm.questions,
      []
    )
    assert.ok(Array.isArray(capture?.consent) && capture.consent.length === 2)
    // Changes made after checkout must not redirect a buyer's pending signup.
    await repository.saveWorkflow(
      'store',
      {
        name: 'Second guide follow-up',
        triggers: [],
        steps: [{ waitMinutes: 1440, action }]
      },
      followUp.id
    )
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
        checkoutForm:
          status === 'accepted'
            ? {
                revision: 'form:1:nl:1',
                consent: {
                  wording: 'Stuur mij aanbiedingen',
                  at: new Date().toISOString(),
                  segmentId: segment.id,
                  workflowId: workflow.id
                }
              }
            : optIn
              ? capture
              : undefined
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
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int AS count FROM marketing.delivery WHERE kind='confirmation' AND store_id='store'"
        )
      ).rows[0].count,
      1
    )
    assert.equal(
      (await db.query("SELECT count(*)::int AS count FROM marketing.source WHERE store_id='store'")).rows[0].count,
      2
    )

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
    assert.deepEqual(
      (await repository.listContacts('other', { page: 1, search: '' })).items.map(({ id }) => id),
      [legacyContact]
    )
    await order('accepted', 'live', buyer.email, 3900)
    await consent.collectCompletedOrderConsents('store')
    buyer = (await repository.listContacts('store', { page: 1, search: '' })).items[0]!
    assert.equal(buyer.customer, true)
    assert.deepEqual(new Set(buyer.workflows), new Set([workflow.id, followUp.id]))
    assert.deepEqual(buyer.segments, [segment.id])
    assert.equal((await repository.enrollManually('store', workflow.id, buyer.id)).enrolled, false)

    const revised = await repository.saveMarketingEmail(
      'store',
      {
        name: email.name,
        copy: { ...copy, en: { ...copy.en, subject: 'Revised' } }
      },
      email.id
    )
    await repository.saveWorkflow(
      'store',
      {
        name: 'Guide follow-up',
        steps: [{ waitMinutes: 0, action }]
      },
      workflow.id
    )
    const send = async (_apiKey: string, _id: string, payload: { subject: string; text: string; html?: string }) => {
      assert.equal(payload.subject, 'Guide follow-up')
      assert.match(payload.text, /Afmelden.*\/marketing\/unsubscribe/)
      assert.match(payload.html ?? '', /<strong>Hello Buyer<\/strong>/)
      assert.match(payload.html ?? '', /href="[^"]+\/marketing\/unsubscribe/)
      return { id: 'resend-message', status: 200 }
    }
    const sender = {
      api_key: '',
      webhook_secret: '',
      sender_email: 'hello@example.test',
      sender_name: 'Shop',
      address: 'Store address'
    }
    const workflowJob = (
      await db.query(
        'SELECT d.id FROM marketing.delivery d JOIN marketing.enrollment e ON e.id=d.enrollment_id WHERE e.workflow_id=$1',
        [workflow.id]
      )
    ).rows[0].id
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
      3
    )

    const requestId = randomUUID()
    const broadcast = {
      name: 'Guide update',
      segmentId: segment.id,
      emailId: email.id,
      requestId,
      expectedCount: 1,
      expectedEmailRevision: revised.revision
    }
    await assert.rejects(repository.previewBroadcast('other', { ...broadcast, segmentId: other.id }), {
      statusCode: 404
    })
    const preview = await repository.previewBroadcast('store', broadcast)
    assert.equal(preview.count, 1)
    assert.equal(preview.emailRevision, revised.revision)
    assert.equal(preview.messages.en?.subject, 'Revised')
    assert.match(preview.messages.en?.html ?? '', /Alex Morgan/)
    await assert.rejects(repository.queueBroadcast('store', { ...broadcast, expectedEmailRevision: email.revision }), {
      statusCode: 409
    })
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
