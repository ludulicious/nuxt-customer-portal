import { createError } from 'h3'
import type { PoolClient } from 'pg'
import { existingFileIds, selectedFiles } from './files'
import { resolveDefaultTemplateContent } from './email-templates'
import { rows, transaction } from '@nuxt-customer-portal/products/server/utils/database'
import { pruneTemplateFiles, type LetterTemplate, type TemplateContent } from '../../shared/letter-design'
import { defaultLayout, type StoredLayout } from '../../shared/template-html'

function contentFileIds(contents: TemplateContent[]) {
  return [
    ...new Set(
      contents.flatMap((content) =>
        Object.values(content).flatMap((copy) => copy?.design?.files?.map((file) => file.id) ?? [])
      )
    )
  ]
}
export async function emailLayouts(storeId: string) {
  const saved = await rows<StoredLayout & { kind: LetterTemplate }>(
    'SELECT kind, html, revision, content FROM marketing.email_layout WHERE store_id=$1',
    [storeId]
  )
  const ids = contentFileIds(saved.map((row) => row.content))
  const available = ids.length ? await existingFileIds(storeId, ids) : undefined
  return Object.fromEntries(
    saved.map(({ kind, content, ...record }) => [
      kind,
      { ...record, content: available ? pruneTemplateFiles(content, available) : content }
    ])
  ) as Partial<Record<LetterTemplate, StoredLayout>>
}
export async function emailTemplateContent(
  storeId: string,
  kind: LetterTemplate,
  tx?: PoolClient
): Promise<TemplateContent> {
  const fromTemplate = await resolveDefaultTemplateContent(storeId, kind, tx)
  if (fromTemplate) {
    return fromTemplate
  }
  const [row] = await rows<{ content: TemplateContent }>(
    'SELECT content FROM marketing.email_layout WHERE store_id=$1 AND kind=$2',
    [storeId, kind],
    tx
  )
  const content = row?.content ?? {}
  const ids = contentFileIds([content])
  return ids.length ? pruneTemplateFiles(content, await existingFileIds(storeId, ids, tx)) : content
}
export async function emailLayout(storeId: string, kind: LetterTemplate) {
  const [row] = await rows<{ html: string | null }>(
    'SELECT html FROM marketing.email_layout WHERE store_id=$1 AND kind=$2',
    [storeId, kind]
  )
  return row?.html ?? defaultLayout(kind)
}
export async function saveEmailLayout(
  storeId: string,
  kind: LetterTemplate,
  html: string | null,
  revision: number,
  content?: TemplateContent
) {
  const source = html === defaultLayout(kind) ? null : html
  return transaction(async (tx) => {
    const designs = Object.values(content ?? {}).map((copy) => copy.design)
    const files = [...new Set(designs.flatMap((d) => d?.files?.map((f) => f.id) ?? []))]
    if (files.length) {
      await selectedFiles(storeId, files, tx)
    }
    const images = [...new Set(designs.flatMap((d) => (d?.imageId ? [d.imageId] : [])))]
    if (images.length) {
      const owned = await rows(
        'SELECT id FROM marketing.email_artwork WHERE store_id=$1 AND id=ANY($2::text[]) FOR SHARE',
        [storeId, images],
        tx
      )
      if (owned.length !== images.length) {
        throw createError({ statusCode: 404, message: 'Image unavailable' })
      }
    }
    const [row] =
      revision === 0
        ? await rows<StoredLayout>(
            `INSERT INTO marketing.email_layout(store_id,kind,html,content,revision) VALUES($1,$2,$3,COALESCE($4::jsonb,'{}'::jsonb),1) ON CONFLICT DO NOTHING RETURNING html,revision,content`,
            [storeId, kind, source, content ?? null],
            tx
          )
        : await rows<StoredLayout>(
            'UPDATE marketing.email_layout SET html=$3,content=COALESCE($5::jsonb,content), revision=revision+1 WHERE store_id=$1 AND kind=$2 AND revision=$4 RETURNING html,revision,content',
            [storeId, kind, source, revision, content ?? null],
            tx
          )
    if (!row) {
      throw createError({ statusCode: 409, message: 'Template changed' })
    }
    return row
  })
}
