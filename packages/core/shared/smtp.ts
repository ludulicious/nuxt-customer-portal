import { z } from 'zod'

export type EmailProvider = 'RESEND' | 'SMTP'
export type SmtpSecurity = 'STARTTLS' | 'TLS' | 'NONE'

export interface SmtpSettingsSummary {
  host: string
  port: number
  security: SmtpSecurity
  username: string
  hasPassword: boolean
}

export interface SmtpSettingsInput {
  host?: string
  port?: number
  security?: SmtpSecurity
  username?: string
  password?: string
  clearPassword?: boolean
}

export const emailProviderSchema = z.enum(['RESEND', 'SMTP'])
export const smtpSecuritySchema = z.enum(['STARTTLS', 'TLS', 'NONE'])

export const smtpHostSchema = z
  .string()
  .trim()
  .min(1)
  .max(255)
  .regex(/^[a-zA-Z0-9._:-]+$/, 'Enter a valid SMTP host')

export const smtpPortSchema = z.coerce.number().int().min(1).max(65535)

export const defaultSmtpPort = (security: SmtpSecurity): number => {
  if (security === 'TLS') {
    return 465
  }
  if (security === 'NONE') {
    return 25
  }
  return 587
}

export const parseSmtpSecurity = (value?: string | null): SmtpSecurity => {
  const normalized = value?.trim().toUpperCase()
  if (normalized === 'TLS' || normalized === 'SSL' || normalized === 'TRUE') {
    return 'TLS'
  }
  if (normalized === 'NONE' || normalized === 'PLAIN') {
    return 'NONE'
  }
  return 'STARTTLS'
}
