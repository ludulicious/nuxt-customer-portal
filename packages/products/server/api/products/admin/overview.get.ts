import { admin, getStore } from '../../../utils/access'
import { storeOverview } from '../../../utils/store-overview'

export default defineEventHandler(async (event) => {
  await admin(event)
  setHeader(event, 'Cache-Control', 'private, no-store')
  return storeOverview(await getStore())
})
