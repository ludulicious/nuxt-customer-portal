import assert from 'node:assert/strict'
import test from 'node:test'
import {
  applyTemplateHtml,
  defaultTemplateFileIds,
  pruneTemplateFiles,
  stripCopyHtml,
  templateStarterId,
  templateStarterRole,
  type TemplateContent
} from '../shared/letter-design'
import { buildStarterTemplate, marketingTemplateSchema } from '../shared/email-templates'
import { buildBuiltInVisualStyle, slugifyVisualStyleFieldKey, visualStyleSchema } from '../shared/visual-styles'
import { defaultLayout, renderLayout, validateLayoutHtml } from '../shared/template-html'
import { marketingEmailExamples } from '../shared/email-placeholders'
import {
  broadcastSchema,
  marketingEmailSchema,
  senderSchema,
  workflowDraftSchema,
  workflowSaveSchema,
  workflowSchema
} from '../shared/validation'
import { renderMarketingEmail, selectEmail } from '../server/utils/email-content'

const emailId = '049c8178-cf54-4596-9665-3e89f86c951e'
const purposeId = '7997beb2-3876-4bfc-a18e-ccd29f806c49'
const copy = {
  en: {
    subject: 'Hello {{contact_name}}',
    body: '**Welcome** {{#if contact_name}}{{contact_name}}{{else}}friend{{/if}}.'
  },
  nl: { subject: 'Welkom', body: 'Fijn dat je er bent.' }
}

test('saved email texts validate placeholder and conditional syntax in each language', () => {
  assert.equal(marketingEmailSchema.safeParse({ name: 'Welcome', copy }).success, true)
  for (const body of ['{{not_a_placeholder}}', '{{#if contact_name}}unfinished']) {
    const result = marketingEmailSchema.safeParse({ name: 'Welcome', copy: { ...copy, nl: { ...copy.nl, body } } })
    assert.deepEqual(result.error?.issues[0]?.path, ['copy', 'nl', 'body'])
  }
  assert.equal(
    marketingEmailSchema.safeParse({ name: 'Welcome', copy: { ...copy, nl: { subject: '', body: '' } } }).success,
    true
  )
})

test('workflow and one-off inputs reference a saved email instead of embedded copy', () => {
  const step = { waitMinutes: 30, action: { type: 'email', emailId } }
  assert.equal(workflowSchema.safeParse({ name: 'Welcome', purposeId, steps: [step] }).success, true)
  assert.equal(
    workflowSchema.safeParse({ name: 'Welcome', purposeId, steps: [{ ...step, action: { type: 'other', emailId } }] })
      .success,
    false
  )
  const broadcast = { name: 'Welcome', segmentId: emailId, emailId, purposeId }
  assert.equal(broadcastSchema.safeParse(broadcast).success, true)
  assert.equal(broadcastSchema.safeParse({ ...broadcast, emailId: undefined, copy }).success, false)
  assert.equal(broadcastSchema.safeParse({ ...broadcast, purposeId: undefined }).success, false)
  assert.equal(workflowSchema.safeParse({ name: 'Welcome', steps: [step] }).success, false)
})

test('a configured workflow can be saved with an explicit publish choice', () => {
  const workflow = {
    name: 'Welcome',
    purposeId,
    steps: [{ waitMinutes: 0, action: { type: 'email', emailId } }]
  }
  assert.equal(workflowSaveSchema.parse(workflow).publish, undefined)
  for (const publish of [false, true]) {
    assert.equal(workflowSaveSchema.parse({ ...workflow, publish }).publish, publish)
    assert.deepEqual(workflowSchema.parse({ ...workflow, publish }), workflow)
  }
  assert.equal(workflowSaveSchema.safeParse({ ...workflow, publish: 'true' }).success, false)
})

test('drafts accept incomplete triggers and actions while publishing requires a complete workflow', () => {
  const checkout = {
    name: 'Welcome',
    kind: 'checkout',
    steps: [{ waitMinutes: 0, action: { type: 'email' } }],
    triggers: [{ type: 'checkout-opt-in' }]
  }
  const draft = workflowDraftSchema.parse(checkout)
  assert.deepEqual(draft, {
    ...checkout,
    purposeId: '',
    steps: [{ waitMinutes: 0, action: { type: 'email', emailId: '' } }],
    triggers: [{ type: 'checkout-opt-in', formId: '', questionId: '' }]
  })
  assert.equal(workflowSaveSchema.safeParse({ ...draft, publish: true }).success, false)
  const appointment = workflowDraftSchema.parse({ name: 'Reminders', kind: 'appointment' })
  assert.deepEqual(appointment, {
    name: 'Reminders',
    kind: 'appointment',
    appointmentTrigger: { productId: '', date: null },
    steps: []
  })
  assert.equal(workflowSaveSchema.safeParse({ ...appointment, publish: true }).success, false)
  assert.equal(workflowDraftSchema.safeParse({ ...checkout, name: '' }).success, false)
})

test('a checkout workflow can have standalone waits separated by actions', () => {
  const wait = { waitMinutes: 15, action: { type: 'wait' } }
  const email = { waitMinutes: 0, action: { type: 'email', emailId } }
  const workflow = { name: 'Welcome', kind: 'checkout', purposeId }
  assert.equal(workflowSchema.safeParse({ ...workflow, steps: [wait, email, wait] }).success, true)
  for (const steps of [[wait, wait, email], [email, wait, wait], [wait], [wait, { ...email, waitMinutes: 5 }]]) {
    assert.equal(workflowSchema.safeParse({ ...workflow, steps }).success, false)
  }
  assert.equal(
    workflowSchema.safeParse({
      name: 'Booking',
      kind: 'appointment',
      appointmentTrigger: { productId: purposeId, date: null },
      steps: [{ timing: { reference: 'booking' }, action: wait.action }]
    }).success,
    false
  )
})

test('the confirmation URL is available in topic invitation messages', () => {
  const body = '[Get the updates]({{confirmation_url}})'
  const invitation = { name: 'Guide invitation', copy: { ...copy, en: { ...copy.en, body } } }
  assert.equal(marketingEmailSchema.safeParse({ ...invitation, kind: 'topic-invitation' }).success, true)
  assert.equal(marketingEmailSchema.safeParse(invitation).success, false)
  assert.equal(
    marketingEmailSchema.safeParse({
      ...invitation,
      kind: 'topic-invitation',
      copy: { ...copy, en: { subject: '{{confirmation_url}}', body } }
    }).success,
    false
  )
})

test('template delivery keeps language fallback, substitutes values as data, and sanitizes Markdown', () => {
  assert.equal(selectEmail(copy, 'nl', 'en'), copy.nl)
  assert.equal(selectEmail({ ...copy, nl: { subject: '', body: '' } }, 'nl', 'nl'), copy.en)
  const result = renderMarketingEmail({ ...copy.en, body: copy.en.body + ' <script>ignored()</script>' }, 'markdown', {
    ...marketingEmailExamples,
    contact_name: '<b>Buyer</b> {{sender_name}}'
  })
  assert.equal(result.subject, 'Hello <b>Buyer</b> {{sender_name}}')
  assert.match(result.html ?? '', /<strong>Welcome<\/strong> &lt;b&gt;Buyer&lt;\/b&gt; {{sender_name}}/)
  assert.doesNotMatch(result.html ?? '', /script|ignored/)
  assert.match(
    renderMarketingEmail(copy.en, 'markdown', { ...marketingEmailExamples, contact_name: '' }).body,
    /friend/
  )
  assert.deepEqual(renderMarketingEmail(copy.en, undefined), copy.en)
})

test('template content prunes deleted storage files and falls back across locales for guide defaults', () => {
  const keptId = '049c8178-cf54-4596-9665-3e89f86c951e'
  const deletedId = '7997beb2-3876-4bfc-a18e-ccd29f806c49'
  const content: TemplateContent = {
    en: {
      subject: 'Your files',
      body: 'Hello',
      design: {
        template: 'download',
        title: 'Pack',
        files: [
          { id: keptId, name: 'Guide.pdf', label: 'Download guide' },
          { id: deletedId, name: 'Old.pdf' }
        ]
      }
    },
    nl: {
      subject: 'Je bestanden',
      body: 'Hoi',
      design: {
        template: 'download',
        files: [{ id: deletedId, name: 'Old.pdf' }]
      }
    }
  }
  const available = new Set([keptId])
  const pruned = pruneTemplateFiles(content, available)
  assert.deepEqual(pruned.en?.design?.files, [{ id: keptId, name: 'Guide.pdf', label: 'Download guide' }])
  assert.equal(pruned.en?.design?.title, 'Pack')
  assert.equal('files' in (pruned.nl?.design ?? {}), false)
  assert.deepEqual(defaultTemplateFileIds(content, 'en', available), [keptId])
  assert.deepEqual(defaultTemplateFileIds(pruned, 'nl', available), [keptId])
  assert.deepEqual(defaultTemplateFileIds(content, 'nl', available), [keptId])
  assert.deepEqual(defaultTemplateFileIds(content, 'nl', new Set()), [])
})

test('unified marketing templates validate defaults, starter IDs, and custom HTML snapshots', () => {
  const starter = buildStarterTemplate('newsletter')
  assert.equal(templateStarterRole(starter.id), 'newsletter')
  assert.equal(templateStarterRole(templateStarterId('appointment')), 'appointment')
  assert.equal(templateStarterRole('not-a-starter'), null)
  assert.equal(
    marketingTemplateSchema.safeParse({
      name: 'Monthly reflection',
      kind: 'marketing',
      copy,
      defaultFor: 'newsletter',
      html: '<main>{{body}}{{footer}}</main>'
    }).success,
    true
  )
  assert.equal(
    marketingTemplateSchema.safeParse({
      name: 'Wrong default',
      kind: 'marketing',
      copy,
      defaultFor: 'appointment'
    }).success,
    false
  )
  assert.equal(
    marketingTemplateSchema.safeParse({
      name: 'Appointment banner',
      kind: 'appointment',
      copy: {
        en: { subject: 'Prep', body: 'Hi {{first_name}}', design: { template: 'newsletter' } },
        nl: { subject: 'Voorbereiding', body: 'Hoi {{first_name}}', design: { template: 'newsletter' } }
      },
      defaultFor: 'appointment'
    }).success,
    true
  )
  const merged = applyTemplateHtml(copy, '<section>{{body}}</section>', 'download')
  assert.equal(merged.en.design?.html, '<section>{{body}}</section>')
  assert.equal(merged.en.design?.template, 'download')
  const stripped = stripCopyHtml(merged)
  assert.equal(stripped.en.design?.html, undefined)
  assert.equal(stripped.en.design?.template, 'download')
  assert.equal(
    marketingTemplateSchema.safeParse({
      name: 'Sequence step email',
      kind: 'marketing',
      copy,
      isTemplate: false
    }).success,
    true
  )
  assert.equal(
    marketingTemplateSchema.safeParse({
      name: 'Sequence step cannot be default',
      kind: 'marketing',
      copy,
      isTemplate: false,
      defaultFor: 'newsletter'
    }).success,
    false
  )
})

test('marketing sender schema accepts both Resend and SMTP configurations', () => {
  assert.equal(
    senderSchema.safeParse({
      provider: 'resend',
      name: 'Studio',
      email: 'hello@example.com',
      address: 'Main Street 1, Amsterdam',
      apiKey: 're_1234567890',
      webhookSecret: 'whsec_1234567890'
    }).success,
    true
  )
  assert.equal(
    senderSchema.safeParse({
      provider: 'smtp',
      name: 'Studio',
      email: 'hello@example.com',
      address: 'Main Street 1, Amsterdam',
      smtpHost: 'smtp.example.com',
      smtpPort: 587,
      smtpSecurity: 'STARTTLS',
      smtpUsername: 'hello@example.com',
      smtpPassword: 'secret'
    }).success,
    true
  )
  assert.equal(
    senderSchema.safeParse({
      provider: 'smtp',
      name: 'Studio',
      email: 'hello@example.com',
      address: 'Main Street 1, Amsterdam',
      smtpHost: '',
      smtpPort: 587
    }).success,
    false
  )
})

test('visual styles validate custom fields, placeholder keys, and custom HTML rendering', () => {
  const banner = buildBuiltInVisualStyle('newsletter')
  assert.equal(banner.id, 'builtin:newsletter')
  assert.ok(banner.fields.some((f) => f.key === 'artwork_url' && f.type === 'image'))
  assert.equal(slugifyVisualStyleFieldKey('Hero Photo Caption!'), 'hero_photo_caption')
  assert.equal(slugifyVisualStyleFieldKey('2026 Banner'), 'field_2026_banner')

  const customHtml =
    '<section style="border-color:{{promo_color}}"><h2>{{title}}</h2><p>{{promo_tagline}}</p>{{body}}{{footer}}</section>'
  assert.equal(validateLayoutHtml(customHtml, ['promo_color', 'promo_tagline']), null)
  assert.match(validateLayoutHtml(customHtml) ?? '', /promo_color/)

  assert.equal(
    visualStyleSchema.safeParse({
      name: 'Workshop promo',
      baseLayout: 'newsletter',
      html: customHtml,
      fields: [
        { key: 'promo_color', type: 'color', label: 'Promo border', defaultValue: '#6d28d9' },
        { key: 'promo_tagline', type: 'text', label: 'Promo tagline', defaultValue: 'Spring edition' }
      ]
    }).success,
    true
  )

  assert.equal(
    visualStyleSchema.safeParse({
      name: 'Duplicate field keys',
      baseLayout: 'newsletter',
      html: defaultLayout('newsletter'),
      fields: [
        { key: 'note', type: 'text', label: 'Note 1' },
        { key: 'note', type: 'text', label: 'Note 2' }
      ]
    }).success,
    false
  )

  const rendered = renderLayout(
    customHtml,
    {
      locale: 'en',
      subject: 'Hello',
      preheader: '',
      brand_name: 'Studio',
      brand_tagline: '',
      brand_primary_color: '#6d28d9',
      brand_logo: '',
      brand_logo_light: '',
      brand_logo_dark: '',
      brand_icon_light: '',
      brand_icon_dark: '',
      current_year: '2026',
      brand_logo_url: '',
      accent: '#6d28d9',
      accent_text: '#6d28d9',
      on_accent: '#ffffff',
      pale: '#f5f3ff',
      edge: '#ddd6fe',
      banner_color: '#6d28d9',
      banner_text: '#ffffff',
      artwork_url: '',
      eyebrow: '',
      title: 'Workshop',
      subtitle: '',
      body: '<p>Body</p>',
      closing: '',
      signature: '',
      appointment_details: '',
      footer: '<footer>Foot</footer>',
      promo_color: '#112233',
      promo_tagline: 'Limited seats'
    },
    [],
    ['promo_color', 'promo_tagline']
  )
  assert.match(rendered, /border-color:#112233/)
  assert.match(rendered, /Limited seats/)
})
