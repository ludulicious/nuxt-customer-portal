import { marketingAdmin } from '../../../../utils/access'
import { finishUpload } from '@nuxt-customer-portal/products/server/utils/storage'

export default defineEventHandler(async (event) =>
  finishUpload((await marketingAdmin(event)).organizationId, null, getRouterParam(event, 'id')!)
)
