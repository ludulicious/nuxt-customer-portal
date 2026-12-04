import { appointmentWorkflowProducts } from '../../../utils/appointment-workflows'
import { syncClientContacts } from '../../../utils/client-contacts'
import { marketingAdmin } from '../../../utils/access'
import {
  checkoutTriggerForms,
  listBroadcasts,
  listContacts,
  listDeliveries,
  listMarketingEmails,
  listMarketingEmailOptions,
  listPurposes,
  listSegments,
  listWorkflows,
  marketingOptions
} from '../../../utils/repository'
import { contactListSchema, pageSchema, purposeListSchema } from '../../../../shared/validation'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { checkoutFormLanguages } from '@nuxt-customer-portal/products/server/utils/checkout-forms'

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  const q = parseInput(pageSchema, getQuery(event))
  switch (getRouterParam(event, 'resource')) {
    case 'appointment-products':
      return { products: await appointmentWorkflowProducts(organizationId) }
    case 'checkout-trigger-forms':
      return checkoutTriggerForms(organizationId)
    case 'emails':
      return listMarketingEmails(organizationId, q)
    case 'email-options':
      return listMarketingEmailOptions(organizationId)
    case 'email-settings':
      return checkoutFormLanguages(organizationId)
    case 'purposes':
      return listPurposes(organizationId, parseInput(purposeListSchema, getQuery(event)))
    case 'contacts': {
      const contactQuery = parseInput(contactListSchema, getQuery(event))
      await syncClientContacts(organizationId)
      return listContacts(organizationId, contactQuery)
    }
    case 'segments':
      return listSegments(organizationId, q)
    case 'workflows':
      return listWorkflows(organizationId, q)
    case 'broadcasts':
      return listBroadcasts(organizationId, q)
    case 'deliveries':
      return listDeliveries(organizationId, q)
    case 'options':
      return marketingOptions(organizationId)
    default:
      throw createError({ statusCode: 404 })
  }
})
