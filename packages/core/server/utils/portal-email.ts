import { renderEmailTemplate, validateEmailTemplateSyntax } from '../../shared/email-template'
import {
  defaultSmtpPort,
  parseSmtpSecurity,
  type EmailProvider,
  type SmtpSettingsInput,
  type SmtpSettingsSummary
} from '../../shared/smtp'
import { isPortalDemo, rejectDemoAction } from './demo'
import { createHash } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { createError } from 'h3'
import { Resend } from 'resend'
import { marked } from 'marked'
import type {
  PortalEmailDefinition,
  PortalEmailLocale,
  PortalEmailText
} from '@nuxt-customer-portal/core/shared/types/feature'
import { portalEmailSettings } from '@nuxt-customer-portal/core/server/db/schema/auth-schema'
import { db, pool } from './db'
import {
  decryptLegacyDotSecret,
  decryptPortalSecret,
  encryptPortalSecret,
  isPortalSecretCiphertext,
  PortalEncryptionConfigurationError
} from './portal-encryption'
import { sendSmtpEmail, verifySmtpConnection, type SmtpConfig } from './smtp'

export type PortalEmailTextOverrides = Record<string, Partial<PortalEmailText>>

export interface PortalEmailSettingsInput {
  provider?: EmailProvider
  apiKey?: string
  smtp?: SmtpSettingsInput
  fromName: string
  fromEmail: string
  defaultLocale: PortalEmailLocale
  htmlTemplate: string | null
  textOverrides: PortalEmailTextOverrides
  definitions?: Array<{ moduleId: string; definition: PortalEmailDefinition }>
}

export interface PortalEmailAttachment {
  filename: string
  content: Buffer
  contentType?: string
  contentId?: string
}

const TEMPLATE_PLACEHOLDERS = new Set([
  'subject',
  'brand_name',
  'brand_logo',
  'brand_logo_light',
  'brand_logo_dark',
  'brand_icon_light',
  'brand_icon_dark',
  'brand_tagline',
  'brand_primary_color',
  'body',
  'footer',
  'current_year'
])
const placeholderPattern = /{{\s*([a-z0-9_]+)\s*}}/gi
const senderPattern = /^\s*([^<>]+?)\s*<\s*([^<>]+)\s*>\s*$/

export const renderPortalEmailMarkdown = (value: string) =>
  marked.parse(value, { async: false, breaks: true, gfm: true }) as string

const parseSender = (value = '') => {
  const match = value.match(senderPattern)
  return match ? { fromName: match[1]!.trim(), fromEmail: match[2]!.trim() } : { fromName: '', fromEmail: value.trim() }
}

type PortalEmailBranding = {
  brandName: string
  brandTagline: string
  brandLogoLight: string
  brandLogoDark: string
  brandIconLight: string
  brandIconDark: string
  primaryColor: string
}

export const resolvePortalEmailBranding = async (): Promise<PortalEmailBranding> => {
  const config = useRuntimeConfig()
  const fallback = {
    brandName: String(config.portalEmail?.brandName || 'Nuxt Customer Portal'),
    brandTagline: String(config.portalEmail?.brandTagline || ''),
    brandLogoLight: String(config.portalEmail?.brandLogoLight || config.portalEmail?.brandLogo || ''),
    brandLogoDark: String(config.portalEmail?.brandLogoDark || config.portalEmail?.brandLogo || ''),
    brandIconLight: String(config.portalEmail?.brandIconLight || ''),
    brandIconDark: String(config.portalEmail?.brandIconDark || ''),
    primaryColor: /^#[0-9a-f]{6}$/i.test(String(config.portalEmail?.primaryColor))
      ? String(config.portalEmail.primaryColor)
      : '#0ea5e9'
  }
  if (config.portalEmail?.brandingSource !== 'portal-settings') {
    return fallback
  }
  const result = await pool.query<{
    portal_name: string | null
    tagline: string | null
    logo_light: string | null
    logo_dark: string | null
    mark_light: string | null
    mark_dark: string | null
    primary_light: string | null
  }>(`SELECT
    settings->'branding'->>'portalName' AS portal_name,
    settings->'branding'->>'tagline' AS tagline,
    settings->'branding'->>'logoLight' AS logo_light,
    settings->'branding'->>'logoDark' AS logo_dark,
    settings->'branding'->>'markLight' AS mark_light,
    settings->'branding'->>'markDark' AS mark_dark,
    settings->'appearance'->>'primaryLight' AS primary_light
    FROM saas_configuration.portal_settings WHERE id=true`)
  const branding = result.rows[0]
  return {
    brandName: branding?.portal_name || fallback.brandName,
    brandTagline: branding?.tagline || fallback.brandTagline,
    brandLogoLight: branding?.logo_light || fallback.brandLogoLight,
    brandLogoDark: branding?.logo_dark || fallback.brandLogoDark,
    brandIconLight: branding?.mark_light || fallback.brandIconLight,
    brandIconDark: branding?.mark_dark || fallback.brandIconDark,
    primaryColor: /^#[0-9a-f]{6}$/i.test(branding?.primary_light || '')
      ? branding!.primary_light!
      : fallback.primaryColor
  }
}

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!
  )

export const renderBrandAsset = (value: string, brandName: string, sourceOverride?: string) => {
  if (!value || !/^(data:image\/(png|jpeg|webp);base64,|https?:\/\/)/i.test(value)) {
    return ''
  }
  return `<img src="${escapeHtml(sourceOverride || value)}" alt="${escapeHtml(brandName)}" style="display:block;max-width:220px;max-height:72px;margin:0 auto 12px" />`
}

const inlineBrandAsset = (
  value: string,
  brandName: string,
  contentId: string,
  attachments: PortalEmailAttachment[]
) => {
  const match = value.match(/^data:image\/(png|jpeg|webp);base64,([a-z0-9+/=\s]+)$/i)
  if (!match) {
    return renderBrandAsset(value, brandName)
  }
  const subtype = match[1]!.toLowerCase()
  const extension = subtype === 'jpeg' ? 'jpg' : subtype
  attachments.push({
    filename: `${contentId}.${extension}`,
    content: Buffer.from(match[2]!.replace(/\s/g, ''), 'base64'),
    contentType: `image/${subtype}`,
    contentId
  })
  return renderBrandAsset(value, brandName, `cid:${contentId}`)
}

const emailEncryption = {
  purpose: 'portal/email',
  overrides: [{ env: 'PORTAL_EMAIL_ENCRYPTION_KEY', format: 'sha256' as const }]
}

export const encryptPortalEmailSecret = (value: string) => {
  try {
    return encryptPortalSecret(value, emailEncryption)
  } catch (error) {
    if (error instanceof PortalEncryptionConfigurationError) {
      throw createError({
        statusCode: 503,
        statusMessage: 'Email credential encryption is not configured correctly',
        data: { code: 'EMAIL_ENCRYPTION_CONFIGURATION', message: error.message },
        cause: error
      })
    }
    throw error
  }
}

export const decryptPortalEmailSecret = (value: string) => {
  try {
    return isPortalSecretCiphertext(value)
      ? decryptPortalSecret(value, emailEncryption)
      : decryptLegacyDotSecret(value, emailEncryption.overrides)
  } catch (error) {
    if (error instanceof Error && (/^Configure /.test(error.message) || /^Retain /.test(error.message))) {
      throw error
    }
    throw new Error('Stored email credential could not be decrypted', { cause: error })
  }
}

export const validatePortalEmailTemplate = (template: string) => {
  const found = [...template.matchAll(placeholderPattern)].map((match) => match[1]!)
  if (!found.includes('body')) {
    throw createError({ statusCode: 422, message: 'The email template must contain {{body}}' })
  }
  try {
    validateEmailTemplateSyntax(template, TEMPLATE_PLACEHOLDERS, 'template')
  } catch (error) {
    throw createError({ statusCode: 422, message: error instanceof Error ? error.message : 'Invalid email template' })
  }
}

export const validatePortalEmailText = (definition: PortalEmailDefinition, text: PortalEmailText) => {
  const allowed = new Set([...definition.placeholders.map((item) => item.key), 'brand_name'])
  for (const value of [text.subject, text.body, text.footer ?? '']) {
    try {
      validateEmailTemplateSyntax(value, allowed, definition.id)
    } catch (error) {
      throw createError({ statusCode: 422, message: error instanceof Error ? error.message : 'Invalid email text' })
    }
  }
}

const defaultTemplate = async () => {
  const config = useRuntimeConfig()
  const storage = config.portalEmail?.templateStorage || 'assets:portal-core'
  const template = await useStorage(storage).getItem<string>('email-template.html')
  if (!template) {
    throw new Error('Default portal email template could not be loaded')
  }
  return template
}

const readRow = async () => {
  const [row] = await db.select().from(portalEmailSettings).where(eq(portalEmailSettings.id, true)).limit(1)
  return row ?? null
}

const environmentSmtp = () => {
  const host = process.env.SMTP_HOST?.trim() || ''
  const security = parseSmtpSecurity(process.env.SMTP_SECURITY || process.env.SMTP_SECURE)
  const parsedPort = Number(process.env.SMTP_PORT)
  const port =
    Number.isInteger(parsedPort) && parsedPort >= 1 && parsedPort <= 65535 ? parsedPort : defaultSmtpPort(security)
  const username = process.env.SMTP_USER?.trim() || ''
  const password = process.env.SMTP_PASS || ''
  return { host, port, security, username, password }
}

const resolveProvider = (row: Awaited<ReturnType<typeof readRow>>): EmailProvider => {
  if (row) {
    return row.provider === 'SMTP' ? 'SMTP' : 'RESEND'
  }
  return !process.env.RESEND_API_KEY && process.env.SMTP_HOST?.trim() ? 'SMTP' : 'RESEND'
}

export const getPortalEmailSettings = async () => {
  const row = await readRow()
  const projectTemplate = await defaultTemplate()
  const provider = resolveProvider(row)
  const envSmtp = environmentSmtp()
  const environmentSender = parseSender(
    provider === 'SMTP'
      ? process.env.SMTP_FROM_EMAIL || process.env.RESEND_FROM_EMAIL
      : process.env.RESEND_FROM_EMAIL || process.env.SMTP_FROM_EMAIL
  )
  const smtpSecurity = parseSmtpSecurity(row?.smtpSecurity ?? (!row ? envSmtp.security : null))
  const smtp: SmtpSettingsSummary = {
    host: row?.smtpHost ?? (!row ? envSmtp.host : ''),
    port: row?.smtpPort ?? (!row ? envSmtp.port : defaultSmtpPort(smtpSecurity)),
    security: smtpSecurity,
    username: row?.smtpUsername ?? (!row ? envSmtp.username : ''),
    hasPassword: Boolean(row?.encryptedSmtpPassword || (!row && envSmtp.password))
  }
  const hasResendKey = Boolean(row?.encryptedApiKey || process.env.RESEND_API_KEY)
  return {
    provider,
    configured: provider === 'SMTP' ? Boolean(smtp.host && smtp.port) : hasResendKey,
    keyLastFour: row?.keyLastFour ?? (process.env.RESEND_API_KEY?.slice(-4) || null),
    smtp,
    fromName: row?.fromName ?? environmentSender.fromName,
    fromEmail: row?.fromEmail ?? environmentSender.fromEmail,
    defaultLocale: row?.defaultLocale === 'nl' ? ('nl' as const) : ('en' as const),
    htmlTemplate: row?.htmlTemplate?.trim() || projectTemplate,
    usingProjectTemplate: !row?.htmlTemplate?.trim(),
    textOverrides: (row?.textOverrides ?? {}) as PortalEmailTextOverrides,
    updatedAt: row?.updatedAt.toISOString() ?? null
  }
}

export const savePortalEmailSettings = async (userId: string, input: PortalEmailSettingsInput) => {
  const template = input.htmlTemplate?.trim() || null
  if (template) {
    validatePortalEmailTemplate(template)
  }
  for (const item of input.definitions ?? []) {
    for (const locale of ['en', 'nl'] as const) {
      const override = input.textOverrides[`${item.moduleId}.${item.definition.id}.${locale}`]
      if (override) {
        validatePortalEmailText(item.definition, { ...item.definition.defaults[locale], ...override })
      }
    }
  }
  const key = input.apiKey?.trim()
  const existing = await readRow()
  const provider: EmailProvider = input.provider ?? (existing?.provider === 'SMTP' ? 'SMTP' : 'RESEND')
  const smtpInput = input.smtp
  const smtpHost = smtpInput ? smtpInput.host?.trim() || null : (existing?.smtpHost ?? null)
  const smtpSecurity = smtpInput
    ? (smtpInput.security ?? parseSmtpSecurity(existing?.smtpSecurity))
    : (existing?.smtpSecurity ?? null)
  const smtpPort = smtpInput
    ? (smtpInput.port ?? existing?.smtpPort ?? defaultSmtpPort(parseSmtpSecurity(smtpSecurity)))
    : (existing?.smtpPort ?? null)
  const smtpUsername = smtpInput ? smtpInput.username?.trim() || null : (existing?.smtpUsername ?? null)
  const rawSmtpPassword = smtpInput?.password?.trim()
  const encryptedSmtpPassword = smtpInput
    ? smtpInput.clearPassword || !smtpUsername
      ? null
      : rawSmtpPassword
        ? encryptPortalEmailSecret(rawSmtpPassword)
        : (existing?.encryptedSmtpPassword ?? null)
    : (existing?.encryptedSmtpPassword ?? null)

  if (provider === 'SMTP' && (!smtpHost || !smtpPort)) {
    throw createError({ statusCode: 422, message: 'Enter an SMTP host and port' })
  }

  const values = {
    provider,
    encryptedApiKey: key ? encryptPortalEmailSecret(key) : (existing?.encryptedApiKey ?? null),
    keyFingerprint: key ? createHash('sha256').update(key).digest('hex') : (existing?.keyFingerprint ?? null),
    keyLastFour: key ? key.slice(-4) : (existing?.keyLastFour ?? null),
    smtpHost,
    smtpPort,
    smtpSecurity,
    smtpUsername,
    encryptedSmtpPassword,
    fromName: input.fromName.trim() || null,
    fromEmail: input.fromEmail.trim().toLowerCase() || null,
    defaultLocale: input.defaultLocale,
    htmlTemplate: template,
    textOverrides: input.textOverrides,
    configuredById: userId,
    updatedAt: new Date()
  }
  await db
    .insert(portalEmailSettings)
    .values({ id: true, ...values })
    .onConflictDoUpdate({
      target: portalEmailSettings.id,
      set: values
    })
  return getPortalEmailSettings()
}

export const resetPortalEmailTemplate = async (userId: string) => {
  const current = await getPortalEmailSettings()
  return savePortalEmailSettings(userId, {
    fromName: current.fromName,
    fromEmail: current.fromEmail,
    defaultLocale: current.defaultLocale,
    htmlTemplate: null,
    textOverrides: current.textOverrides
  })
}

type ProviderConfiguration =
  | { provider: 'RESEND'; apiKey: string; fromEmail: string; fromName: string }
  | { provider: 'SMTP'; smtp: SmtpConfig; fromEmail: string; fromName: string }

const providerConfiguration = async (): Promise<ProviderConfiguration> => {
  const row = await readRow()
  const provider = resolveProvider(row)
  const environmentSender = parseSender(
    provider === 'SMTP'
      ? process.env.SMTP_FROM_EMAIL || process.env.RESEND_FROM_EMAIL
      : process.env.RESEND_FROM_EMAIL || process.env.SMTP_FROM_EMAIL
  )
  const fromEmail = row?.fromEmail || environmentSender.fromEmail
  const fromName = row?.fromName || environmentSender.fromName
  if (provider === 'SMTP') {
    const envSmtp = environmentSmtp()
    const host = row?.smtpHost || (!row ? envSmtp.host : '')
    const security = parseSmtpSecurity(row?.smtpSecurity ?? (!row ? envSmtp.security : null))
    const port = row?.smtpPort ?? (!row ? envSmtp.port : defaultSmtpPort(security))
    const username = row?.smtpUsername || (!row ? envSmtp.username : '')
    const password = row?.encryptedSmtpPassword
      ? decryptPortalEmailSecret(row.encryptedSmtpPassword)
      : !row && envSmtp.password
        ? envSmtp.password
        : undefined
    if (!host || !port || !fromEmail) {
      throw new Error('Portal email provider is not configured')
    }
    return {
      provider: 'SMTP',
      smtp: { host, port, security, username: username || undefined, password },
      fromEmail,
      fromName
    }
  }
  const apiKey = row?.encryptedApiKey ? decryptPortalEmailSecret(row.encryptedApiKey) : process.env.RESEND_API_KEY
  if (!apiKey || !fromEmail) {
    throw new Error('Portal email provider is not configured')
  }
  return { provider: 'RESEND', apiKey, fromEmail, fromName }
}

export const getPortalEmailProviderStatus = async () => {
  if (isPortalDemo()) {
    rejectDemoAction()
  }
  const settings = await getPortalEmailSettings()
  if (!settings.configured) {
    return { ...settings, verifiedDomains: [] as string[], connectionOk: false }
  }
  const provider = await providerConfiguration()
  if (provider.provider === 'SMTP') {
    await verifySmtpConnection(provider.smtp)
    return {
      ...settings,
      verifiedDomains: [] as string[],
      connectionOk: true
    }
  }
  const { data, error } = await new Resend(provider.apiKey).domains.list({ limit: 100 })
  if (error) {
    throw new Error(error.message)
  }
  return {
    ...settings,
    verifiedDomains: data.data
      .filter((item) => item.status === 'verified' && item.capabilities.sending === 'enabled')
      .map((item) => item.name.toLowerCase()),
    connectionOk: true
  }
}

export const renderPortalEmail = async (input: {
  moduleId: string
  definition: PortalEmailDefinition
  locale?: string
  values: Record<string, string>
  text?: PortalEmailText
  htmlTemplate?: string
  inlineBrandAssets?: boolean
}) => {
  const [settings, branding] = await Promise.all([getPortalEmailSettings(), resolvePortalEmailBranding()])
  const locale: PortalEmailLocale = input.locale === 'nl' ? 'nl' : input.locale === 'en' ? 'en' : settings.defaultLocale
  const key = `${input.moduleId}.${input.definition.id}.${locale}`
  const text = { ...input.definition.defaults[locale], ...settings.textOverrides[key], ...input.text }
  validatePortalEmailText(input.definition, text)
  const brandName = branding.brandName
  const messageValues = { ...input.values, brand_name: brandName }
  const allowed = new Set([...input.definition.placeholders.map((item) => item.key), 'brand_name'])
  const subject = renderEmailTemplate(text.subject, messageValues, allowed)
  const bodySource = renderEmailTemplate(text.body, messageValues, allowed)
  const footerSource = renderEmailTemplate(text.footer ?? '', messageValues, allowed)
  const body = renderPortalEmailMarkdown(bodySource)
  const footer = renderPortalEmailMarkdown(footerSource)
  const htmlTemplate = input.htmlTemplate ?? settings.htmlTemplate
  validatePortalEmailTemplate(htmlTemplate)
  const inlineAttachments: PortalEmailAttachment[] = []
  const brandAsset = (value: string, key: string) =>
    input.inlineBrandAssets && htmlTemplate.includes(`{{${key}}}`)
      ? inlineBrandAsset(value, brandName, `portal-${key.replaceAll('_', '-')}`, inlineAttachments)
      : renderBrandAsset(value, brandName)
  const html = renderEmailTemplate(
    htmlTemplate,
    {
      subject: escapeHtml(subject),
      brand_name: escapeHtml(brandName),
      brand_logo: brandAsset(branding.brandLogoLight || branding.brandLogoDark, 'brand_logo'),
      brand_logo_light: brandAsset(branding.brandLogoLight, 'brand_logo_light'),
      brand_logo_dark: brandAsset(branding.brandLogoDark, 'brand_logo_dark'),
      brand_icon_light: brandAsset(branding.brandIconLight, 'brand_icon_light'),
      brand_icon_dark: brandAsset(branding.brandIconDark, 'brand_icon_dark'),
      brand_tagline: escapeHtml(branding.brandTagline),
      brand_primary_color: branding.primaryColor,
      body,
      footer,
      current_year: String(new Date().getFullYear())
    },
    TEMPLATE_PLACEHOLDERS
  )
  return {
    locale,
    subject,
    body,
    footer,
    html,
    inlineAttachments,
    text: `${body.replace(/<[^>]+>/g, ' ')}\n\n${footer.replace(/<[^>]+>/g, ' ')}`
  }
}

export const sendPortalEmail = async (input: {
  moduleId: string
  definition: PortalEmailDefinition
  locale?: string
  values: Record<string, string>
  to: string
  cc?: string[]
  text?: PortalEmailText
  htmlTemplate?: string
  fromEmail?: string
  fromName?: string
  attachments?: PortalEmailAttachment[]
  idempotencyKey?: string
  subjectPrefix?: string
}) => {
  if (isPortalDemo()) {
    rejectDemoAction()
  }
  const rendered = await renderPortalEmail({ ...input, inlineBrandAssets: true })
  const subject = `${input.subjectPrefix ?? ''}${rendered.subject}`
  const data = await sendRenderedPortalEmail({
    ...input,
    subject,
    html: rendered.html,
    text: rendered.text,
    attachments: [...rendered.inlineAttachments, ...(input.attachments ?? [])]
  })
  return { ...data, rendered: { ...rendered, subject } }
}

export const sendRenderedPortalEmail = async (input: {
  to: string
  cc?: string[]
  subject: string
  text: string
  html: string
  fromEmail?: string
  fromName?: string
  attachments?: PortalEmailAttachment[]
  idempotencyKey?: string
}) => {
  if (isPortalDemo()) {
    rejectDemoAction()
  }
  const provider = await providerConfiguration()
  const fromEmail = input.fromEmail || provider.fromEmail
  const fromName = input.fromName || provider.fromName
  const from = fromName ? `${fromName.replace(/[<>\r\n]/g, '')} <${fromEmail}>` : fromEmail
  if (provider.provider === 'SMTP') {
    return sendSmtpEmail(provider.smtp, {
      from,
      to: [input.to],
      cc: input.cc?.length ? input.cc : undefined,
      subject: input.subject,
      html: input.html,
      text: input.text,
      attachments: input.attachments
    })
  }
  const { data, error } = await new Resend(provider.apiKey).emails.send(
    {
      from,
      to: [input.to],
      cc: input.cc?.length ? input.cc : undefined,
      subject: input.subject,
      html: input.html,
      text: input.text,
      attachments: input.attachments
    },
    input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : undefined
  )
  if (error) {
    throw new Error(error.message)
  }
  return data
}

export const retrievePortalEmail = async (providerMessageId: string) => {
  if (isPortalDemo()) {
    rejectDemoAction()
  }
  const provider = await providerConfiguration()
  if (provider.provider === 'SMTP') {
    return null
  }
  const { data, error } = await new Resend(provider.apiKey).emails.get(providerMessageId)
  if (error) {
    throw new Error(error.message)
  }
  return data
}
