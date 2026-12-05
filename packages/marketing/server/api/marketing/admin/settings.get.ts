import { marketingAdmin } from '../../../utils/access'
import { senderSummary } from '../../../utils/sender'

export default defineEventHandler(async (event) => senderSummary((await marketingAdmin(event)).organizationId))
