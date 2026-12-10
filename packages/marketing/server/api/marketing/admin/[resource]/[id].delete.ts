import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { idSchema, workflowDeleteSchema } from '../../../../../shared/validation'
import { marketingAdmin } from '../../../../utils/access'
import { deleteWorkflow } from '../../../../utils/workflow-lifecycle'

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  if (getRouterParam(event, 'resource') !== 'workflows') {
    throw createError({ statusCode: 404 })
  }
  const id = parseInput(idSchema, getRouterParam(event, 'id'))
  const { name } = parseInput(workflowDeleteSchema, await readBody(event))
  return deleteWorkflow(organizationId, id, name)
})
