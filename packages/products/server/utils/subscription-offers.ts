import { productTerms } from './subscription-catalog'
import { z } from 'zod'
import type { PoolClient } from 'pg'
import type { Store } from './access'
import { getProduct } from './catalog'
import { conflict, resolveTerms } from './subscriptions'
import { rows } from './database'
import type { Locale } from '../../shared/types'

export const selection = z.object({
  organizationId: z.string().min(1),
  family: z.string().min(1),
  version: z.string().length(64),
  productId: z.string().min(1),
  revision: z.number().int().nonnegative(),
  choices: z.record(z.string().max(80), z.string().max(500)).default({})
})
export async function offers(store: Store, locale: Locale, selected = '') {
  const products = await rows<{ id: string }>(
    `SELECT id FROM products.product WHERE store_id=$1 AND data->>'type'='subscription' AND data->>'status'='published' AND (data->>'visibility'='listed' OR id=$2) ORDER BY slug`,
    [store.organization_id, selected]
  )
  return (
    await Promise.all(
      products.map(async (p) => productTerms(await getProduct(store.organization_id, p.id), store, locale))
    )
  ).flat()
}
export async function selectedOffer(
  input: Pick<z.infer<typeof selection>, 'family' | 'productId' | 'version'>,
  store: Store,
  tx: PoolClient
) {
  const [active] = await rows<Store>(
    'SELECT * FROM products.store WHERE organization_id=$1 AND enabled AND mode=$2 FOR SHARE',
    [store.organization_id, store.mode],
    tx
  )
  if (!active) {
    conflict()
  }
  const terms = await resolveTerms(active, input.productId, input.version, tx)
  if (terms.family !== input.family || (terms.interval !== 'free' && !active.online_payment)) {
    conflict()
  }
  return terms
}
