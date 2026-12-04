import { randomUUID } from 'node:crypto'
import { createError } from 'h3'
import { formAnswerSchema } from '@nuxt-customer-portal/core/shared/forms'
import { snapshotFormAnswers } from '@nuxt-customer-portal/core/server/utils/form-questions'
import { rows, transaction } from '@nuxt-customer-portal/products/server/utils/database'
import { parseInput } from '@nuxt-customer-portal/products/server/utils/validation'
import type { Contact } from '../../shared/types'
import type { LiveSignupSubmission, SignupTrigger } from '../../shared/validation'
import { matchesSignupCondition, signupConsentText } from '../../shared/signup-form'
import { liveSignupForm, publicSignupCopy } from './signup-forms'
import { queueTopicConfirmation } from './topic-invitations'

export async function submitSignupForm(slug: string, input: LiveSignupSubmission) {
  return transaction(async (tx) => {
    const form = await liveSignupForm(slug, tx)
    const copy = publicSignupCopy(form, input.locale)
    if (form.revision !== input.revision || copy.topic !== input.topic || copy.locale !== input.locale) {
      throw createError({ statusCode: 409, data: { code: 'SIGNUP_FORM_CHANGED' } })
    }
    const answers = parseInput(formAnswerSchema(copy), input.answers ?? {})

    await tx.query(
      `INSERT INTO marketing.contact(id,store_id,email,name,locale,unsubscribe_token) VALUES($1,$2,$3,$4,$5,$6)
       ON CONFLICT (store_id,email) DO NOTHING`,
      [randomUUID(), form.store_id, input.email, input.name, copy.locale, randomUUID()]
    )
    const [contact] = await rows<Pick<Contact, 'id' | 'status'>>(
      'SELECT id,status FROM marketing.contact WHERE store_id=$1 AND email=$2 FOR UPDATE',
      [form.store_id, input.email],
      tx
    )
    if (!contact || contact.status === 'suppressed') {
      return
    }
    const [recent] = await rows(
      `SELECT 1 FROM marketing.topic_invitation i
       JOIN marketing.contact c ON c.store_id=i.store_id AND c.id=i.contact_id
       WHERE i.store_id=$1 AND i.contact_id=$2 AND i.purpose_id=$3 AND i.signup_form_id=$4
         AND i.expires_at>now() AND i.revoked_at IS NULL
         AND (c.withdrawn_at IS NULL OR c.withdrawn_at<i.created_at)
         AND NOT EXISTS (
           SELECT 1 FROM marketing.permission p WHERE p.store_id=i.store_id AND p.contact_id=i.contact_id
             AND p.purpose_id=i.purpose_id AND p.withdrawn_at>=i.created_at
         )
       LIMIT 1`,
      [form.store_id, contact.id, form.purpose_id, form.id],
      tx
    )
    if (recent) {
      return
    }
    const workflows = await rows<{ workflow_id: string; condition: SignupTrigger['condition'] }>(
      `SELECT t.workflow_id,t.condition FROM marketing.signup_workflow_trigger t
       JOIN marketing.workflow w ON w.id=t.workflow_id AND w.store_id=t.store_id
       WHERE t.store_id=$1 AND t.form_id=$2 AND w.archived_at IS NULL ORDER BY t.workflow_id`,
      [form.store_id, form.id],
      tx
    )
    await queueTopicConfirmation(tx, {
      storeId: form.store_id,
      contactId: contact.id,
      purposeId: form.purpose_id,
      label: copy.topic,
      locale: copy.locale,
      signup: {
        formId: form.id,
        workflowIds: workflows
          .filter(({ condition }) => matchesSignupCondition(condition, answers))
          .map(({ workflow_id }) => workflow_id),
        answers: snapshotFormAnswers(copy.questions, answers),
        wording: [copy.description, signupConsentText(copy.locale, copy.topic)].filter(Boolean).join('\n\n')
      }
    })
  })
}
