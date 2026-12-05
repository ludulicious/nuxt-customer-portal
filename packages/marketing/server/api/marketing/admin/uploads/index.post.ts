import { marketingAdmin } from '../../../../utils/access'
import { startUpload } from '@nuxt-customer-portal/products/server/utils/storage'

export default defineEventHandler(async (event) =>
  startUpload((await marketingAdmin(event)).organizationId, null, await readBody(event))
)
