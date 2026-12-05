import { marketingAdmin } from '../../../../utils/access'
import { marketingArtwork } from '../../../../utils/template-style'

export default defineEventHandler(async (event) => {
  const art = await marketingArtwork((await marketingAdmin(event)).organizationId, getRouterParam(event, 'id')!)
  setHeader(event, 'Cache-Control', 'private')
  setHeader(event, 'Content-Type', 'image/jpeg')
  return Buffer.from(art.image.split(',')[1]!, 'base64')
})
