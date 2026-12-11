import assert from 'node:assert/strict'
import { access } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { isBundledThemeImagePath, marketingImagePreviewUrl, visualStyleSchema } from '../shared/visual-styles'
import {
  findVisualStyleTheme,
  renderVisualStyleThemePreview,
  themeCategoryBadgeColor,
  visualStyleThemes
} from '../shared/visual-style-themes'

const publicDir = resolve(dirname(fileURLToPath(import.meta.url)), '../public')

test('all curated visual style themes pass schema validation in both English and Dutch', async () => {
  assert.ok(visualStyleThemes.length >= 11)
  const ids = new Set<string>()
  let imageThemes = 0

  for (const theme of visualStyleThemes) {
    assert.equal(ids.has(theme.id), false, `duplicate theme id: ${theme.id}`)
    ids.add(theme.id)
    assert.equal(findVisualStyleTheme(theme.id)?.id, theme.id)
    assert.ok(themeCategoryBadgeColor(theme.category))

    let themeHasBundledImage = false
    for (const locale of ['en', 'nl'] as const) {
      const parsed = visualStyleSchema.safeParse({
        name: theme.name[locale],
        description: theme.description[locale],
        baseLayout: theme.baseLayout,
        html: theme.html,
        accent: null,
        signature: '',
        fields: theme.fields[locale]
      })
      assert.equal(
        parsed.success,
        true,
        `theme ${theme.id} (${locale}) failed validation: ${parsed.success ? '' : JSON.stringify(parsed.error.issues)}`
      )

      for (const field of theme.fields[locale]) {
        if (field.type === 'image' && field.defaultValue) {
          assert.equal(isBundledThemeImagePath(field.defaultValue), true)
          assert.equal(marketingImagePreviewUrl(field.defaultValue), field.defaultValue)
          await access(resolve(publicDir, field.defaultValue.slice(1)))
          themeHasBundledImage = true
        }
      }
    }
    if (themeHasBundledImage) {
      imageThemes += 1
    }
  }

  assert.ok(imageThemes >= 5, `expected at least 5 photo themes, found ${imageThemes}`)
  assert.equal(isBundledThemeImagePath('/marketing/themes/../secret.jpg'), false)
  assert.equal(
    marketingImagePreviewUrl('550e8400-e29b-41d4-a716-446655440000'),
    '/api/marketing/admin/artwork/550e8400-e29b-41d4-a716-446655440000'
  )
  assert.equal(findVisualStyleTheme('non-existent'), undefined)
  assert.equal(findVisualStyleTheme(null), undefined)
})

test('renderVisualStyleThemePreview renders portal-branded HTML without leftover placeholders', () => {
  for (const theme of visualStyleThemes) {
    for (const locale of ['en', 'nl'] as const) {
      const html = renderVisualStyleThemePreview(theme, locale, {
        name: 'Shannon Chapoy',
        tagline: 'Personal coaching',
        primaryColor: '#6d28d9'
      })

      assert.ok(html.includes('Shannon Chapoy'), `missing brand name in ${theme.id} (${locale})`)
      assert.ok(html.includes('#6d28d9'), `missing brand primary color in ${theme.id} (${locale})`)
      assert.ok(html.includes(theme.sample[locale].title), `missing sample title in ${theme.id} (${locale})`)
      assert.match(
        html,
        /<div style="margin:0"><a href="#preferences"[^>]*text-decoration:underline[^>]*>.*<\/a> &middot; <a href="#unsubscribe"[^>]*text-decoration:underline[^>]*>.*<\/a><\/div>/
      )
      assert.equal(/{{\s*[#/]?[a-z0-9_]+/i.test(html), false, `unrendered placeholder left in ${theme.id} (${locale})`)
    }
  }
})

test('marketingEmailFooter renders address and underlined links on separate rows', async () => {
  const { marketingEmailFooter } = await import('../server/utils/email-content')
  const footer = marketingEmailFooter(
    'en',
    'Shannon Chapoy',
    'Snoekbaarssingel 6\n2492 MH Den Haag\nThe Netherlands',
    {
      preferences: 'https://saas.izzi.nl/marketing/preferences',
      unsubscribe: 'https://saas.izzi.nl/marketing/unsubscribe'
    },
    undefined,
    { example: true }
  )
  assert.match(
    footer.html,
    /<div style="margin:0 0 6px">Shannon Chapoy · Snoekbaarssingel 6, 2492 MH Den Haag, The Netherlands<\/div>/
  )
  assert.match(
    footer.html,
    /<div style="margin:0"><a href="https:\/\/saas\.izzi\.nl\/marketing\/preferences" style="text-decoration:underline">Manage preferences<\/a> &middot; <a href="https:\/\/saas\.izzi\.nl\/marketing\/unsubscribe" style="text-decoration:underline">Unsubscribe<\/a> \(example\)<\/div>/
  )
})
