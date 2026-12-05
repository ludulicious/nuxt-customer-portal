import { createError } from 'h3'
import type { PoolClient } from 'pg'
import { rows } from '@nuxt-customer-portal/products/server/utils/database'
import type { Contact } from '../../shared/types'

export async function contactActor(sessionUser: { id: string; email?: string }) {
  const { id } = sessionUser
  const email =
    sessionUser.email || (await rows<{ email: string }>('SELECT email FROM public."user" WHERE id=$1', [id]))[0]?.email
  if (!email) {
    throw createError({ statusCode: 403, message: 'A signed-in email is required to manage contacts' })
  }
  return { id, email }
}

export function isOwnContact(contactEmail: string, actorEmail?: string) {
  return actorEmail?.trim().toLowerCase() === contactEmail.trim().toLowerCase()
}

export function requireOtherContact(contactEmail: string, actorEmail?: string) {
  if (isOwnContact(contactEmail, actorEmail)) {
    throw createError({ statusCode: 403, message: 'You cannot edit your own contact', data: { code: 'SELF_CONTACT' } })
  }
}

export async function lockContact(tx: PoolClient, storeId: string, contactId: string, actorEmail?: string) {
  const [contact] = await rows<Pick<Contact, 'email' | 'status'>>(
    'SELECT email,status FROM marketing.contact WHERE store_id=$1 AND id=$2 FOR UPDATE',
    [storeId, contactId],
    tx
  )
  if (!contact) {
    throw createError({ statusCode: 404, message: 'Marketing contact not found' })
  }
  requireOtherContact(contact.email, actorEmail)
  return contact
}
