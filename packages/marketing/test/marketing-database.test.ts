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
    }),
    useStorage: () => ({
      getItem: () => readFile(new URL('../../core/server/utils/email-template.html', import.meta.url), 'utf8')
    })
  })
  const db = new Client({ connectionString: url })
  await db.connect()
  let pool: { end(): Promise<void> } | undefined
  try {
    for (const name of ['core', 'clients', 'products', 'planning', 'marketing']) {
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
    const legacyJob = randomUUID()
    await db.query("UPDATE marketing.contact SET status='confirmed' WHERE id=$1", [legacyContact])
    await db.query(
      "INSERT INTO marketing.delivery(id,store_id,contact_id,dedupe_key,kind) VALUES($1,'other',$2,$1,'confirmation')",
      [legacyJob, legacyContact]
    )
    await db.query(await readFile(new URL('../migrations/0003_consent_purposes.sql', import.meta.url), 'utf8'))
    assert.equal(
      (await db.query('SELECT status FROM marketing.delivery WHERE id=$1', [legacyJob])).rows[0].status,
      'skipped'
    )
    assert.equal(
      (await db.query('SELECT status FROM marketing.contact WHERE id=$1', [legacyContact])).rows[0].status,
      'none'
    )

    await db.query(await readFile(new URL('../migrations/0004_appointment_workflows.sql', import.meta.url), 'utf8'))
    await db.query(await readFile(new URL('../migrations/0005_topic_invitations.sql', import.meta.url), 'utf8'))
    await db.query(
      await readFile(new URL('../migrations/0006_topic_invitation_email_texts.sql', import.meta.url), 'utf8')
    )
    await db.query(await readFile(new URL('../migrations/0007_contact_history.sql', import.meta.url), 'utf8'))
    await db.query(await readFile(new URL('../migrations/0008_signup_forms.sql', import.meta.url), 'utf8'))
    await db.query(
      await readFile(new URL('../migrations/0009_signup_questions_and_segment_actions.sql', import.meta.url), 'utf8')
    )
    await db.query(await readFile(new URL('../migrations/0010_workflow_drafts.sql', import.meta.url), 'utf8'))
    await db.query(await readFile(new URL('../migrations/0011_workflow_archive.sql', import.meta.url), 'utf8'))
    await db.query(await readFile(new URL('../migrations/0012_marketing_workspace.sql', import.meta.url), 'utf8'))
    await db.query(await readFile(new URL('../migrations/0013_workflow_download_section.sql', import.meta.url), 'utf8'))
    await db.query(await readFile(new URL('../migrations/0014_marketing_templates.sql', import.meta.url), 'utf8'))
    await db.query(await readFile(new URL('../migrations/0015_email_layouts.sql', import.meta.url), 'utf8'))
    await db.query(await readFile(new URL('../migrations/0016_template_content.sql', import.meta.url), 'utf8'))
    await db.query(await readFile(new URL('../migrations/0017_email_templates.sql', import.meta.url), 'utf8'))
    await db.query(await readFile(new URL('../migrations/0018_sequence_step_emails.sql', import.meta.url), 'utf8'))
    await db.query(await readFile(new URL('../migrations/0019_smtp_sender.sql', import.meta.url), 'utf8'))
    await db.query(await readFile(new URL('../migrations/0020_template_archive.sql', import.meta.url), 'utf8'))
    await db.query(await readFile(new URL('../migrations/0021_visual_styles.sql', import.meta.url), 'utf8'))
    pool = (await import('@nuxt-customer-portal/core/server/utils/db')).pool
    const consent = await import('../server/utils/consent')
    const repository = await import('../server/utils/repository')
    const { getContactActivity } = await import('../server/utils/contact-activity')
    const forms = await import('@nuxt-customer-portal/products/server/utils/checkout-forms')
    const { transaction } = await import('@nuxt-customer-portal/products/server/utils/database')
    const { checkoutPurposeLabels, savePurpose } = await import('../server/utils/purposes')
    const { syncClientContacts } = await import('../server/utils/client-contacts')
    forms.registerCheckoutMarketing({
      options: repository.marketingOptions,
      ready: async () => true,
      purposeLabels: checkoutPurposeLabels,
      workflowMatches: repository.checkoutWorkflowMatches
    })
    const { handleMarketingWebhook, processDelivery } = await import('../server/utils/delivery')
    const { encryptPortalSecret } = await import('@nuxt-customer-portal/core/server/utils/portal-encryption')
    const migrated = (await repository.listWorkflows('other', { page: 1, search: '' })).items[0]!
    assert.equal(migrated.kind, 'checkout')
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

    assert.equal(
      (
        await forms.resolveCheckoutForm(
          'other',
          { checkoutFormId: legacyForm } as import('@nuxt-customer-portal/products/shared/types').Product,
          'en'
        )
      )?.publicForm.questions.length,
      0
    )
    const guide = await savePurpose('store', {
      name: 'Guide tips',
      label: { en: 'Guide tips', nl: 'Tips bij de gids' }
    })
    const workshop = await savePurpose('store', {
      name: 'Workshops',
      label: { en: 'Workshop updates', nl: 'Workshopnieuws' }
    })
    const offers = await savePurpose('store', {
      name: 'Offers',
      label: { en: 'Product offers', nl: 'Productaanbiedingen' }
    })
    const foreign = await savePurpose('other', { name: 'Other offers', label: { en: 'Other offers', nl: '' } })
    await assert.rejects(savePurpose('other', guide, guide.id), { statusCode: 404 })
    await db.query(
      `INSERT INTO public."user"(id,name,email,created_at,updated_at) VALUES('actor','Staff','staff@example.test',now(),now())`
    )
    await db.query("INSERT INTO products.store(organization_id,actor_id) VALUES('store','actor')")
    await db.query(`INSERT INTO public.organization(id,name,slug,created_at,organization_type) VALUES
      ('client','Personal Client','personal',now(),'CLIENT'),('company','Company','company',now(),'CLIENT')`)
    await db.query(`INSERT INTO clients.client_profile(organization_id,official_name,client_type,first_name,last_name,invoice_email) VALUES
       ('client','Personal Client','person','Personal','Client',' CLIENT@example.test '),
       ('company','Company','organization',NULL,NULL,'company@example.test')`)
    await syncClientContacts('other')
    assert.equal((await repository.listContacts('other', { page: 1, search: 'personal' })).total, 0)
    await syncClientContacts('store')
    await syncClientContacts('store')
    const [client] = (await repository.listContacts('store', { page: 1, search: 'personal' })).items
    assert.equal(client?.email, 'client@example.test')
    assert.equal(client?.client, true)
    assert.equal(client?.status, 'none')
    assert.deepEqual(client?.purposes, [])
    assert.equal((await repository.listContacts('store', { page: 1, search: 'company' })).total, 0)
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
      repository.saveWorkflow('other', {
        name: 'Cross-store',
        purposeId: foreign.id,
        steps: [{ waitMinutes: 0, action }]
      }),
      { statusCode: 404 }
    )
    assert.deepEqual(await repository.listMarketingEmailOptions('store'), [
      { id: email.id, name: email.name, kind: 'marketing' }
    ])
    const signup = {
      type: 'marketing' as const,
      id: randomUUID(),
      required: false as const,
      segmentId: segment.id,
      purposeId: guide.id,
      label: { en: 'Email me guide tips', nl: 'Stuur mij tips over de gids' }
    }
    const events = {
      ...signup,
      id: randomUUID(),
      segmentId: null,
      purposeId: workshop.id,
      label: { en: 'Email me workshop updates', nl: 'Stuur mij updates over workshops' }
    }
    const form = await forms.saveCheckoutForm('store', { name: 'Guide opt-ins', questions: [signup, events] })
    await assert.rejects(
      forms.saveCheckoutForm('store', { name: 'Foreign purpose', questions: [{ ...signup, purposeId: foreign.id }] }),
      { statusCode: 409 }
    )
    const alternate = await forms.saveCheckoutForm('store', { name: 'Other guide opt-in', questions: [signup] })
    const first = { type: 'checkout-opt-in' as const, formId: form.id, questionId: signup.id }
    const second = { ...first, questionId: events.id }
    const alternateTrigger = { ...first, formId: alternate.id }
    const workflow = await repository.saveWorkflow('store', {
      name: 'Guide follow-up',
      purposeId: guide.id,
      triggers: [first, alternateTrigger],
      steps: [
        { waitMinutes: 0, action },
        { waitMinutes: 1440, action }
      ]
    })
    const followUp = await repository.saveWorkflow('store', {
      name: 'Second guide follow-up',
      purposeId: guide.id,
      triggers: [first],
      steps: [{ waitMinutes: 1440, action }]
    })
    const offersWorkflow = await repository.saveWorkflow('store', {
      name: 'Offers',
      purposeId: offers.id,
      steps: [{ waitMinutes: 0, action }]
    })
    await assert.rejects(
      repository.saveWorkflow('store', {
        name: 'Wrong topic trigger',
        purposeId: guide.id,
        steps: [{ waitMinutes: 0, action }],
        triggers: [second]
      }),
      { statusCode: 409 }
    )
    assert.equal((await repository.checkoutTriggerForms('store')).length, 2)
    await assert.rejects(
      repository.saveWorkflow('other', {
        name: 'Foreign trigger',
        purposeId: foreign.id,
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
        purposeId: guide.id,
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
    assert.deepEqual(
      capture.consent.map((evidence) => [evidence.purposeId, evidence.purposeLabel]),
      [
        [guide.id, guide.label.nl],
        [workshop.id, workshop.label.nl]
      ]
    )
    const priorForm = await forms.resolveCheckoutForm('store', product, 'nl')
    await savePurpose('store', { ...guide, label: { ...guide.label, nl: 'Gidstips' } }, guide.id)
    const changedForm = await forms.resolveCheckoutForm('store', product, 'nl')
    assert.throws(
      () => forms.captureCheckoutForm(changedForm, { revision: priorForm!.publicForm.revision, answers: {} }),
      { statusCode: 409 }
    )
    await savePurpose('store', guide, guide.id)
    // Changes made after checkout must not redirect a buyer's pending signup.
    await repository.saveWorkflow(
      'store',
      {
        name: 'Second guide follow-up',
        purposeId: guide.id,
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
      change = false,
      checkoutForm = capture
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
              ? checkoutForm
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

    let buyer = (await repository.listContacts('store', { page: 1, search: 'buyer@example.test' })).items[0]!
    assert.equal(buyer.status, 'pending')
    assert.equal(buyer.customer, false)
    await assert.rejects(repository.enrollManually('store', workflow.id, buyer.id), { statusCode: 409 })
    const [tokens] = (
      await db.query('SELECT confirmation_token,unsubscribe_token FROM marketing.contact WHERE id=$1', [buyer.id])
    ).rows
    await repository.setMembership('store', segment.id, client!.id, true)
    const additional = await repository.saveSegment('store', 'Additional segment')
    const alternative = await repository.saveSegment('store', 'Alternative segment')
    const added = await repository.changeContactSegments('store', client!.id, {
      add: [additional.id, alternative.id],
      remove: []
    })
    assert.deepEqual(new Set(added.segmentIds), new Set([segment.id, additional.id, alternative.id]))
    await assert.rejects(
      repository.changeContactSegments('store', client!.id, { add: [other.id], remove: [segment.id] }),
      { statusCode: 404 }
    )
    await assert.rejects(repository.changeContactSegments('other', client!.id, { add: [other.id], remove: [] }), {
      statusCode: 404
    })
    const updated = await repository.changeContactSegments('store', client!.id, {
      add: [alternative.id],
      remove: [additional.id]
    })
    assert.deepEqual(new Set(updated.segmentIds), new Set([segment.id, alternative.id]))
    const filteredContacts = await repository.listContacts('store', {
      page: 1,
      search: '',
      segmentId: alternative.id,
      optIn: 'none'
    })
    assert.equal(filteredContacts.total, 1)
    assert.deepEqual(
      filteredContacts.items.map(({ id }) => id),
      [client!.id]
    )
    assert.equal(
      (await repository.listContacts('store', { page: 1, search: 'unmatched@example.test', segmentId: alternative.id }))
        .total,
      0
    )
    assert.equal(
      (await repository.listContacts('store', { page: 1, search: '', segmentId: alternative.id, optIn: 'confirmed' }))
        .total,
      0
    )
    assert.equal((await repository.listContacts('store', { page: 1, search: '', segmentId: other.id })).total, 0)
    assert.deepEqual(await repository.marketingRecipients('store', segment.id, guide.id), [])
    assert.deepEqual((await consent.readPreferences(tokens.confirmation_token, true))?.topics, [
      { id: guide.id, label: guide.label.nl },
      { id: workshop.id, label: workshop.label.nl }
    ])
    assert.equal((await consent.confirmContact(tokens.confirmation_token)).success, true)
    await assert.rejects(repository.enrollManually('store', offersWorkflow.id, buyer.id), { statusCode: 409 })
    assert.deepEqual(await repository.marketingRecipients('store', segment.id, offers.id), [])
    assert.equal((await consent.confirmContact(tokens.confirmation_token)).success, false)
    await assert.rejects(repository.setMembership('other', other.id, buyer.id, true), { statusCode: 404 })
    assert.deepEqual(
      (await repository.listContacts('other', { page: 1, search: '' })).items.map(({ id }) => id),
      [legacyContact]
    )
    await order('accepted', 'live', buyer.email, 3900)
    await consent.collectCompletedOrderConsents('store')
    buyer = (await repository.listContacts('store', { page: 1, search: 'buyer@example.test' })).items[0]!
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
        purposeId: guide.id,
        steps: [{ waitMinutes: 0, action }]
      },
      workflow.id
    )
    const send = async (_apiKey: string, _id: string, payload: { subject: string; text: string; html?: string }) => {
      assert.equal(payload.subject, 'Guide follow-up')
      assert.match(payload.text, /Afmelden.*\/marketing\/unsubscribe/)
      assert.match(payload.text, /E-mailvoorkeuren beheren.*\/marketing\/preferences/)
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
    const sentRun = (await getContactActivity('store', buyer.id)).workflows.find(
      ({ name }) => name === 'Guide follow-up'
    )
    assert.ok(sentRun?.startedAt)
    assert.equal(sentRun.revision, workflow.revision)
    assert.equal(sentRun.state, 'active')
    assert.deepEqual(
      sentRun.steps.map(({ status }) => status),
      ['accepted', 'queued']
    )
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int AS count FROM marketing.delivery WHERE kind='workflow' AND store_id='store'"
        )
      ).rows[0].count,
      3
    )

    const requestId = randomUUID()
    const broadcast = {
      name: 'Guide update',
      segmentId: segment.id,
      purposeId: guide.id,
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
    assert.match(preview.messages.en?.html ?? '', /href="https:\/\/example.test\/unsubscribe"/)
    await assert.rejects(repository.queueBroadcast('store', { ...broadcast, expectedEmailRevision: email.revision }), {
      statusCode: 409
    })
    assert.deepEqual(await repository.queueBroadcast('store', broadcast), { id: requestId, recipients: 1 })
    assert.deepEqual(await repository.queueBroadcast('store', broadcast), { id: requestId, recipients: 1 })
    const broadcastJob = (await db.query("SELECT id FROM marketing.delivery WHERE kind='broadcast'")).rows[0].id
    assert.equal((await consent.unsubscribePurpose(tokens.unsubscribe_token, guide.id)).success, true)
    assert.deepEqual(await repository.marketingRecipients('store', segment.id, guide.id), [])
    assert.deepEqual(await repository.marketingRecipients('store', segment.id, workshop.id), [buyer.id])
    assert.deepEqual((await consent.readPreferences(tokens.unsubscribe_token, false))?.topics, [
      { id: workshop.id, label: workshop.label.nl }
    ])
    assert.equal(
      (await repository.listContacts('store', { page: 1, search: buyer.email })).items[0]?.status,
      'confirmed'
    )
    // Old order evidence cannot restore a revoked purpose.
    await order('paid', 'live', buyer.email)
    await consent.collectCompletedOrderConsents('store')
    assert.equal(
      (await db.query('SELECT confirmation_token FROM marketing.contact WHERE id=$1', [buyer.id])).rows[0]
        .confirmation_token,
      null
    )
    // An affirmative answer for a new purpose must be confirmed even with another active topic.
    const reOptIn = {
      ...capture!,
      consent: [{ ...capture.consent[0]!, at: new Date(Date.now() + 1000).toISOString() }]
    }
    await order('paid', 'live', buyer.email, 0, true, false, reOptIn)
    await consent.collectCompletedOrderConsents('store')
    const reToken = (await db.query('SELECT confirmation_token FROM marketing.contact WHERE id=$1', [buyer.id])).rows[0]
      .confirmation_token
    assert.deepEqual((await consent.readPreferences(reToken, true))?.topics, [{ id: guide.id, label: guide.label.nl }])
    const [confirmationJob] = (
      await db.query("SELECT id FROM marketing.delivery WHERE kind='confirmation' AND confirmation_token=$1", [reToken])
    ).rows
    assert.equal(
      await processDelivery(confirmationJob.id, sender, '', 'en', async (_secret, _id, payload) => {
        assert.match(payload.text, /Afmelden voor alle marketingmails.*\/marketing\/unsubscribe/)
        assert.match(payload.html ?? '', /<hr>.*\n[\s\S]*href="[^"]+\/marketing\/unsubscribe/)
        assert.equal(payload.headers?.['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click')
        return { id: 'mock-checkout-confirmation', status: 200 }
      }),
      true
    )
    assert.equal((await consent.confirmContact(reToken)).success, true)
    assert.deepEqual(await repository.marketingRecipients('store', segment.id, guide.id), [buyer.id])
    let unexpectedSends = 0
    const forbiddenSend = async () => {
      unexpectedSends++
      return { status: 500 }
    }
    assert.equal(await processDelivery(broadcastJob, sender, '', 'en', forbiddenSend), false)
    const secondBroadcast = { ...broadcast, requestId: randomUUID(), purposeId: workshop.id }
    await repository.queueBroadcast('store', secondBroadcast)
    const workshopJob = (
      await db.query('SELECT id FROM marketing.delivery WHERE broadcast_id=$1', [secondBroadcast.requestId])
    ).rows[0].id
    assert.equal((await consent.unsubscribeContact(tokens.unsubscribe_token)).success, true)
    assert.equal(await processDelivery(workshopJob, sender, '', 'en', forbiddenSend), false)
    assert.equal(unexpectedSends, 0)
    assert.deepEqual((await consent.readPreferences(tokens.unsubscribe_token, false))?.topics, [])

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
    assert.equal(
      (await repository.listContacts('store', { page: 1, search: 'buyer@example.test' })).items[0]?.status,
      'suppressed'
    )
    assert.equal((await db.query('SELECT count(*)::int AS count FROM marketing.webhook')).rows[0].count, 1)
    await checkAppointmentWorkflows(db, buyer.email, email.id)
    const buyerActivity = await getContactActivity('store', buyer.id)
    assert.ok(buyerActivity.workflows.some(({ kind, steps }) => kind === 'appointment' && steps.length > 0))
    for (const [kind, method] of [
      ['requested', 'checkout'],
      ['confirmed', 'checkout'],
      ['withdrawn', 'preferences'],
      ['withdrawn', 'unsubscribe-page'],
      ['suppressed', 'complaint']
    ]) {
      assert.ok(buyerActivity.history.some((entry) => entry.kind === kind && entry.method === method))
    }
    await checkTopicInvitations(db, email.id)
    await checkSignupForms(db)
    await checkMarketingWorkspace(db)
    await checkStandaloneStorage()
  } finally {
    await pool?.end()
    await db.end()
  }
})

async function checkAppointmentWorkflows(db: Client, buyerEmail: string, marketingEmailId: string) {
  const repository = await import('../server/utils/repository')
  const { collectAppointmentWorkflowRuns, processAppointmentWorkflowDelivery } =
    await import('../server/utils/appointment-workflows')
  const { registerPlanningOrderIntegration } = await import('@nuxt-customer-portal/products/server/utils/contracts')
  registerPlanningOrderIntegration({
    prepareCheckout: async () => {},
    bind: async () => {},
    prepareOrder: async () => {},
    confirm: async () => {}
  })
  const { durationMinutes, workflowDuration } = await import('../shared/workflow-timing')
  assert.deepEqual(workflowDuration(1563), { days: 1, hours: 2, minutes: 3 })
  assert.equal(durationMinutes(workflowDuration(1563)), 1563)
  const [dst] = (
    await db.query(`SELECT marketing.appointment_reminder_due('2026-03-29T08:00:00Z','Europe/Amsterdam',1,0,0) AS spring,
    marketing.appointment_reminder_due('2026-10-25T09:00:00Z','Europe/Amsterdam',1,2,15) AS autumn,
    marketing.appointment_reminder_due('2026-10-25T00:30:00Z','Europe/Amsterdam',0,0,30) AS repeated_hour`)
  ).rows
  assert.equal(dst.spring.toISOString(), '2026-03-28T09:00:00.000Z')
  assert.equal(dst.autumn.toISOString(), '2026-10-24T05:45:00.000Z')
  assert.equal(dst.repeated_hour.toISOString(), '2026-10-25T00:00:00.000Z')

  const { previewAppointmentSchedule, previewScheduledEmail } =
    await import('../server/utils/appointment-schedule-preview')
  const { appointmentSchedulePreviewSchema } = await import('../shared/appointment-schedule-preview')
  const previewInput = {
    appointment: '2026-03-29T10:00',
    timezone: 'Europe/Amsterdam',
    timings: [
      { reference: 'before-start', duration: { days: 0, hours: 2, minutes: 0 } },
      { reference: 'booking' },
      { reference: 'before-start', duration: { days: 1, hours: 0, minutes: 0 } }
    ]
  }
  const calculatePreview = (overrides = {}) =>
    previewAppointmentSchedule(appointmentSchedulePreviewSchema.parse({ ...previewInput, ...overrides }))
  const preview = await calculatePreview({ booking: '2026-03-28T15:00' })
  assert.equal(preview.appointmentAt, '2026-03-29T08:00:00.000Z')
  assert.deepEqual(preview.steps, [
    { index: 2, scheduledAt: '2026-03-28T09:00:00.000Z', skipped: true },
    { index: 1, scheduledAt: '2026-03-28T14:00:00.000Z', skipped: false },
    { index: 0, scheduledAt: '2026-03-29T06:00:00.000Z', skipped: false }
  ])
  assert.deepEqual((await calculatePreview()).steps[0], { index: 1, scheduledAt: null, skipped: false })
  const overlap = await calculatePreview({ appointment: '2026-10-25T02:30' })
  assert.deepEqual(overlap.appointmentChoices, ['2026-10-25T00:30:00.000Z', '2026-10-25T01:30:00.000Z'])
  assert.equal(overlap.appointmentAt, overlap.appointmentChoices[1])
  assert.equal(
    (await calculatePreview({ appointment: '2026-10-25T02:30', appointmentOccurrence: 'earlier' })).appointmentAt,
    overlap.appointmentChoices[0]
  )
  await assert.rejects(calculatePreview({ appointment: '2026-03-29T02:30' }), {
    statusCode: 400,
    data: { field: 'appointment', code: 'nonexistentTime' }
  })
  await assert.rejects(calculatePreview({ booking: '2026-03-29T10:00' }), {
    statusCode: 400,
    data: { field: 'booking', code: 'bookingMustPrecedeAppointment' }
  })
  assert.equal((await db.query('SELECT count(*)::int AS count FROM marketing.appointment_delivery')).rows[0].count, 0)

  const productId = randomUUID()
  const price = randomUUID()
  const appointmentSnapshot = { title: 'Planning session', timezone: 'Europe/Amsterdam' }
  await db.query("INSERT INTO planning.provider(store_id,user_id) VALUES('store','actor')")
  await db.query("INSERT INTO products.product(id,store_id,slug,data) VALUES($1,'store','appointment-test',$2)", [
    productId,
    {
      planning: { enabled: true },
      status: 'published',
      content: { en: { title: appointmentSnapshot.title }, nl: { title: 'Planningssessie' } }
    }
  ])
  await db.query(
    "INSERT INTO products.price(id,product_id,currency,amount,tax_behavior) VALUES($1,$2,'EUR',100,'inclusive')",
    [price, productId]
  )
  const copy = {
    en: {
      subject: 'Next appointment',
      body: 'Hi {{contact_name}}, see you for {{appointment_title}} on {{appointment_date}}. [View details]({{appointment_url}}).'
    },
    nl: {
      subject: 'Je volgende afspraak',
      body: 'Hoi {{contact_name}}, we zien je voor {{appointment_title}} op {{appointment_date}}. [Bekijk details]({{appointment_url}}).'
    }
  }
  const email = await repository.saveMarketingEmail('store', { name: 'Appointment text', kind: 'appointment', copy })
  const action = { type: 'email' as const, emailId: email.id }

  const clock = Date.now()
  const at = (minute: number) => new Date(clock + minute * 60_000)
  const start = at(30)
  const date = start.toLocaleDateString('sv-SE', { timeZone: 'Europe/Amsterdam' })
  const step = (minutes: number) => ({
    timing: { reference: 'before-start' as const, duration: workflowDuration(minutes) },
    action
  })
  const input = {
    kind: 'appointment' as const,
    name: 'Appointment reminders',
    appointmentTrigger: { productId, date },
    steps: [step(15), step(240), step(60), { timing: { reference: 'booking' as const }, action }, step(5)]
  }
  await assert.rejects(repository.saveWorkflow('other', input), { statusCode: 409 })
  await assert.rejects(
    repository.saveWorkflow('store', {
      ...input,
      steps: [{ ...step(15), action: { ...action, emailId: marketingEmailId } }]
    }),
    { statusCode: 404 }
  )
  await assert.rejects(
    repository.previewBroadcast('store', {
      name: 'Wrong email type',
      emailId: email.id,
      segmentId: randomUUID(),
      purposeId: randomUUID()
    }),
    { statusCode: 404 }
  )
  const workflow = await repository.saveWorkflow('store', input)
  const sample = { appointmentAt: '2026-03-29T08:00:00.000Z', timezone: 'Europe/Amsterdam' }
  const published = { kind: 'published' as const, workflowId: workflow.id, revision: workflow.revision, index: 0 }
  await repository.saveMarketingEmail(
    'store',
    {
      name: email.name,
      kind: 'appointment',
      copy: {
        en: { subject: 'New draft text', body: 'See you at {{appointment_title}}.' },
        nl: { subject: '', body: '' }
      }
    },
    email.id
  )
  const rendered = await previewScheduledEmail('store', { ...sample, source: published })
  assert.equal(rendered.en.subject, copy.en.subject)
  assert.equal(rendered.nl.subject, copy.nl.subject)
  assert.match(rendered.en.html, /Alex Morgan.*Planning session.*29 March 2026.*10:00/)
  assert.match(rendered.nl.html, /Alex Morgan.*Planningssessie.*29 maart 2026.*10:00/)
  assert.match(rendered.en.html, /href="https:\/\/example.test\/appointments"/)
  assert.match(rendered.nl.html, /Je ontvangt dit bericht over een afspraak die je hebt geboekt/)
  const draft = { kind: 'draft' as const, emailId: email.id, productId }
  const draftPreview = await previewScheduledEmail('store', { ...sample, source: draft })
  assert.equal(draftPreview.en.subject, 'New draft text')
  assert.equal(draftPreview.nl.locale, 'en')
  assert.equal(draftPreview.nl.subject, draftPreview.en.subject)
  await assert.rejects(previewScheduledEmail('other', { ...sample, source: published }), { statusCode: 404 })
  await assert.rejects(previewScheduledEmail('other', { ...sample, source: draft }), { statusCode: 404 })
  await assert.rejects(previewScheduledEmail('store', { ...sample, source: { ...draft, emailId: marketingEmailId } }), {
    statusCode: 404
  })
  assert.equal((await db.query('SELECT count(*)::int AS count FROM marketing.appointment_delivery')).rows[0].count, 0)

  const fixture = async (startsAt: Date, bookedAt: Date, mode = 'live', status = 'paid') => {
    const id = randomUUID()
    const orderId = randomUUID()
    const reservationId = randomUUID()
    const end = new Date(startsAt.getTime() + 60_000)
    await db.query(
      "INSERT INTO products.orders(id,store_id,request_id,request_hash,email,snapshot,status) VALUES($1,'store',$1,$1,$2,$3,$4)",
      [orderId, buyerEmail, { storeMode: mode, locale: 'nl', billing: { name: 'Test Buyer' } }, status]
    )
    await db.query(
      'INSERT INTO products.order_line(id,order_id,position,product_id,price_id,quantity,snapshot,unit_amount) VALUES($1,$2,0,$3,$4,1,$5,100)',
      [id, orderId, productId, price, {}]
    )
    await db.query(
      `INSERT INTO planning.reservation(id,store_id,user_id,product_id,token_hash,start_at,end_at,blocked_until,
         expires_at,confirmed_at,status,order_id,snapshot) VALUES($1,'store','actor',$2,$1::uuid::text,$3,$4,$4,$4,$5,'confirmed',$6,$7)`,
      [reservationId, productId, startsAt, end, bookedAt, orderId, appointmentSnapshot]
    )
    await db.query(
      `INSERT INTO planning.appointment(id,store_id,reservation_id,order_line_id,order_id,user_id,product_id,start_at,end_at,status,snapshot)
       VALUES($1,'store',$2,$1::uuid::text,$3,'actor',$4,$5,$6,'confirmed',$7)`,
      [id, reservationId, orderId, productId, startsAt, end, appointmentSnapshot]
    )
    await db.query(
      "INSERT INTO planning.audit(id,appointment_id,action,data,created_at) VALUES($1,$2,'booked',$3,$4)",
      [randomUUID(), id, { reservationId }, bookedAt]
    )
    return { id, reservationId }
  }

  assert.equal(await collectAppointmentWorkflowRuns('store'), 0)
  await repository.setWorkflowPaused('store', workflow.id, false)
  // Establish a past activation so fixed offsets can be exercised without waiting.
  await db.query('UPDATE marketing.workflow SET activated_at=$2 WHERE id=$1', [workflow.id, at(-240)])
  await db.query('UPDATE marketing.workflow_version SET published_at=$2 WHERE workflow_id=$1', [workflow.id, at(-245)])
  const first = await fixture(start, at(-180))
  await fixture(at(40), at(-400))
  await fixture(at(50), at(-180), 'sandbox')
  await fixture(at(60), at(-180), 'live', 'pending')
  await fixture(at(1440), at(-180))
  assert.equal(await collectAppointmentWorkflowRuns('other'), 0)
  assert.equal(await collectAppointmentWorkflowRuns('store'), 1)
  assert.equal(await collectAppointmentWorkflowRuns('store'), 0)

  const jobs = (
    await db.query(
      'SELECT d.id,d.step FROM marketing.appointment_delivery d JOIN marketing.appointment_run r ON r.id=d.run_id WHERE r.workflow_id=$1 ORDER BY d.step',
      [workflow.id]
    )
  ).rows
  assert.equal(jobs.length, 5)
  const accepted: string[] = []
  const send: Parameters<typeof processAppointmentWorkflowDelivery>[3] = async (id, message) => {
    assert.equal(message.email, buyerEmail)
    assert.equal(message.locale, 'nl')
    assert.match(message.values.appointment_date, /\d{2}:\d{2}/)
    assert.match(message.values.appointment_url, new RegExp(first.id))
    accepted.push(id)
    return randomUUID()
  }
  const run = (stepIndex: number, transport = send) =>
    processAppointmentWorkflowDelivery('store', jobs[stepIndex].id, 'en', transport)
  assert.deepEqual((await Promise.all([run(0), run(0)])).toSorted(), [false, true])
  assert.equal(await run(1), false)
  assert.equal(
    (await db.query('SELECT error FROM marketing.appointment_delivery WHERE id=$1', [jobs[1].id])).rows[0].error,
    'past_due'
  )
  assert.equal(
    await run(2, async () => {
      throw new Error('test transport unavailable')
    }),
    false
  )
  assert.equal(await run(2), false)
  await db.query('UPDATE marketing.appointment_delivery SET available_at=now() WHERE id=$1', [jobs[2].id])
  assert.equal(await run(2), true)
  assert.equal(await run(3), false)

  const moved = randomUUID()
  await db.query("UPDATE planning.reservation SET status='superseded' WHERE id=$1", [first.reservationId])
  await db.query(
    `INSERT INTO planning.reservation(id,store_id,user_id,product_id,token_hash,start_at,end_at,blocked_until,expires_at,confirmed_at,
      status,replaces_id,snapshot) VALUES($1,'store','actor',$2,$1::uuid::text,$3,$4,$4,$4,$5,'confirmed',$6,$7)`,
    [moved, productId, at(10), at(11), at(-10), first.id, appointmentSnapshot]
  )
  await db.query(
    'UPDATE planning.appointment SET reservation_id=$2,start_at=$3,end_at=$4,revision=revision+1 WHERE id=$1',
    [first.id, moved, at(10), at(11)]
  )
  await repository.setWorkflowPaused('store', workflow.id, true)
  assert.equal(await run(3), false)
  await repository.setWorkflowPaused('store', workflow.id, false)
  assert.equal(await run(3), true)
  assert.equal(await run(0), false)
  assert.equal(await run(2), false)
  await db.query("UPDATE planning.appointment SET status='cancelled' WHERE id=$1", [first.id])
  assert.equal(await run(4), false)
  assert.equal(
    (await db.query('SELECT status FROM marketing.appointment_delivery WHERE id=$1', [jobs[4].id])).rows[0].status,
    'skipped'
  )
  assert.deepEqual(accepted, [jobs[0].id, jobs[2].id, jobs[3].id])
  const edited = await repository.saveWorkflow('store', { ...input, steps: [...input.steps, step(3)] }, workflow.id)
  await db.query('UPDATE marketing.workflow_version SET published_at=$3 WHERE workflow_id=$1 AND revision=$2', [
    workflow.id,
    edited.revision,
    at(-60)
  ])
  const secondStart = at(32).toLocaleDateString('sv-SE', { timeZone: 'Europe/Amsterdam' }) === date ? at(32) : at(28)
  const second = await fixture(secondStart, at(-30), 'live', 'accepted')
  assert.equal(await collectAppointmentWorkflowRuns('store'), 1)
  assert.deepEqual(
    (
      await db.query(
        'SELECT appointment_id,revision FROM marketing.appointment_run WHERE workflow_id=$1 ORDER BY revision',
        [workflow.id]
      )
    ).rows,
    [
      { appointment_id: first.id, revision: workflow.revision },
      { appointment_id: second.id, revision: edited.revision }
    ]
  )
  assert.equal(
    (await repository.listDeliveries('store', { page: 1, search: buyerEmail })).items.some(
      (item) => item.kind === 'appointment'
    ),
    true
  )
  const appointmentDraft = await repository.saveWorkflowDraft('store', {
    kind: 'appointment',
    name: 'Appointment workflow draft',
    appointmentTrigger: { productId: '', date: null },
    steps: []
  })
  assert.equal((await repository.getMarketingRecord('store', 'workflows', appointmentDraft.id)).draft, true)
  const appointmentList = await repository.listSequences('store', { search: 'Appointment workflow draft', page: 1 })
  const { setWorkflowDownloadSection } = await import('../server/utils/workflow-lifecycle')
  await assert.rejects(setWorkflowDownloadSection('store', appointmentDraft.id, true), { statusCode: 404 })
  assert.deepEqual(
    appointmentList.items.map(({ id, kind, status }) => ({ id, kind, status })),
    [{ id: appointmentDraft.id, kind: 'appointment', status: 'draft' }]
  )
  const publishedDraft = await repository.saveWorkflow(
    'store',
    {
      ...input,
      name: 'Appointment workflow draft',
      publish: true
    },
    appointmentDraft.id
  )
  const [publication] = (
    await db.query(
      `SELECT w.paused, w.activated_at >= v.published_at AS activated
       FROM marketing.workflow w JOIN marketing.workflow_version v ON v.workflow_id=w.id AND v.revision=w.revision
       WHERE w.id=$1`,
      [publishedDraft.id]
    )
  ).rows
  assert.deepEqual(publication, { paused: false, activated: true })
  const { archiveWorkflow } = await import('../server/utils/workflow-lifecycle')
  const [pending] = (
    await db.query<{ id: string }>(
      `SELECT d.id FROM marketing.appointment_delivery d JOIN marketing.appointment_run r ON r.id=d.run_id
       WHERE r.workflow_id=$1 AND r.appointment_id=$2 AND d.status='queued' LIMIT 1`,
      [workflow.id, second.id]
    )
  ).rows
  assert.ok(pending)
  await archiveWorkflow('store', workflow.id)
  let dispatched = false
  assert.equal(
    await processAppointmentWorkflowDelivery('store', pending.id, 'en', async () => {
      dispatched = true
      return null
    }),
    false
  )
  assert.equal(dispatched, false)
  assert.deepEqual(
    (await db.query('SELECT status,error FROM marketing.appointment_delivery WHERE id=$1', [pending.id])).rows[0],
    { status: 'skipped', error: 'workflow_archived' }
  )
  const { portalAppointmentStarterId } = await import('../shared/appointment-samples')
  const { saveEmailLayout } = await import('../server/utils/email-layouts')
  const content = { en: { subject: 'Portal appointment', body: 'Hi {{first_name}}' } }
  const layout = await saveEmailLayout('store', 'appointment', null, 0, content)
  const portalWorkflow = await repository.saveWorkflow('store', {
    ...input,
    name: 'Portal template',
    steps: [{ ...step(15), action: { type: 'email', emailId: portalAppointmentStarterId } }]
  })
  await saveEmailLayout('store', 'appointment', null, layout.revision, {
    en: { ...content.en, subject: 'Updated portal appointment' }
  })
  const draftStarter = await previewScheduledEmail('store', {
    ...sample,
    source: { ...draft, emailId: portalAppointmentStarterId }
  })
  assert.equal(draftStarter.en.subject, 'Updated portal appointment')
  const publishedStarter = await previewScheduledEmail('store', {
    ...sample,
    source: { ...published, workflowId: portalWorkflow.id, revision: portalWorkflow.revision }
  })
  assert.equal(publishedStarter.en.subject, content.en.subject)
}

async function checkTopicInvitations(db: Client, emailId: string) {
  const repository = await import('../server/utils/repository')
  const { getContactActivity } = await import('../server/utils/contact-activity')
  const { savePurpose } = await import('../server/utils/purposes')
  const { confirmTopicInvitation, inviteContactToTopic, readTopicInvitation } =
    await import('../server/utils/topic-invitations')
  const { unsubscribeContact, unsubscribePurpose } = await import('../server/utils/consent')
  const { processDelivery } = await import('../server/utils/delivery')
  const sender = {
    api_key: '',
    webhook_secret: '',
    sender_email: 'hello@example.test',
    sender_name: 'Shop',
    address: 'Store address'
  }
  const newsletter = await savePurpose('store', { name: 'Newsletter', label: { en: 'Newsletter', nl: 'Nieuwsbrief' } })
  const waitlist = await savePurpose('store', { name: 'Waitlist', label: { en: 'Waitlist', nl: 'Wachtlijst' } })
  const otherTopic = await savePurpose('other', { name: 'Other topic', label: { en: 'Other topic', nl: '' } })
  const workflow = await repository.saveWorkflow('store', {
    name: 'Newsletter welcome',
    purposeId: newsletter.id,
    steps: [{ waitMinutes: 0, action: { type: 'email', emailId } }]
  })
  const createContact = async (email: string, locale: string) => {
    const id = randomUUID()
    const unsubscribe = randomUUID()
    await db.query(
      "INSERT INTO marketing.contact(id,store_id,email,name,locale,unsubscribe_token) VALUES($1,'store',$2,'Reader',$3,$4)",
      [id, email, locale, unsubscribe]
    )
    return { id, email, unsubscribe }
  }
  const reader = await createContact('invited@example.test', 'nl')
  const invite = (topic: string) => inviteContactToTopic('store', reader.id, topic, 'actor')
  await db.query("UPDATE products.store SET mode='sandbox' WHERE organization_id='store'")
  await assert.rejects(invite(newsletter.id), { statusCode: 409, data: { code: 'INVITE_LIVE_STORE' } })
  await db.query("UPDATE products.store SET mode='live' WHERE organization_id='store'")
  await assert.rejects(invite(otherTopic.id), { statusCode: 404 })
  await assert.rejects(inviteContactToTopic('other', reader.id, otherTopic.id, 'actor'), { statusCode: 404 })
  const results = await Promise.all([invite(newsletter.id), invite(newsletter.id)])
  assert.deepEqual(results.map(({ queued }) => queued).sort(), [false, true])
  assert.equal((await invite(waitlist.id)).queued, true)
  const [before] = (await repository.listContacts('store', { search: reader.email, page: 1 })).items
  assert.deepEqual(before?.purposes, [])
  assert.deepEqual(new Set(before?.pendingInvitations), new Set([newsletter.id, waitlist.id]))
  await assert.rejects(repository.enrollManually('store', workflow.id, reader.id), { statusCode: 409 })

  const queued = async (contact: string, topic: string) =>
    (
      await db.query<{ id: string; token: string; invited_by: string }>(
        `SELECT d.id,i.id AS token,i.invited_by FROM marketing.delivery d
       JOIN marketing.topic_invitation i ON i.id=d.topic_invitation_id WHERE i.contact_id=$1 AND i.purpose_id=$2
       ORDER BY i.created_at DESC`,
        [contact, topic]
      )
    ).rows[0]!
  const first = await queued(reader.id, newsletter.id)
  const second = await queued(reader.id, waitlist.id)
  assert.equal(first.invited_by, 'actor')
  assert.deepEqual(await readTopicInvitation(first.token), {
    topics: [{ id: newsletter.id, label: newsletter.label.nl }]
  })
  let sendCount = 0
  assert.equal(
    await processDelivery(first.id, sender, '', 'en', async (_secret, _job, payload) => {
      sendCount++
      assert.deepEqual(payload.to, [reader.email])
      assert.equal(payload.subject, 'Bevestig je aanmelding voor Nieuwsbrief')
      assert.match(payload.text, new RegExp(`/marketing/confirm-topic\\?token=${first.token}&locale=nl`))
      assert.match(payload.html ?? '', /Ja, houd me op de hoogte/)
      assert.match(payload.html ?? '', /<h1>Nuxt Customer Portal<\/h1>/)
      assert.equal(payload.html?.match(/\/marketing\/confirm-topic/g)?.length, 1)
      assert.doesNotMatch(payload.text, /Wachtlijst/)
      assert.equal(payload.headers?.['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click')
      return { id: 'mock-topic-invite', status: 200 }
    }),
    true
  )
  assert.equal(sendCount, 1)
  assert.deepEqual(await confirmTopicInvitation(first.token), { success: true })
  assert.deepEqual(await confirmTopicInvitation(first.token), { success: false })
  const [confirmed] = (await repository.listContacts('store', { search: reader.email, page: 1 })).items
  assert.deepEqual(confirmed?.purposes, [newsletter.id])
  assert.deepEqual(confirmed?.pendingInvitations, [waitlist.id])
  assert.deepEqual(confirmed?.workflows, [])
  assert.equal((await repository.enrollManually('store', workflow.id, reader.id)).enrolled, true)
  const ownEdit = { segments: { add: [], remove: [] }, removeOptIn: true }
  await assert.rejects(
    repository.editContact('store', reader.id, ownEdit, { id: 'actor', email: reader.email.toUpperCase() }),
    {
      statusCode: 403,
      data: { code: 'SELF_CONTACT' }
    }
  )
  await assert.rejects(repository.enrollManually('store', workflow.id, reader.id, reader.email), { statusCode: 403 })
  await assert.rejects(inviteContactToTopic('store', reader.id, waitlist.id, 'actor', reader.email), {
    statusCode: 403
  })
  await assert.rejects(getContactActivity('other', reader.id), { statusCode: 404 })
  const active = await getContactActivity('store', reader.id)
  assert.ok(active.history.some(({ kind, method }) => kind === 'confirmed' && method === 'invitation'))
  assert.equal(active.workflows[0]?.state, 'active')
  assert.equal(active.workflows[0]?.steps[0]?.status, 'queued')
  await assert.rejects(invite(newsletter.id), { statusCode: 409, data: { code: 'INVITE_ALREADY_CONFIRMED' } })
  await unsubscribePurpose(reader.unsubscribe, newsletter.id)
  await assert.rejects(invite(newsletter.id), { statusCode: 409, data: { code: 'INVITE_UNAVAILABLE' } })
  await unsubscribeContact(reader.unsubscribe, 'email-client')
  assert.ok((await getContactActivity('store', reader.id)).history.some(({ method }) => method === 'email-client'))
  assert.equal(await readTopicInvitation(second.token), null)
  assert.deepEqual(await confirmTopicInvitation(second.token), { success: false })
  assert.equal(
    await processDelivery(second.id, sender, '', 'en', async () => {
      sendCount++
      return { id: 'must-not-send', status: 200 }
    }),
    false
  )
  assert.equal(sendCount, 1)
  await assert.rejects(invite(waitlist.id), { statusCode: 409, data: { code: 'INVITE_UNAVAILABLE' } })

  const expiredReader = await createContact('expired-invite@example.test', 'en')
  await inviteContactToTopic('store', expiredReader.id, newsletter.id, 'actor')
  const expired = await queued(expiredReader.id, newsletter.id)
  await db.query('UPDATE marketing.topic_invitation SET expires_at=now() WHERE id=$1', [expired.token])
  assert.deepEqual(await confirmTopicInvitation(expired.token), { success: false })
  assert.deepEqual(await inviteContactToTopic('store', expiredReader.id, newsletter.id, 'actor'), { queued: true })
  const segment = await repository.saveSegment('store', 'Opt-out audit test')
  const edit = { segments: { add: [segment.id], remove: [] }, removeOptIn: true }
  const actor = { id: 'actor', email: 'staff@example.test' }
  assert.deepEqual(await repository.editContact('store', expiredReader.id, edit, actor), { segmentIds: [segment.id] })
  await repository.editContact('store', expiredReader.id, edit, actor)
  const adminEvents = (await getContactActivity('store', expiredReader.id)).history.filter(
    ({ method }) => method === 'admin'
  )
  assert.equal(adminEvents.length, 1)
  assert.equal(adminEvents[0]?.actor, 'Staff')
  assert.equal(adminEvents[0]?.kind, 'withdrawn')
  assert.equal(await readTopicInvitation((await queued(expiredReader.id, newsletter.id)).token), null)

  const definition = {
    name: 'Waitlist invitation',
    kind: 'topic-invitation' as const,
    copy: {
      en: { subject: 'Join {{topic_label}}', body: 'Hello **{{contact_name}}**.' },
      nl: {
        subject: 'Schrijf je in voor {{topic_label}}',
        body: 'Hallo **{{contact_name}}**.\n\n<a class="button" href="{{confirmation_url}}">Zet me op de lijst</a>\n\nTot snel!'
      }
    }
  }
  const email = await repository.saveMarketingEmail('store', definition)
  const foreignEmail = await repository.saveMarketingEmail('other', definition)
  for (const invalidId of [foreignEmail.id, emailId]) {
    await assert.rejects(savePurpose('store', { ...waitlist, invitationEmailId: invalidId }, waitlist.id), {
      statusCode: 409,
      data: { code: 'INVALID_INVITATION_EMAIL' }
    })
  }
  const assigned = await savePurpose('store', { ...waitlist, invitationEmailId: email.id }, waitlist.id)
  assert.equal(assigned.invitationEmailId, email.id)
  assert.equal(
    (await savePurpose('store', { name: waitlist.name, label: waitlist.label }, waitlist.id)).invitationEmailId,
    email.id
  )
  const [listed] = (
    await repository.listPurposes('store', { page: 1, search: waitlist.name, sortBy: 'name', sortDir: 'asc' })
  ).items
  assert.equal(listed?.invitationEmailId, email.id)

  const dutchReader = await createContact('dutch-invite@example.test', 'nl')
  await inviteContactToTopic('store', dutchReader.id, waitlist.id, 'actor')
  const dutchJob = await queued(dutchReader.id, waitlist.id)
  const newCopy = { en: definition.copy.en, nl: { subject: '', body: '' } }
  await repository.saveMarketingEmail('store', { ...definition, copy: newCopy }, email.id)
  const fallbackReader = await createContact('fallback-invite@example.test', 'nl')
  await inviteContactToTopic('store', fallbackReader.id, waitlist.id, 'actor')
  const fallbackJob = await queued(fallbackReader.id, waitlist.id)
  const reset = await savePurpose('store', { ...waitlist, invitationEmailId: null }, waitlist.id)
  assert.equal(reset.invitationEmailId, null)
  await db.query('INSERT INTO public.portal_email_settings(html_template) VALUES($1)', [
    '<main data-template="custom"><h1>{{brand_name}}</h1>{{body}}</main>'
  ])
  for (const [job, contact, subject, greeting, linkLabel] of [
    [dutchJob, dutchReader, 'Schrijf je in voor Wachtlijst', 'Hallo', 'Zet me op de lijst'],
    [fallbackJob, fallbackReader, 'Join Wachtlijst', 'Hello', 'Confirm your subscription']
  ] as const) {
    const sent = await processDelivery(job.id, sender, '', 'en', async (_secret, _job, payload) => {
      assert.equal(payload.subject, subject)
      assert.deepEqual(payload.to, [contact.email])
      assert.match(payload.html ?? '', new RegExp(`${greeting} <strong>Reader</strong>`))
      assert.match(payload.html ?? '', /<main data-template="custom"><h1>Nuxt Customer Portal<\/h1>/)
      assert.ok(
        payload.html?.includes(`href="https://saas.izzi.nl/marketing/confirm-topic?token=${job.token}&amp;locale=nl"`)
      )
      assert.match(payload.html ?? '', new RegExp(`>${linkLabel}</a>`))
      assert.equal(payload.html?.match(/\/marketing\/confirm-topic/g)?.length, 1)
      if (job === dutchJob) {
        assert.match(payload.html ?? '', /<a class="button"[^>]+>Zet me op de lijst<\/a><\/p>\s*<p>Tot snel!<\/p>/)
        assert.match(payload.text, /Zet me op de lijst: https:\/\//)
      }
      assert.ok(payload.text.includes(`/marketing/confirm-topic?token=${job.token}&locale=nl`))
      assert.ok(payload.text.includes(`/marketing/unsubscribe?token=${contact.unsubscribe}`))
      assert.equal(payload.headers?.['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click')
      return { id: `mock-${job.id}`, status: 200 }
    })
    assert.equal(sent, true)
  }
}

async function checkSignupForms(db: Client) {
  const { savePurpose } = await import('../server/utils/purposes')
  const { saveSignupForm, liveSignupForm, publicSignupCopy } = await import('../server/utils/signup-forms')
  const { submitSignupForm } = await import('../server/utils/signup-submission')
  const { listWorkflows, saveWorkflow, saveMarketingEmail, saveSegment, setWorkflowPaused } =
    await import('../server/utils/repository')
  const { confirmTopicInvitation, readTopicInvitation } = await import('../server/utils/topic-invitations')
  const { processDelivery } = await import('../server/utils/delivery')
  const { unsubscribeContact } = await import('../server/utils/consent')
  const { getContactActivity } = await import('../server/utils/contact-activity')
  const sender = {
    api_key: '',
    webhook_secret: '',
    sender_email: 'hello@example.test',
    sender_name: 'Shop',
    address: 'Store address'
  }
  await db.query("UPDATE products.store SET enabled=true,mode='live' WHERE organization_id='store'")
  const purpose = await savePurpose('store', {
    name: 'Signup guide',
    label: { en: 'Planning guide', nl: 'Planningsgids' }
  })
  const copy = {
    en: { title: 'Get the guide', description: 'Our sample guide.' },
    nl: { title: 'Ontvang de gids', description: 'Onze voorbeeldgids.' }
  }
  const questionId = randomUUID()
  const weeklyId = randomUUID()
  const dailyId = randomUUID()
  const question = {
    id: questionId,
    type: 'multiple' as const,
    required: true,
    label: { en: 'What do you **plan**?', nl: 'Wat **plan** je?' },
    options: [
      { id: weeklyId, label: { en: 'My week', nl: 'Mijn week' } },
      { id: dailyId, label: { en: 'My day', nl: 'Mijn dag' } }
    ]
  }
  const input = { name: 'Guide signup', purposeId: purpose.id, published: false, copy, questions: [question] }
  const draft = await saveSignupForm('store', input)
  await assert.rejects(liveSignupForm(draft.slug), { statusCode: 404 })
  const form = await saveSignupForm('store', { ...input, published: true }, draft.id)
  const publicCopy = publicSignupCopy(await liveSignupForm(form.slug), 'nl')
  assert.equal(publicCopy.title, 'Ontvang de gids')
  assert.equal(publicCopy.topic, 'Planningsgids')
  assert.match(publicCopy.questions[0]?.labelHtml ?? '', /<strong>plan<\/strong>/)
  const email = await saveMarketingEmail('store', {
    name: 'Signup guide download',
    copy: {
      en: { subject: 'Your guide', body: '[Download the guide](https://example.test/guide.txt)' },
      nl: { subject: 'Je gids', body: '[Download je gids](https://example.test/guide.txt)' }
    }
  })
  const segment = await saveSegment('store', 'Weekly guide readers')
  const workflowInput = {
    name: 'Deliver the signup guide',
    purposeId: purpose.id,
    signupTriggers: [{ formId: form.id, condition: { questionId, value: weeklyId } }],
    steps: [
      { waitMinutes: 15, action: { type: 'add-to-segment' as const, segmentId: segment.id } },
      { waitMinutes: 0, action: { type: 'email' as const, emailId: email.id } }
    ]
  }
  const workflow = await saveWorkflow('store', workflowInput)
  const saved = (await listWorkflows('store', { search: workflowInput.name, page: 1 })).items[0]
  assert.ok(saved?.kind === 'checkout')
  assert.deepEqual(saved.signupTriggers, workflowInput.signupTriggers)
  await assert.rejects(saveSignupForm('store', { ...input, questions: [] }, form.id), { statusCode: 409 })
  await assert.rejects(
    saveWorkflow(
      'store',
      {
        ...workflowInput,
        signupTriggers: [{ formId: form.id, condition: { questionId, value: randomUUID() } }]
      },
      workflow.id
    ),
    { statusCode: 409 }
  )
  const otherSegment = await saveSegment('other', 'Private segment')
  await assert.rejects(
    saveWorkflow(
      'store',
      {
        ...workflowInput,
        steps: [{ waitMinutes: 0, action: { type: 'add-to-segment', segmentId: otherSegment.id } }]
      },
      workflow.id
    ),
    { statusCode: 409 }
  )
  const otherPurpose = await savePurpose('other', { name: 'Other signup', label: { en: 'Other guide', nl: '' } })
  const otherForm = await saveSignupForm('other', { ...input, purposeId: otherPurpose.id })
  await assert.rejects(
    saveWorkflow('store', {
      name: 'Wrong signup form',
      purposeId: purpose.id,
      signupFormIds: [otherForm.id],
      steps: [{ waitMinutes: 0, action: { type: 'email', emailId: email.id } }]
    }),
    { statusCode: 409 }
  )
  await setWorkflowPaused('store', workflow.id, true)
  const signup = {
    name: 'Demo reader',
    email: 'signup-reader@example.test',
    locale: publicCopy.locale,
    revision: publicCopy.revision,
    topic: publicCopy.topic,
    answers: { [questionId]: [weeklyId, dailyId] }
  }
  await assert.rejects(submitSignupForm(form.slug, { ...signup, revision: draft.revision }), { statusCode: 409 })
  await assert.rejects(submitSignupForm(form.slug, { ...signup, answers: {} }), { statusCode: 400 })
  await assert.rejects(submitSignupForm(form.slug, { ...signup, answers: { [questionId]: [randomUUID()] } }), {
    statusCode: 400
  })
  await Promise.all([submitSignupForm(form.slug, signup), submitSignupForm(form.slug, signup)])
  const requests = (
    await db.query<{ id: string; token: string; contact_id: string }>(
      'SELECT d.id,d.contact_id,i.id AS token FROM marketing.delivery d JOIN marketing.topic_invitation i ON i.id=d.topic_invitation_id WHERE i.signup_form_id=$1',
      [form.id]
    )
  ).rows
  assert.equal(requests.length, 1)
  const [request] = requests
  assert.equal((await getContactActivity('store', request!.contact_id)).workflows.length, 0)
  assert.equal((await readTopicInvitation(request!.token))?.fromSignup, true)
  assert.equal(
    await processDelivery(request!.id, sender, '', 'en', async (_secret, _id, payload) => {
      assert.match(payload.subject, /Planningsgids/)
      assert.ok(payload.html?.includes('Bevestig mijn e-mailadres'))
      assert.doesNotMatch(payload.text, /guide\.txt/)
      return { id: 'mock-signup-confirmation', status: 200 }
    }),
    true
  )
  assert.deepEqual(await confirmTopicInvitation(request!.token), { success: true })
  assert.deepEqual(await confirmTopicInvitation(request!.token), { success: false })
  const activity = await getContactActivity('store', request!.contact_id)
  assert.equal(activity.workflows[0]?.state, 'paused')
  assert.ok(activity.history.some(({ kind, method }) => kind === 'confirmed' && method === 'signup-form'))
  assert.deepEqual(activity.history.find(({ kind }) => kind === 'requested')?.answers?.[0]?.value, [
    'Mijn week',
    'Mijn dag'
  ])
  assert.equal(activity.workflows[0]?.steps[0]?.type, 'add-to-segment')
  const [membership] = (
    await db.query<{ id: string }>('SELECT id FROM marketing.delivery WHERE contact_id=$1 AND segment_id=$2', [
      request!.contact_id,
      segment.id
    ])
  ).rows
  const noSend = async () => assert.fail('A segment action cannot send email')
  assert.equal(await processDelivery(membership!.id, undefined, '', 'en', noSend), false)
  await db.query('UPDATE marketing.delivery SET due_at=now() WHERE id=$1', [membership!.id])
  assert.equal(await processDelivery(membership!.id, undefined, '', 'en', noSend), false)
  await setWorkflowPaused('store', workflow.id, false)
  assert.deepEqual(
    (
      await Promise.all([
        processDelivery(membership!.id, undefined, '', 'en', noSend),
        processDelivery(membership!.id, undefined, '', 'en', noSend)
      ])
    ).sort(),
    [false, true]
  )
  assert.equal(
    (
      await db.query('SELECT 1 FROM marketing.membership WHERE segment_id=$1 AND contact_id=$2', [
        segment.id,
        request!.contact_id
      ])
    ).rowCount,
    1
  )
  const [download] = (
    await db.query<{ id: string }>(
      "SELECT id FROM marketing.delivery WHERE contact_id=$1 AND kind='workflow' AND step=1",
      [request!.contact_id]
    )
  ).rows
  assert.equal(
    await processDelivery(download!.id, sender, '', 'en', async (_secret, _id, payload) => {
      assert.equal(payload.subject, 'Je gids')
      assert.ok(payload.html?.includes('href="https://example.test/guide.txt"'))
      return { id: 'mock-signup-download', status: 200 }
    }),
    true
  )
  const [contact] = (
    await db.query<{ unsubscribe_token: string }>('SELECT unsubscribe_token FROM marketing.contact WHERE id=$1', [
      request!.contact_id
    ])
  ).rows
  await unsubscribeContact(contact!.unsubscribe_token)
  await submitSignupForm(form.slug, signup)
  const [resubmission] = (
    await db.query<{ id: string }>(
      'SELECT id FROM marketing.topic_invitation WHERE signup_form_id=$1 AND confirmed_at IS NULL AND revoked_at IS NULL',
      [form.id]
    )
  ).rows
  assert.deepEqual(await confirmTopicInvitation(resubmission!.id), { success: true })
  assert.equal((await getContactActivity('store', request!.contact_id)).workflows.length, 1)

  const nonmatchingEmail = 'daily-reader@example.test'
  await submitSignupForm(form.slug, { ...signup, email: nonmatchingEmail, answers: { [questionId]: [dailyId] } })
  const [nonmatching] = (
    await db.query<{ id: string; contact_id: string }>(
      'SELECT i.id,i.contact_id FROM marketing.topic_invitation i JOIN marketing.contact c ON c.id=i.contact_id WHERE c.email=$1',
      [nonmatchingEmail]
    )
  ).rows
  assert.deepEqual(await confirmTopicInvitation(nonmatching!.id), { success: true })
  assert.equal((await getContactActivity('store', nonmatching!.contact_id)).workflows.length, 0)
  await checkSignupQuestionConsent(db, form, email.id)
  await checkWorkflowDraft(db, request!.contact_id, purpose.id, email.id)
  await checkWorkflowLifecycle(db, request!.contact_id, purpose.id, email.id)
  await checkStandaloneWaits(db, request!.contact_id, purpose.id, email.id)
}

async function checkSignupQuestionConsent(db: Client, form: import('../shared/types').SignupForm, emailId: string) {
  const { signupFormSchema } = await import('../shared/validation')
  const { savePurpose } = await import('../server/utils/purposes')
  const { saveSignupForm, liveSignupForm, publicSignupCopy } = await import('../server/utils/signup-forms')
  const { submitSignupForm } = await import('../server/utils/signup-submission')
  const { confirmTopicInvitation, readTopicInvitation } = await import('../server/utils/topic-invitations')
  const { saveWorkflow } = await import('../server/utils/repository')
  const { readPreferences, unsubscribePurpose } = await import('../server/utils/consent')
  const { processDelivery } = await import('../server/utils/delivery')
  const newsletter = await savePurpose('store', {
    name: 'Signup newsletter',
    label: { en: 'Newsletter', nl: 'Nieuwsbrief' }
  })
  const question = {
    id: randomUUID(),
    type: 'marketing' as const,
    required: false as const,
    segmentId: null,
    purposeId: newsletter.id,
    label: { en: 'Would you also like our newsletter?', nl: 'Wil je ook onze nieuwsbrief ontvangen?' }
  }
  const ordinaryQuestion = {
    ...question,
    id: randomUUID(),
    purposeId: null,
    label: { en: 'Do you plan weekly?', nl: 'Plan je wekelijks?' }
  }
  const input = {
    ...form,
    name: 'Guide and optional newsletter',
    questions: [ordinaryQuestion, question]
  }
  assert.equal(signupFormSchema.safeParse(input).success, true)
  assert.equal(
    signupFormSchema.safeParse({ ...input, questions: [{ ...question, purposeId: form.purposeId }] }).success,
    false
  )
  const foreign = await savePurpose('other', { name: 'Foreign signup newsletter', label: newsletter.label })
  await assert.rejects(saveSignupForm('store', { ...input, questions: [{ ...question, purposeId: foreign.id }] }), {
    statusCode: 409
  })

  const saved = await saveSignupForm('store', signupFormSchema.parse(input))
  const publicCopy = publicSignupCopy(await liveSignupForm(saved.slug), 'nl')
  const optional = publicCopy.questions.find(({ id }) => id === question.id)
  assert.equal(optional?.type, 'marketing')
  assert.equal(optional.purposeLabel, 'Nieuwsbrief')
  assert.equal(optional.required, false)
  assert.equal(publicCopy.questions.find(({ id }) => id === ordinaryQuestion.id)?.type, 'marketing')
  const steps = [{ waitMinutes: 0, action: { type: 'email' as const, emailId } }]
  const guideFlow = await saveWorkflow('store', {
    name: 'Guide with independent consent',
    purposeId: saved.purposeId,
    signupTriggers: [{ formId: saved.id, condition: { questionId: ordinaryQuestion.id, value: true } }],
    steps
  })
  const newsletterFlow = await saveWorkflow('store', {
    name: 'Newsletter with independent consent',
    purposeId: newsletter.id,
    signupFormIds: [saved.id],
    steps
  })
  await assert.rejects(saveSignupForm('store', { ...input, questions: [ordinaryQuestion] }, saved.id), {
    statusCode: 409
  })

  const subscriber = {
    name: 'Guide reader',
    email: 'guide-and-newsletter@example.test',
    locale: publicCopy.locale,
    revision: publicCopy.revision,
    topic: publicCopy.topic
  }
  async function invitations(email: string) {
    return (
      await db.query<{
        id: string
        delivery_id: string
        purpose_id: string
        signup_workflow_ids: string[]
        signup_wording: string
        contact_id: string
        unsubscribe_token: string
      }>(
        `SELECT i.id,d.id AS delivery_id,i.purpose_id,i.signup_workflow_ids,i.signup_wording,i.contact_id,c.unsubscribe_token
         FROM marketing.topic_invitation i JOIN marketing.contact c ON c.id=i.contact_id
         JOIN marketing.delivery d ON d.topic_invitation_id=i.id WHERE i.signup_form_id=$1 AND c.email=$2`,
        [saved.id, email]
      )
    ).rows
  }
  const noAnswer = { ...subscriber, email: 'guide-no-answer@example.test', answers: { [ordinaryQuestion.id]: true } }
  await submitSignupForm(saved.slug, noAnswer)
  assert.deepEqual(
    (await invitations(noAnswer.email)).map(({ purpose_id }) => purpose_id),
    [saved.purposeId]
  )
  await submitSignupForm(saved.slug, { ...subscriber, answers: { [ordinaryQuestion.id]: true, [question.id]: false } })
  assert.deepEqual(
    (await invitations(subscriber.email)).map(({ purpose_id }) => purpose_id),
    [saved.purposeId]
  )

  const yes = {
    ...subscriber,
    answers: { [ordinaryQuestion.id]: true, [question.id]: true },
    consentLabels: { [question.id]: 'Nieuwsbrief' }
  }
  await assert.rejects(submitSignupForm(saved.slug, { ...yes, consentLabels: { [question.id]: 'Oude tekst' } }), {
    statusCode: 409
  })
  await Promise.all([submitSignupForm(saved.slug, yes), submitSignupForm(saved.slug, yes)])
  const pending = await invitations(subscriber.email)
  assert.equal(pending.length, 2)
  const guide = pending.find(({ purpose_id }) => purpose_id === saved.purposeId)
  const optionalNewsletter = pending.find(({ purpose_id }) => purpose_id === newsletter.id)
  assert.ok(guide && optionalNewsletter)
  assert.deepEqual(guide.signup_workflow_ids, [guideFlow.id])
  assert.deepEqual(optionalNewsletter.signup_workflow_ids, [newsletterFlow.id])
  assert.equal(optionalNewsletter.signup_wording, question.label.nl)
  assert.deepEqual((await readTopicInvitation(optionalNewsletter.id))?.topics, [
    { id: newsletter.id, label: 'Nieuwsbrief' }
  ])

  const sender = {
    api_key: '',
    webhook_secret: '',
    sender_email: 'hello@example.test',
    sender_name: 'Shop',
    address: 'Store address'
  }
  for (const [invite, topic] of [
    [guide, 'Planningsgids'],
    [optionalNewsletter, 'Nieuwsbrief']
  ] as const) {
    assert.equal(
      await processDelivery(invite.delivery_id, sender, '', 'en', async (_secret, _id, payload) => {
        assert.match(payload.subject, new RegExp(topic))
        assert.match(payload.text, new RegExp(invite.id))
        return { id: `mock-signup-topic-${invite.id}`, status: 200 }
      }),
      true
    )
  }
  const permissionIds = async () =>
    (await readPreferences(guide.unsubscribe_token, false))?.topics.map(({ id }) => id) ?? []
  assert.deepEqual(await permissionIds(), [])
  assert.deepEqual(await confirmTopicInvitation(guide.id), { success: true })
  assert.deepEqual(await permissionIds(), [saved.purposeId])
  const workflowIds = async () =>
    (
      await db.query<{ workflow_id: string }>(
        'SELECT workflow_id FROM marketing.enrollment WHERE store_id=$1 AND contact_id=$2',
        ['store', guide.contact_id]
      )
    ).rows.map(({ workflow_id }) => workflow_id)
  assert.deepEqual(await workflowIds(), [guideFlow.id])
  assert.deepEqual(await confirmTopicInvitation(optionalNewsletter.id), { success: true })
  assert.deepEqual(new Set(await permissionIds()), new Set([saved.purposeId, newsletter.id]))
  assert.deepEqual(new Set(await workflowIds()), new Set([guideFlow.id, newsletterFlow.id]))
  assert.deepEqual(await confirmTopicInvitation(optionalNewsletter.id), { success: false })
  assert.deepEqual(await unsubscribePurpose(guide.unsubscribe_token, newsletter.id), { success: true })
  assert.deepEqual(await permissionIds(), [saved.purposeId])
  const [delivery] = (
    await db.query<{ id: string }>(
      'SELECT d.id FROM marketing.delivery d JOIN marketing.enrollment e ON e.id=d.enrollment_id WHERE e.contact_id=$1 AND e.workflow_id=$2',
      [guide.contact_id, newsletterFlow.id]
    )
  ).rows
  assert.ok(delivery)
  let dispatched = false
  assert.equal(
    await processDelivery(delivery.id, sender, '', 'en', async () => {
      dispatched = true
      return { id: 'should-not-send', status: 200 }
    }),
    false
  )
  assert.equal(dispatched, false)
}

async function checkWorkflowDraft(db: Client, contactId: string, purposeId: string, emailId: string) {
  const repository = await import('../server/utils/repository')
  const { workflowDraftSchema, workflowSaveSchema } = await import('../shared/validation')
  const incomplete = workflowDraftSchema.parse({
    name: 'Unfinished checkout follow-up',
    kind: 'checkout',
    steps: [{ waitMinutes: 0, action: { type: 'email' } }],
    triggers: [{ type: 'checkout-opt-in' }]
  })
  const { id } = await repository.saveWorkflowDraft('store', incomplete)
  const draft = await repository.getMarketingRecord('store', 'workflows', id)
  assert.equal(draft.draft, true)
  assert.equal(draft.kind, 'checkout')
  assert.equal(draft.purposeId, null)
  assert.equal(draft.revision, 0)
  assert.deepEqual(draft.steps, incomplete.steps)
  assert.ok(
    (await repository.listWorkflows('store', { search: draft.name, page: 1 })).items.some((item) => item.id === id)
  )
  assert.ok(!(await repository.marketingOptions('store')).workflows.some((option) => option.id === id))
  await assert.rejects(repository.enrollManually('store', id, contactId), { statusCode: 404 })
  await assert.rejects(repository.setWorkflowPaused('store', id, false), { statusCode: 404 })
  await assert.rejects(repository.saveWorkflowDraft('other', incomplete, id), { statusCode: 404 })
  assert.equal(
    (await db.query('SELECT revision FROM marketing.workflow_version WHERE workflow_id=$1', [id])).rowCount,
    0
  )

  const revised = { ...incomplete, name: 'Edited checkout draft', purposeId }
  await repository.saveWorkflowDraft('store', revised, id)
  assert.equal((await repository.getMarketingRecord('store', 'workflows', id)).name, revised.name)
  const complete = workflowSaveSchema.parse({
    name: revised.name,
    purposeId,
    steps: [{ waitMinutes: 0, action: { type: 'email', emailId } }]
  })
  await assert.rejects(repository.saveWorkflow('store', complete, id), { statusCode: 404 })
  const published = await repository.saveWorkflow('store', { ...complete, publish: true }, id)
  assert.deepEqual(published, { id, revision: 1 })
  const saved = await repository.getMarketingRecord('store', 'workflows', id)
  assert.equal(saved.draft, false)
  assert.equal(saved.paused, false)
  assert.equal(saved.enrolled, 0)
  await assert.rejects(repository.saveWorkflowDraft('store', revised, id), { statusCode: 404 })
}

async function checkWorkflowLifecycle(db: Client, contactId: string, purposeId: string, emailId: string) {
  const repository = await import('../server/utils/repository')
  const { archiveWorkflow, deleteWorkflow, workflowDeletion } = await import('../server/utils/workflow-lifecycle')
  const { getContactActivity } = await import('../server/utils/contact-activity')
  const { processDelivery } = await import('../server/utils/delivery')
  const empty = {
    name: 'Empty workflow draft',
    steps: [{ waitMinutes: 0, action: { type: 'email' as const, emailId: '' } }]
  }
  const draft = await repository.saveWorkflowDraft('store', empty)
  assert.deepEqual(await workflowDeletion('store', draft.id), { name: empty.name, canDelete: true })
  await assert.rejects(deleteWorkflow('other', draft.id, empty.name), { statusCode: 404 })
  await assert.rejects(deleteWorkflow('store', draft.id, 'Stale name'), { statusCode: 400 })
  assert.deepEqual(await deleteWorkflow('store', draft.id, empty.name), { success: true })
  await assert.rejects(workflowDeletion('store', draft.id), { statusCode: 404 })

  const input = {
    name: 'Workflow to archive',
    purposeId,
    steps: [{ waitMinutes: 0, action: { type: 'email' as const, emailId } }]
  }
  const configuredDraft = await repository.saveWorkflowDraft('store', { ...input, name: 'Configured draft' })
  assert.equal((await workflowDeletion('store', configuredDraft.id)).canDelete, false)
  const emptyPublished = await repository.saveWorkflow('store', { ...input, name: 'Empty legacy workflow' })
  await db.query("UPDATE marketing.workflow_version SET steps='[]' WHERE workflow_id=$1", [emptyPublished.id])
  assert.equal((await workflowDeletion('store', emptyPublished.id)).canDelete, true)
  await deleteWorkflow('store', emptyPublished.id, 'Empty legacy workflow')

  const { id } = await repository.saveWorkflow('store', input)
  const { setWorkflowDownloadSection } = await import('../server/utils/workflow-lifecycle')
  const section = async () =>
    (await repository.listSequences('store', { search: input.name, page: 1 })).items.find((row) => row.id === id)
  const initial = await section()
  assert.equal(initial?.section, 'checkout')
  await assert.rejects(setWorkflowDownloadSection('other', id, true), { statusCode: 404 })
  await setWorkflowDownloadSection('store', id, true)
  assert.deepEqual(await section(), { ...initial, section: 'guide' })
  const moved = await repository.getMarketingRecord('store', 'workflows', id)
  assert.equal(moved.inDownloadSection, true)
  assert.equal(moved.steps.length, input.steps.length)
  await setWorkflowDownloadSection('store', id, false)
  assert.deepEqual(await section(), initial)
  await setWorkflowDownloadSection('store', id, true)
  assert.equal((await workflowDeletion('store', id)).canDelete, false)
  await assert.rejects(deleteWorkflow('store', id, input.name), { statusCode: 409 })
  await assert.rejects(archiveWorkflow('other', id), { statusCode: 404 })
  assert.deepEqual(await repository.enrollManually('store', id, contactId), { enrolled: true })
  await archiveWorkflow('store', id)
  const record = await repository.getMarketingRecord('store', 'workflows', id)
  assert.equal(record.archived, true)
  assert.equal(record.enrolled, 1)
  assert.equal((await repository.listWorkflows('store', { search: input.name, page: 1 })).total, 0)
  assert.equal((await repository.listWorkflows('store', { search: input.name, page: 1, status: 'archived' })).total, 1)
  const archived = await repository.listSequences('store', { search: input.name, page: 1, status: 'archived' })
  assert.equal(archived.items.find((row) => row.id === id)?.section, 'guide')
  assert.deepEqual(
    archived.items.map(({ id, kind, status }) => [id, kind, status]),
    [[id, 'checkout', 'archived']]
  )
  assert.ok(!(await repository.marketingOptions('store')).workflows.some((workflow) => workflow.id === id))
  await assert.rejects(repository.setWorkflowPaused('store', id, false), { statusCode: 404 })
  await assert.rejects(repository.enrollManually('store', id, contactId), { statusCode: 404 })
  await assert.rejects(repository.saveWorkflow('store', input, id), { statusCode: 404 })
  const run = (await getContactActivity('store', contactId)).workflows.find(({ name }) => name === input.name)
  assert.equal(run?.state, 'stopped')
  assert.equal(run?.steps[0]?.status, 'skipped')
  const [{ deliveryId }] = (
    await db.query(
      'SELECT d.id AS "deliveryId" FROM marketing.delivery d JOIN marketing.enrollment e ON e.id=d.enrollment_id WHERE e.workflow_id=$1',
      [id]
    )
  ).rows
  let dispatched = false
  assert.equal(
    await processDelivery(
      deliveryId,
      { api_key: '', webhook_secret: '', sender_email: 'hello@example.test', sender_name: 'Shop', address: 'Store' },
      '',
      'en',
      async () => {
        dispatched = true
        return { status: 200, id: 'should-not-send' }
      }
    ),
    false
  )
  assert.equal(dispatched, false)
  assert.equal(
    (await db.query('SELECT status FROM marketing.delivery WHERE id=$1', [deliveryId])).rows[0].status,
    'skipped'
  )
}

async function checkStandaloneWaits(db: Client, contactId: string, purposeId: string, emailId: string) {
  const { enrollManually, getMarketingRecord, listDeliveries, saveWorkflow, setWorkflowPaused } =
    await import('../server/utils/repository')
  const { processDelivery } = await import('../server/utils/delivery')
  const { getContactActivity } = await import('../server/utils/contact-activity')
  const { checkoutWorkflowSchema } = await import('../shared/validation')
  const email = { waitMinutes: 0, action: { type: 'email' as const, emailId } }
  const input = checkoutWorkflowSchema.parse({
    name: 'Standalone waits',
    purposeId,
    steps: [{ waitMinutes: 15, action: { type: 'wait' } }, email, { waitMinutes: 5, action: { type: 'wait' } }]
  })
  const pausedWorkflow = await saveWorkflow('store', { ...input, name: 'Saved paused', publish: false })
  assert.equal((await getMarketingRecord('store', 'workflows', pausedWorkflow.id)).paused, true)
  const createdWorkflow = await saveWorkflow('store', { ...input, publish: true })
  const saved = await getMarketingRecord('store', 'workflows', createdWorkflow.id)
  assert.equal(saved.paused, false)
  assert.deepEqual(saved.steps, input.steps)
  const workflow = await saveWorkflow('store', { ...input, publish: false }, createdWorkflow.id)
  assert.equal((await getMarketingRecord('store', 'workflows', workflow.id)).paused, false)
  await saveWorkflow('store', { ...input, name: 'Still paused', publish: true }, pausedWorkflow.id)
  assert.equal((await getMarketingRecord('store', 'workflows', pausedWorkflow.id)).paused, true)
  assert.equal((await getMarketingRecord('store', 'contacts', contactId)).email, 'signup-reader@example.test')
  await assert.rejects(getMarketingRecord('other', 'workflows', workflow.id), { statusCode: 404 })
  await assert.rejects(getMarketingRecord('other', 'contacts', contactId), { statusCode: 404 })
  assert.deepEqual(await enrollManually('store', workflow.id, contactId), { enrolled: true })

  async function jobAt(step: number) {
    const [job] = (
      await db.query<{ id: string; seconds: number }>(
        `SELECT d.id, round(EXTRACT(EPOCH FROM (d.due_at-d.created_at)))::integer AS seconds
       FROM marketing.delivery d JOIN marketing.enrollment e ON e.id=d.enrollment_id
       WHERE e.workflow_id=$1 AND e.contact_id=$2 AND d.step=$3`,
        [workflow.id, contactId, step]
      )
    ).rows
    assert.ok(job)
    return job
  }
  const noSend = async () => assert.fail('A wait does not send an email')
  const firstWait = await jobAt(0)
  assert.equal(firstWait.seconds, 900)
  assert.ok(
    (await listDeliveries('store', { search: 'signup-reader@example.test', page: 1 })).items.some(
      (job) => job.id === firstWait.id && job.kind === 'wait'
    )
  )
  assert.equal(await processDelivery(firstWait.id, undefined, '', 'en', noSend), false)
  await db.query('UPDATE marketing.delivery SET due_at=now() WHERE id=$1', [firstWait.id])
  await setWorkflowPaused('store', workflow.id, true)
  assert.equal(await processDelivery(firstWait.id, undefined, '', 'en', noSend), false)

  await saveWorkflow('store', { ...input, steps: [email] }, workflow.id)
  await setWorkflowPaused('store', workflow.id, false)
  assert.equal(await processDelivery(firstWait.id, undefined, '', 'en', noSend), true)
  const emailJob = await jobAt(1)
  assert.equal(emailJob.seconds, 0)
  assert.equal(
    await processDelivery(
      emailJob.id,
      {
        api_key: '',
        webhook_secret: '',
        sender_email: 'hello@example.test',
        sender_name: 'Shop',
        address: 'Store address'
      },
      '',
      'en',
      async () => ({ id: 'mock-email-after-standalone-wait', status: 200 })
    ),
    true
  )

  const finalWait = await jobAt(2)
  assert.equal(finalWait.seconds, 300)
  const progress = async () =>
    (await getContactActivity('store', contactId)).workflows.find((run) => run.name === input.name)
  const active = await progress()
  assert.equal(active?.revision, workflow.revision)
  assert.equal(active?.state, 'active')
  assert.deepEqual(
    active?.steps.map(({ type, status }) => [type, status]),
    [
      ['wait', 'delivered'],
      ['email', 'accepted'],
      ['wait', 'queued']
    ]
  )
  await db.query('UPDATE marketing.delivery SET due_at=now() WHERE id=$1', [finalWait.id])
  assert.equal(await processDelivery(finalWait.id, undefined, '', 'en', noSend), true)
  assert.equal((await progress())?.state, 'completed')
}

async function checkMarketingWorkspace(db: Client) {
  const { saveGuide, listGuides } = await import('../server/utils/guides')
  const { availableFiles, fileLinks, sharedAsset } = await import('../server/utils/files')
  const { saveMailingDraft, mailingDrafts } = await import('../server/utils/mailing-drafts')
  const { previewBroadcast, queueBroadcast } = await import('../server/utils/repository')
  const { savePurpose } = await import('../server/utils/purposes')
  const { liveSignupForm, publicSignupCopy } = await import('../server/utils/signup-forms')
  const { submitSignupForm } = await import('../server/utils/signup-submission')
  const { processDelivery } = await import('../server/utils/delivery')
  const { confirmTopicInvitation } = await import('../server/utils/topic-invitations')
  const ids = [randomUUID(), randomUUID()],
    foreign = randomUUID()
  for (const [id, store, name] of [
    [ids[0], 'store', 'Workbook.pdf'],
    [ids[1], 'store', 'Audio.mp3'],
    [foreign, 'other', 'Private.pdf']
  ]) {
    await db.query(
      "INSERT INTO products.asset(id,store_id,name,size,content_type,visibility,object_key,status,ready) VALUES($1,$2,$3,123,'application/octet-stream','private',$1,'ready',true)",
      [id, store, name]
    )
  }
  assert.ok((await availableFiles('store')).every((f) => f.id !== foreign))
  await assert.rejects(fileLinks('other', ids), { statusCode: 404 })
  const links = await fileLinks('store', ids)
  assert.equal(links.length, 2)
  const { saveArtwork, marketingArtwork, saveMarketingStyle } = await import('../server/utils/template-style')
  const { proofLetter } = await import('../server/utils/letter-proof')
  const { inlineLetterImages } = await import('../server/utils/marketing-letter')
  const image = 'data:image/jpeg;base64,/9j/2Q=='
  const art = await saveArtwork('store', 'Sample cover', image)
  await assert.rejects(marketingArtwork('other', art.id), { statusCode: 404 })
  await saveMarketingStyle('store', {
    coverId: art.id,
    bannerId: art.id,
    accent: '#345678',
    signature: 'The library team'
  })
  const example = {
    locale: 'en' as const,
    kind: 'marketing' as const,
    subject: 'Your two files',
    body: 'Hi {{first_name}},',
    design: {
      template: 'download' as const,
      title: 'Reading & listening',
      files: links.map((f, i) => ({ id: f.id!, name: f.name, label: ['Read the workbook', 'Listen to the audio'][i] }))
    }
  }
  const proof = await proofLetter('store', example)
  assert.match(proof.html, /Reading &amp; listening/)
  assert.match(proof.html, /The library team/)
  assert.match(proof.html, /#345678/)
  assert.match(proof.body, /Read the workbook.*https:/)
  assert.match(proof.body, /Listen to the audio.*https:/)
  for (const file of links) {
    assert.ok(proof.html.includes(file.url))
  }
  const inline = inlineLetterImages(proof.html)
  assert.ok(inline.attachments.some((a) => a.contentId && inline.html.includes('cid:' + a.contentId)))
  assert.ok(!inline.html.includes(image))
  const newsletter = await proofLetter('store', { ...example, design: { template: 'newsletter' } })
  assert.ok(newsletter.html.includes('background="' + image + '"'))
  await assert.rejects(proofLetter('other', example), { statusCode: 404 })
  const { emailLayouts, emailLayout, emailTemplateContent, saveEmailLayout } =
    await import('../server/utils/email-layouts')
  const { defaultLayout, layoutHtmlSchema } = await import('../shared/template-html')
  const custom =
    '<main data-layout="library">{{body}}{{#each actions}}<a href="{{action_url}}">{{action_label}}</a>{{/each}}{{footer}}</main>'
  const before = await proofLetter('store', { ...example, templateHtml: custom })
  assert.match(before.html, /data-layout="library"/)
  assert.ok(!proof.html.includes('data-layout="library"'))
  assert.equal((await emailLayouts('store')).download, undefined)
  const plainLayout = await proofLetter('store', {
    ...example,
    templateHtml: '<header>{{brand_logo}}{{brand_name}}</header><main>{{body}}</main>'
  })
  for (const file of links) {
    assert.ok(plainLayout.html.includes(file.url))
  }
  assert.match(plainLayout.html, /Manage preferences/)
  const savedCopy = {
    en: { subject: example.subject, body: '**Hello** {{first_name}}', design: { ...example.design, imageId: art.id } }
  }
  await assert.rejects(saveEmailLayout('other', 'download', custom, 0, savedCopy), { statusCode: 404 })
  await assert.rejects(
    saveEmailLayout('other', 'download', custom, 0, {
      en: { ...savedCopy.en, design: { template: 'download', imageId: art.id } }
    }),
    { statusCode: 404 }
  )
  const firstSave = await saveEmailLayout('store', 'download', custom, 0, savedCopy)
  assert.deepEqual(await emailTemplateContent('store', 'download'), JSON.parse(JSON.stringify(savedCopy)))
  assert.deepEqual(await emailTemplateContent('other', 'download'), {})
  assert.deepEqual(await emailTemplateContent('store', 'newsletter'), {})
  const savedProof = await proofLetter('store', { ...example, ...firstSave.content.en! })
  assert.match(savedProof.html, /<strong>Hello<\/strong>/)
  for (const file of links) {
    assert.ok(savedProof.html.includes(file.url))
  }
  assert.equal(firstSave.revision, 1)
  assert.equal((await proofLetter('store', example)).html, before.html)
  assert.equal(await emailLayout('other', 'download'), defaultLayout('download'))
  assert.equal(await emailLayout('store', 'newsletter'), defaultLayout('newsletter'))
  await assert.rejects(saveEmailLayout('store', 'download', null, 0), { statusCode: 409 })
  const different = custom.replace('library', 'appointment-custom')
  const appointment = {
    kind: 'appointment' as const,
    locale: 'en' as const,
    subject: 'Appointment',
    body: 'Hi {{first_name}}'
  }
  assert.match((await proofLetter('store', { ...appointment, templateHtml: different })).html, /appointment-custom/)
  assert.match(
    (await proofLetter('store', { ...appointment, kind: 'marketing', templateHtml: different })).html,
    /appointment-custom/
  )
  for (const kind of ['download', 'newsletter', 'appointment'] as const) {
    assert.ok(layoutHtmlSchema.safeParse(defaultLayout(kind)).success)
  }
  for (const invalid of [
    '{{actions}}{{footer}}',
    '{{body}}{{actions}}{{footer}}{{unknown}}',
    '{{body}}{{footer}}{{#each actions}}{{action_label}}{{/each}}'
  ]) {
    assert.equal(layoutHtmlSchema.safeParse(invalid).success, false)
  }
  const topic = await savePurpose('store', { name: 'Book notes', label: { en: 'Book notes', nl: 'Boekentips' } })
  const localized = {
    en: { subject: 'Your files', body: '{{#if first_name}}Hi {{first_name}}{{else}}Hi there{{/if}}' },
    nl: { subject: 'Je bestanden', body: 'Bedankt!' }
  }
  const guide = await saveGuide('store', {
    name: 'Resource pack',
    copy: {
      en: { title: 'Study pack', description: 'PDF and audio' },
      nl: { title: 'Studiepakket', description: 'PDF en audio' }
    },
    published: true,
    askPhone: true,
    message: localized,
    fileIds: ids,
    newsletterId: topic.id
  })
  const form = (await listGuides('store')).find((f) => f.id === guide.id)!
  const { listSequences } = await import('../server/utils/repository')
  const query = { search: 'Resource pack', page: 1 }
  assert.deepEqual(
    (await listSequences('store', query)).items.map(({ id, kind }) => [id, kind]),
    [[guide.id, 'guide']]
  )
  assert.equal((await listSequences('other', query)).total, 0)
  assert.equal((await listSequences('store', { ...query, status: 'archived' })).total, 0)
  assert.ok(!(await listGuides('other')).some((f) => f.id === guide.id))
  await db.query("UPDATE products.store SET enabled=true,mode='live' WHERE id=true")
  assert.equal(await sharedAsset(links[0]!.url.split('/').at(-1)!), ids[0])
  await assert.rejects(sharedAsset(ids[0]!), { statusCode: 404 })
  const pub = publicSignupCopy(await liveSignupForm(form.slug), 'en')
  assert.equal(pub.guide?.newsletter, 'Book notes')
  assert.ok(!JSON.stringify(pub).includes(links[0]!.url))
  for (const newsletter of [false, true]) {
    const email = 'workspace' + Number(newsletter) + '@example.test'
    const request = {
      requestId: randomUUID(),
      firstName: 'Sam',
      lastName: 'van Dijk',
      email,
      phone: '0612345678',
      locale: pub.locale,
      revision: pub.revision,
      topic: pub.topic,
      newsletter,
      consentLabels: { [topic.id]: pub.topic }
    }
    await Promise.all([submitSignupForm(form.slug, request), submitSignupForm(form.slug, request)])
    const jobs = (
      await db.query(
        'SELECT d.*,c.first_name,c.last_name,c.phone FROM marketing.delivery d JOIN marketing.contact c ON c.id=d.contact_id WHERE c.email=$1',
        [email]
      )
    ).rows
    assert.equal(jobs.length, 1)
    const job = jobs[0]
    assert.equal(job.kind, 'guide')
    assert.equal(job.first_name, 'Sam')
    assert.equal(job.last_name, 'van Dijk')
    assert.equal(job.phone, '0612345678')
    assert.equal(!!job.topic_invitation_id, newsletter)
    let delivered = false
    await processDelivery(
      job.id,
      {
        api_key: '',
        webhook_secret: '',
        sender_email: 'library@example.test',
        sender_name: 'City Library',
        address: 'Library Lane'
      },
      '',
      'en',
      async (_key, _id, payload) => {
        delivered = true
        assert.match(payload.html ?? '', /data-layout="library"/)
        assert.match(payload.text, /Hi Sam/)
        for (const file of links) {
          assert.ok(payload.html?.includes(file.url))
          assert.ok(payload.text.includes(file.name))
        }
        assert.equal(payload.text.includes('/confirm-topic'), newsletter)
        return { id: 'workspace-' + job.id, status: 200 }
      }
    )
    assert.ok(delivered)
    if (newsletter) {
      await confirmTopicInvitation(job.topic_invitation_id)
    }
  }
  const reset = await saveEmailLayout('store', 'download', null, firstSave.revision)
  assert.equal(reset.html, null)
  assert.deepEqual(reset.content, firstSave.content)
  await db.query('UPDATE products.asset SET ready=false WHERE id=$1', [ids[1]])
  try {
    const prunedContent = await emailTemplateContent('store', 'download')
    assert.deepEqual(
      prunedContent.en?.design?.files?.map((f) => f.id),
      [ids[0]]
    )
    assert.deepEqual((await emailLayouts('store')).download?.content, prunedContent)
  } finally {
    await db.query('UPDATE products.asset SET ready=true WHERE id=$1', [ids[1]])
  }
  const cleared = await saveEmailLayout('store', 'download', null, reset.revision, {})
  assert.deepEqual(cleared.content, {})
  assert.equal(await emailLayout('store', 'download'), defaultLayout('download'))
  await assert.rejects(saveEmailLayout('store', 'download', custom, firstSave.revision), { statusCode: 409 })
  const { listEmailTemplates, getEmailTemplate, saveEmailTemplate, deleteEmailTemplate } =
    await import('../server/utils/email-templates')
  const initialTemplates = await listEmailTemplates('store')
  assert.ok(initialTemplates.some((item) => item.builtInStarter === 'newsletter'))
  const monthly = await saveEmailTemplate('store', {
    name: 'Monthly reflection',
    kind: 'marketing',
    defaultFor: 'newsletter',
    html: '<article data-template="monthly">{{body}}{{footer}}</article>',
    copy: {
      en: { subject: 'Monthly note', body: 'Hello {{first_name}}', design: { template: 'newsletter' } },
      nl: { subject: 'Maandbrief', body: 'Hoi {{first_name}}', design: { template: 'newsletter' } }
    }
  })
  assert.equal(monthly.defaultFor, 'newsletter')
  const loadedMonthly = await getEmailTemplate('store', monthly.id)
  assert.equal(loadedMonthly.html, '<article data-template="monthly">{{body}}{{footer}}</article>')
  const resolvedDefault = await emailTemplateContent('store', 'newsletter')
  assert.equal(resolvedDefault.en?.subject, 'Monthly note')
  assert.equal(resolvedDefault.en?.design?.html, '<article data-template="monthly">{{body}}{{footer}}</article>')
  const monthlyProof = await proofLetter('store', {
    kind: 'marketing',
    locale: 'en',
    ...resolvedDefault.en!
  })
  assert.match(monthlyProof.html, /data-template="monthly"/)
  const afterMonthly = await listEmailTemplates('store', 'marketing')
  assert.ok(!afterMonthly.some((item) => item.builtInStarter === 'newsletter'))
  const sequenceStep = await saveEmailTemplate('store', {
    name: 'Monthly reflection',
    kind: 'marketing',
    isTemplate: false,
    copy: {
      en: { subject: 'Sequence step', body: 'Hello {{first_name}}', design: { template: 'newsletter' } },
      nl: { subject: 'Reeksstap', body: 'Hoi {{first_name}}', design: { template: 'newsletter' } }
    }
  })
  assert.equal(sequenceStep.isTemplate, false)
  assert.ok(!(await listEmailTemplates('store', 'marketing')).some((item) => item.id === sequenceStep.id))
  assert.equal((await getEmailTemplate('store', sequenceStep.id)).name, 'Monthly reflection')
  await deleteEmailTemplate('store', sequenceStep.id)
  await deleteEmailTemplate('store', monthly.id)
  assert.ok((await listEmailTemplates('store', 'marketing')).some((item) => item.builtInStarter === 'newsletter'))
  const id = randomUUID(),
    content = { name: 'Readers', purposeId: topic.id, segmentId: null, copy: localized }
  const saved = await saveMailingDraft('store', id, content, 0)
  assert.equal((await mailingDrafts('other')).length, 0)
  await assert.rejects(saveMailingDraft('store', id, content, 0), { statusCode: 409 })
  const selection = { name: content.name, draftId: id, segmentId: null, purposeId: topic.id }
  const preview = await previewBroadcast('store', selection)
  assert.equal(preview.count, 1)
  assert.ok(preview.excluded! > 0)
  await assert.rejects(previewBroadcast('other', selection), { statusCode: 404 })
  const send = {
    ...selection,
    requestId: id,
    expectedCount: preview.count,
    expectedEmailRevision: preview.emailRevision
  }
  await saveMailingDraft('store', id, content, saved.revision)
  await assert.rejects(queueBroadcast('store', send), { statusCode: 409 })
  const reviewed = await previewBroadcast('store', selection)
  const result = await queueBroadcast('store', { ...send, expectedEmailRevision: reviewed.emailRevision })
  assert.equal(result.recipients, 1)
  assert.equal(
    (await mailingDrafts('store')).some((d) => d.id === id),
    false
  )
  assert.deepEqual(await queueBroadcast('store', { ...send, expectedEmailRevision: reviewed.emailRevision }), result)
}

async function checkStandaloneStorage() {
  const { createServer } = await import('node:http')
  const { once } = await import('node:events')
  const { createApp, eventHandler, toNodeListener } = await import('h3')
  const { startUpload, finishUpload, sendAsset, uploadBunnyObject } =
    await import('@nuxt-customer-portal/products/server/utils/storage')
  const { fileLinks, sharedAsset } = await import('../server/utils/files')
  const bytes = Buffer.from('Download fixture')
  const objects = new Map<string, Buffer>()
  const provider = createServer(async (req, res) => {
    const key = req.url!
    if (req.headers.accesskey !== 'fixture-storage') {
      res.writeHead(403).end()
      return
    }
    if (req.method === 'PUT') {
      const parts: Buffer[] = []
      for await (const part of req) {
        parts.push(Buffer.from(part))
      }
      objects.set(key, Buffer.concat(parts))
      res.writeHead(201).end()
      return
    }
    const body = objects.get(key)
    if (!body) {
      res.writeHead(404).end()
      return
    }
    res.writeHead(200, { 'Content-Type': 'text/plain', 'Content-Length': body.length })
    res.end(body)
  })
  const start = async (server: typeof provider) => {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    return 'http://127.0.0.1:' + (server.address() as { port: number }).port
  }
  const endpoint = await start(provider)
  const env = {
    PRODUCTS_STORAGE_PROVIDER: 'bunny',
    PRODUCTS_BUNNY_STORAGE_ZONE: 'fixture',
    PRODUCTS_BUNNY_STORAGE_ENDPOINT: endpoint,
    PRODUCTS_BUNNY_STORAGE_PASSWORD: 'fixture-storage',
    PRODUCTS_S3_BUCKET: 'fixture',
    PRODUCTS_S3_ENDPOINT: endpoint,
    AWS_ACCESS_KEY_ID: 'fixture-access',
    AWS_SECRET_ACCESS_KEY: 'fixture-secret'
  }
  const previous = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]))
  const app = createApp()
  const portal = createServer(toNodeListener(app))
  try {
    Object.assign(process.env, env)
    const file = { name: 'notes.txt', contentType: 'text/plain', size: bytes.length, visibility: 'private' }
    const signed = await startUpload('store', null, file)
    assert.equal(signed.method, 'PUT')
    await assert.rejects(finishUpload('other', null, signed.id), { statusCode: 404 })
    app.use(
      '/upload',
      eventHandler((event) => uploadBunnyObject(event, 'store', null, signed.id))
    )
    app.use(
      '/download',
      eventHandler((event) => sendAsset(event, signed.id, true))
    )
    const origin = await start(portal)
    const response = await fetch(origin + '/upload', { method: 'PUT', body: bytes })
    assert.ok(response.ok)
    assert.equal((await finishUpload('store', null, signed.id)).status, 'ready')
    assert.equal((await finishUpload('store', null, signed.id)).status, 'ready')
    const [link] = await fileLinks('store', [signed.id])
    assert.equal(await sharedAsset(link!.url.split('/').at(-1)!), signed.id)
    const download = await fetch(origin + '/download')
    assert.equal(await download.text(), bytes.toString())
    assert.match(download.headers.get('content-disposition') ?? '', /attachment.*notes.txt/)
    process.env.PRODUCTS_STORAGE_PROVIDER = 's3'
    const s3 = await startUpload('store', null, file)
    assert.equal(s3.method, 'POST')
    assert.equal(s3.fields['Content-Type'], 'text/plain')
    assert.match(s3.fields.key!, /^products\/staging\/store\/files\//)
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) {
        Reflect.deleteProperty(process.env, key)
      } else {
        process.env[key] = value
      }
    }
    portal.closeAllConnections()
    if (portal.listening) {
      await new Promise<void>((resolve) => portal.close(() => resolve()))
    }
    provider.closeAllConnections()
    await new Promise<void>((resolve) => provider.close(() => resolve()))
  }
}
