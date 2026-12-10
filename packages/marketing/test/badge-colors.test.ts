import assert from 'node:assert/strict'
import test from 'node:test'
import {
  badgeColorSchema,
  contactRoleBadgeColor,
  contactStatusBadgeColor,
  deliveryStatusBadgeColor,
  emailKindBadgeColor,
  isValidHexColor,
  marketingColorPresets,
  publishedBadgeColor,
  visualStyleFieldBadgeColor,
  workflowRunStateBadgeColor,
  workflowStatusBadgeColor
} from '../shared/badge-colors'
import { purposeSchema, segmentSchema } from '../shared/validation'

test('badgeColorSchema normalizes valid hex colors, treats blank as null, and rejects invalid values', () => {
  assert.equal(badgeColorSchema.parse('#6366F1'), '#6366f1')
  assert.equal(badgeColorSchema.parse('  #10B981  '), '#10b981')
  assert.equal(badgeColorSchema.parse(''), null)
  assert.equal(badgeColorSchema.parse('   '), null)
  assert.equal(badgeColorSchema.parse(null), null)
  assert.equal(badgeColorSchema.parse(undefined), undefined)

  assert.equal(badgeColorSchema.safeParse('#fff').success, false)
  assert.equal(badgeColorSchema.safeParse('6366f1').success, false)
  assert.equal(badgeColorSchema.safeParse('red').success, false)
  assert.equal(badgeColorSchema.safeParse('#zzzzzz').success, false)

  for (const preset of marketingColorPresets) {
    assert.equal(isValidHexColor(preset), true)
    assert.equal(badgeColorSchema.parse(preset), preset)
  }
})

test('segmentSchema and purposeSchema accept optional custom hex colors', () => {
  assert.deepEqual(segmentSchema.parse({ name: 'VIP Clients', color: '#EC4899' }), {
    name: 'VIP Clients',
    color: '#ec4899'
  })
  assert.deepEqual(segmentSchema.parse({ name: 'VIP Clients', color: '' }), {
    name: 'VIP Clients',
    color: null
  })
  assert.equal(segmentSchema.safeParse({ name: 'VIP Clients', color: 'not-a-color' }).success, false)

  assert.deepEqual(
    purposeSchema.parse({
      name: 'Newsletter',
      label: { en: 'Monthly newsletter', nl: '' },
      color: '#14B8A6',
      invitationEmailId: null
    }),
    {
      name: 'Newsletter',
      label: { en: 'Monthly newsletter', nl: '' },
      color: '#14b8a6',
      invitationEmailId: null
    }
  )
  assert.equal(
    purposeSchema.safeParse({
      name: 'Newsletter',
      label: { en: 'Monthly newsletter', nl: '' },
      color: '#12345'
    }).success,
    false
  )
})

test('semantic badge color helpers map every marketing state to a non-neutral color', () => {
  assert.equal(contactRoleBadgeColor({ customer: true, client: true }), 'success')
  assert.equal(contactRoleBadgeColor({ customer: false, client: true }), 'primary')
  assert.equal(contactRoleBadgeColor({ customer: false, client: false }), 'info')

  assert.equal(contactStatusBadgeColor('confirmed'), 'success')
  assert.equal(contactStatusBadgeColor('pending'), 'warning')
  assert.equal(contactStatusBadgeColor('unsubscribed'), 'error')
  assert.equal(contactStatusBadgeColor('suppressed'), 'error')
  assert.equal(contactStatusBadgeColor('none'), 'secondary')

  assert.equal(workflowStatusBadgeColor('published'), 'success')
  assert.equal(workflowStatusBadgeColor('draft'), 'info')
  assert.equal(workflowStatusBadgeColor('paused'), 'warning')
  assert.equal(workflowStatusBadgeColor('archived'), 'warning')

  assert.equal(publishedBadgeColor(true), 'success')
  assert.equal(publishedBadgeColor(false), 'info')

  assert.equal(deliveryStatusBadgeColor('delivered'), 'success')
  assert.equal(deliveryStatusBadgeColor('accepted'), 'success')
  assert.equal(deliveryStatusBadgeColor('queued'), 'info')
  assert.equal(deliveryStatusBadgeColor('waiting'), 'info')
  assert.equal(deliveryStatusBadgeColor('skipped'), 'warning')
  assert.equal(deliveryStatusBadgeColor('failed'), 'error')
  assert.equal(deliveryStatusBadgeColor('bounced'), 'error')
  assert.equal(deliveryStatusBadgeColor('complained'), 'error')

  assert.equal(workflowRunStateBadgeColor('completed'), 'success')
  assert.equal(workflowRunStateBadgeColor('active'), 'primary')
  assert.equal(workflowRunStateBadgeColor('paused'), 'warning')
  assert.equal(workflowRunStateBadgeColor('stopped'), 'error')

  assert.equal(emailKindBadgeColor('marketing'), 'info')
  assert.equal(emailKindBadgeColor('appointment'), 'secondary')
  assert.equal(emailKindBadgeColor('topic-invitation'), 'warning')

  assert.equal(visualStyleFieldBadgeColor('text'), 'info')
  assert.equal(visualStyleFieldBadgeColor('image'), 'success')
  assert.equal(visualStyleFieldBadgeColor('color'), 'secondary')
})
