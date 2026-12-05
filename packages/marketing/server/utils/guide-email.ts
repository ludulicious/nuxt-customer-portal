import { renderMarketingLetter } from './marketing-letter'
import { renderMarketingEmail, escapeMarkdown } from './email-content'
import type { GuideMessage } from '../../shared/workspace'
import { marketingEmailExamples, type MarketingEmailValues } from '../../shared/email-placeholders'
import { renderDescription } from '@nuxt-customer-portal/products/server/utils/markdown'

export async function guideEmail(
  storeId: string,
  message: GuideMessage,
  values: MarketingEmailValues = marketingEmailExamples,
  subscription?: { url: string; topic: string },
  previewHtml?: string
) {
  const { locale, files, firstName } = message
  const email = renderMarketingEmail(message, 'markdown', { ...values, first_name: firstName })
  const label =
    subscription &&
    (locale === 'nl' ? 'Bevestig je inschrijving voor ' : 'Confirm your subscription to ') + subscription.topic
  return renderMarketingLetter(
    {
      storeId,
      locale,
      copy: message,
      fallback: 'download',
      files,
      subject: email.subject,
      bodyHtml: email.html || '',
      bodyText: email.body,
      footer:
        subscription && label
          ? {
              text: label + ' · ' + subscription.url,
              html: renderDescription('[' + escapeMarkdown(label) + '](' + subscription.url + ')')
            }
          : undefined
    },
    previewHtml
  )
}
