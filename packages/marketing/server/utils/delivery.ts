import { createError } from 'h3'
import { Resend } from 'resend'
import type { PoolClient } from 'pg'
import { baseUrl } from '@nuxt-customer-portal/products/server/utils/access'
import { rows, transaction } from '@nuxt-customer-portal/products/server/utils/database'
import type { EmailSnapshot, Locale } from '../../shared/types'
import { webhookSchema } from '../../shared/validation'
import { renderDescription } from '@nuxt-customer-portal/products/server/utils/markdown'
import { getOpenTopicInvitation } from './topic-invitations'
import { stopContact } from './consent'
import {
  escapeMarkdown,
  renderMarketingEmail,
  renderTopicInvitationEmail,
  selectEmail,
  selectEmailLocale
} from './email-content'
import { queueWorkflowStep } from './repository'
import { hasPurposePermission } from './purposes'
import { senderCredentials, senderRow } from './sender'

type Sender = NonNullable<Awaited<ReturnType<typeof senderRow>>>
type Payload = {
  from: string
  to: string[]
  subject: string
  text: string
  html?: string
  headers?: Record<string, string>
}
interface Job {
  id: string
  store_id: string
  contact_id: string
  kind: 'confirmation' | 'topic-invitation' | 'workflow' | 'broadcast'
  enrollment_id: string | null
  broadcast_id: string | null
  step: number | null
  confirmation_token: string | null
  topic_invitation_id: string | null
  copy: EmailSnapshot | null
  attempts: number
  first_attempt_at: Date | null
  payload: Payload | null
}
interface Recipient {
  id: string
  email: string
  name: string
  locale: Locale
  status: 'none' | 'pending' | 'confirmed' | 'unsubscribed' | 'suppressed'
  confirmation_token: string | null
  confirmation_expires_at: Date | null
  unsubscribe_token: string
}

const copy = {
  en: {
    confirmSubject: 'Confirm your email preferences',
    confirmText: 'Review and confirm the email topics you selected at checkout.',
    invitationSubject: 'Confirm your subscription to',
    invitationIntro: 'Confirm that you want to receive emails about this topic:',
    footer: 'You received this email because you subscribed to this topic.',
    preferences: 'Manage email preferences',
    unsubscribe: 'Unsubscribe from all emails'
  },
  nl: {
    confirmSubject: 'Bevestig je e-mailvoorkeuren',
    confirmText: 'Bekijk en bevestig de e-mailonderwerpen die je bij het afrekenen hebt gekozen.',
    invitationSubject: 'Bevestig je aanmelding voor',
    invitationIntro: 'Bevestig dat je e-mails wilt ontvangen over dit onderwerp:',
    footer: 'Je ontvangt deze e-mail omdat je je hebt aangemeld voor dit onderwerp.',
    preferences: 'E-mailvoorkeuren beheren',
    unsubscribe: 'Afmelden voor alle e-mails'
  }
}
function messagePayload(
  job: Job,
  recipient: Recipient,
  sender: Sender,
  fallback: Locale,
  invitation?: NonNullable<Awaited<ReturnType<typeof getOpenTopicInvitation>>>
): Payload {
  const mail = copy[recipient.locale]
  const origin = baseUrl()
  const senderLine = `${sender.sender_name}\n${sender.address}`
  const payload = { from: `${sender.sender_name} <${sender.sender_email}>`, to: [recipient.email] }
  if (job.kind === 'confirmation') {
    const link = `${origin}/marketing/confirm?token=${job.confirmation_token}&locale=${recipient.locale}`
    return { ...payload, subject: mail.confirmSubject, text: `${mail.confirmText}\n${link}\n\n${senderLine}` }
  }
  const unsubscribeLink = `${origin}/marketing/unsubscribe?token=${recipient.unsubscribe_token}&locale=${recipient.locale}`
  const preferencesLink = `${origin}/marketing/preferences?token=${recipient.unsubscribe_token}&locale=${recipient.locale}`
  const unsubscribePost = `${origin}/api/marketing/permission/unsubscribe?token=${recipient.unsubscribe_token}`
  const unsubscribeHeaders = {
    'List-Unsubscribe': `<${unsubscribePost}>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
  }
  const placeholders = {
    contact_name: recipient.name,
    contact_email: recipient.email,
    sender_name: sender.sender_name,
    sender_email: sender.sender_email,
    unsubscribe_url: unsubscribeLink
  }
  if (invitation) {
    const language = copy[invitation.locale]
    const link = `${origin}/marketing/confirm-topic?token=${invitation.id}&locale=${invitation.locale}`
    const topic = invitation.purpose_label.replace(/[\r\n]+/g, ' ')
    const snapshot = job.copy
    if (snapshot) {
      const locale = selectEmailLocale(snapshot, invitation.locale, fallback)
      const email = renderTopicInvitationEmail(snapshot[locale], locale, link, { ...placeholders, topic_label: topic })
      const unsubscribe = copy[locale].unsubscribe
      const footer = renderDescription(
        `${escapeMarkdown(sender.sender_name)}\n\n${escapeMarkdown(sender.address)}\n\n[${unsubscribe}](${unsubscribeLink})`
      )
      return {
        ...payload,
        subject: email.subject,
        text: `${email.body}\n\n${senderLine}\n${unsubscribe}: ${unsubscribeLink}`,
        html: `${email.html}<hr>${footer}`,
        headers: unsubscribeHeaders
      }
    }
    return {
      ...payload,
      subject: `${language.invitationSubject} ${topic}`,
      text: `${language.invitationIntro} ${topic}\n\n${link}\n\n${senderLine}\n${language.unsubscribe}: ${unsubscribeLink}`,
      headers: unsubscribeHeaders
    }
  }
  const snapshot = job.copy!
  const email = renderMarketingEmail(selectEmail(snapshot, recipient.locale, fallback), snapshot.format, placeholders)
  const footerHtml =
    email.html === undefined
      ? undefined
      : renderDescription(
          `${escapeMarkdown(sender.sender_name)}\n\n${escapeMarkdown(sender.address)}\n\n${mail.footer}\n\n[${mail.preferences}](${preferencesLink}) · [${mail.unsubscribe}](${unsubscribeLink})`
        )
  return {
    ...payload,
    subject: email.subject,
    text: `${email.body}\n\n${senderLine}\n${mail.footer}\n${mail.preferences}: ${preferencesLink}\n${mail.unsubscribe}: ${unsubscribeLink}`,
    ...(footerHtml === undefined ? {} : { html: `${email.html}<hr>${footerHtml}` }),
    headers: unsubscribeHeaders
  }
}

async function eligible(tx: PoolClient, job: Job, recipient: Recipient) {
  if (job.topic_invitation_id) {
    return getOpenTopicInvitation(job.topic_invitation_id, tx, true)
  }
  if (job.kind === 'confirmation') {
    return (
      (recipient.status === 'pending' || recipient.status === 'confirmed') &&
      recipient.confirmation_token === job.confirmation_token &&
      !!recipient.confirmation_expires_at &&
      recipient.confirmation_expires_at > new Date()
    )
  }
  if (recipient.status !== 'confirmed') {
    return false
  }
  if (job.enrollment_id) {
    const [enrollment] = await rows<{ state: string; paused: boolean; purpose_id: string | null }>(
      `SELECT e.state,w.paused,v.purpose_id FROM marketing.enrollment e JOIN marketing.workflow w ON w.id=e.workflow_id
       JOIN marketing.workflow_version v ON v.workflow_id=e.workflow_id AND v.revision=e.revision
       WHERE e.id=$1 FOR SHARE OF w`,
      [job.enrollment_id],
      tx
    )
    if (
      enrollment?.state !== 'active' ||
      !(await hasPurposePermission(tx, job.store_id, recipient.id, enrollment.purpose_id, job.id))
    ) {
      return false
    }
    return enrollment.paused ? 'paused' : true
  }
  const [member] = await rows<{ purpose_id: string | null }>(
    `SELECT b.purpose_id FROM marketing.broadcast b JOIN marketing.membership m ON m.segment_id=b.segment_id
     WHERE b.id=$1 AND m.contact_id=$2`,
    [job.broadcast_id, recipient.id],
    tx
  )
  return !!member && (await hasPurposePermission(tx, job.store_id, recipient.id, member.purpose_id, job.id))
}
async function lockRecipient(tx: PoolClient, job: Job) {
  const [recipient] = await rows<Recipient>(
    'SELECT * FROM marketing.contact WHERE id=$1 AND store_id=$2 FOR UPDATE',
    [job.contact_id, job.store_id],
    tx
  )
  return recipient!
}

async function prepare(id: string, sender: Sender, fallback: Locale) {
  return transaction(async (tx) => {
    const [job] = await rows<Job>(
      "SELECT * FROM marketing.delivery WHERE id=$1 AND status='queued' AND due_at<=now() FOR UPDATE SKIP LOCKED",
      [id],
      tx
    )
    if (!job) {
      return
    }
    const recipient = await lockRecipient(tx, job)
    const allowed = await eligible(tx, job, recipient)
    if (allowed === 'paused') {
      return
    }
    if (!allowed) {
      await tx.query("UPDATE marketing.delivery SET status='skipped' WHERE id=$1", [id])
      return
    }
    if (job.first_attempt_at && Date.now() - job.first_attempt_at.getTime() >= 23 * 60 * 60 * 1000) {
      await tx.query(
        "UPDATE marketing.delivery SET status='failed',error='Provider delivery could not be verified within the retry window' WHERE id=$1",
        [id]
      )
      if (job.enrollment_id) {
        await tx.query("UPDATE marketing.enrollment SET state='stopped' WHERE id=$1 AND state='active'", [
          job.enrollment_id
        ])
      }
      return
    }
    const payload =
      job.payload ?? messagePayload(job, recipient, sender, fallback, typeof allowed === 'object' ? allowed : undefined)
    await tx.query(
      'UPDATE marketing.delivery SET payload=$2,first_attempt_at=COALESCE(first_attempt_at,now()) WHERE id=$1',
      [id, payload]
    )
    return payload
  })
}

export async function sendResendEmail(apiKey: string, id: string, payload: Payload) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': `marketing:${id}`
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(7500)
  })
  if (!response.ok) {
    return { status: response.status }
  }
  const output = (await response.json()) as { id?: string }
  return output.id ? { id: output.id, status: response.status } : { status: 503 }
}
type Send = typeof sendResendEmail

export async function processDelivery(
  id: string,
  sender: Sender,
  apiKey: string,
  fallback: Locale,
  send: Send = sendResendEmail
) {
  const payload = await prepare(id, sender, fallback)
  if (!payload) {
    return false
  }
  return transaction(async (tx) => {
    const [job] = await rows<Job>(
      "SELECT * FROM marketing.delivery WHERE id=$1 AND status='queued' AND due_at<=now() FOR UPDATE SKIP LOCKED",
      [id],
      tx
    )
    if (!job) {
      return false
    }
    const recipient = await lockRecipient(tx, job)
    const allowed = await eligible(tx, job, recipient)
    if (allowed === 'paused') {
      return false
    }
    if (!allowed) {
      await tx.query("UPDATE marketing.delivery SET status='skipped' WHERE id=$1", [id])
      return false
    }
    // Serialize the last consent check and provider dispatch against withdrawal for this recipient.
    const result = await send(apiKey, id, job.payload ?? payload).catch(() => ({ status: 503, id: undefined }))
    if (result.id) {
      await tx.query(
        "UPDATE marketing.delivery SET status='accepted',provider_id=$2,attempts=attempts+1,error=NULL WHERE id=$1",
        [id, result.id]
      )
      if (job.enrollment_id && job.step !== null) {
        await queueWorkflowStep(tx, job.enrollment_id, job.step + 1)
      }
      return true
    }
    const attempts = job.attempts + 1
    const retryable = (result.status >= 500 || result.status === 429 || result.status === 409) && attempts < 8
    await tx.query(
      'UPDATE marketing.delivery SET status=$2,attempts=$3,error=$4,due_at=now()+make_interval(mins => $5) WHERE id=$1',
      [
        id,
        retryable ? 'queued' : 'failed',
        attempts,
        `Resend returned HTTP ${result.status}`,
        Math.min(2 ** attempts, 60)
      ]
    )
    if (!retryable && job.enrollment_id) {
      await tx.query("UPDATE marketing.enrollment SET state='stopped' WHERE id=$1 AND state='active'", [
        job.enrollment_id
      ])
    }
    return false
  })
}

export async function processMarketingDeliveries(storeId: string, fallback: Locale) {
  const sender = await senderRow(storeId)
  if (!sender) {
    return 0
  }
  const { apiKey } = senderCredentials(sender)
  const jobs = await rows<{ id: string }>(
    `SELECT d.id FROM marketing.delivery d
     LEFT JOIN marketing.enrollment e ON e.id=d.enrollment_id
     LEFT JOIN marketing.workflow w ON w.id=e.workflow_id
     WHERE d.store_id=$1 AND d.status='queued' AND d.due_at<=now()
       AND (NOT COALESCE(w.paused,false) OR e.state<>'active') ORDER BY d.due_at,d.id LIMIT 40`,
    [storeId]
  )
  let accepted = 0
  for (const job of jobs) {
    if (await processDelivery(job.id, sender, apiKey, fallback)) {
      accepted++
    }
  }
  return accepted
}

const webhookStatuses = {
  'email.delivered': 'delivered',
  'email.bounced': 'bounced',
  'email.complained': 'complained',
  'email.suppressed': 'bounced',
  'email.failed': 'failed'
} as const
export async function handleMarketingWebhook(
  storeId: string,
  payload: string,
  headers: { id: string; timestamp: string; signature: string }
) {
  const sender = await senderRow(storeId)
  if (!sender) {
    throw createError({ statusCode: 404 })
  }
  const { webhookSecret, apiKey } = senderCredentials(sender)
  let event: unknown
  try {
    event = new Resend(apiKey).webhooks.verify({ payload, headers, webhookSecret })
  } catch {
    throw createError({ statusCode: 400, message: 'Invalid webhook signature' })
  }
  const parsed = webhookSchema.safeParse(event)
  if (!parsed.success) {
    return { received: true }
  }
  const { type, data } = parsed.data
  const status = webhookStatuses[type]
  await transaction(async (tx) => {
    const receipt = await tx.query('INSERT INTO marketing.webhook(store_id,id) VALUES($1,$2) ON CONFLICT DO NOTHING', [
      storeId,
      headers.id
    ])
    if (!receipt.rowCount) {
      return
    }
    const updated = await tx.query<{ contact_id: string }>(
      `UPDATE marketing.delivery SET status=$3 WHERE store_id=$1 AND provider_id=$2
       AND (status='accepted' OR ($3 IN ('bounced','complained') AND status<>'complained')) RETURNING contact_id`,
      [storeId, data.email_id, status]
    )
    if (status !== 'bounced' && status !== 'complained') {
      return
    }
    const from = data.from.match(/<([^>]+)>/)?.[1] ?? data.from
    const ids = updated.rows.map((row) => row.contact_id)
    if (!ids.length && from.toLowerCase() === sender.sender_email) {
      const contacts = await rows<{ id: string }>(
        'SELECT id FROM marketing.contact WHERE store_id=$1 AND email=ANY($2::text[])',
        [storeId, data.to.map((email) => email.toLowerCase())],
        tx
      )
      ids.push(...contacts.map((row) => row.id))
    }
    for (const id of ids) {
      await stopContact(tx, id, 'suppressed')
    }
  })
  return { received: true }
}
