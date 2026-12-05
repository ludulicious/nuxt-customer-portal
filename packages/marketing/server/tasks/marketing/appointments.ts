import { planningOrderIntegration } from '@nuxt-customer-portal/products/server/utils/contracts'
import { rows } from '@nuxt-customer-portal/products/server/utils/database'
import { collectAppointmentWorkflowRuns, processAppointmentWorkflowDeliveries } from '../../utils/appointment-workflows'
import { liveMarketingEnabled } from '../../utils/access'
import type { Locale } from '../../../shared/types'

export default defineTask({
  meta: {
    name: 'marketing:appointments',
    description: 'Schedule and send appointment workflow messages through the portal sender'
  },
  async run() {
    if (!planningOrderIntegration() || !(await liveMarketingEnabled())) {
      return { result: { collected: 0, accepted: 0 } }
    }
    const [store] = await rows<{ organization_id: string; default_locale: Locale }>(
      'SELECT organization_id,default_locale FROM products.store WHERE id=true'
    )
    if (!store) {
      return { result: { collected: 0, accepted: 0 } }
    }
    const collected = await collectAppointmentWorkflowRuns(store.organization_id)
    const accepted = await processAppointmentWorkflowDeliveries(store.organization_id, store.default_locale)
    return { result: { collected, accepted } }
  }
})
