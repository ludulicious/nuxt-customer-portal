import { z } from 'zod'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { marketingAdmin } from '../../../utils/access'
import { saveEmailLayout } from '../../../utils/email-layouts'
import { layoutHtmlSchema } from '../../../../shared/template-html'
import { letterTemplateSchema } from '../../../../shared/letter-design'

const schema = z.object({
  kind: letterTemplateSchema,
  html: layoutHtmlSchema.nullable(),
  revision: z.int().nonnegative()
})
export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  const { kind, html, revision } = parseInput(schema, await readBody(event))
  return saveEmailLayout(organizationId, kind, html, revision)
})
