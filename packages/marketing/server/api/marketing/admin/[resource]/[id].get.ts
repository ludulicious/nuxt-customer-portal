import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import { marketingResourceSchema } from '../../../../../shared/records'
import { idSchema } from '../../../../../shared/validation'
import { marketingAdmin } from '../../../../utils/access'
import { contactActor, isOwnContact } from '../../../../utils/contact-access'
import { getMarketingRecord } from '../../../../utils/repository'

export default defineEventHandler(async (event) => {
  const { organizationId, session } = await marketingAdmin(event)
  const resource = parseInput(marketingResourceSchema, getRouterParam(event, 'resource'))
  const id = parseInput(idSchema, getRouterParam(event, 'id'))
  if (resource === 'contacts') {
    const [contact, { email }] = await Promise.all([
      getMarketingRecord(organizationId, resource, id),
      contactActor(session.user)
    ])
    return { resource, record: { ...contact, isSelf: isOwnContact(contact.email, email) } }
  }
  return { resource, record: await getMarketingRecord(organizationId, resource, id) }
})
