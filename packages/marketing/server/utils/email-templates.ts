import { randomUUID } from 'node:crypto'
import { createError } from 'h3'
import type { PoolClient } from 'pg'
import { rows, transaction } from '@nuxt-customer-portal/products/server/utils/database'
import { existingFileIds, selectedFiles } from './files'
import { emailLayouts } from './email-layouts'
import {
  applyTemplateHtml,
  letterTemplateSchema,
  pruneTemplateFiles,
  stripCopyHtml,
  templateStarterRole,
  type LetterTemplate,
  type TemplateContent
} from '../../shared/letter-design'
import { defaultLayout, type StoredLayout } from '../../shared/template-html'
import { resolveVisualStyle } from './visual-styles'
import { buildStarterTemplate, type MarketingTemplate, type MarketingTemplateInput } from '../../shared/email-templates'
import type { EmailKind } from '../../shared/validation'
import type { EmailSnapshot } from '../../shared/types'

interface TemplateRow {
  id: string
  name: string
  kind: EmailKind
  copy: EmailSnapshot
  html: string | null
  defaultFor: LetterTemplate | null
  isTemplate: boolean
  archivedAt: Date | string | null
  hiddenStarter?: LetterTemplate | null
  revision: number
}

const selectColumns =
  'id,name,kind,revision,copy,html,default_for AS "defaultFor",is_template AS "isTemplate",archived_at AS "archivedAt",hidden_starter AS "hiddenStarter"'

function collectFileIds(copies: EmailSnapshot[]) {
  return [
    ...new Set(
      copies.flatMap((copy) =>
        (['en', 'nl'] as const).flatMap((locale) => copy[locale]?.design?.files?.map((f) => f.id) ?? [])
      )
    )
  ]
}

function pruneCopyFiles(copy: EmailSnapshot, available: ReadonlySet<string>): EmailSnapshot {
  const pruned = pruneTemplateFiles({ en: copy.en, nl: copy.nl }, available)
  return { ...copy, en: pruned.en ?? copy.en, nl: pruned.nl ?? copy.nl }
}

function toTemplate(row: TemplateRow, available?: ReadonlySet<string>): MarketingTemplate {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    revision: row.revision,
    copy: available ? pruneCopyFiles(row.copy, available) : row.copy,
    html: row.html,
    defaultFor: row.defaultFor,
    isTemplate: row.isTemplate,
    archivedAt: row.archivedAt ? new Date(row.archivedAt).toISOString() : null
  }
}

export async function listEmailTemplates(
  storeId: string,
  kind?: EmailKind,
  status: 'active' | 'archived' = 'active'
): Promise<MarketingTemplate[]> {
  if (status === 'archived') {
    const archived = await rows<TemplateRow>(
      `SELECT ${selectColumns} FROM marketing.email_definition
       WHERE store_id=$1 AND is_template AND archived_at IS NOT NULL AND ($2::text IS NULL OR kind=$2)
       ORDER BY archived_at DESC, lower(name), id`,
      [storeId, kind ?? null]
    )
    const ids = collectFileIds(archived.map((row) => row.copy))
    const available = ids.length ? await existingFileIds(storeId, ids) : undefined
    return archived.map((row) => toTemplate(row, available))
  }

  const [saved, hiddenRows, legacyLayouts] = await Promise.all([
    rows<TemplateRow>(
      `SELECT ${selectColumns} FROM marketing.email_definition
       WHERE store_id=$1 AND is_template AND archived_at IS NULL AND ($2::text IS NULL OR kind=$2)
       ORDER BY (default_for IS NULL), lower(name), id`,
      [storeId, kind ?? null]
    ),
    rows<{ hiddenStarter: LetterTemplate }>(
      'SELECT hidden_starter AS "hiddenStarter" FROM marketing.email_definition WHERE store_id=$1 AND hidden_starter IS NOT NULL',
      [storeId]
    ),
    kind === 'topic-invitation'
      ? Promise.resolve({} as Partial<Record<LetterTemplate, StoredLayout>>)
      : emailLayouts(storeId)
  ])
  const ids = collectFileIds(saved.map((row) => row.copy))
  const available = ids.length ? await existingFileIds(storeId, ids) : undefined
  const templates = saved.map((row) => toTemplate(row, available))
  const existingDefaults = new Set(templates.map((item) => item.defaultFor).filter(Boolean))
  const hiddenStarters = new Set(hiddenRows.map((row) => row.hiddenStarter))
  const starters: MarketingTemplate[] = []
  for (const role of letterTemplateSchema.options) {
    const starter = buildStarterTemplate(role, legacyLayouts[role])
    if ((kind && starter.kind !== kind) || existingDefaults.has(role) || hiddenStarters.has(role)) {
      continue
    }
    starters.push(starter)
  }
  return [...starters, ...templates]
}

export async function getEmailTemplate(storeId: string, id: string): Promise<MarketingTemplate> {
  const starterRole = templateStarterRole(id)
  if (starterRole) {
    const [existingHidden] = await rows<TemplateRow>(
      `SELECT ${selectColumns} FROM marketing.email_definition WHERE store_id=$1 AND hidden_starter=$2`,
      [storeId, starterRole]
    )
    if (existingHidden) {
      if (!existingHidden.isTemplate) {
        throw createError({ statusCode: 404, message: 'Template not found' })
      }
      const ids = collectFileIds([existingHidden.copy])
      const available = ids.length ? await existingFileIds(storeId, ids) : undefined
      return toTemplate(existingHidden, available)
    }
    const legacy = await emailLayouts(storeId)
    return buildStarterTemplate(starterRole, legacy[starterRole])
  }
  const [row] = await rows<TemplateRow>(
    `SELECT ${selectColumns} FROM marketing.email_definition WHERE store_id=$1 AND id=$2`,
    [storeId, id]
  )
  if (!row) {
    throw createError({ statusCode: 404, message: 'Template not found' })
  }
  const ids = collectFileIds([row.copy])
  const available = ids.length ? await existingFileIds(storeId, ids) : undefined
  return toTemplate(row, available)
}

export async function resolveDefaultTemplateContent(
  storeId: string,
  role: LetterTemplate,
  tx?: PoolClient
): Promise<TemplateContent | null> {
  const [row] = await rows<Pick<TemplateRow, 'copy' | 'html'>>(
    'SELECT copy,html FROM marketing.email_definition WHERE store_id=$1 AND default_for=$2',
    [storeId, role],
    tx
  )
  if (!row) {
    return null
  }
  const ids = collectFileIds([row.copy])
  const pruned = ids.length ? pruneCopyFiles(row.copy, await existingFileIds(storeId, ids, tx)) : row.copy
  const merged = applyTemplateHtml(pruned, row.html, role)
  const content: TemplateContent = {}
  if (merged.en.subject.trim() && merged.en.body.trim()) {
    content.en = merged.en
  }
  if (merged.nl.subject.trim() && merged.nl.body.trim()) {
    content.nl = merged.nl
  }
  return content
}

export async function saveEmailTemplate(
  storeId: string,
  input: MarketingTemplateInput,
  id?: string
): Promise<MarketingTemplate> {
  const kind = input.kind ?? 'marketing'
  const cleanCopy: EmailSnapshot = { ...stripCopyHtml(input.copy), format: 'markdown' }
  const visualStyle =
    cleanCopy.en.design?.template ??
    cleanCopy.nl.design?.template ??
    input.defaultFor ??
    (kind === 'appointment' ? 'appointment' : 'newsletter')
  const visualStyleId = cleanCopy.en.design?.visualStyleId ?? cleanCopy.nl.design?.visualStyleId
  const resolvedStyle =
    kind === 'topic-invitation' ? null : await resolveVisualStyle(storeId, visualStyleId, visualStyle)
  const rawHtml = kind === 'topic-invitation' ? null : input.html?.trim() || null
  const inheritedHtml = resolvedStyle?.html.trim() ?? defaultLayout(visualStyle)
  const html = rawHtml && rawHtml !== inheritedHtml ? rawHtml : null
  const isTemplate = input.isTemplate ?? true
  const defaultFor = kind === 'topic-invitation' || !isTemplate ? null : (input.defaultFor ?? null)
  const starterRole = id ? templateStarterRole(id) : null
  const targetId = starterRole ? undefined : id

  try {
    return await transaction(async (tx) => {
      const designs = [cleanCopy.en.design, cleanCopy.nl.design]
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
      if (defaultFor) {
        await tx.query(
          'UPDATE marketing.email_definition SET default_for=NULL WHERE store_id=$1 AND default_for=$2 AND ($3::text IS NULL OR id<>$3)',
          [storeId, defaultFor, targetId ?? null]
        )
      }
      const [saved] = targetId
        ? await rows<TemplateRow>(
            `UPDATE marketing.email_definition
             SET name=$3, copy=$4, html=$5, default_for=$6, is_template=$9, revision=revision+1
             WHERE store_id=$1 AND id=$2 AND kind=$7 AND archived_at IS NULL AND ($8::int IS NULL OR revision=$8)
             RETURNING ${selectColumns}`,
            [
              storeId,
              targetId,
              input.name.trim(),
              cleanCopy,
              html,
              defaultFor,
              kind,
              input.revision ?? null,
              isTemplate
            ],
            tx
          )
        : await rows<TemplateRow>(
            `INSERT INTO marketing.email_definition(id,store_id,name,kind,copy,html,default_for,is_template,hidden_starter)
             VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
             RETURNING ${selectColumns}`,
            [
              randomUUID(),
              storeId,
              input.name.trim(),
              kind,
              cleanCopy,
              html,
              defaultFor,
              isTemplate,
              starterRole ?? null
            ],
            tx
          )
      if (!saved) {
        if (targetId && input.revision !== undefined) {
          const [exists] = await rows(
            'SELECT 1 FROM marketing.email_definition WHERE store_id=$1 AND id=$2',
            [storeId, targetId],
            tx
          )
          if (exists) {
            throw createError({ statusCode: 409, message: 'Template changed' })
          }
        }
        throw createError({ statusCode: 404, message: 'Template not found' })
      }
      return toTemplate(saved)
    })
  } catch (error) {
    if ((error as { code?: string }).code === '23505') {
      throw createError({ statusCode: 409, message: 'This name is already in use', data: { code: 'DUPLICATE_NAME' } })
    }
    throw error
  }
}

export async function archiveEmailTemplate(storeId: string, id: string): Promise<MarketingTemplate> {
  const starterRole = templateStarterRole(id)
  if (starterRole) {
    const legacy = await emailLayouts(storeId)
    const starter = buildStarterTemplate(starterRole, legacy[starterRole])
    const [archived] = await rows<TemplateRow>(
      `INSERT INTO marketing.email_definition(id,store_id,name,kind,copy,html,default_for,is_template,archived_at,hidden_starter)
       VALUES($1,$2,$3,$4,$5,$6,NULL,true,now(),$7)
       ON CONFLICT (store_id, hidden_starter) WHERE hidden_starter IS NOT NULL
       DO UPDATE SET is_template=true, default_for=NULL, archived_at=COALESCE(marketing.email_definition.archived_at, now()), revision=marketing.email_definition.revision+1
       RETURNING ${selectColumns}`,
      [randomUUID(), storeId, starter.name, starter.kind, starter.copy, starter.html, starterRole]
    )
    return toTemplate(archived!)
  }
  const [archived] = await rows<TemplateRow>(
    `UPDATE marketing.email_definition
     SET archived_at=COALESCE(archived_at, now()), default_for=NULL, revision=revision+1
     WHERE store_id=$1 AND id=$2 AND is_template
     RETURNING ${selectColumns}`,
    [storeId, id]
  )
  if (!archived) {
    throw createError({ statusCode: 404, message: 'Template not found' })
  }
  return toTemplate(archived)
}

export async function restoreEmailTemplate(storeId: string, id: string): Promise<MarketingTemplate> {
  try {
    const [restored] = await rows<TemplateRow>(
      `UPDATE marketing.email_definition
       SET archived_at=NULL, revision=revision+1
       WHERE store_id=$1 AND id=$2 AND is_template
       RETURNING ${selectColumns}`,
      [storeId, id]
    )
    if (!restored) {
      throw createError({ statusCode: 404, message: 'Template not found' })
    }
    return toTemplate(restored)
  } catch (error) {
    if ((error as { code?: string }).code === '23505') {
      throw createError({
        statusCode: 409,
        message: 'An active template with this name already exists',
        data: { code: 'DUPLICATE_NAME' }
      })
    }
    throw error
  }
}

export async function deleteEmailTemplate(storeId: string, id: string) {
  const starterRole = templateStarterRole(id)
  if (starterRole) {
    const legacy = await emailLayouts(storeId)
    const starter = buildStarterTemplate(starterRole, legacy[starterRole])
    const [tombstone] = await rows<{ id: string }>(
      `INSERT INTO marketing.email_definition(id,store_id,name,kind,copy,html,default_for,is_template,archived_at,hidden_starter)
       VALUES($1,$2,$3,$4,$5,$6,NULL,false,now(),$7)
       ON CONFLICT (store_id, hidden_starter) WHERE hidden_starter IS NOT NULL
       DO UPDATE SET is_template=false, default_for=NULL, archived_at=COALESCE(marketing.email_definition.archived_at, now())
       RETURNING id`,
      [randomUUID(), storeId, starter.name, starter.kind, starter.copy, starter.html, starterRole]
    )
    return tombstone!
  }
  return transaction(async (tx) => {
    const [inUse] = await rows(
      'SELECT 1 FROM marketing.purpose WHERE store_id=$1 AND invitation_email_id=$2',
      [storeId, id],
      tx
    )
    if (inUse) {
      throw createError({
        statusCode: 409,
        message: 'Template is used by a consent purpose',
        data: { code: 'TEMPLATE_IN_USE' }
      })
    }
    const [existing] = await rows<{ id: string; hiddenStarter: LetterTemplate | null }>(
      'SELECT id, hidden_starter AS "hiddenStarter" FROM marketing.email_definition WHERE store_id=$1 AND id=$2',
      [storeId, id],
      tx
    )
    if (!existing) {
      throw createError({ statusCode: 404, message: 'Template not found' })
    }
    if (existing.hiddenStarter) {
      await tx.query(
        'UPDATE marketing.email_definition SET is_template=false, default_for=NULL, archived_at=COALESCE(archived_at, now()) WHERE store_id=$1 AND id=$2',
        [storeId, id]
      )
      return { id: existing.id }
    }
    const [deleted] = await rows<{ id: string }>(
      'DELETE FROM marketing.email_definition WHERE store_id=$1 AND id=$2 RETURNING id',
      [storeId, id],
      tx
    )
    return deleted!
  })
}
