import { brandedMail } from './branded-mail'
import { renderMarketingEmail } from './email-content'
import type { GuideMessage } from '../../shared/workspace'
import { marketingEmailExamples, type MarketingEmailValues } from '../../shared/email-placeholders'

function escapeHtml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}
export async function guideEmail(
  message: GuideMessage,
  values: MarketingEmailValues = marketingEmailExamples,
  subscription?: { url: string; topic: string }
) {
  const { locale, files, firstName } = message
  const email = renderMarketingEmail(message, 'markdown', { ...values, first_name: firstName })
  const button = 'Download'
  const label = subscription
    ? (locale === 'nl' ? 'Bevestig je inschrijving voor ' : 'Confirm your subscription to ') + subscription.topic
    : ''
  const action = files
    .map(
      (f) => '<p><a class="button" href="' + escapeHtml(f.url) + '">' + button + ' · ' + escapeHtml(f.name) + '</a></p>'
    )
    .join('')
  const confirmation = subscription
    ? '<p><a href="' + escapeHtml(subscription.url) + '">' + escapeHtml(label) + '</a></p>'
    : ''
  return {
    subject: email.subject,
    body: [
      email.body,
      ...files.map((f) => f.name + ' · ' + f.url),
      subscription ? label + ' · ' + subscription.url : ''
    ]
      .filter(Boolean)
      .join('\n\n'),
    html: await brandedMail(locale, email.subject, email.html + action + confirmation)
  }
}
