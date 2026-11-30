import { admin } from '../../../../utils/access'
import { previewCheckoutForm } from '../../../../utils/checkout-forms'

export default defineEventHandler(async (event) => {
  const { organizationId } = await admin(event)
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
  return previewCheckoutForm(organizationId, await readBody(event))
})
