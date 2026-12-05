import { randomUUID } from 'node:crypto'
import type { FormAnswerSnapshot } from '@nuxt-customer-portal/core/shared/forms'
import { createError } from 'h3'
import type { PoolClient } from 'pg'
import { rows, transaction } from '@nuxt-customer-portal/products/server/utils/database'
import type { Contact, EmailPreferences, Locale } from '../../shared/types'
import { applyGrantedSources } from './consent'
import { requireOtherContact } from './contact-access'
import { recordConsentEvent } from './consent-history'
import { purposeLabel, requirePurpose } from './purposes'
import { enroll } from './repository'

interface InvitationContact {
  id: string
  email: string
  locale: Locale
  status: Contact['status']
  withdrawn_at: Date | null
}

interface TopicInvitation {
  id: string
  store_id: string
  contact_id: string
  purpose_id: string
  purpose_label: string
  locale: Locale
  signup_form_id: string | null
  signup_workflow_ids: string[]
}

export async function createTopicInvitation(
  tx: PoolClient,
  input: {
    storeId: string
    contactId: string
    purposeId: string
    label: string
    locale: Locale
    invitedBy?: string
    invitationEmailId?: string | null
    signup?: { formId: string; workflowIds: string[]; wording: string; answers: FormAnswerSnapshot[] }
  }
) {
  const { storeId, contactId, purposeId, signup } = input
  const invitationId = randomUUID()
  await tx.query(
    `INSERT INTO marketing.topic_invitation
      (id,store_id,contact_id,purpose_id,purpose_label,locale,invited_by,expires_at,
       signup_form_id,signup_workflow_ids,signup_wording,signup_answers)
     VALUES($1,$2,$3,$4,$5,$6,$7,now()+interval '48 hours',$8,$9,$10,$11)`,
    [
      invitationId,
      storeId,
      contactId,
      purposeId,
      input.label,
      input.locale,
      input.invitedBy ?? null,
      signup?.formId ?? null,
      signup?.workflowIds ?? [],
      signup?.wording ?? null,
      signup ? JSON.stringify(signup.answers) : null
    ]
  )
  return invitationId
}

export async function queueTopicConfirmation(tx: PoolClient, input: Parameters<typeof createTopicInvitation>[1]) {
  const { storeId, contactId } = input
  const invitationId = await createTopicInvitation(tx, input)
  await tx.query(
    `INSERT INTO marketing.delivery(id,store_id,contact_id,dedupe_key,kind,topic_invitation_id,copy)
     VALUES($1,$2,$3,$4,'topic-invitation',$5,
       (SELECT copy FROM marketing.email_definition WHERE store_id=$2 AND id=$6 AND kind='topic-invitation'))`,
    [
      randomUUID(),
      storeId,
      contactId,
      `topic-invitation:${invitationId}`,
      invitationId,
      input.invitationEmailId ?? null
    ]
  )
}

function inviteConflict(code: string, message: string): never {
  throw createError({ statusCode: 409, message, data: { code } })
}

export async function inviteContactToTopic(
  storeId: string,
  contactId: string,
  purposeId: string,
  actorId: string,
  actorEmail?: string
) {
  return transaction(async (tx) => {
    const [contact] = await rows<InvitationContact>(
      'SELECT id,email,locale,status,withdrawn_at FROM marketing.contact WHERE store_id=$1 AND id=$2 FOR UPDATE',
      [storeId, contactId],
      tx
    )
    if (!contact) {
      throw createError({ statusCode: 404, message: 'Marketing contact not found' })
    }
    requireOtherContact(contact.email, actorEmail)
    const purpose = await requirePurpose(storeId, purposeId, tx)
    const [liveStore] = await rows(
      "SELECT 1 FROM products.store WHERE organization_id=$1 AND mode='live'",
      [storeId],
      tx
    )
    if (!liveStore) {
      inviteConflict('INVITE_LIVE_STORE', 'Use a live store to send topic invitations')
    }
    const [permission] = await rows<{ active: boolean }>(
      `SELECT granted_at IS NOT NULL AND (withdrawn_at IS NULL OR granted_at>withdrawn_at) AS active
       FROM marketing.permission WHERE store_id=$1 AND contact_id=$2 AND purpose_id=$3`,
      [storeId, contactId, purposeId],
      tx
    )
    if (permission?.active) {
      inviteConflict('INVITE_ALREADY_CONFIRMED', 'This contact already confirmed the topic')
    }
    if (
      permission ||
      contact.status === 'unsubscribed' ||
      contact.status === 'suppressed' ||
      (contact.status === 'pending' && contact.withdrawn_at)
    ) {
      inviteConflict('INVITE_UNAVAILABLE', 'This contact cannot receive this invitation')
    }
    const [pending] = await rows(
      `SELECT 1 FROM marketing.topic_invitation
       WHERE store_id=$1 AND contact_id=$2 AND purpose_id=$3 AND confirmed_at IS NULL AND revoked_at IS NULL AND expires_at>now()
       UNION ALL
       SELECT 1 FROM marketing.source s JOIN marketing.contact c ON c.store_id=s.store_id AND c.id=s.contact_id
       WHERE s.store_id=$1 AND s.contact_id=$2 AND s.purpose_id=$3 AND NOT s.processed AND c.confirmation_expires_at>now()
       LIMIT 1`,
      [storeId, contactId, purposeId],
      tx
    )
    if (pending) {
      return { queued: false }
    }
    await queueTopicConfirmation(tx, {
      storeId,
      contactId,
      purposeId,
      label: purposeLabel(purpose.label, contact.locale),
      locale: contact.locale,
      invitedBy: actorId,
      invitationEmailId: purpose.invitationEmailId
    })
    return { queued: true }
  })
}

export async function getOpenTopicInvitation(id: string, tx?: PoolClient, requireLiveStore = false) {
  const [invitation] = await rows<TopicInvitation>(
    `SELECT i.id,i.store_id,i.contact_id,i.purpose_id,i.purpose_label,i.locale,i.signup_form_id,i.signup_workflow_ids
     FROM marketing.topic_invitation i JOIN marketing.contact c ON c.store_id=i.store_id AND c.id=i.contact_id
     WHERE i.id=$1 AND i.expires_at>now() AND i.confirmed_at IS NULL AND i.revoked_at IS NULL
       AND c.status<>'suppressed'
       AND (
         (i.signup_form_id IS NULL AND c.status<>'unsubscribed' AND (c.status<>'pending' OR c.withdrawn_at IS NULL))
         OR (i.signup_form_id IS NOT NULL AND (c.withdrawn_at IS NULL OR c.withdrawn_at<i.created_at))
       )
       AND NOT EXISTS (
         SELECT 1 FROM marketing.permission p WHERE p.store_id=i.store_id AND p.contact_id=i.contact_id
           AND p.purpose_id=i.purpose_id
           AND (i.signup_form_id IS NULL OR p.withdrawn_at>=i.created_at)
       )
       AND (NOT $2::boolean OR EXISTS(SELECT 1 FROM products.store s WHERE s.organization_id=i.store_id AND s.mode='live'))`,
    [id, requireLiveStore],
    tx
  )
  return invitation
}

export async function readTopicInvitation(id: string): Promise<EmailPreferences | null> {
  const invitation = await getOpenTopicInvitation(id)
  return invitation
    ? {
        topics: [{ id: invitation.purpose_id, label: invitation.purpose_label }],
        ...(invitation.signup_form_id ? { fromSignup: true } : {})
      }
    : null
}

export async function confirmTopicInvitation(id: string) {
  return transaction(async (tx) => {
    // Match the contact lock used by checkout, unsubscribe, and delivery.
    await tx.query(
      `SELECT c.id FROM marketing.topic_invitation i
       JOIN marketing.contact c ON c.id=i.contact_id AND c.store_id=i.store_id WHERE i.id=$1 FOR UPDATE OF c`,
      [id]
    )
    const invitation = await getOpenTopicInvitation(id, tx, true)
    if (!invitation) {
      return { success: false }
    }
    const grant = await tx.query(
      `INSERT INTO marketing.permission(store_id,contact_id,purpose_id,granted_at) VALUES($1,$2,$3,statement_timestamp())
       ON CONFLICT (contact_id,purpose_id) DO UPDATE SET granted_at=EXCLUDED.granted_at
       WHERE marketing.permission.granted_at IS NULL OR marketing.permission.withdrawn_at>=marketing.permission.granted_at`,
      [invitation.store_id, invitation.contact_id, invitation.purpose_id]
    )
    await tx.query("UPDATE marketing.contact SET status='confirmed',confirmed_at=now() WHERE store_id=$1 AND id=$2", [
      invitation.store_id,
      invitation.contact_id
    ])
    await tx.query('UPDATE marketing.topic_invitation SET confirmed_at=now() WHERE id=$1', [invitation.id])
    if (grant.rowCount || invitation.signup_form_id) {
      await recordConsentEvent(tx, {
        storeId: invitation.store_id,
        contactId: invitation.contact_id,
        kind: 'confirmed',
        method: invitation.signup_form_id ? 'signup-form' : 'invitation',
        topic: invitation.purpose_label
      })
    }
    await applyGrantedSources(tx, { id: invitation.contact_id, store_id: invitation.store_id })
    for (const workflowId of invitation.signup_workflow_ids) {
      await enroll(tx, invitation.store_id, invitation.contact_id, workflowId, invitation.purpose_id)
    }
    return { success: true }
  })
}
