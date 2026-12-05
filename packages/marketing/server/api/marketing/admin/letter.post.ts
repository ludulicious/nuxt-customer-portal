import { marketingAdmin } from '../../../utils/access'
import { letterProofSchema, proofLetter } from '../../../utils/letter-proof'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  return proofLetter(organizationId, parseInput(letterProofSchema, await readBody(event)))
})
