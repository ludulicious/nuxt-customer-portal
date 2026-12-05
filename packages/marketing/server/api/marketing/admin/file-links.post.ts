import { marketingAdmin } from '../../../utils/access'
import { fileLinks } from '../../../utils/files'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { fileSelectionSchema } from '../../../../shared/workspace'

export default defineEventHandler(async (event) =>
  fileLinks((await marketingAdmin(event)).organizationId, parseInput(fileSelectionSchema, await readBody(event)))
)
