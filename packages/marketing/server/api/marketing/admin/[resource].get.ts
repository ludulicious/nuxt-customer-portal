import { marketingAdmin } from '../../../utils/access'
import {
  checkoutTriggerForms,
  listBroadcasts,
  listContacts,
  listDeliveries,
  listMarketingEmails,
  listMarketingEmailOptions,
  listSegments,
  listWorkflows,
  marketingOptions
} from '../../../utils/repository'
import { pageSchema } from '../../../../shared/validation'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { checkoutFormLanguages } from '@nuxt-customer-portal/products/server/utils/checkout-forms'

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  const q = parseInput(pageSchema, getQuery(event))
  switch (getRouterParam(event, 'resource')) {
    case 'checkout-trigger-forms':
      return checkoutTriggerForms(organizationId)
    case 'emails':
      return listMarketingEmails(organizationId, q)
    case 'email-options':
      return listMarketingEmailOptions(organizationId)
    case 'email-settings':
      return checkoutFormLanguages(organizationId)
    case 'contacts':
      return listContacts(organizationId, q)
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
