import { marketingAdmin } from '../../../../utils/access'
import { listGuides } from '../../../../utils/guides'

export default defineEventHandler(async (event) => listGuides((await marketingAdmin(event)).organizationId))
