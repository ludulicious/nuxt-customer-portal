import { renderPortalEmail } from '@nuxt-customer-portal/core/server/utils/portal-email'
import type { Locale } from '../../shared/types'

const text = { subject: '{{subject_line}}', body: '{{message_html}}', footer: '' }
export async function brandedMail(locale: Locale, subject: string, body: string) {
  const result = await renderPortalEmail({
    moduleId: 'marketing',
    locale,
    definition: {
      id: 'workspace-mail',
      labelKey: 'marketing.title',
      defaults: { nl: text, en: text },
      placeholders: [
        { key: 'subject_line', labelKey: 'marketing.subject', example: 'Hello' },
        { key: 'message_html', labelKey: 'marketing.message', example: 'Welcome' }
      ]
    },
    text,
    values: { subject_line: subject, message_html: body }
  })
  return result.html
}
