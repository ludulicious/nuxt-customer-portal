import { test } from 'node:test'
import assert from 'node:assert/strict'
import { monthlyPeriod, collectUsage, reached } from '../shared/subscription-usage'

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
