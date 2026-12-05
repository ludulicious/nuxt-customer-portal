import { createError } from 'h3'
import type { PoolClient } from 'pg'
import { rows, transaction } from '@nuxt-customer-portal/products/server/utils/database'

export async function setWorkflowDownloadSection(storeId: string, id: string, inDownloadSection: boolean) {
  const [workflow] = await rows<{ id: string }>(
    `UPDATE marketing.workflow SET in_download_section=$3
     WHERE store_id=$1 AND id=$2 AND kind='checkout' AND archived_at IS NULL RETURNING id`,
    [storeId, id, inDownloadSection]
  )
  if (!workflow) {
    throw createError({ statusCode: 404 })
  }
  return workflow
}

export async function workflowDeletion(storeId: string, id: string, tx?: PoolClient) {
  const [workflow] = await rows<{ name: string; canDelete: boolean }>(
    `SELECT w.name, w.archived_at IS NULL AND NOT EXISTS (
       SELECT 1 FROM jsonb_array_elements(COALESCE(w.draft->'steps','[]')) AS draft(step)
       WHERE NULLIF(step->'action'->>'emailId','') IS NOT NULL OR NULLIF(step->'action'->>'segmentId','') IS NOT NULL
     ) AND NOT EXISTS (
       SELECT 1 FROM marketing.workflow_version v CROSS JOIN LATERAL jsonb_array_elements(v.steps) AS version(step)
       WHERE v.store_id=w.store_id AND v.workflow_id=w.id AND step->'action'->>'type' IS DISTINCT FROM 'wait'
     ) AND NOT EXISTS (
       SELECT 1 FROM marketing.enrollment e WHERE e.store_id=w.store_id AND e.workflow_id=w.id
     ) AND NOT EXISTS (
       SELECT 1 FROM marketing.appointment_run r WHERE r.store_id=w.store_id AND r.workflow_id=w.id
     ) AS "canDelete"
     FROM marketing.workflow w WHERE w.store_id=$1 AND w.id=$2`,
    [storeId, id],
    tx
  )
  if (!workflow) {
    throw createError({ statusCode: 404 })
  }
  return workflow
}

export async function deleteWorkflow(storeId: string, id: string, name: string) {
  return transaction(async (tx) => {
    await tx.query('SELECT id FROM marketing.workflow WHERE store_id=$1 AND id=$2 FOR UPDATE', [storeId, id])
    const workflow = await workflowDeletion(storeId, id, tx)
    if (workflow.name !== name) {
      throw createError({ statusCode: 400, data: { code: 'WORKFLOW_NAME_CHANGED' } })
    }
    if (!workflow.canDelete) {
      throw createError({ statusCode: 409, data: { code: 'WORKFLOW_ARCHIVE_REQUIRED' } })
    }
    await tx.query('DELETE FROM marketing.signup_workflow_trigger WHERE store_id=$1 AND workflow_id=$2', [storeId, id])
    await tx.query('DELETE FROM marketing.workflow_version WHERE store_id=$1 AND workflow_id=$2', [storeId, id])
    await tx.query('DELETE FROM marketing.workflow WHERE store_id=$1 AND id=$2', [storeId, id])
    return { success: true }
  })
}

export async function archiveWorkflow(storeId: string, id: string) {
  const [workflow] = await rows<{ id: string }>(
    `UPDATE marketing.workflow SET archived_at=COALESCE(archived_at,statement_timestamp()),paused=true
     WHERE store_id=$1 AND id=$2 RETURNING id`,
    [storeId, id]
  )
  if (!workflow) {
    throw createError({ statusCode: 404 })
  }
  return workflow
}
