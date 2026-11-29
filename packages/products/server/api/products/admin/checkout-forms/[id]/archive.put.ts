import { z } from 'zod'
import { admin } from '../../../../../utils/access'
import { setCheckoutFormArchived } from '../../../../../utils/checkout-forms'
import { parseInput } from '../../../../../utils/validation'

export default defineEventHandler(async (event) => {
  const { organizationId } = await admin(event)
  const { archived } = parseInput(z.object({ archived: z.boolean() }), await readBody(event))
  return setCheckoutFormArchived(organizationId, getRouterParam(event, 'id')!, archived)
})
