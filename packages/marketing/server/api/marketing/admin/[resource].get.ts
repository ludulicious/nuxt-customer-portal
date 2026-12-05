import { z } from 'zod'
import { appointmentWorkflowProducts } from '../../../utils/appointment-workflows'
import { syncClientContacts } from '../../../utils/client-contacts'
import { marketingAdmin } from '../../../utils/access'
import { listSignupFormOptions } from '../../../utils/signup-forms'
import { contactActor, isOwnContact } from '../../../utils/contact-access'
import {
  checkoutTriggerForms,
  listBroadcasts,
  listContacts,
  listDeliveries,
  listMarketingEmails,
  listMarketingEmailOptions,
  listPurposes,
  listSegments,
  listSequences,
  listSignupForms,
  listWorkflows,
  marketingOptions
} from '../../../utils/repository'
import { contactListSchema, pageSchema, purposeListSchema, workflowListSchema } from '../../../../shared/validation'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { checkoutFormLanguages } from '@nuxt-customer-portal/products/server/utils/checkout-forms'

export default defineEventHandler(async (event) => {
  const { organizationId, session } = await marketingAdmin(event)
  const q = parseInput(pageSchema, getQuery(event))
  switch (getRouterParam(event, 'resource')) {
    case 'appointment-products':
      return { products: await appointmentWorkflowProducts(organizationId) }
    case 'checkout-trigger-forms':
      return checkoutTriggerForms(organizationId)
    case 'signup-form-options':
      return listSignupFormOptions(organizationId)
    case 'signup-forms':
      return listSignupForms(organizationId, q)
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
      const { email } = await contactActor(session.user)
      await syncClientContacts(organizationId)
      const result = await listContacts(organizationId, contactQuery)
      return {
        ...result,
        items: result.items.map((contact) => ({ ...contact, isSelf: isOwnContact(contact.email, email) }))
      }
    }
    case 'segments':
      return listSegments(organizationId, q)
    case 'workflows':
      return listWorkflows(organizationId, parseInput(workflowListSchema, getQuery(event)))
    case 'sequences':
      return listSequences(organizationId, parseInput(workflowListSchema, getQuery(event)))
    case 'broadcasts':
      return listBroadcasts(organizationId, q)
    case 'deliveries':
      return listDeliveries(organizationId, {
        ...q,
        ...parseInput(
          z.object({
            status: z.enum(['failed', 'queued', 'accepted', 'delivered', 'skipped']).optional(),
            broadcast: z.uuid().optional(),
            internal: z.stringbool().optional()
          }),
          getQuery(event)
        )
      })
    case 'options':
      return marketingOptions(organizationId)
    default:
      throw createError({ statusCode: 404 })
  }
})
