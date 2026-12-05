import { createError } from 'h3'
import { Resend } from 'resend'
import type { PoolClient } from 'pg'
import { rows } from '@nuxt-customer-portal/products/server/utils/database'
import { decryptPortalSecret, encryptPortalSecret } from '@nuxt-customer-portal/core/server/utils/portal-encryption'
import type { SenderInput } from '../../shared/validation'

interface SenderRow {
  api_key: string
  webhook_secret: string
  sender_email: string
  sender_name: string
  address: string
}
const encryption = { purpose: 'marketing/resend' }
export const senderRow = async (storeId: string, tx?: PoolClient) =>
  (await rows<SenderRow>('SELECT * FROM marketing.settings WHERE store_id=$1', [storeId], tx))[0]

export async function senderSummary(storeId: string) {
  const row = await senderRow(storeId)
  return {
    configured: !!row,
    email: row?.sender_email ?? '',
    name: row?.sender_name ?? '',
    address: row?.address ?? ''
  }
}

async function verifyDomain(provider: Resend, domain: string) {
  let after: string | undefined
  do {
    const response = await provider.domains.list({ limit: 100, ...(after ? { after } : {}) })
    if (response.error) {
      throw createError({ statusCode: 422, message: 'Resend could not verify the sending domain' })
    }
    const domains = response.data?.data ?? []
    if (domains.some((item) => item.name === domain && item.status === 'verified')) {
      return true
    }
    after = response.data?.has_more ? domains.at(-1)?.id : undefined
  } while (after)
  return false
}

export async function saveSender(storeId: string, input: SenderInput) {
  const existing = await senderRow(storeId)
  const apiKey = input.apiKey || (existing && decryptPortalSecret(existing.api_key, encryption))
  if (!apiKey || (!input.webhookSecret && !existing)) {
    throw createError({ statusCode: 400, message: 'A Resend API key and webhook signing secret are required' })
  }
  const domain = input.email.split('@')[1]
  if (!(await verifyDomain(new Resend(apiKey), domain!))) {
    throw createError({ statusCode: 422, message: 'Verify the dedicated marketing sender domain in Resend' })
  }
  await rows(
    `INSERT INTO marketing.settings(store_id,api_key,webhook_secret,sender_email,sender_name,address) VALUES($1,$2,$3,$4,$5,$6)
     ON CONFLICT(store_id) DO UPDATE SET api_key=$2,webhook_secret=$3,sender_email=$4,sender_name=$5,address=$6`,
    [
      storeId,
      encryptPortalSecret(apiKey, encryption),
      input.webhookSecret ? encryptPortalSecret(input.webhookSecret, encryption) : existing!.webhook_secret,
      input.email,
      input.name,
      input.address
    ]
  )
  return senderSummary(storeId)
}
export function senderCredentials(row: SenderRow) {
  return {
    apiKey: decryptPortalSecret(row.api_key, encryption),
    webhookSecret: decryptPortalSecret(row.webhook_secret, encryption)
  }
}
