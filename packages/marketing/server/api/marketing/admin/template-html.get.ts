import { marketingAdmin } from '../../../utils/access'
import { emailLayouts } from '../../../utils/email-layouts'

export default defineEventHandler(async (event) => emailLayouts((await marketingAdmin(event)).organizationId))
