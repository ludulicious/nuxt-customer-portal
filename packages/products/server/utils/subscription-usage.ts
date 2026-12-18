import { createHash } from 'node:crypto'
import { effectiveRights, type Subscription } from '../../shared/agreement'
import { monthlyPeriod, collectUsage, reached, type Summary } from '../../shared/subscription-usage'
import { projection, subscriptionExtensions } from './subscription-ledger'
import { rows, transaction } from './database'

export async function subscriptionUsage(record: Subscription, notify = false) {
  const { organizationId, family, mode, data } = record
  const rights = effectiveRights(data)
  const summary: Summary[] = []
  if (!rights.length) {
    return summary
  }
  const context = {
    organizationId,
    family,
    mode,
    rights,
    version: data.terms.version,
    ...monthlyPeriod(data.start, Date.now())
  }
  for (const [name, extension] of subscriptionExtensions) {
    if (!extension.usage) {
      continue
    }
    const metrics = await collectUsage(name, context, extension.usage)
    summary.push(...metrics)
    if (!notify || !extension.threshold) {
      continue
    }
    for (const metric of metrics.filter(reached)) {
      const id = createHash('sha256')
        .update(
          JSON.stringify(['threshold', record.id, context.version, context.start, name, metric.name, metric.threshold])
        )
        .digest('hex')
      await transaction(async (tx) => {
        const result = await tx.query(
          'INSERT INTO products.subscription_notice(id,subscription_id) SELECT $1,id FROM products.subscription WHERE id=$2 AND revision=$3 ON CONFLICT DO NOTHING',
          [id, record.id, record.revision]
        )
        if (result.rowCount) {
          await extension.threshold!(id, context, metric)
        }
      })
    }
  }
  return summary
}
export async function notifyThresholds() {
  if (![...subscriptionExtensions.values()].some((e) => e.usage && e.threshold)) {
    return
  }
  const active = await rows<Subscription>(
    `SELECT ${projection} FROM products.subscription WHERE data->>'status' IN ('free','active','trialing','past_due') AND mode=(SELECT mode FROM products.store WHERE id=true)`
  )
  for (const item of active) {
    try {
      await subscriptionUsage(item, true)
    } catch {
      console.error('Threshold notification pending', item.id)
    }
  }
}
