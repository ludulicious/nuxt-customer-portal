import type { EmailProvider, SmtpSettingsSummary } from '@nuxt-customer-portal/core/shared/smtp'
import type { PortalEmailLocale, PortalEmailText } from '@nuxt-customer-portal/core/shared/types/feature'

export type PortalEmailSettings = {
  provider: EmailProvider
  configured: boolean
  keyLastFour: string | null
  smtp: SmtpSettingsSummary
  fromName: string
  fromEmail: string
  defaultLocale: PortalEmailLocale
  htmlTemplate: string
  usingProjectTemplate: boolean
  textOverrides: Record<string, Partial<PortalEmailText>>
  updatedAt: string | null
}
