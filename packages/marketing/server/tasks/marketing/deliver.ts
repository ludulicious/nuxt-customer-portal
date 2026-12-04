import { rows } from '@nuxt-customer-portal/products/server/utils/database'
import { syncClientContacts } from '../../utils/client-contacts'
import { collectCompletedOrderConsents } from '../../utils/consent'
import { processMarketingDeliveries } from '../../utils/delivery'
import { liveMarketingEnabled } from '../../utils/access'
import type { Locale } from '../../../shared/types'

export default defineTask({
  meta: {
    name: 'marketing:deliver',
    description: 'Process completed order opt-ins and queued marketing workflow actions and emails'
  },
  async run() {
    if (!(await liveMarketingEnabled())) {
      return { result: { collected: 0, accepted: 0 } }
    }
    const [store] = await rows<{ organization_id: string; default_locale: Locale; has_sender: boolean }>(
      `SELECT s.organization_id,s.default_locale,m.store_id IS NOT NULL AS has_sender
       FROM products.store s LEFT JOIN marketing.settings m ON m.store_id=s.organization_id WHERE s.id=true`
    )
    if (!store) {
      return { result: { collected: 0, accepted: 0 } }
    }
    if (store.has_sender) {
      await syncClientContacts(store.organization_id)
    }
    const collected = store.has_sender ? await collectCompletedOrderConsents(store.organization_id) : 0
    const accepted = await processMarketingDeliveries(store.organization_id, store.default_locale)
    return { result: { collected, accepted } }
  }
})
