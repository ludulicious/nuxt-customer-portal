import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { isPortalDemo, rejectDemoAction } from '@nuxt-customer-portal/core/server/utils/demo'
import { marketingAdmin } from '../../../utils/access'
import { saveSender } from '../../../utils/sender'
import { senderSchema } from '../../../../shared/validation'

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  if (isPortalDemo()) {
    rejectDemoAction(event)
  }
  return saveSender(organizationId, parseInput(senderSchema, await readBody(event)))
})
