import { renderPortalEmail } from '@nuxt-customer-portal/core/server/utils/portal-email'
import type { PortalEmailDefinition } from '@nuxt-customer-portal/core/shared/types/feature'
import { renderDescription } from '@nuxt-customer-portal/products/server/utils/markdown'
import type { TopicInvitationEmailValues } from '../../shared/email-placeholders'
import type { EmailSnapshot, Locale } from '../../shared/types'
import { marketingEmailFooter, renderMarketingEmail } from './email-content'

const defaultCopy = {
  en: {
    subject: 'Confirm your subscription to {{topic_label}}',
    body: `{{#if contact_name}}Hi {{contact_name}},{{else}}Hi there,{{/if}}

We’d love to keep you in the loop about **{{topic_label}}**. If that sounds good, confirm below and we’ll send you updates about this topic.

<a class="button" href="{{confirmation_url}}">Yes, keep me updated</a>

The link is valid for 48 hours. If you’d rather skip these updates, you can simply ignore this email.

Thanks for your interest!`
  },
  nl: {
    subject: 'Bevestig je aanmelding voor {{topic_label}}',
    body: `{{#if contact_name}}Hoi {{contact_name}},{{else}}Hoi,{{/if}}

We houden je graag op de hoogte van **{{topic_label}}**. Lijkt je dat leuk? Bevestig dan hieronder je aanmelding. Daarna sturen we je updates over dit onderwerp.

<a class="button" href="{{confirmation_url}}">Ja, houd me op de hoogte</a>

De link is 48 uur geldig. Ontvang je liever geen updates? Dan kun je deze e-mail gewoon negeren.

Bedankt voor je interesse!`
  }
}
export const signupConfirmationCopy = {
  en: {
    subject: 'Confirm your signup for {{topic_label}}',
    body: 'Thanks for signing up for **{{topic_label}}**. Confirm your email address to complete your signup.\n\n<a class="button" href="{{confirmation_url}}">Confirm my email</a>\n\nThe link is valid for 48 hours.'
  },
  nl: {
    subject: 'Bevestig je aanmelding voor {{topic_label}}',
    body: 'Bedankt voor je aanmelding voor **{{topic_label}}**. Bevestig je e-mailadres om je aanmelding af te ronden.\n\n<a class="button" href="{{confirmation_url}}">Bevestig mijn e-mailadres</a>\n\nDe link is 48 uur geldig.'
  }
}

const shellText = { subject: '{{subject_line}}', body: '{{invitation_message}}', footer: '' }
const definition: PortalEmailDefinition = {
  id: 'topic-invitation',
  labelKey: 'marketing.emailKinds.topic-invitation',
  placeholders: [
    { key: 'subject_line', labelKey: 'marketing.subject', example: 'Confirm your subscription' },
    { key: 'invitation_message', labelKey: 'marketing.message', example: 'Would you like to receive these updates?' }
  ],
  defaults: { en: shellText, nl: shellText }
}

export async function renderTopicInvitationEmail(
  locale: Locale,
  values: TopicInvitationEmailValues,
  mailingAddress: string,
  preferencesUrl: string,
  copy: EmailSnapshot[Locale] = defaultCopy[locale]
) {
  const email = renderMarketingEmail(copy, 'markdown', values)
  const confirm = locale === 'nl' ? 'Bevestig je aanmelding' : 'Confirm your subscription'
  const confirmationHref = values.confirmation_url.replaceAll('&', '&amp;')
  const hasConfirmationLink = email.html?.includes(`href="${confirmationHref}"`)
  // Previously saved invitation copy can rely on the automatic confirmation link.
  const confirmation = hasConfirmationLink ? '' : renderDescription(`[${confirm}](${values.confirmation_url})`)
  const footer = marketingEmailFooter(locale, values.sender_name, mailingAddress, {
    preferences: preferencesUrl,
    unsubscribe: values.unsubscribe_url
  })
  const { html } = await renderPortalEmail({
    moduleId: 'marketing',
    definition,
    locale,
    text: shellText,
    values: {
      subject_line: email.subject,
      invitation_message: `${email.html}${confirmation}<hr>${footer.html}`
    }
  })
  const actionText = hasConfirmationLink ? '' : `\n\n${confirm}: ${values.confirmation_url}`
  const messageText = email.body.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (anchor, attributes, label) => {
    const url = /\bhref\s*=\s*(["'])(.*?)\1/i.exec(attributes)?.[2]
    return url === values.confirmation_url ? `${label}: ${url}` : anchor
  })
  return {
    subject: email.subject,
    body: `${messageText}${actionText}\n\n${footer.text}`,
    html
  }
}
