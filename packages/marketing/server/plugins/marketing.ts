import { registerCheckoutMarketing } from '@nuxt-customer-portal/products/server/utils/checkout-forms'
import { liveMarketingEnabled, marketingEnabled } from '../utils/access'
import { checkoutWorkflowMatches, marketingOptions } from '../utils/repository'
import { checkoutPurposeLabels } from '../utils/purposes'
import { senderRow } from '../utils/sender'

export default defineNitroPlugin(() =>
  registerCheckoutMarketing({
    options: async (storeId) => ((await marketingEnabled()) ? marketingOptions(storeId) : null),
    ready: async (storeId) => (await liveMarketingEnabled()) && !!(await senderRow(storeId)),
    purposeLabels: async (storeId, ids, tx) =>
      (await marketingEnabled()) ? checkoutPurposeLabels(storeId, ids, tx) : [],
    workflowMatches: checkoutWorkflowMatches
  })
)
