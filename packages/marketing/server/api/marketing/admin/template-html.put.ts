import { z } from 'zod'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { marketingAdmin } from '../../../utils/access'
import { saveEmailLayout } from '../../../utils/email-layouts'
import { layoutHtmlSchema } from '../../../../shared/template-html'
import { marketingEmailPreviewSchema } from '../../../../shared/validation'
import { letterDesignSchema, letterTemplateSchema } from '../../../../shared/letter-design'

const copy = z.object({
  subject: z.string().trim().min(1).max(180),
  body: z.string().trim().min(1).max(20000),
  design: letterDesignSchema.optional()
})
const schema = z
  .object({
    kind: letterTemplateSchema,
    html: layoutHtmlSchema.nullable(),
    content: z.object({ nl: copy.optional(), en: copy.optional() }).optional(),
    revision: z.int().nonnegative()
  })
  .superRefine((value, ctx) => {
    for (const locale of ['nl', 'en'] as const) {
      const letter = value.content?.[locale]
      if (!letter) {
        continue
      }
      const result = marketingEmailPreviewSchema.safeParse({
        ...letter,
        kind: value.kind === 'appointment' ? 'appointment' : 'marketing',
        locale
      })
      if (!result.success || (letter.design && letter.design.template !== value.kind)) {
        ctx.addIssue({ code: 'custom', path: ['content', locale], message: 'Invalid template content' })
      }
    }
  })

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  const { kind, html, revision, content } = parseInput(schema, await readBody(event))
  return saveEmailLayout(organizationId, kind, html, revision, content)
})
