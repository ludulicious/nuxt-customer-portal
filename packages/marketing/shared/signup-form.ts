import type { Locale } from './types'

export function signupConsentText(locale: Locale, topic: string) {
  return locale === 'nl'
    ? `Met je aanmelding vraag je om e-mails over ${topic}.`
    : `By signing up, you’re asking to receive email about ${topic}.`
}
