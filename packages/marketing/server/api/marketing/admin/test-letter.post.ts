import { z } from 'zod'
import { createError } from 'h3'
import { getPortalEmailSettings, sendRenderedPortalEmail } from '@nuxt-customer-portal/core/server/utils/portal-email'
import { rateLimit } from '@nuxt-customer-portal/products/server/utils/access'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { liveMarketingEnabled, marketingAdmin } from '../../../utils/access'
import { senderRow, senderCredentials, senderSmtpConfig } from '../../../utils/sender'
import { letterProofSchema, proofLetter } from '../../../utils/letter-proof'
import { inlineLetterImages } from '../../../utils/marketing-letter'
import { sendResendEmail, sendSmtpMarketingEmail } from '../../../utils/delivery'

const schema = z.object({ letter: letterProofSchema, to: z.email().max(254), requestId: z.uuid() })
export default defineEventHandler(async (event) => {
  const { organizationId, session } = await marketingAdmin(event)
  if (!(await liveMarketingEnabled())) {
    throw createError({ statusCode: 403 })
  }
  const { letter, to, requestId } = parseInput(schema, await readBody(event))
  await rateLimit('marketing-proof:' + organizationId + ':' + session.user.id, 10)
  const result = await proofLetter(organizationId, letter)
  const subject = (letter.locale === 'nl' ? '[Proefmail] ' : '[Test] ') + result.subject
  const key = 'proof:' + organizationId + ':' + requestId
  const sender = await senderRow(organizationId)
  if (sender) {
    const smtp = senderSmtpConfig(sender)
    const payload = {
      from: sender.sender_name + ' <' + sender.sender_email + '>',
      to: [to],
      subject,
      text: result.body,
      html: result.html
    }
    const sent = smtp
      ? await sendSmtpMarketingEmail(smtp, key, payload)
      : await sendResendEmail(senderCredentials(sender).apiKey, key, payload)
    if (!sent.id) {
      throw createError({ statusCode: 502, message: 'Email provider did not accept the test' })
    }
    return { id: sent.id }
  }
  const settings = await getPortalEmailSettings()
  if (!settings.configured || !settings.fromEmail) {
    throw createError({ statusCode: 409, message: 'Configure an email sender' })
  }
  const sent = await sendRenderedPortalEmail({
    to,
    subject,
    text: result.body,
    ...inlineLetterImages(result.html),
    idempotencyKey: key
  })
  if (!sent?.id) {
    throw createError({ statusCode: 502, message: 'Email provider did not accept the test' })
  }
  return { id: sent.id }
})
