import { savePurpose } from '../../../../utils/purposes'
import { saveSignupForm } from '../../../../utils/signup-forms'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { marketingAdmin } from '../../../../utils/access'
import { saveMarketingEmail, saveSegment, saveWorkflow, saveWorkflowDraft } from '../../../../utils/repository'
import {
  idSchema,
  marketingEmailSchema,
  purposeSchema,
  namedSchema,
  signupFormSchema,
  workflowSaveSchema,
  workflowDraftSchema
} from '../../../../../shared/validation'

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  const id = parseInput(idSchema, getRouterParam(event, 'id'))
  const body = await readBody(event)
  switch (getRouterParam(event, 'resource')) {
    case 'signup-forms':
      return saveSignupForm(organizationId, parseInput(signupFormSchema, body), id)
    case 'purposes':
      return savePurpose(organizationId, parseInput(purposeSchema, body), id)
    case 'emails':
      return saveMarketingEmail(organizationId, parseInput(marketingEmailSchema, body), id)
    case 'segments':
      return saveSegment(organizationId, parseInput(namedSchema, body).name, id)
    case 'workflows':
      return body?.draft === true
        ? saveWorkflowDraft(organizationId, parseInput(workflowDraftSchema, body), id)
        : saveWorkflow(organizationId, parseInput(workflowSaveSchema, body), id)
    default:
      throw createError({ statusCode: 404 })
  }
})
