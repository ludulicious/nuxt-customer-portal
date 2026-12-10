import { validateLayoutHtml } from '../../shared/template-html'
import { letterTemplateSchema } from '../../shared/letter-design'
import { visualStyleFieldSchema } from '../../shared/visual-styles'
import { baseUrl } from '@nuxt-customer-portal/products/server/utils/access'
import { z } from 'zod'
import type { EmailCopy } from '../../shared/validation'
import type { EmailSnapshot, Locale } from '../../shared/types'
import { marketingEmailPreviewSchema } from '../../shared/validation'
import { marketingEmailExamples, appointmentEmailExamples } from '../../shared/email-placeholders'
import { guideEmail } from './guide-email'
import { renderMarketingLetter } from './marketing-letter'
import { renderMarketingEmail, escapeMarkdown, marketingEmailFooter } from './email-content'
import { renderAppointmentWorkflowMessage } from './appointment-workflow-email'
import { senderSummary } from './sender'
import { resolvePortalEmailBranding } from '@nuxt-customer-portal/core/server/utils/portal-email'
import { fileLinks } from './files'
import { renderDescription } from '@nuxt-customer-portal/products/server/utils/markdown'

const visualStylePreviewSchema = z.object({
  html: z.string().trim().min(1).max(100_000),
  accent: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .nullable()
    .optional(),
  signature: z.string().trim().max(100).default(''),
  baseLayout: letterTemplateSchema.default('newsletter'),
  fields: z.array(visualStyleFieldSchema).max(20).default([])
})

export const letterProofSchema = marketingEmailPreviewSchema
  .safeExtend({
    templateHtml: z.string().trim().min(1).max(100_000).optional(),
    visualStyle: visualStylePreviewSchema.optional(),
    downloadFileIds: z
      .array(z.uuid())
      .max(100)
      .refine((ids) => new Set(ids).size === ids.length)
      .optional(),
    newsletter: z.string().max(120).optional()
  })
  .superRefine((value, ctx) => {
    const extraKeys = value.visualStyle?.fields.map((field) => field.key)
    if (value.templateHtml) {
      const issue = validateLayoutHtml(value.templateHtml, extraKeys)
      if (issue) {
        ctx.addIssue({ code: 'custom', path: ['templateHtml'], message: issue })
      }
    }
    if (value.visualStyle) {
      const issue = validateLayoutHtml(value.visualStyle.html, extraKeys)
      if (issue) {
        ctx.addIssue({ code: 'custom', path: ['visualStyle', 'html'], message: issue })
      }
    }
  })
  .refine((value) => value.kind !== 'topic-invitation' && !!value.subject.trim() && !!value.body.trim())
export async function proofLetter(storeId: string, input: z.infer<typeof letterProofSchema>) {
  const nl = input.locale === 'nl'
  if (input.kind === 'appointment') {
    return renderAppointmentWorkflowMessage(
      {
        storeId,
        email: appointmentEmailExamples.contact_email,
        copy: input,
        locale: input.locale,
        values: {
          ...appointmentEmailExamples,
          appointment_title: nl ? 'Online kennismaking' : 'Introductory call',
          appointment_date: nl ? 'Vrijdag 18 december om 10.00 uur' : 'Friday 18 December at 10:00'
        }
      },
      input.templateHtml
    )
  }
  const [sender, brand] = await Promise.all([senderSummary(storeId), resolvePortalEmailBranding()])
  const values = {
    ...marketingEmailExamples,
    sender_name: sender.name || brand.brandName,
    sender_email: sender.email || ''
  }
  if (input.downloadFileIds) {
    const files = input.downloadFileIds.length
      ? await fileLinks(storeId, input.downloadFileIds)
      : input.templateHtml
        ? [
            {
              name: nl ? 'voorbeeldbestand' : 'sample file',
              url: baseUrl() + '/marketing/examples/free-planning-guide.txt'
            }
          ]
        : []
    return guideEmail(
      storeId,
      { ...input, firstName: 'Alex', files },
      values,
      input.newsletter ? { topic: input.newsletter, url: 'https://example.test/confirm' } : undefined,
      input.templateHtml
    )
  }
  const email = renderMarketingEmail(input, 'markdown', values)
  const footerText = [
    sender.name || brand.brandName,
    sender.address,
    nl ? 'E-mailvoorkeuren beheren · Afmelden (voorbeeld)' : 'Manage preferences · Unsubscribe (example)'
  ]
    .filter(Boolean)
    .join('\n')
  return renderMarketingLetter(
    {
      storeId,
      locale: input.locale,
      copy: input,
      subject: email.subject,
      bodyText: email.body,
      bodyHtml: email.html || '',
      fallback: input.visualStyle?.baseLayout ?? 'newsletter',
      footer: { text: footerText, html: renderDescription(escapeMarkdown(footerText)) }
    },
    input.templateHtml,
    input.visualStyle
      ? {
          html: input.visualStyle.html,
          accent: input.visualStyle.accent ?? null,
          signature: input.visualStyle.signature,
          baseLayout: input.visualStyle.baseLayout,
          fields: input.visualStyle.fields
        }
      : undefined
  )
}

export async function previewMarketingEmail(
  storeId: string,
  copy: EmailCopy[Locale],
  locale: Locale,
  format: EmailSnapshot['format'],
  sender?: { sender_name: string; sender_email: string; address: string }
) {
  const values = {
    ...marketingEmailExamples,
    ...(sender ? { sender_name: sender.sender_name, sender_email: sender.sender_email } : {})
  }
  const email = renderMarketingEmail(copy, format, values)
  const footer = marketingEmailFooter(locale, values.sender_name, sender?.address ?? '100 Example Street', {
    preferences: 'https://example.test/preferences',
    unsubscribe: marketingEmailExamples.unsubscribe_url
  })
  if (email.html === undefined) {
    return { ...email, body: email.body + '\n\n' + footer.text }
  }
  return renderMarketingLetter({
    storeId,
    locale,
    copy,
    fallback: 'newsletter',
    subject: email.subject,
    bodyText: email.body,
    bodyHtml: email.html,
    footer
  })
}
