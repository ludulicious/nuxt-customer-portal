import { admin, getStore } from '../../../../utils/access'
import { offers } from '../../../../utils/subscription-offers'
import { rows } from '../../../../utils/database'
import { subscriptionMetrics } from '../../../../utils/store-overview'

export default defineEventHandler(async (event) => {
  await admin(event)
  setHeader(event, 'Cache-Control', 'private, no-store')
  const store = await getStore()
  const organizations = await rows<{ label: string; value: string }>(
    `SELECT name AS label,id AS value FROM public.organization WHERE organization_type='CLIENT' ORDER BY name,id`
  )
  return {
    mode: store.mode,
    organizations,
    plans: await offers(store, getQuery(event).locale === 'nl' ? 'nl' : 'en'),
    metrics: await subscriptionMetrics(store.mode)
  }
})
