import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { marketingAdmin } from '../../../../utils/access'
import { saveSegment, saveWorkflow } from '../../../../utils/repository'
import { idSchema, namedSchema, workflowSchema } from '../../../../../shared/validation'

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  const id = parseInput(idSchema, getRouterParam(event, 'id'))
  const body = await readBody(event)
  switch (getRouterParam(event, 'resource')) {
    case 'segments':
      return saveSegment(organizationId, parseInput(namedSchema, body).name, id)
    case 'workflows':
      return saveWorkflow(organizationId, parseInput(workflowSchema, body), id)
    default:
      throw createError({ statusCode: 404 })
  }
})
