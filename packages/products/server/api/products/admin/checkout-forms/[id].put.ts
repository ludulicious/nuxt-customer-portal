import { admin } from '../../../../utils/access'
import { saveCheckoutForm } from '../../../../utils/checkout-forms'

export default defineEventHandler(async (event) =>
  saveCheckoutForm((await admin(event)).organizationId, await readBody(event), getRouterParam(event, 'id')!)
)
