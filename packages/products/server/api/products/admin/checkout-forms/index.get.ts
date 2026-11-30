import { admin } from '../../../../utils/access'
import { listCheckoutForms } from '../../../../utils/checkout-forms'

export default defineEventHandler(async (event) =>
  listCheckoutForms((await admin(event)).organizationId, getQuery(event))
)
