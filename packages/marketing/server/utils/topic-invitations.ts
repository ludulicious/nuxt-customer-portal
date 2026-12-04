import { randomUUID } from 'node:crypto'
import { createError } from 'h3'
import type { PoolClient } from 'pg'
import { rows, transaction } from '@nuxt-customer-portal/products/server/utils/database'
import type { Contact, EmailPreferences, Locale } from '../../shared/types'
import { applyGrantedSources } from './consent'
import { requireOtherContact } from './contact-access'
import { recordConsentEvent } from './consent-history'
import { purposeLabel, requirePurpose } from './purposes'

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
    const invitationId = randomUUID()
    await tx.query(
      `INSERT INTO marketing.topic_invitation(id,store_id,contact_id,purpose_id,purpose_label,locale,invited_by,expires_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,now()+interval '48 hours')`,
      [
        invitationId,
        storeId,
        contactId,
        purposeId,
        purposeLabel(purpose.label, contact.locale),
        contact.locale,
        actorId
      ]
    )
    await tx.query(
      `INSERT INTO marketing.delivery(id,store_id,contact_id,dedupe_key,kind,topic_invitation_id,copy)
       VALUES($1,$2,$3,$4,'topic-invitation',$5,
         (SELECT copy FROM marketing.email_definition WHERE store_id=$2 AND id=$6 AND kind='topic-invitation'))`,
      [randomUUID(), storeId, contactId, `topic-invitation:${invitationId}`, invitationId, purpose.invitationEmailId]
    )
    return { queued: true }
  })
}

export async function getOpenTopicInvitation(id: string, tx?: PoolClient, requireLiveStore = false) {
  const [invitation] = await rows<TopicInvitation>(
    `SELECT i.id,i.store_id,i.contact_id,i.purpose_id,i.purpose_label,i.locale
     FROM marketing.topic_invitation i JOIN marketing.contact c ON c.store_id=i.store_id AND c.id=i.contact_id
     WHERE i.id=$1 AND i.expires_at>now() AND i.confirmed_at IS NULL AND i.revoked_at IS NULL
       AND c.status NOT IN ('unsubscribed','suppressed') AND (c.status<>'pending' OR c.withdrawn_at IS NULL)
       AND NOT EXISTS (
         SELECT 1 FROM marketing.permission p WHERE p.store_id=i.store_id AND p.contact_id=i.contact_id AND p.purpose_id=i.purpose_id
       )
       AND (NOT $2::boolean OR EXISTS(SELECT 1 FROM products.store s WHERE s.organization_id=i.store_id AND s.mode='live'))`,
    [id, requireLiveStore],
    tx
  )
  return invitation
}

export async function readTopicInvitation(id: string): Promise<EmailPreferences | null> {
  const invitation = await getOpenTopicInvitation(id)
  return invitation ? { topics: [{ id: invitation.purpose_id, label: invitation.purpose_label }] } : null
}

export async function confirmTopicInvitation(id: string) {
  return transaction(async (tx) => {
    // Match the contact lock used by checkout, unsubscribe, and delivery.
    await tx.query(
      `SELECT c.id FROM marketing.topic_invitation i
       JOIN marketing.contact c ON c.id=i.contact_id AND c.store_id=i.store_id WHERE i.id=$1 FOR UPDATE OF c`,
      [id]
    )
    const invitation = await getOpenTopicInvitation(id, tx)
    if (!invitation) {
      return { success: false }
    }
    await tx.query(
      'INSERT INTO marketing.permission(store_id,contact_id,purpose_id,granted_at) VALUES($1,$2,$3,statement_timestamp())',
      [invitation.store_id, invitation.contact_id, invitation.purpose_id]
    )
    await tx.query("UPDATE marketing.contact SET status='confirmed',confirmed_at=now() WHERE store_id=$1 AND id=$2", [
      invitation.store_id,
      invitation.contact_id
    ])
    await tx.query('UPDATE marketing.topic_invitation SET confirmed_at=now() WHERE id=$1', [invitation.id])
    await recordConsentEvent(tx, {
      storeId: invitation.store_id,
      contactId: invitation.contact_id,
      kind: 'confirmed',
      method: 'invitation',
      topic: invitation.purpose_label
    })
    await applyGrantedSources(tx, { id: invitation.contact_id, store_id: invitation.store_id })
    return { success: true }
  })
}
