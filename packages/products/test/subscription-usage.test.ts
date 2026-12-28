import { test } from 'node:test'
import assert from 'node:assert/strict'
import { example } from './subscription-fixture'
import { usageContext, monthlyPeriod, collectUsage, reached } from '../shared/subscription-usage'

test('a yearly plan keeps monthly UTC boundaries through February', async () => {
  const period = monthlyPeriod('2024-01-31T12:00:00Z', Date.parse('2024-03-01T00:00:00Z'))
  assert.equal(period.start, '2024-02-29T12:00:00.000Z')
  assert.equal(period.reset, '2024-03-31T12:00:00.000Z')
  const context = {
    ...period,
    organizationId: 'a',
    mode: 'sandbox' as const,
    family: 'care',
    version: '1',
    rights: ['updates']
  }
  const data = await collectUsage('test', context, async (scope) => {
    assert.equal(scope.organizationId, 'a')
    return [
      { name: 'Updates', unit: 'tasks', consumed: 5, threshold: 5, allowance: 7 },
      { name: 'Support', unit: 'hours', consumed: null, allowance: 'unlimited' }
    ]
  })
  assert.equal(data[0]!.remaining, 2)
  assert.equal(reached(data[0]!), true)
  assert.equal(data[1]!.remaining, null)
  assert.equal(data[1]!.allowance, 'unlimited')
  assert.deepEqual(await collectUsage('test', context, async () => []), [])
  assert.equal(
    (
      await collectUsage('test', context, async () => {
        throw new Error()
      })
    )[0]!.unavailable,
    true
  )
})

test('pending checkout keeps the effective free allowance period, suspension clears it', () => {
  const now = Date.parse('2025-02-15T00:00:00Z')
  const previousFree = {
    ...example,
    status: 'free' as const,
    end: null,
    terms: { ...example.terms, amount: 0, version: 'basic', interval: 'free' as const, rights: ['basic'] }
  }
  const record = {
    organizationId: 'client',
    id: 's',
    mode: 'sandbox' as const,
    family: 'care',
    revision: 2,
    data: { ...example, start: '2025-02-10T00:00:00Z', status: 'pending' as const, previousFree }
  }
  const context = usageContext(record, now)!
  assert.equal(context.version, 'basic')
  assert.deepEqual(context.rights, ['basic'])
  assert.equal(context.reset, '2025-03-01T00:00:00.000Z')
  assert.equal(usageContext({ ...record, data: { ...example, status: 'suspended' } }, now), null)
  assert.equal(usageContext({ ...record, data: example }, now)?.version, example.terms.version)
})
