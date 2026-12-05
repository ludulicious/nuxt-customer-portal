import { marketingAdmin } from '../../../utils/access'
import { saveMarketingStyle } from '../../../utils/template-style'
import { templateStyleSchema } from '../../../../shared/letter-design'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'

export default defineEventHandler(async (event) =>
  saveMarketingStyle(
    (await marketingAdmin(event)).organizationId,
    parseInput(templateStyleSchema, await readBody(event))
  )
)
