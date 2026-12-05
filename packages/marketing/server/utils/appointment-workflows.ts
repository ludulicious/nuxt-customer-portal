import { createError } from 'h3'
import type { PoolClient } from 'pg'
import { emailRecipientName } from '@nuxt-customer-portal/core/shared/email-recipient'
import { baseUrl } from '@nuxt-customer-portal/products/server/utils/access'
import { planningOrderIntegration } from '@nuxt-customer-portal/products/server/utils/contracts'
import { rows, transaction } from '@nuxt-customer-portal/products/server/utils/database'
import type { AppointmentProduct, EmailSnapshot, Locale } from '../../shared/types'
import {
  formatAppointmentWorkflowDate,
  sendAppointmentWorkflowEmail,
  type AppointmentWorkflowMessage
} from './appointment-workflow-email'
import { selectEmail } from './email-content'

const activeProduct = `p.data->'planning'->>'enabled'='true' AND p.data->>'status'<>'archived'`

export function appointmentWorkflowProducts(storeId: string) {
  if (!planningOrderIntegration()) {
    return Promise.resolve(null)
  }
  return rows<AppointmentProduct>(
    `SELECT p.id,COALESCE(NULLIF(p.data->'content'->'en'->>'title',''),NULLIF(p.data->'content'->'nl'->>'title',''),p.slug) AS name,
       COALESCE(${activeProduct},false) AS active
     FROM products.product p WHERE p.store_id=$1 AND ((${activeProduct}) OR EXISTS (
       SELECT 1 FROM marketing.workflow w JOIN marketing.workflow_version v ON v.workflow_id=w.id AND v.revision=w.revision
       WHERE w.store_id=$1 AND v.appointment_trigger->>'productId'=p.id
     ))
     ORDER BY active DESC,lower(COALESCE(NULLIF(p.data->'content'->'en'->>'title',''),p.data->'content'->'nl'->>'title',p.slug)),p.id`,
    [storeId]
  )
}

export async function requireAppointmentWorkflowProduct(
  storeId: string,
  productId: string,
  tx: PoolClient,
  workflowId?: string
) {
  const product = planningOrderIntegration()
    ? await rows(
        `SELECT p.id FROM products.product p WHERE p.store_id=$1 AND p.id=$2 AND ((${activeProduct}) OR EXISTS (
        SELECT 1 FROM marketing.workflow w JOIN marketing.workflow_version v ON v.workflow_id=w.id AND v.revision=w.revision
        WHERE w.store_id=$1 AND w.id=$3 AND v.appointment_trigger->>'productId'=p.id
      )) FOR SHARE OF p`,
        [storeId, productId, workflowId ?? null],
        tx
      )
    : []
  if (!product.length) {
    throw createError({
      statusCode: 409,
      message: 'Select an appointment product',
      data: { code: 'INVALID_APPOINTMENT_PRODUCT' }
    })
  }
}

// Read the committed booking audit so Marketing can retry independently of checkout and Planning.
export async function collectAppointmentWorkflowRuns(storeId: string) {
  const inserted = await rows<{ run_id: string }>(
    `WITH eligible AS (
       SELECT w.id AS workflow_id, v.revision, v.steps, a.id AS appointment_id, a.reservation_id, o.email
       FROM marketing.workflow w
       JOIN planning.audit b ON b.action='booked' AND b.created_at>=w.activated_at
       JOIN planning.appointment a ON a.id=b.appointment_id AND a.store_id=w.store_id
       JOIN planning.reservation original ON original.id=(b.data->>'reservationId')::uuid
       JOIN products.orders o ON o.id=a.order_id AND o.store_id=a.store_id
       JOIN LATERAL (
         SELECT version.revision,version.appointment_trigger,version.steps FROM marketing.workflow_version version
         WHERE version.workflow_id=w.id AND version.published_at<=b.created_at
         ORDER BY version.revision DESC LIMIT 1
       ) v ON v.appointment_trigger->>'productId'=a.product_id
       WHERE w.store_id=$1 AND w.kind='appointment' AND NOT w.paused
         AND a.status='confirmed' AND a.start_at>now() AND o.status IN ('paid','accepted') AND o.snapshot->>'storeMode'='live'
         AND (v.appointment_trigger->>'date' IS NULL OR (v.appointment_trigger->>'date')::date=
           (original.start_at AT TIME ZONE COALESCE(NULLIF(original.snapshot->>'timezone',''),'Europe/Amsterdam'))::date)
         AND NOT EXISTS(SELECT 1 FROM marketing.appointment_run r WHERE r.workflow_id=w.id AND r.appointment_id=a.id)
       ORDER BY b.created_at,b.id,w.id LIMIT 100 FOR SHARE OF w
     ), runs AS (
       INSERT INTO marketing.appointment_run(id,store_id,workflow_id,revision,appointment_id,email)
       SELECT gen_random_uuid()::text,$1,workflow_id,revision,appointment_id,email FROM eligible
       ON CONFLICT(workflow_id,appointment_id) DO NOTHING RETURNING id,workflow_id,appointment_id
     )
     INSERT INTO marketing.appointment_delivery(id,run_id,step,reservation_id)
     SELECT gen_random_uuid()::text,r.id,s.position-1,e.reservation_id
     FROM runs r JOIN eligible e USING (workflow_id,appointment_id)
     CROSS JOIN LATERAL jsonb_array_elements(e.steps) WITH ORDINALITY AS s(item,position)
     RETURNING run_id`,
    [storeId]
  )
  return new Set(inserted.map((job) => job.run_id)).size
}

const jobSchedule = `
  FROM marketing.appointment_delivery d
  JOIN marketing.appointment_run r ON r.id=d.run_id
  JOIN marketing.workflow w ON w.id=r.workflow_id AND w.store_id=r.store_id
  JOIN marketing.workflow_version v ON v.workflow_id=r.workflow_id AND v.revision=r.revision
  JOIN planning.appointment a ON a.id=r.appointment_id AND a.store_id=r.store_id
  JOIN planning.reservation booking ON booking.id=a.reservation_id
  JOIN products.orders o ON o.id=a.order_id AND o.store_id=r.store_id
  CROSS JOIN LATERAL (SELECT COALESCE(NULLIF(a.snapshot->>'timezone',''),'Europe/Amsterdam') AS timezone,
    v.steps->d.step AS step) context
  CROSS JOIN LATERAL (SELECT CASE WHEN context.step->'timing'->>'reference'='booking' THEN r.created_at
    ELSE marketing.appointment_reminder_due(a.start_at, context.timezone,
      (context.step->'timing'->'duration'->>'days')::int,
      (context.step->'timing'->'duration'->>'hours')::int,
      (context.step->'timing'->'duration'->>'minutes')::int)
    END AS due_at) schedule`

const dispatchable = `(d.status='queued' OR (d.status='skipped' AND d.error='past_due' AND d.reservation_id<>a.reservation_id))`

interface ScheduledJob {
  id: string
  available_at: Date
  due_at: Date
  start_at: Date
  first_attempt_at: Date | null
  changed: boolean
  paused: boolean
  archived: boolean
  valid: boolean
  confirmed_at: Date | null
  reservation_id: string
  attempts: number
  reference: 'booking' | 'before-start'
  email: string
  name: string | null
  first_name: string | null
  locale: Locale
  timezone: string
  title: string
  appointment_id: string
  meeting_url: string | null
  copy: EmailSnapshot
  payload: AppointmentWorkflowMessage | null
}

async function lockAppointmentJob(tx: PoolClient, storeId: string, id: string) {
  const [job] = await rows<ScheduledJob>(
    `SELECT d.id,d.available_at,schedule.due_at,a.start_at,d.first_attempt_at,
       d.reservation_id<>a.reservation_id AS changed,w.paused,w.archived_at IS NOT NULL AS archived,
       a.status='confirmed' AND o.status IN ('paid','accepted') AND o.snapshot->>'storeMode'='live' AS valid,
       booking.confirmed_at,a.reservation_id,d.attempts,context.step->'timing'->>'reference' AS reference,
       o.email,o.snapshot->'billing'->>'name' AS name,o.snapshot->'billing'->>'firstName' AS first_name,
       CASE WHEN o.snapshot->>'locale'='nl' THEN 'nl' ELSE 'en' END AS locale,context.timezone,
       a.snapshot->>'title' AS title,a.id AS appointment_id,a.meeting_url,context.step->'copy' AS copy,d.payload
     ${jobSchedule} WHERE r.store_id=$1 AND d.id=$2 AND ${dispatchable}
     FOR UPDATE OF d SKIP LOCKED FOR SHARE OF a,w`,
    [storeId, id],
    tx
  )
  return job
}

async function appointmentJobReady(tx: PoolClient, job: ScheduledJob, now: Date) {
  const skip = job.archived
    ? 'workflow_archived'
    : !job.valid
      ? 'appointment_unavailable'
      : job.start_at <= now
        ? 'appointment_started'
        : job.changed && job.first_attempt_at
          ? 'appointment_changed_after_attempt'
          : job.reference === 'before-start' && job.confirmed_at && job.due_at < job.confirmed_at
            ? 'past_due'
            : null
  if (skip) {
    await tx.query(
      `UPDATE marketing.appointment_delivery SET status='skipped',error=$2,reservation_id=$3 WHERE id=$1`,
      [job.id, skip, job.reservation_id]
    )
    return false
  }
  if (job.changed) {
    await tx.query(
      `UPDATE marketing.appointment_delivery SET status='queued',error=NULL,reservation_id=$2 WHERE id=$1`,
      [job.id, job.reservation_id]
    )
  }
  return !job.paused && job.due_at <= now && job.available_at <= now
}

function appointmentMessage(job: ScheduledJob, fallback: Locale): AppointmentWorkflowMessage {
  const copy = selectEmail(job.copy, job.locale, fallback)
  const locale = copy === job.copy.nl ? 'nl' : 'en'
  return {
    email: job.email,
    locale,
    copy,
    values: {
      first_name: job.first_name || '',
      contact_name: emailRecipientName({ firstName: job.first_name, displayName: job.name, email: job.email }),
      contact_email: job.email,
      appointment_title: job.title,
      appointment_date: formatAppointmentWorkflowDate(job.start_at, job.timezone, locale),
      appointment_url: `${baseUrl()}/appointments/${job.appointment_id}`,
      meeting_url: job.meeting_url ?? ''
    }
  }
}

export async function processAppointmentWorkflowDelivery(
  storeId: string,
  id: string,
  fallback: Locale,
  send = sendAppointmentWorkflowEmail
) {
  const prepared = await transaction(async (tx) => {
    const job = await lockAppointmentJob(tx, storeId, id)
    const now = new Date()
    if (!job || !(await appointmentJobReady(tx, job, now))) {
      return false
    }
    if (job.first_attempt_at && now.getTime() - job.first_attempt_at.getTime() >= 23 * 60 * 60 * 1000) {
      await tx.query(
        `UPDATE marketing.appointment_delivery SET status='failed',error='retry_window_expired' WHERE id=$1`,
        [id]
      )
      return false
    }
    if (!job.payload) {
      await tx.query(`UPDATE marketing.appointment_delivery SET payload=$2,first_attempt_at=now() WHERE id=$1`, [
        id,
        appointmentMessage(job, fallback)
      ])
    }
    return true
  })
  if (!prepared) {
    return false
  }
  return transaction(async (tx) => {
    const job = await lockAppointmentJob(tx, storeId, id)
    if (!job || !(await appointmentJobReady(tx, job, new Date())) || !job.payload) {
      return false
    }
    const providerId = await send(id, { ...job.payload, storeId }).catch(() => null)
    if (providerId) {
      await tx.query(
        `UPDATE marketing.appointment_delivery SET status='accepted',provider_id=$2,attempts=attempts+1,error=NULL WHERE id=$1`,
        [id, providerId]
      )
      return true
    }
    const attempts = job.attempts + 1
    await tx.query(
      `UPDATE marketing.appointment_delivery SET attempts=$2,status=$3,error='appointment_email_failed',
         available_at=now()+make_interval(mins => $4) WHERE id=$1`,
      [id, attempts, attempts < 8 ? 'queued' : 'failed', Math.min(60, 2 ** attempts)]
    )
    return false
  })
}

export async function processAppointmentWorkflowDeliveries(storeId: string, fallback: Locale) {
  const jobs = await rows<{ id: string }>(
    `SELECT d.id ${jobSchedule} WHERE r.store_id=$1 AND ${dispatchable}
       AND (w.archived_at IS NOT NULL OR a.status='cancelled' OR a.start_at<=now() OR d.reservation_id<>a.reservation_id OR
         (NOT w.paused AND schedule.due_at<=now() AND d.available_at<=now()))
     ORDER BY schedule.due_at,d.id LIMIT 100`,
    [storeId]
  )
  let accepted = 0
  for (const { id } of jobs) {
    accepted += Number(await processAppointmentWorkflowDelivery(storeId, id, fallback))
  }
  return accepted
}
