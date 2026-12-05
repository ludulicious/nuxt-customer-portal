import { z } from 'zod'
import { marketingAdmin } from '../../../../utils/access'
import { saveArtwork } from '../../../../utils/template-style'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'

export default defineEventHandler(async (event) => {
  const { organizationId } = await marketingAdmin(event)
  const { name, image } = parseInput(
    z.object({
      name: z.string().trim().min(1).max(250),
      image: z
        .string()
        .max(690000)
        .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/)
    }),
    await readBody(event)
  )
  return saveArtwork(organizationId, name, image)
})
