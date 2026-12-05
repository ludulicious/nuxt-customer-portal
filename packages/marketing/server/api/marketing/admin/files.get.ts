import { marketingAdmin } from '../../../utils/access'
import { availableFiles } from '../../../utils/files'

export default defineEventHandler(async (event) => availableFiles((await marketingAdmin(event)).organizationId))
