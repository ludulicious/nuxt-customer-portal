import { randomUUID } from 'node:crypto'
import { createError } from 'h3'
import { rows, transaction } from '@nuxt-customer-portal/products/server/utils/database'
import { letterTemplateSchema, type LetterTemplate } from '../../shared/letter-design'
import {
  buildBuiltInVisualStyle,
  visualStyleBuiltInRole,
  type VisualStyle,
  type VisualStyleField,
  type VisualStyleInput
} from '../../shared/visual-styles'
import { emailLayouts } from './email-layouts'
import { marketingStyle } from './template-style'

interface VisualStyleRow {
  id: string
  name: string
  description: string
  baseLayout: LetterTemplate
  html: string
  accent: string | null
  signature: string
  fields: VisualStyleField[]
  builtInRole: LetterTemplate | null
  archivedAt: Date | string | null
  deletedAt: Date | string | null
  revision: number
}

const selectColumns =
  'id,name,description,base_layout AS "baseLayout",html,accent,signature,fields,built_in_role AS "builtInRole",archived_at AS "archivedAt",deleted_at AS "deletedAt",revision'

function toVisualStyle(row: VisualStyleRow): VisualStyle {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    baseLayout: row.baseLayout,
    html: row.html,
    accent: row.accent,
    signature: row.signature,
    fields: Array.isArray(row.fields) ? row.fields : [],
    builtInRole: row.builtInRole,
    archivedAt: row.archivedAt ? new Date(row.archivedAt).toISOString() : null,
    revision: row.revision
  }
}

export async function listVisualStyles(
  storeId: string,
  status: 'active' | 'archived' = 'active'
): Promise<VisualStyle[]> {
  if (status === 'archived') {
    const archived = await rows<VisualStyleRow>(
      `SELECT ${selectColumns} FROM marketing.visual_style
       WHERE store_id=$1 AND archived_at IS NOT NULL AND deleted_at IS NULL
       ORDER BY archived_at DESC, lower(name), id`,
      [storeId]
    )
    return archived.map(toVisualStyle)
  }

  const [saved, builtInRows, legacyStyle, legacyLayouts] = await Promise.all([
    rows<VisualStyleRow>(
      `SELECT ${selectColumns} FROM marketing.visual_style
       WHERE store_id=$1 AND archived_at IS NULL AND deleted_at IS NULL
       ORDER BY (built_in_role IS NULL), lower(name), id`,
      [storeId]
    ),
    rows<{ builtInRole: LetterTemplate }>(
      'SELECT built_in_role AS "builtInRole" FROM marketing.visual_style WHERE store_id=$1 AND built_in_role IS NOT NULL',
      [storeId]
    ),
    marketingStyle(storeId),
    emailLayouts(storeId)
  ])

  const materializedRoles = new Set(builtInRows.map((row) => row.builtInRole))
  const virtualBuiltIns: VisualStyle[] = []
  for (const role of ['newsletter', 'download', 'appointment'] as const) {
    if (!materializedRoles.has(role)) {
      virtualBuiltIns.push(buildBuiltInVisualStyle(role, legacyStyle, legacyLayouts[role]))
    }
  }
  return [...virtualBuiltIns, ...saved.map(toVisualStyle)]
}

export async function getVisualStyle(storeId: string, id: string): Promise<VisualStyle> {
  const role = visualStyleBuiltInRole(id)
  if (role) {
    const [existing] = await rows<VisualStyleRow>(
      `SELECT ${selectColumns} FROM marketing.visual_style WHERE store_id=$1 AND built_in_role=$2`,
      [storeId, role]
    )
    if (existing) {
      if (existing.deletedAt) {
        throw createError({ statusCode: 404, message: 'Visual style not found' })
      }
      return toVisualStyle(existing)
    }
    const [legacyStyle, legacyLayouts] = await Promise.all([marketingStyle(storeId), emailLayouts(storeId)])
    return buildBuiltInVisualStyle(role, legacyStyle, legacyLayouts[role])
  }

  const [row] = await rows<VisualStyleRow>(
    `SELECT ${selectColumns} FROM marketing.visual_style WHERE store_id=$1 AND id=$2 AND deleted_at IS NULL`,
    [storeId, id]
  )
  if (!row) {
    throw createError({ statusCode: 404, message: 'Visual style not found' })
  }
  return toVisualStyle(row)
}

export async function resolveVisualStyle(
  storeId: string,
  visualStyleId?: string | null,
  fallbackRole: LetterTemplate = 'newsletter'
): Promise<VisualStyle> {
  if (visualStyleId) {
    const builtIn = visualStyleBuiltInRole(visualStyleId)
    if (builtIn) {
      const [row] = await rows<VisualStyleRow>(
        `SELECT ${selectColumns} FROM marketing.visual_style WHERE store_id=$1 AND built_in_role=$2 AND deleted_at IS NULL`,
        [storeId, builtIn]
      )
      if (row) {
        return toVisualStyle(row)
      }
      const [legacyStyle, legacyLayouts] = await Promise.all([marketingStyle(storeId), emailLayouts(storeId)])
      return buildBuiltInVisualStyle(builtIn, legacyStyle, legacyLayouts[builtIn])
    }
    const [row] = await rows<VisualStyleRow>(
      `SELECT ${selectColumns} FROM marketing.visual_style WHERE store_id=$1 AND id=$2`,
      [storeId, visualStyleId]
    )
    if (row) {
      return toVisualStyle(row)
    }
  }

  const safeRole = letterTemplateSchema.safeParse(fallbackRole).success ? fallbackRole : 'newsletter'
  const [byRole] = await rows<VisualStyleRow>(
    `SELECT ${selectColumns} FROM marketing.visual_style WHERE store_id=$1 AND built_in_role=$2 AND deleted_at IS NULL`,
    [storeId, safeRole]
  )
  if (byRole) {
    return toVisualStyle(byRole)
  }
  const [legacyStyle, legacyLayouts] = await Promise.all([marketingStyle(storeId), emailLayouts(storeId)])
  return buildBuiltInVisualStyle(safeRole, legacyStyle, legacyLayouts[safeRole])
}

export async function saveVisualStyle(storeId: string, input: VisualStyleInput, id?: string): Promise<VisualStyle> {
  const fields = (input.fields ?? []).map((field) => ({
    key: field.key.trim(),
    type: field.type,
    label: field.label.trim(),
    defaultValue: field.defaultValue?.trim() || null
  }))
  const builtInRole = id ? visualStyleBuiltInRole(id) : null
  const targetId = builtInRole ? undefined : id

  try {
    return await transaction(async (tx) => {
      const imageIds = [
        ...new Set(fields.filter((f) => f.type === 'image' && f.defaultValue).map((f) => f.defaultValue!))
      ]
      if (imageIds.length) {
        const owned = await rows(
          'SELECT id FROM marketing.email_artwork WHERE store_id=$1 AND id=ANY($2::text[]) FOR SHARE',
          [storeId, imageIds],
          tx
        )
        if (owned.length !== imageIds.length) {
          throw createError({ statusCode: 404, message: 'Image unavailable' })
        }
      }

      const [saved] = targetId
        ? await rows<VisualStyleRow>(
            `UPDATE marketing.visual_style
             SET name=$3, description=$4, base_layout=$5, html=$6, accent=$7, signature=$8, fields=$9::jsonb, revision=revision+1
             WHERE store_id=$1 AND id=$2 AND archived_at IS NULL AND deleted_at IS NULL AND ($10::int IS NULL OR revision=$10)
             RETURNING ${selectColumns}`,
            [
              storeId,
              targetId,
              input.name.trim(),
              (input.description ?? '').trim(),
              input.baseLayout ?? 'newsletter',
              input.html.trim(),
              input.accent ?? null,
              (input.signature ?? '').trim(),
              JSON.stringify(fields),
              input.revision ?? null
            ],
            tx
          )
        : await rows<VisualStyleRow>(
            `INSERT INTO marketing.visual_style(id,store_id,name,description,base_layout,html,accent,signature,fields,built_in_role)
             VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10)
             RETURNING ${selectColumns}`,
            [
              randomUUID(),
              storeId,
              input.name.trim(),
              (input.description ?? '').trim(),
              input.baseLayout ?? 'newsletter',
              input.html.trim(),
              input.accent ?? null,
              (input.signature ?? '').trim(),
              JSON.stringify(fields),
              builtInRole ?? null
            ],
            tx
          )

      if (!saved) {
        if (targetId && input.revision !== undefined) {
          const [exists] = await rows(
            'SELECT 1 FROM marketing.visual_style WHERE store_id=$1 AND id=$2 AND deleted_at IS NULL',
            [storeId, targetId],
            tx
          )
          if (exists) {
            throw createError({ statusCode: 409, message: 'Visual style changed' })
          }
        }
        throw createError({ statusCode: 404, message: 'Visual style not found' })
      }
      return toVisualStyle(saved)
    })
  } catch (error) {
    if ((error as { code?: string }).code === '23505') {
      throw createError({ statusCode: 409, message: 'This name is already in use', data: { code: 'DUPLICATE_NAME' } })
    }
    throw error
  }
}

export async function archiveVisualStyle(storeId: string, id: string): Promise<VisualStyle> {
  const role = visualStyleBuiltInRole(id)
  if (role) {
    const [legacyStyle, legacyLayouts] = await Promise.all([marketingStyle(storeId), emailLayouts(storeId)])
    const builtIn = buildBuiltInVisualStyle(role, legacyStyle, legacyLayouts[role])
    const [archived] = await rows<VisualStyleRow>(
      `INSERT INTO marketing.visual_style(id,store_id,name,description,base_layout,html,accent,signature,fields,built_in_role,archived_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,now())
       ON CONFLICT (store_id, built_in_role) WHERE built_in_role IS NOT NULL
       DO UPDATE SET archived_at=COALESCE(marketing.visual_style.archived_at, now()), deleted_at=NULL, revision=marketing.visual_style.revision+1
       RETURNING ${selectColumns}`,
      [
        randomUUID(),
        storeId,
        builtIn.name,
        builtIn.description,
        builtIn.baseLayout,
        builtIn.html,
        builtIn.accent,
        builtIn.signature,
        JSON.stringify(builtIn.fields),
        role
      ]
    )
    return toVisualStyle(archived!)
  }

  const [archived] = await rows<VisualStyleRow>(
    `UPDATE marketing.visual_style
     SET archived_at=COALESCE(archived_at, now()), revision=revision+1
     WHERE store_id=$1 AND id=$2 AND deleted_at IS NULL
     RETURNING ${selectColumns}`,
    [storeId, id]
  )
  if (!archived) {
    throw createError({ statusCode: 404, message: 'Visual style not found' })
  }
  return toVisualStyle(archived)
}

export async function restoreVisualStyle(storeId: string, id: string): Promise<VisualStyle> {
  try {
    const [restored] = await rows<VisualStyleRow>(
      `UPDATE marketing.visual_style
       SET archived_at=NULL, revision=revision+1
       WHERE store_id=$1 AND id=$2 AND deleted_at IS NULL
       RETURNING ${selectColumns}`,
      [storeId, id]
    )
    if (!restored) {
      throw createError({ statusCode: 404, message: 'Visual style not found' })
    }
    return toVisualStyle(restored)
  } catch (error) {
    if ((error as { code?: string }).code === '23505') {
      throw createError({
        statusCode: 409,
        message: 'An active visual style with this name already exists',
        data: { code: 'DUPLICATE_NAME' }
      })
    }
    throw error
  }
}

export async function deleteVisualStyle(storeId: string, id: string) {
  const role = visualStyleBuiltInRole(id)
  if (role) {
    const [legacyStyle, legacyLayouts] = await Promise.all([marketingStyle(storeId), emailLayouts(storeId)])
    const builtIn = buildBuiltInVisualStyle(role, legacyStyle, legacyLayouts[role])
    const [tombstone] = await rows<{ id: string }>(
      `INSERT INTO marketing.visual_style(id,store_id,name,description,base_layout,html,accent,signature,fields,built_in_role,archived_at,deleted_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,now(),now())
       ON CONFLICT (store_id, built_in_role) WHERE built_in_role IS NOT NULL
       DO UPDATE SET deleted_at=now(), archived_at=COALESCE(marketing.visual_style.archived_at, now())
       RETURNING id`,
      [
        randomUUID(),
        storeId,
        builtIn.name,
        builtIn.description,
        builtIn.baseLayout,
        builtIn.html,
        builtIn.accent,
        builtIn.signature,
        JSON.stringify(builtIn.fields),
        role
      ]
    )
    return tombstone!
  }

  const [existing] = await rows<{ id: string; builtInRole: LetterTemplate | null }>(
    'SELECT id, built_in_role AS "builtInRole" FROM marketing.visual_style WHERE store_id=$1 AND id=$2 AND deleted_at IS NULL',
    [storeId, id]
  )
  if (!existing) {
    throw createError({ statusCode: 404, message: 'Visual style not found' })
  }
  if (existing.builtInRole) {
    await rows(
      'UPDATE marketing.visual_style SET deleted_at=now(), archived_at=COALESCE(archived_at, now()) WHERE store_id=$1 AND id=$2',
      [storeId, id]
    )
    return { id: existing.id }
  }
  const [deleted] = await rows<{ id: string }>(
    'DELETE FROM marketing.visual_style WHERE store_id=$1 AND id=$2 RETURNING id',
    [storeId, id]
  )
  return deleted!
}
