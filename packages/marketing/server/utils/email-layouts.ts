import { createError } from 'h3'
import { rows } from '@nuxt-customer-portal/products/server/utils/database'
import type { LetterTemplate } from '../../shared/letter-design'
import { defaultLayout, type StoredLayout } from '../../shared/template-html'

export async function emailLayouts(storeId: string) {
  const saved = await rows<StoredLayout & { kind: LetterTemplate }>(
    'SELECT kind, html, revision FROM marketing.email_layout WHERE store_id=$1',
    [storeId]
  )
  return Object.fromEntries(saved.map(({ kind, ...record }) => [kind, record])) as Partial<
    Record<LetterTemplate, StoredLayout>
  >
}
export async function emailLayout(storeId: string, kind: LetterTemplate) {
  const [row] = await rows<{ html: string | null }>(
    'SELECT html FROM marketing.email_layout WHERE store_id=$1 AND kind=$2',
    [storeId, kind]
  )
  return row?.html ?? defaultLayout(kind)
}
export async function saveEmailLayout(storeId: string, kind: LetterTemplate, html: string | null, revision: number) {
  const source = html === defaultLayout(kind) ? null : html
  const [row] =
    revision === 0
      ? await rows<StoredLayout>(
          'INSERT INTO marketing.email_layout(store_id,kind,html,revision) VALUES($1,$2,$3,1) ON CONFLICT DO NOTHING RETURNING html,revision',
          [storeId, kind, source]
        )
      : await rows<StoredLayout>(
          'UPDATE marketing.email_layout SET html=$3, revision=revision+1 WHERE store_id=$1 AND kind=$2 AND revision=$4 RETURNING html,revision',
          [storeId, kind, source, revision]
        )
  if (!row) {
    throw createError({ statusCode: 409, message: 'Template changed' })
  }
  return row
}
