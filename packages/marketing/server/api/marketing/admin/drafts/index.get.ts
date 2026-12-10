import { marketingAdmin } from '../../../../utils/access'
import { mailingDrafts } from '../../../../utils/mailing-drafts'

export default defineEventHandler(async (event) => mailingDrafts((await marketingAdmin(event)).organizationId))
