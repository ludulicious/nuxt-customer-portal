import { marketingAdmin } from '../../../../../utils/access'
import { uploadBunnyObject } from '@nuxt-customer-portal/products/server/utils/storage'

export default defineEventHandler(async (event) =>
  uploadBunnyObject(event, (await marketingAdmin(event)).organizationId, null, getRouterParam(event, 'id')!)
)
