import { randomBytes } from 'node:crypto'
import { createError } from 'h3'
import { rows, transaction } from '@nuxt-customer-portal/products/server/utils/database'
import { baseUrl } from '@nuxt-customer-portal/products/server/utils/access'
import type { PoolClient } from 'pg'
import type { DownloadFile, DownloadLink } from '../../shared/workspace'

const available = `FROM products.asset a LEFT JOIN products.product p ON p.id=a.product_id
 WHERE COALESCE(a.store_id,p.store_id)=$1 AND a.ready AND a.visibility='private'`
export function availableFiles(storeId: string) {
  return rows<DownloadFile>(`SELECT a.id,a.name,a.size::float8 AS size ${available} ORDER BY lower(a.name),a.id`, [
    storeId
  ])
}
export async function existingFileIds(storeId: string, ids: string[], tx?: PoolClient) {
  if (!ids.length) {
    return new Set<string>()
  }
  const files = await rows<{ id: string }>(`SELECT a.id ${available} AND a.id=ANY($2::text[])`, [storeId, ids], tx)
  return new Set(files.map((f) => f.id))
}
export async function selectedFiles(storeId: string, ids: string[], tx: PoolClient) {
  const files = await rows<Pick<DownloadFile, 'id' | 'name'>>(
    `SELECT a.id,a.name ${available} AND a.id=ANY($2::text[]) FOR SHARE OF a`,
    [storeId, ids],
    tx
  )
  if (files.length !== ids.length) {
    throw createError({ statusCode: 404, message: 'File unavailable' })
  }
  return files
}
export function fileLinks(storeId: string, ids: string[], tx?: PoolClient): Promise<DownloadLink[]> {
  const resolve = async (client: PoolClient) => {
    await selectedFiles(storeId, ids, client)
    await client.query(
      `INSERT INTO marketing.shared_download(store_id,asset_id,token)
   SELECT $1,id,token FROM unnest($2::text[],$3::text[]) AS selected(id,token)
   ORDER BY id ON CONFLICT(store_id,asset_id) DO NOTHING`,
      [storeId, ids, ids.map(() => randomBytes(32).toString('hex'))]
    )
    const records = await rows<{ id: string; name: string; token: string }>(
      `SELECT a.id,a.name,d.token FROM marketing.shared_download d JOIN products.asset a ON a.id=d.asset_id
   WHERE d.store_id=$1 AND d.asset_id=ANY($2::text[]) ORDER BY array_position($2::text[],d.asset_id)`,
      [storeId, ids],
      client
    )
    return records.map((r) => ({ id: r.id, name: r.name, url: `${baseUrl()}/api/marketing/download/${r.token}` }))
  }
  return tx ? resolve(tx) : transaction(resolve)
}
export async function sharedAsset(token: string) {
  if (!/^[a-f0-9]{64}$/.test(token)) {
    throw createError({ statusCode: 404 })
  }
  const [asset] = await rows<{ id: string }>(
    `SELECT a.id FROM marketing.shared_download d JOIN products.asset a ON a.id=d.asset_id LEFT JOIN products.product p ON p.id=a.product_id JOIN products.store s ON s.id=true AND s.organization_id=d.store_id WHERE d.token=$1 AND COALESCE(a.store_id,p.store_id)=d.store_id AND s.enabled AND s.mode='live' AND a.ready AND a.visibility='private'`,
    [token]
  )
  if (!asset) {
    throw createError({ statusCode: 404 })
  }
  return asset.id
}
