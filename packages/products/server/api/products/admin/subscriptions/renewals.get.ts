import { z } from 'zod'
import { renewalFilters } from '../../../../../shared/subscription-renewals'
import { admin, getStore } from '../../../../utils/access'
import { parseInput } from '../../../../utils/validation'
import { renewalReport } from '../../../../utils/subscription-renewals'

const filters = renewalFilters.safeExtend({
  subscription: z.string().min(1).max(200).optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1)
})
export default defineEventHandler(async (event) => {
  await admin(event)
  const { mode } = await getStore()
  return renewalReport(mode, parseInput(filters, getQuery(event)))
})
