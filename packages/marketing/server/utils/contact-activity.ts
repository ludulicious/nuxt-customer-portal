import { createError } from 'h3'
import { rows } from '@nuxt-customer-portal/products/server/utils/database'
import type { ConsentHistoryEntry, ContactWorkflowProgress } from '../../shared/types'

export async function getContactActivity(storeId: string, contactId: string) {
  const [contact] = await rows<{ email: string; locale: string }>(
    'SELECT email,locale FROM marketing.contact WHERE store_id=$1 AND id=$2',
    [storeId, contactId]
  )
  if (!contact) {
    throw createError({ statusCode: 404, message: 'Marketing contact not found' })
  }
  const [history, workflows] = await Promise.all([
    rows<ConsentHistoryEntry>(
      `SELECT * FROM (
        SELECT e.id,e.kind,e.method,e.topic_label AS topic,e.occurred_at AS "occurredAt",u.name AS actor,NULL::text AS wording,NULL::jsonb AS answers
        FROM marketing.consent_event e LEFT JOIN public."user" u ON u.id=e.actor_id
        WHERE e.store_id=$1 AND e.contact_id=$2
        UNION ALL
        SELECT 'order:' || s.order_id || ':' || s.question_id,'requested','checkout',s.purpose_label,s.consent_at,NULL,s.wording,NULL
        FROM marketing.source s WHERE s.store_id=$1 AND s.contact_id=$2
        UNION ALL
        SELECT 'invitation:' || i.id,
          CASE WHEN i.signup_form_id IS NULL THEN 'invited' ELSE 'requested' END,
          CASE WHEN i.signup_form_id IS NULL THEN 'invitation' ELSE 'signup-form' END,
          i.purpose_label,i.created_at,u.name,i.signup_wording,CASE WHEN i.confirmed_at IS NOT NULL THEN i.signup_answers END
        FROM marketing.topic_invitation i LEFT JOIN public."user" u ON u.id=i.invited_by
        WHERE i.store_id=$1 AND i.contact_id=$2
      ) events ORDER BY "occurredAt" DESC,id`,
      [storeId, contactId]
    ),
    rows<ContactWorkflowProgress>(
      `WITH runs AS (
        SELECT e.id,e.started_at,w.id AS workflow_id,w.name,w.kind,w.paused,w.archived_at,e.state,e.revision
        FROM marketing.enrollment e JOIN marketing.workflow w ON w.store_id=e.store_id AND w.id=e.workflow_id
        WHERE e.store_id=$1 AND e.contact_id=$2
        UNION ALL
        SELECT r.id,r.created_at,w.id,w.name,w.kind,w.paused,w.archived_at,NULL,r.revision
        FROM marketing.appointment_run r JOIN marketing.workflow w ON w.store_id=r.store_id AND w.id=r.workflow_id
        WHERE r.store_id=$1 AND r.email=$3
      )
      SELECT r.id,r.name,r.kind,r.revision,r.started_at AS "startedAt",progress.steps,
        CASE
          WHEN r.state IN ('completed','stopped') THEN r.state
          WHEN r.archived_at IS NOT NULL AND (r.state='active' OR progress.queued OR progress.archive_skipped) THEN 'stopped'
          WHEN r.state='active' OR progress.queued THEN CASE WHEN r.paused THEN 'paused' ELSE 'active' END
          WHEN progress.accepted AND NOT progress.failed THEN 'completed'
          ELSE 'stopped'
        END AS state
      FROM runs r JOIN marketing.workflow_version v ON v.workflow_id=r.workflow_id AND v.revision=r.revision
      CROSS JOIN LATERAL (
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
          'type',COALESCE(s.step->'action'->>'type','email'),
          'name',COALESCE(s.step->>'segmentName',
            NULLIF(d.payload->>'subject',''), NULLIF(ad.payload->>'subject',''),
            NULLIF(s.step->'copy'->$4::text->>'subject',''),
            NULLIF(s.step->'copy'->'en'->>'subject',''), NULLIF(s.step->'copy'->'nl'->>'subject','')
          ),
          'status',CASE WHEN r.archived_at IS NOT NULL AND COALESCE(d.status,ad.status,'waiting') IN ('queued','waiting')
            THEN 'skipped' ELSE COALESCE(d.status,ad.status,'waiting') END,
          'dueAt',COALESCE(d.due_at,ad.available_at)
        ) ORDER BY s.position),'[]') AS steps,
          bool_or(ad.status='queued') AS queued,
          bool_or(ad.error='workflow_archived') AS archive_skipped,
          bool_or(ad.status='accepted') AS accepted,
          bool_or(ad.status='failed') AS failed
        FROM jsonb_array_elements(v.steps) WITH ORDINALITY AS s(step,position)
        LEFT JOIN marketing.delivery d ON r.kind='checkout' AND d.enrollment_id=r.id AND d.step=s.position-1
        LEFT JOIN marketing.appointment_delivery ad ON r.kind='appointment' AND ad.run_id=r.id AND ad.step=s.position-1
      ) progress
      ORDER BY r.started_at DESC NULLS LAST,r.name,r.id`,
      [storeId, contactId, contact.email, contact.locale]
    )
  ])
  return { history, workflows }
}
