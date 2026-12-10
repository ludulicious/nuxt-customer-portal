import { guideEmail } from './guide-email'
import { inlineLetterImages, renderMarketingLetter } from './marketing-letter'
import type { GuideMessage } from '../../shared/workspace'
import { createError } from 'h3'
import { Resend } from 'resend'
import type { PoolClient } from 'pg'
import { baseUrl } from '@nuxt-customer-portal/products/server/utils/access'
import { rows, transaction } from '@nuxt-customer-portal/products/server/utils/database'
import { describeSmtpError, sendSmtpEmail, type SmtpConfig } from '@nuxt-customer-portal/core/server/utils/smtp'
import type { EmailSnapshot, Locale } from '../../shared/types'
import { webhookSchema } from '../../shared/validation'
import { renderDescription } from '@nuxt-customer-portal/products/server/utils/markdown'
import { getOpenTopicInvitation } from './topic-invitations'
import { stopContact } from './consent-history'
import { marketingEmailFooter, renderMarketingEmail, selectEmail, selectEmailLocale } from './email-content'
import { renderTopicInvitationEmail, signupConfirmationCopy } from './topic-invitation-email'
import { addMembership, queueWorkflowStep } from './repository'
import { hasPurposePermission } from './purposes'
import { senderCredentials, senderProvider, senderRow, senderSmtpConfig } from './sender'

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
  guide_message: GuideMessage | null
  kind: 'guide' | 'confirmation' | 'topic-invitation' | 'workflow' | 'broadcast'
  enrollment_id: string | null
  broadcast_id: string | null
  step: number | null
  segment_id: string | null
  confirmation_token: string | null
  topic_invitation_id: string | null
  copy: EmailSnapshot | null
  attempts: number
  first_attempt_at: Date | null
  payload: Payload | null
}
interface Recipient {
  first_name?: string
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
    reason: 'You received this email because you subscribed to this topic.'
  },
  nl: {
    confirmSubject: 'Bevestig je e-mailvoorkeuren',
    confirmText: 'Bekijk en bevestig de e-mailonderwerpen die je bij het afrekenen hebt gekozen.',
    reason: 'Je ontvangt deze e-mail omdat je je hebt aangemeld voor dit onderwerp.'
  }
}
async function messagePayload(
  job: Job,
  recipient: Recipient,
  sender: Sender,
  fallback: Locale,
  invitation?: NonNullable<Awaited<ReturnType<typeof getOpenTopicInvitation>>>
): Promise<Payload> {
  const mail = copy[recipient.locale]
  const origin = baseUrl()
  const unsubscribeLink = `${origin}/marketing/unsubscribe?token=${recipient.unsubscribe_token}&locale=${recipient.locale}`
  const preferencesLink = `${origin}/marketing/preferences?token=${recipient.unsubscribe_token}&locale=${recipient.locale}`
  const unsubscribePost = `${origin}/api/marketing/permission/unsubscribe?token=${recipient.unsubscribe_token}`
  const headers = {
    'List-Unsubscribe': `<${unsubscribePost}>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
  }
  const payload = { from: `${sender.sender_name} <${sender.sender_email}>`, to: [recipient.email], headers }
  const footerLinks = { preferences: preferencesLink, unsubscribe: unsubscribeLink }
  if (job.kind === 'confirmation') {
    const link = `${origin}/marketing/confirm?token=${job.confirmation_token}&locale=${recipient.locale}`
    const footer = marketingEmailFooter(recipient.locale, sender.sender_name, sender.address, footerLinks)
    const message = renderDescription(`${mail.confirmText}\n\n[${mail.confirmSubject}](${link})`)
    return {
      ...payload,
      subject: mail.confirmSubject,
      text: `${mail.confirmText}\n${link}\n\n${footer.text}`,
      html: `${message}<hr>${footer.html}`
    }
  }
  const placeholders = {
    first_name: recipient.first_name ?? '',
    contact_name: recipient.name,
    contact_email: recipient.email,
    sender_name: sender.sender_name,
    sender_email: sender.sender_email,
    unsubscribe_url: unsubscribeLink
  }
  if (job.kind === 'guide' && job.guide_message) {
    const g = job.guide_message
    const opt = job.topic_invitation_id ? await getOpenTopicInvitation(job.topic_invitation_id) : null
    const message = await guideEmail(
      job.store_id,
      g,
      placeholders,
      opt
        ? { url: origin + '/marketing/confirm-topic?token=' + opt.id + '&locale=' + g.locale, topic: opt.purpose_label }
        : undefined
    )
    return { from: payload.from, to: payload.to, subject: message.subject, text: message.body, html: message.html }
  }
  if (invitation) {
    const snapshot = job.copy
    const locale = snapshot ? selectEmailLocale(snapshot, invitation.locale, fallback) : invitation.locale
    const email = await renderTopicInvitationEmail(
      locale,
      {
        ...placeholders,
        topic_label: invitation.purpose_label.replace(/[\r\n]+/g, ' '),
        confirmation_url: `${origin}/marketing/confirm-topic?token=${invitation.id}&locale=${invitation.locale}`
      },
      sender.address,
      preferencesLink,
      invitation.signup_form_id ? signupConfirmationCopy[locale] : snapshot?.[locale]
    )
    return {
      ...payload,
      subject: email.subject,
      text: email.body,
      html: email.html
    }
  }
  const snapshot = job.copy!
  const email = renderMarketingEmail(selectEmail(snapshot, recipient.locale, fallback), snapshot.format, placeholders)
  const footer = marketingEmailFooter(recipient.locale, sender.sender_name, sender.address, footerLinks, mail.reason)
  if (email.html === undefined) {
    return { ...payload, subject: email.subject, text: email.body + '\n\n' + footer.text }
  }
  const locale = selectEmailLocale(snapshot, recipient.locale, fallback)
  const letter = await renderMarketingLetter({
    storeId: job.store_id,
    locale,
    copy: snapshot[locale],
    fallback: 'newsletter',
    subject: email.subject,
    bodyHtml: email.html,
    bodyText: email.body,
    footer
  })
  return { ...payload, subject: letter.subject, html: letter.html, text: letter.body }
}

async function eligible(tx: PoolClient, job: Job, recipient: Recipient) {
  if (job.kind === 'guide') {
    return recipient.status !== 'suppressed'
  }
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
    const [enrollment] = await rows<{
      state: string
      paused: boolean
      archived: boolean
      purpose_id: string | null
      is_wait: boolean | null
    }>(
      `SELECT e.state,w.paused,w.archived_at IS NOT NULL AS archived,
         v.purpose_id,v.steps->$2::integer->'action'->>'type'='wait' AS is_wait
       FROM marketing.enrollment e JOIN marketing.workflow w ON w.id=e.workflow_id
       JOIN marketing.workflow_version v ON v.workflow_id=e.workflow_id AND v.revision=e.revision
       WHERE e.id=$1 FOR SHARE OF w`,
      [job.enrollment_id, job.step],
      tx
    )
    if (
      enrollment?.state !== 'active' ||
      enrollment.archived ||
      !(await hasPurposePermission(tx, job.store_id, recipient.id, enrollment.purpose_id, job.id))
    ) {
      return false
    }
    return enrollment.paused ? 'paused' : enrollment.is_wait ? 'wait' : true
  }
  const [member] = await rows<{ purpose_id: string | null }>(
    `SELECT b.purpose_id FROM marketing.broadcast b WHERE b.id=$1 AND (b.segment_id IS NULL OR EXISTS (SELECT 1 FROM marketing.membership m WHERE m.segment_id=b.segment_id AND m.contact_id=$2))`,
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

async function prepare(id: string, sender: Sender | undefined, fallback: Locale) {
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
    if ((job.segment_id || allowed === 'wait') && job.enrollment_id && job.step !== null) {
      if (job.segment_id) {
        await addMembership(tx, job.store_id, job.contact_id, job.segment_id)
      }
      await tx.query("UPDATE marketing.delivery SET status='delivered',attempts=attempts+1 WHERE id=$1", [id])
      await queueWorkflowStep(tx, job.enrollment_id, job.step + 1)
      return true
    }
    if (!sender) {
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
      job.payload ??
      (await messagePayload(job, recipient, sender, fallback, typeof allowed === 'object' ? allowed : undefined))
    await tx.query(
      'UPDATE marketing.delivery SET payload=$2,first_attempt_at=COALESCE(first_attempt_at,now()) WHERE id=$1',
      [id, payload]
    )
    return payload
  })
}

export async function sendResendEmail(apiKey: string, id: string, payload: Payload) {
  const inline = payload.html ? inlineLetterImages(payload.html) : undefined
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': `marketing:${id}`
    },
    body: JSON.stringify({
      ...payload,
      ...(inline?.attachments.length
        ? {
            html: inline.html,
            attachments: inline.attachments.map((a) => ({
              filename: a.filename,
              content: a.content.toString('base64'),
              content_id: a.contentId,
              content_type: a.contentType
            }))
          }
        : {})
    }),
    signal: AbortSignal.timeout(7500)
  })
  if (!response.ok) {
    return { status: response.status }
  }
  const output = (await response.json()) as { id?: string }
  return output.id ? { id: output.id, status: response.status } : { status: 503 }
}
type SendResult = { id?: string; status: number; retryable?: boolean; error?: string }
type Send = (apiKey: string, id: string, payload: Payload) => Promise<SendResult>

export async function sendSmtpMarketingEmail(config: SmtpConfig, _id: string, payload: Payload): Promise<SendResult> {
  const inline = payload.html ? inlineLetterImages(payload.html) : undefined
  try {
    const sent = await sendSmtpEmail(config, {
      from: payload.from,
      to: payload.to,
      subject: payload.subject,
      text: payload.text,
      html: inline?.html ?? payload.html,
      headers: payload.headers,
      attachments: inline?.attachments
    })
    return { id: sent.id, status: 200 }
  } catch (error) {
    const info = describeSmtpError(error)
    return { status: info.code, retryable: info.retryable, error: info.message }
  }
}

export async function processDelivery(
  id: string,
  sender: Sender | undefined,
  apiKey: string,
  fallback: Locale,
  send?: Send
) {
  const payload = await prepare(id, sender, fallback)
  if (payload === true) {
    return true
  }
  if (!payload) {
    return false
  }
  const smtpConfig = !send && sender ? senderSmtpConfig(sender) : null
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
    const result: SendResult = smtpConfig
      ? await sendSmtpMarketingEmail(smtpConfig, id, job.payload ?? payload)
      : await (send ?? sendResendEmail)(apiKey, id, job.payload ?? payload).catch(() => ({
          status: 503,
          id: undefined
        }))
    if (result.id) {
      const nextStatus = smtpConfig ? 'delivered' : 'accepted'
      await tx.query(
        'UPDATE marketing.delivery SET status=$3,provider_id=$2,attempts=attempts+1,error=NULL WHERE id=$1',
        [id, result.id, nextStatus]
      )
      if (job.enrollment_id && job.step !== null) {
        await queueWorkflowStep(tx, job.enrollment_id, job.step + 1)
      }
      return true
    }
    const attempts = job.attempts + 1
    const retryable =
      (result.retryable ?? (result.status >= 500 || result.status === 429 || result.status === 409)) && attempts < 8
    const errorMessage = result.error ? `SMTP error: ${result.error}` : `Resend returned HTTP ${result.status}`
    await tx.query(
      'UPDATE marketing.delivery SET status=$2,attempts=$3,error=$4,due_at=now()+make_interval(mins => $5) WHERE id=$1',
      [id, retryable ? 'queued' : 'failed', attempts, errorMessage, Math.min(2 ** attempts, 60)]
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
  const apiKey = sender && senderProvider(sender) === 'resend' && sender.api_key ? senderCredentials(sender).apiKey : ''
  const jobs = await rows<{ id: string }>(
    `SELECT d.id FROM marketing.delivery d
     LEFT JOIN marketing.enrollment e ON e.id=d.enrollment_id
     LEFT JOIN marketing.workflow w ON w.id=e.workflow_id
     LEFT JOIN marketing.workflow_version v ON v.workflow_id=e.workflow_id AND v.revision=e.revision
     WHERE d.store_id=$1 AND d.status='queued' AND d.due_at<=now()
       AND (w.archived_at IS NOT NULL OR (
         ($2::boolean OR d.segment_id IS NOT NULL OR v.steps->d.step->'action'->>'type'='wait')
         AND (NOT COALESCE(w.paused,false) OR e.state<>'active')
       )) ORDER BY d.due_at,d.id LIMIT 40`,
    [storeId, !!sender]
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
  if (!sender || senderProvider(sender) !== 'resend' || !sender.api_key || !sender.webhook_secret) {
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
      const method = type === 'email.complained' ? 'complaint' : type === 'email.bounced' ? 'bounce' : 'provider'
      await stopContact(tx, id, 'suppressed', method)
    }
  })
  return { received: true }
}
