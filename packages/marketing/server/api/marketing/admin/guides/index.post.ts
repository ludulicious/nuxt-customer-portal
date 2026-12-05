import { marketingAdmin } from '../../../../utils/access'
import { saveGuide } from '../../../../utils/guides'
import { guideSchema } from '../../../../../shared/workspace'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'

export default defineEventHandler(async (event) =>
  saveGuide((await marketingAdmin(event)).organizationId, parseInput(guideSchema, await readBody(event)))
)
