import { admin } from '../../../../../utils/access'
import { setProductCheckoutForm } from '../../../../../utils/checkout-forms'

export default defineEventHandler(async (event) =>
  setProductCheckoutForm((await admin(event)).organizationId, getRouterParam(event, 'id')!, await readBody(event))
)
