import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgSchema,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid
} from 'drizzle-orm/pg-core'
import { organization, user } from '@nuxt-customer-portal/core/schema'
import type { FormAnswerSnapshot } from '@nuxt-customer-portal/core/shared/forms'
import { asset, checkoutForm, orders } from '@nuxt-customer-portal/products/schema'
import type { AppointmentWorkflowInput, EmailKind, SignupTrigger, WorkflowDraftInput } from '../../../shared/validation'
import type { EmailSnapshot, Purpose, SignupForm, StoredWorkflowStep } from '../../../shared/types'

const schema = pgSchema('marketing')
const storeId = () =>
  text('store_id')
    .notNull()
    .references(() => organization.id)
const id = () => text('id').primaryKey()
const timestampColumn = (name: string) => timestamp(name, { withTimezone: true })
const createdAt = () => timestampColumn('created_at').notNull().defaultNow()

export const settings = schema.table('settings', {
  storeId: storeId().primaryKey(),
  provider: text('provider').notNull().default('resend'),
  apiKey: text('api_key'),
  webhookSecret: text('webhook_secret'),
  smtpHost: text('smtp_host'),
  smtpPort: integer('smtp_port'),
  smtpSecurity: text('smtp_security'),
  smtpUsername: text('smtp_username'),
  smtpPassword: text('smtp_password'),
  senderEmail: text('sender_email').notNull(),
  senderName: text('sender_name').notNull(),
  address: text('address').notNull()
})
export const contact = schema.table(
  'contact',
  {
    id: id(),
    storeId: storeId(),
    email: text('email').notNull(),
    name: text('name').notNull(),
    firstName: text('first_name'),
    lastName: text('last_name'),
    phone: text('phone'),
    locale: text('locale').notNull(),
    status: text('status').notNull().default('none'),
    confirmationToken: text('confirmation_token').unique(),
    confirmationExpiresAt: timestampColumn('confirmation_expires_at'),
    confirmedAt: timestampColumn('confirmed_at'),
    withdrawnAt: timestampColumn('withdrawn_at'),
    unsubscribeToken: text('unsubscribe_token').notNull().unique()
  },
  (t) => [
    unique().on(t.storeId, t.email),
    unique().on(t.storeId, t.id),
    check('contact_status_check', sql`${t.status} IN ('none','pending','confirmed','unsubscribed','suppressed')`)
  ]
)
export const emailDefinition = schema.table(
  'email_definition',
  {
    id: id(),
    storeId: storeId(),
    name: text('name').notNull(),
    revision: integer('revision').notNull().default(1),
    kind: text('kind').$type<EmailKind>().notNull().default('marketing'),
    copy: jsonb('copy').$type<EmailSnapshot>().notNull(),
    html: text('html'),
    defaultFor: text('default_for').$type<import('../../../shared/letter-design').LetterTemplate | null>(),
    isTemplate: boolean('is_template').notNull().default(true),
    archivedAt: timestampColumn('archived_at'),
    hiddenStarter: text('hidden_starter').$type<import('../../../shared/letter-design').LetterTemplate | null>()
  },
  (t) => [
    unique().on(t.storeId, t.id),
    uniqueIndex('marketing_email_definition_name')
      .on(t.storeId, sql`lower(${t.name})`)
      .where(sql`${t.isTemplate} AND ${t.archivedAt} IS NULL`),
    uniqueIndex('marketing_email_definition_default')
      .on(t.storeId, t.defaultFor)
      .where(sql`${t.defaultFor} IS NOT NULL`),
    uniqueIndex('marketing_email_definition_hidden_starter')
      .on(t.storeId, t.hiddenStarter)
      .where(sql`${t.hiddenStarter} IS NOT NULL`),
    check('email_definition_kind_check', sql`${t.kind} IN ('marketing','appointment','topic-invitation')`),
    check(
      'email_definition_default_for_check',
      sql`${t.defaultFor} IS NULL OR (${t.defaultFor} IN ('download','newsletter') AND ${t.kind}='marketing') OR (${t.defaultFor}='appointment' AND ${t.kind}='appointment')`
    ),
    check(
      'email_definition_default_template_check',
      sql`${t.defaultFor} IS NULL OR (${t.isTemplate} AND ${t.archivedAt} IS NULL)`
    )
  ]
)
export const purpose = schema.table(
  'purpose',
  {
    id: id(),
    storeId: storeId(),
    name: text('name').notNull(),
    label: jsonb('label').$type<Purpose['label']>().notNull(),
    color: text('color'),
    invitationEmailId: text('invitation_email_id'),
    createdAt: createdAt()
  },
  (t) => [
    unique().on(t.storeId, t.id),
    uniqueIndex('marketing_purpose_name').on(t.storeId, sql`lower(${t.name})`),
    check('purpose_color_check', sql`${t.color} IS NULL OR ${t.color} ~ '^#[0-9a-fA-F]{6}$'`),
    foreignKey({
      columns: [t.storeId, t.invitationEmailId],
      foreignColumns: [emailDefinition.storeId, emailDefinition.id]
    })
  ]
)
export const signupForm = schema.table(
  'signup_form',
  {
    id: id(),
    storeId: storeId(),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    purposeId: text('purpose_id'),
    guide: jsonb('guide'),
    copy: jsonb('copy').$type<SignupForm['copy']>().notNull(),
    questions: jsonb('questions').$type<SignupForm['questions']>().notNull().default([]),
    revision: integer('revision').notNull().default(1),
    published: boolean('published').notNull().default(false)
  },
  (t) => [
    unique().on(t.storeId, t.id),
    unique().on(t.storeId, t.slug),
    check('signup_form_purpose_or_guide', sql`${t.purposeId} IS NOT NULL OR ${t.guide} IS NOT NULL`),
    foreignKey({ columns: [t.storeId, t.purposeId], foreignColumns: [purpose.storeId, purpose.id] })
  ]
)
export const topicInvitation = schema.table(
  'topic_invitation',
  {
    id: id(),
    storeId: text('store_id').notNull(),
    contactId: text('contact_id').notNull(),
    purposeId: text('purpose_id').notNull(),
    purposeLabel: text('purpose_label').notNull(),
    locale: text('locale').notNull(),
    invitedBy: text('invited_by').references(() => user.id, { onDelete: 'set null' }),
    signupFormId: text('signup_form_id'),
    signupWorkflowIds: text('signup_workflow_ids')
      .array()
      .notNull()
      .default(sql`'{}'`),
    signupWording: text('signup_wording'),
    signupAnswers: jsonb('signup_answers').$type<FormAnswerSnapshot[]>(),
    createdAt: createdAt(),
    expiresAt: timestampColumn('expires_at').notNull(),
    confirmedAt: timestampColumn('confirmed_at'),
    revokedAt: timestampColumn('revoked_at')
  },
  (t) => [
    unique().on(t.storeId, t.contactId, t.id),
    foreignKey({ columns: [t.storeId, t.contactId], foreignColumns: [contact.storeId, contact.id] }),
    foreignKey({ columns: [t.storeId, t.purposeId], foreignColumns: [purpose.storeId, purpose.id] }),
    foreignKey({ columns: [t.storeId, t.signupFormId], foreignColumns: [signupForm.storeId, signupForm.id] }),
    check('topic_invitation_locale_check', sql`${t.locale} IN ('en','nl')`),
    index('marketing_topic_invitation_open')
      .on(t.contactId, t.purposeId, t.expiresAt)
      .where(sql`${t.confirmedAt} IS NULL AND ${t.revokedAt} IS NULL`),
    index('marketing_invitation_signup')
      .on(t.storeId, t.contactId, t.signupFormId, t.createdAt.desc())
      .where(sql`${t.signupFormId} IS NOT NULL AND ${t.revokedAt} IS NULL`)
  ]
)
export const permission = schema.table(
  'permission',
  {
    storeId: text('store_id').notNull(),
    contactId: text('contact_id').notNull(),
    purposeId: text('purpose_id').notNull(),
    grantedAt: timestampColumn('granted_at'),
    withdrawnAt: timestampColumn('withdrawn_at')
  },
  (t) => [
    primaryKey({ columns: [t.contactId, t.purposeId] }),
    foreignKey({ columns: [t.storeId, t.contactId], foreignColumns: [contact.storeId, contact.id] }),
    foreignKey({ columns: [t.storeId, t.purposeId], foreignColumns: [purpose.storeId, purpose.id] })
  ]
)
export const consentEvent = schema.table(
  'consent_event',
  {
    id: id().default(sql`gen_random_uuid()::text`),
    storeId: text('store_id').notNull(),
    contactId: text('contact_id').notNull(),
    kind: text('kind').notNull(),
    method: text('method').notNull(),
    topicLabel: text('topic_label'),
    actorId: text('actor_id').references(() => user.id, { onDelete: 'set null' }),
    occurredAt: timestampColumn('occurred_at')
      .notNull()
      .default(sql`statement_timestamp()`)
  },
  (t) => [
    foreignKey({ columns: [t.storeId, t.contactId], foreignColumns: [contact.storeId, contact.id] }),
    index('marketing_consent_event_contact').on(t.storeId, t.contactId, t.occurredAt.desc()),
    check('consent_event_kind_check', sql`${t.kind} IN ('confirmed','withdrawn','suppressed')`),
    check(
      'consent_event_method_check',
      sql`${t.method} IN ('checkout','invitation','signup-form','unsubscribe-page','email-client','preferences','admin','bounce','complaint','provider','legacy')`
    )
  ]
)
export const clientContact = schema.table(
  'client_contact',
  {
    storeId: text('store_id').notNull(),
    clientId: text('client_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    contactId: text('contact_id').notNull()
  },
  (t) => [
    primaryKey({ columns: [t.storeId, t.clientId] }),
    foreignKey({ columns: [t.storeId, t.contactId], foreignColumns: [contact.storeId, contact.id] }),
    index('marketing_client_contact_lookup').on(t.storeId, t.contactId)
  ]
)
export const segment = schema.table(
  'segment',
  {
    id: id(),
    storeId: storeId(),
    name: text('name').notNull(),
    color: text('color')
  },
  (t) => [
    unique().on(t.storeId, t.id),
    uniqueIndex('marketing_segment_name').on(t.storeId, sql`lower(${t.name})`),
    check('segment_color_check', sql`${t.color} IS NULL OR ${t.color} ~ '^#[0-9a-fA-F]{6}$'`)
  ]
)
export const membership = schema.table(
  'membership',
  {
    storeId: text('store_id').notNull(),
    segmentId: text('segment_id').notNull(),
    contactId: text('contact_id').notNull()
  },
  (t) => [
    primaryKey({ columns: [t.segmentId, t.contactId] }),
    foreignKey({ columns: [t.storeId, t.segmentId], foreignColumns: [segment.storeId, segment.id] }),
    foreignKey({ columns: [t.storeId, t.contactId], foreignColumns: [contact.storeId, contact.id] })
  ]
)
export const workflow = schema.table(
  'workflow',
  {
    id: id(),
    storeId: storeId(),
    name: text('name').notNull(),
    revision: integer('revision').notNull(),
    paused: boolean('paused').notNull().default(false),
    kind: text('kind').$type<'checkout' | 'appointment'>().notNull().default('checkout'),
    inDownloadSection: boolean('in_download_section').notNull().default(false),
    activatedAt: timestampColumn('activated_at'),
    archivedAt: timestampColumn('archived_at'),
    draft: jsonb('draft').$type<WorkflowDraftInput>()
  },
  (t) => [
    unique().on(t.storeId, t.id),
    uniqueIndex('marketing_workflow_name').on(t.storeId, sql`lower(${t.name})`),
    check('workflow_kind_check', sql`${t.kind} IN ('checkout','appointment')`),
    check('workflow_download_section_check', sql`NOT ${t.inDownloadSection} OR ${t.kind}='checkout'`),
    check('workflow_archive_check', sql`${t.archivedAt} IS NULL OR ${t.paused}`),
    check(
      'workflow_draft_check',
      sql`(${t.draft} IS NULL AND ${t.revision} > 0) OR
        (${t.draft} IS NOT NULL AND ${t.revision} = 0 AND ${t.paused} AND ${t.activatedAt} IS NULL)`
    )
  ]
)
export const signupWorkflowTrigger = schema.table(
  'signup_workflow_trigger',
  {
    storeId: text('store_id').notNull(),
    workflowId: text('workflow_id').notNull(),
    formId: text('form_id').notNull(),
    condition: jsonb('condition').$type<NonNullable<SignupTrigger['condition']>>()
  },
  (t) => [
    primaryKey({ columns: [t.workflowId, t.formId] }),
    foreignKey({ columns: [t.storeId, t.workflowId], foreignColumns: [workflow.storeId, workflow.id] }),
    foreignKey({ columns: [t.storeId, t.formId], foreignColumns: [signupForm.storeId, signupForm.id] }),
    index('marketing_signup_trigger_form').on(t.storeId, t.formId)
  ]
)
export const workflowVersion = schema.table(
  'workflow_version',
  {
    workflowId: text('workflow_id')
      .notNull()
      .references(() => workflow.id),
    revision: integer('revision').notNull(),
    storeId: text('store_id').notNull(),
    purposeId: text('purpose_id'),
    steps: jsonb('steps').$type<StoredWorkflowStep[]>().notNull(),
    appointmentTrigger: jsonb('appointment_trigger').$type<AppointmentWorkflowInput['appointmentTrigger']>(),
    publishedAt: timestampColumn('published_at').notNull().defaultNow()
  },
  (t) => [
    primaryKey({ columns: [t.workflowId, t.revision] }),
    foreignKey({ columns: [t.storeId, t.workflowId], foreignColumns: [workflow.storeId, workflow.id] }),
    foreignKey({ columns: [t.storeId, t.purposeId], foreignColumns: [purpose.storeId, purpose.id] }),
    check('workflow_version_check', sql`${t.appointmentTrigger} IS NULL OR ${t.purposeId} IS NULL`)
  ]
)
export const workflowCheckoutTrigger = schema.table(
  'workflow_checkout_trigger',
  {
    storeId: text('store_id').notNull(),
    workflowId: text('workflow_id').notNull(),
    formId: text('form_id').notNull(),
    questionId: text('question_id').notNull()
  },
  (t) => [
    primaryKey({ columns: [t.workflowId, t.formId, t.questionId] }),
    foreignKey({ columns: [t.storeId, t.workflowId], foreignColumns: [workflow.storeId, workflow.id] }).onDelete(
      'cascade'
    ),
    foreignKey({ columns: [t.storeId, t.formId], foreignColumns: [checkoutForm.storeId, checkoutForm.id] }),
    index('marketing_workflow_checkout_trigger_lookup').on(t.storeId, t.formId, t.questionId)
  ]
)
export const enrollment = schema.table(
  'enrollment',
  {
    id: id(),
    storeId: text('store_id').notNull(),
    contactId: text('contact_id').notNull(),
    workflowId: text('workflow_id').notNull(),
    revision: integer('revision').notNull(),
    state: text('state').notNull().default('active'),
    startedAt: timestampColumn('started_at').defaultNow()
  },
  (t) => [
    unique().on(t.workflowId, t.contactId),
    foreignKey({ columns: [t.storeId, t.contactId], foreignColumns: [contact.storeId, contact.id] }),
    foreignKey({ columns: [t.storeId, t.workflowId], foreignColumns: [workflow.storeId, workflow.id] }),
    foreignKey({
      columns: [t.workflowId, t.revision],
      foreignColumns: [workflowVersion.workflowId, workflowVersion.revision]
    }),
    check('enrollment_state_check', sql`${t.state} IN ('active','completed','stopped')`)
  ]
)
export const source = schema.table(
  'source',
  {
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id),
    questionId: text('question_id').notNull().default(''),
    storeId: text('store_id').notNull(),
    contactId: text('contact_id').notNull(),
    purposeId: text('purpose_id'),
    purposeLabel: text('purpose_label'),
    wording: text('wording').notNull(),
    locale: text('locale').notNull(),
    formRevision: text('form_revision').notNull(),
    consentAt: timestampColumn('consent_at').notNull(),
    confirmedAt: timestampColumn('confirmed_at'),
    processed: boolean('processed').notNull().default(false),
    segmentId: text('segment_id'),
    workflowIds: text('workflow_ids')
      .array()
      .notNull()
      .default(sql`'{}'`)
  },
  (t) => [
    primaryKey({ columns: [t.orderId, t.questionId] }),
    foreignKey({ columns: [t.storeId, t.contactId], foreignColumns: [contact.storeId, contact.id] }),
    foreignKey({ columns: [t.storeId, t.purposeId], foreignColumns: [purpose.storeId, purpose.id] }),
    index('marketing_pending_source')
      .on(t.contactId, t.consentAt)
      .where(sql`NOT ${t.processed}`)
  ]
)
export const mailingDraft = schema.table(
  'mailing_draft',
  {
    id: id(),
    storeId: storeId(),
    content: jsonb('content').notNull(),
    revision: integer('revision').notNull().default(1),
    updatedAt: timestampColumn('updated_at').notNull().defaultNow()
  },
  (t) => [index('marketing_draft_updated').on(t.storeId, t.updatedAt.desc())]
)
export const broadcast = schema.table(
  'broadcast',
  {
    id: id(),
    storeId: text('store_id').notNull(),
    segmentId: text('segment_id'),
    name: text('name').notNull(),
    copy: jsonb('copy').$type<EmailSnapshot>().notNull(),
    purposeId: text('purpose_id'),
    recipientCount: integer('recipient_count').notNull(),
    createdAt: createdAt()
  },
  (t) => [
    foreignKey({ columns: [t.storeId, t.segmentId], foreignColumns: [segment.storeId, segment.id] }),
    foreignKey({ columns: [t.storeId, t.purposeId], foreignColumns: [purpose.storeId, purpose.id] })
  ]
)
export const delivery = schema.table(
  'delivery',
  {
    id: id(),
    storeId: text('store_id').notNull(),
    contactId: text('contact_id').notNull(),
    guideFormId: text('guide_form_id'),
    guideMessage: jsonb('guide_message'),
    dedupeKey: text('dedupe_key').notNull().unique(),
    kind: text('kind').notNull(),
    enrollmentId: text('enrollment_id').references(() => enrollment.id),
    broadcastId: text('broadcast_id').references(() => broadcast.id),
    step: integer('step'),
    confirmationToken: text('confirmation_token'),
    topicInvitationId: text('topic_invitation_id'),
    segmentId: text('segment_id'),
    copy: jsonb('copy').$type<EmailSnapshot>(),
    status: text('status').notNull().default('queued'),
    dueAt: timestampColumn('due_at').notNull().defaultNow(),
    attempts: integer('attempts').notNull().default(0),
    firstAttemptAt: timestampColumn('first_attempt_at'),
    payload: jsonb('payload'),
    providerId: text('provider_id').unique(),
    error: text('error'),
    createdAt: createdAt()
  },
  (t) => [
    foreignKey({ columns: [t.storeId, t.contactId], foreignColumns: [contact.storeId, contact.id] }),
    foreignKey({
      columns: [t.storeId, t.contactId, t.topicInvitationId],
      foreignColumns: [topicInvitation.storeId, topicInvitation.contactId, topicInvitation.id]
    }),
    foreignKey({ columns: [t.storeId, t.guideFormId], foreignColumns: [signupForm.storeId, signupForm.id] }),
    check(
      'delivery_guide_check',
      sql`(${t.kind}='guide')=(${t.guideFormId} IS NOT NULL AND ${t.guideMessage} IS NOT NULL)`
    ),
    index('marketing_guide_requests')
      .on(t.storeId, t.guideFormId, t.contactId, t.createdAt.desc())
      .where(sql`${t.guideFormId} IS NOT NULL`),
    check('delivery_kind_check', sql`${t.kind} IN ('guide','confirmation','topic-invitation','workflow','broadcast')`),
    check(
      'delivery_topic_invitation_check',
      sql`${t.kind}='guide' OR (${t.kind}='topic-invitation')=(${t.topicInvitationId} IS NOT NULL)`
    ),
    foreignKey({ columns: [t.storeId, t.segmentId], foreignColumns: [segment.storeId, segment.id] }),
    check(
      'delivery_segment_check',
      sql`${t.segmentId} IS NULL OR (${t.kind}='workflow' AND ${t.enrollmentId} IS NOT NULL AND ${t.step} IS NOT NULL)`
    ),
    check(
      'delivery_status_check',
      sql`${t.status} IN ('queued','accepted','delivered','bounced','complained','failed','skipped')`
    ),
    index('marketing_delivery_due')
      .on(t.storeId, t.dueAt, t.id)
      .where(sql`${t.status}='queued'`),
    index('marketing_delivery_history').on(t.storeId, t.createdAt.desc()),
    index('marketing_delivery_broadcast')
      .on(t.broadcastId)
      .where(sql`${t.broadcastId} IS NOT NULL`)
  ]
)
export const appointmentRun = schema.table(
  'appointment_run',
  {
    id: id(),
    storeId: text('store_id').notNull(),
    workflowId: text('workflow_id').notNull(),
    revision: integer('revision').notNull(),
    appointmentId: uuid('appointment_id').notNull(),
    email: text('email').notNull(),
    createdAt: createdAt()
  },
  (t) => [
    unique().on(t.workflowId, t.appointmentId),
    index('marketing_appointment_run_store').on(t.storeId, t.id),
    foreignKey({ columns: [t.storeId, t.workflowId], foreignColumns: [workflow.storeId, workflow.id] }),
    foreignKey({
      columns: [t.workflowId, t.revision],
      foreignColumns: [workflowVersion.workflowId, workflowVersion.revision]
    })
  ]
)
export const appointmentDelivery = schema.table(
  'appointment_delivery',
  {
    id: id(),
    runId: text('run_id')
      .notNull()
      .references(() => appointmentRun.id),
    step: integer('step').notNull(),
    reservationId: uuid('reservation_id').notNull(),
    status: text('status').notNull().default('queued'),
    availableAt: timestampColumn('available_at').notNull().defaultNow(),
    attempts: integer('attempts').notNull().default(0),
    firstAttemptAt: timestampColumn('first_attempt_at'),
    payload: jsonb('payload'),
    providerId: text('provider_id').unique(),
    error: text('error'),
    createdAt: createdAt()
  },
  (t) => [
    unique().on(t.runId, t.step),
    check('appointment_delivery_status_check', sql`${t.status} IN ('queued','accepted','failed','skipped')`),
    index('marketing_appointment_delivery_work')
      .on(t.availableAt, t.id)
      .where(sql`${t.status}='queued' OR (${t.status}='skipped' AND ${t.error}='past_due')`)
  ]
)
export const webhook = schema.table(
  'webhook',
  {
    storeId: storeId(),
    id: text('id').notNull(),
    createdAt: createdAt()
  },
  (t) => [primaryKey({ columns: [t.storeId, t.id] })]
)

export const sharedDownload = schema.table(
  'shared_download',
  {
    token: text('token').primaryKey(),
    storeId: storeId(),
    assetId: text('asset_id')
      .notNull()
      .references(() => asset.id, { onDelete: 'cascade' })
  },
  (t) => [unique().on(t.storeId, t.assetId)]
)

export const emailArtwork = schema.table(
  'email_artwork',
  {
    id: id(),
    storeId: storeId(),
    name: text('name').notNull(),
    image: text('image').notNull()
  },
  (t) => [unique().on(t.storeId, t.id)]
)
export const templateStyle = schema.table('template_style', {
  storeId: storeId().primaryKey(),
  style: jsonb('style').$type<import('../../../shared/letter-design').TemplateStyle>().notNull()
})

export const visualStyle = schema.table(
  'visual_style',
  {
    id: id(),
    storeId: storeId(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    baseLayout: text('base_layout')
      .$type<import('../../../shared/letter-design').LetterTemplate>()
      .notNull()
      .default('newsletter'),
    html: text('html').notNull(),
    accent: text('accent'),
    signature: text('signature').notNull().default(''),
    fields: jsonb('fields').$type<import('../../../shared/visual-styles').VisualStyleField[]>().notNull().default([]),
    builtInRole: text('built_in_role').$type<import('../../../shared/letter-design').LetterTemplate | null>(),
    archivedAt: timestampColumn('archived_at'),
    deletedAt: timestampColumn('deleted_at'),
    revision: integer('revision').notNull().default(1),
    createdAt: createdAt()
  },
  (t) => [
    uniqueIndex('marketing_visual_style_name')
      .on(t.storeId, sql`lower(${t.name})`)
      .where(sql`${t.archivedAt} IS NULL AND ${t.deletedAt} IS NULL`),
    uniqueIndex('marketing_visual_style_built_in')
      .on(t.storeId, t.builtInRole)
      .where(sql`${t.builtInRole} IS NOT NULL`)
  ]
)

export const emailLayout = schema.table(
  'email_layout',
  {
    storeId: storeId(),
    kind: text('kind').notNull(),
    html: text('html'),
    content: jsonb('content').$type<import('../../../shared/letter-design').TemplateContent>().notNull().default({}),
    revision: integer('revision').notNull()
  },
  (t) => [
    primaryKey({ columns: [t.storeId, t.kind] }),
    check('email_layout_kind_check', sql`${t.kind} IN ('download','newsletter','appointment')`)
  ]
)
