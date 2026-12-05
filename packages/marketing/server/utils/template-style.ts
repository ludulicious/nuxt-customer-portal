import { randomUUID } from 'node:crypto'
import { createError } from 'h3'
import { rows } from '@nuxt-customer-portal/products/server/utils/database'
import { defaultTemplateStyle, type TemplateStyle } from '../../shared/letter-design'

export async function marketingStyle(storeId: string): Promise<TemplateStyle> {
  const [record] = await rows<{ style: TemplateStyle }>(
    'SELECT style FROM marketing.template_style WHERE store_id=$1',
    [storeId]
  )
  return record?.style ?? defaultTemplateStyle
}
export async function marketingArtwork(storeId: string, id: string) {
  const [art] = await rows<{ image: string; name: string }>(
    'SELECT image,name FROM marketing.email_artwork WHERE store_id=$1 AND id=$2',
    [storeId, id]
  )
  if (!art) {
    throw createError({ statusCode: 404, message: 'Image unavailable' })
  }
  return art
}
export async function saveMarketingStyle(storeId: string, style: TemplateStyle) {
  for (const id of new Set([style.bannerId, style.coverId])) {
    if (id) {
      await marketingArtwork(storeId, id)
    }
  }
  await rows(
    'INSERT INTO marketing.template_style(store_id,style) VALUES($1,$2) ON CONFLICT(store_id) DO UPDATE SET style=excluded.style',
    [storeId, style]
  )
  return style
}
export async function saveArtwork(storeId: string, name: string, image: string) {
  const bytes = Buffer.from(image.slice(image.indexOf(',') + 1), 'base64')
  if (!bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255])) || bytes.length > 512000) {
    throw createError({ statusCode: 422, message: 'Invalid JPEG' })
  }
  const id = randomUUID()
  await rows('INSERT INTO marketing.email_artwork(store_id,id,name,image) VALUES($1,$2,$3,$4)', [
    storeId,
    id,
    name,
    image
  ])
  return { id, name }
}
