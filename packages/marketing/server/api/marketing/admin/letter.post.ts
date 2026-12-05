import { z } from 'zod'
import { marketingAdmin } from '../../../utils/access'
import { senderRow } from '../../../utils/sender'
import { marketingEmailExamples } from '../../../../shared/email-placeholders'
import { guideEmail } from '../../../utils/guide-email'
import { brandedMail } from '../../../utils/branded-mail'
import { previewMarketingEmail } from '../../../utils/email-content'
import { previewAppointmentWorkflowEmail } from '../../../utils/appointment-workflow-email'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { marketingEmailPreviewSchema } from '../../../../shared/validation'

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  const sender = await senderRow(organizationId)
  const input = parseInput(
    marketingEmailPreviewSchema.safeExtend({
      fileNames: z.array(z.string().max(250)).max(100).optional(),
      newsletter: z.string().max(120).optional()
    }),
    await readBody(event)
  )
  if (input.fileNames) {
    return guideEmail(
      {
        ...input,
        files: input.fileNames.map((name) => ({ name, url: 'https://example.test/download' })),
        firstName: 'Alex'
      },
      sender
        ? { ...marketingEmailExamples, sender_name: sender.sender_name, sender_email: sender.sender_email }
        : undefined,
      input.newsletter ? { topic: input.newsletter, url: 'https://example.test/confirm' } : undefined
    )
  }
  const message =
    input.kind === 'appointment'
      ? previewAppointmentWorkflowEmail(input, input.locale)
      : previewMarketingEmail(input, input.locale, 'markdown', sender)
  return { ...message, html: await brandedMail(input.locale, message.subject, message.html ?? '') }
})
