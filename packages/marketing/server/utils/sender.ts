import { createError } from 'h3'
import { Resend } from 'resend'
import type { PoolClient } from 'pg'
import { rows } from '@nuxt-customer-portal/products/server/utils/database'
import { decryptPortalSecret, encryptPortalSecret } from '@nuxt-customer-portal/core/server/utils/portal-encryption'
import { defaultSmtpPort, parseSmtpSecurity } from '@nuxt-customer-portal/core/shared/smtp'
import { describeSmtpError, verifySmtpConnection, type SmtpConfig } from '@nuxt-customer-portal/core/server/utils/smtp'
import type { Sender } from '../../shared/types'
import type { SenderInput } from '../../shared/validation'

export interface SenderRow {
  provider?: string | null
  api_key: string | null
  webhook_secret: string | null
  smtp_host?: string | null
  smtp_port?: number | null
  smtp_security?: string | null
  smtp_username?: string | null
  smtp_password?: string | null
  sender_email: string
  sender_name: string
  address: string
}
const encryption = { purpose: 'marketing/resend' }
const smtpEncryption = { purpose: 'marketing/smtp' }

export const senderProvider = (row?: SenderRow | null): 'resend' | 'smtp' =>
  row?.provider === 'smtp' ? 'smtp' : 'resend'

export const senderRow = async (storeId: string, tx?: PoolClient) =>
  (await rows<SenderRow>('SELECT * FROM marketing.settings WHERE store_id=$1', [storeId], tx))[0]

export async function senderSummary(storeId: string): Promise<Sender> {
  const row = await senderRow(storeId)
  const provider = senderProvider(row)
  const security = parseSmtpSecurity(row?.smtp_security)
  const smtp = {
    host: row?.smtp_host ?? '',
    port: row?.smtp_port ?? defaultSmtpPort(security),
    security,
    username: row?.smtp_username ?? '',
    hasPassword: Boolean(row?.smtp_password)
  }
  const hasApiKey = Boolean(row?.api_key)
  const hasWebhookSecret = Boolean(row?.webhook_secret)
  const configured = Boolean(row && (provider === 'smtp' ? smtp.host && smtp.port : hasApiKey && hasWebhookSecret))
  return {
    configured,
    provider,
    email: row?.sender_email ?? '',
    name: row?.sender_name ?? '',
    address: row?.address ?? '',
    hasApiKey,
    hasWebhookSecret,
    smtp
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

export async function saveSender(
  storeId: string,
  input: SenderInput,
  verifySmtp: (config: SmtpConfig) => Promise<void> = verifySmtpConnection
) {
  const existing = await senderRow(storeId)
  if (input.provider === 'smtp') {
    const host = input.smtpHost?.trim()
    const security = parseSmtpSecurity(input.smtpSecurity)
    const port = input.smtpPort ?? defaultSmtpPort(security)
    if (!host || !port) {
      throw createError({ statusCode: 400, message: 'An SMTP host and port are required' })
    }
    const username = input.smtpUsername?.trim() || null
    const rawPassword = input.smtpPassword?.trim()
    const password =
      input.clearSmtpPassword || !username
        ? undefined
        : rawPassword
          ? rawPassword
          : existing?.smtp_password
            ? decryptPortalSecret(existing.smtp_password, smtpEncryption)
            : undefined
    try {
      await verifySmtp({ host, port, security, username: username || undefined, password })
    } catch (error) {
      const detail = describeSmtpError(error).message
      throw createError({
        statusCode: 422,
        message: detail ? `Could not connect to the SMTP server: ${detail}` : 'Could not connect to the SMTP server'
      })
    }
    const encryptedPassword =
      input.clearSmtpPassword || !username
        ? null
        : rawPassword
          ? encryptPortalSecret(rawPassword, smtpEncryption)
          : (existing?.smtp_password ?? null)
    await rows(
      `INSERT INTO marketing.settings(
         store_id,provider,api_key,webhook_secret,smtp_host,smtp_port,smtp_security,smtp_username,smtp_password,sender_email,sender_name,address
       ) VALUES($1,'smtp',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       ON CONFLICT(store_id) DO UPDATE SET
         provider='smtp',smtp_host=$4,smtp_port=$5,smtp_security=$6,smtp_username=$7,smtp_password=$8,
         sender_email=$9,sender_name=$10,address=$11`,
      [
        storeId,
        existing?.api_key ?? null,
        existing?.webhook_secret ?? null,
        host,
        port,
        security,
        username,
        encryptedPassword,
        input.email,
        input.name,
        input.address
      ]
    )
    return senderSummary(storeId)
  }

  const apiKey = input.apiKey || (existing?.api_key ? decryptPortalSecret(existing.api_key, encryption) : undefined)
  if (!apiKey || (!input.webhookSecret && !existing?.webhook_secret)) {
    throw createError({ statusCode: 400, message: 'A Resend API key and webhook signing secret are required' })
  }
  const domain = input.email.split('@')[1]
  if (!(await verifyDomain(new Resend(apiKey), domain!))) {
    throw createError({ statusCode: 422, message: 'Verify the dedicated marketing sender domain in Resend' })
  }
  await rows(
    `INSERT INTO marketing.settings(store_id,provider,api_key,webhook_secret,sender_email,sender_name,address)
     VALUES($1,'resend',$2,$3,$4,$5,$6)
     ON CONFLICT(store_id) DO UPDATE SET
       provider='resend',api_key=$2,webhook_secret=$3,sender_email=$4,sender_name=$5,address=$6`,
    [
      storeId,
      encryptPortalSecret(apiKey, encryption),
      input.webhookSecret ? encryptPortalSecret(input.webhookSecret, encryption) : existing!.webhook_secret!,
      input.email,
      input.name,
      input.address
    ]
  )
  return senderSummary(storeId)
}

export function senderCredentials(row: SenderRow) {
  if (!row.api_key || !row.webhook_secret) {
    throw new Error('Resend marketing sender credentials are not configured')
  }
  return {
    apiKey: decryptPortalSecret(row.api_key, encryption),
    webhookSecret: decryptPortalSecret(row.webhook_secret, encryption)
  }
}

export function senderSmtpConfig(row: SenderRow): SmtpConfig | null {
  if (senderProvider(row) !== 'smtp' || !row.smtp_host || !row.smtp_port) {
    return null
  }
  const security = parseSmtpSecurity(row.smtp_security)
  const username = row.smtp_username || undefined
  const password = username && row.smtp_password ? decryptPortalSecret(row.smtp_password, smtpEncryption) : undefined
  return {
    host: row.smtp_host,
    port: row.smtp_port,
    security,
    username,
    password
  }
}
