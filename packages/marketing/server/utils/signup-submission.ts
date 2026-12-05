import { queueGuide } from './guides'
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
      `INSERT INTO marketing.contact(id,store_id,email,name,locale,unsubscribe_token,first_name,last_name,phone) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (store_id,email) DO NOTHING`,
      [
        randomUUID(),
        form.store_id,
        input.email,
        input.name || [input.firstName, input.lastName].filter(Boolean).join(' '),
        copy.locale,
        randomUUID(),
        input.firstName || null,
        input.lastName || null,
        form.guide?.askPhone ? input.phone || null : null
      ]
    )
    const [contact] = await rows<Pick<Contact, 'id' | 'status'>>(
      'SELECT id,status FROM marketing.contact WHERE store_id=$1 AND email=$2 FOR UPDATE',
      [form.store_id, input.email],
      tx
    )
    if (!contact || contact.status === 'suppressed') {
      return
    }
    if (form.guide) {
      await queueGuide(tx, { ...form, guide: form.guide }, copy, contact.id, input)
      return
    }
    const formAnswers = snapshotFormAnswers(copy.questions, answers)
    const requested = [
      {
        purposeId: form.purpose_id,
        label: copy.topic,
        wording: [copy.description, signupConsentText(copy.locale, copy.topic)].filter(Boolean).join('\n\n'),
        answers: formAnswers
      }
    ]
    for (const question of form.questions) {
      if (question.type !== 'marketing' || !question.purposeId || answers[question.id] !== true) {
        continue
      }
      const displayed = copy.questions.find(({ id }) => id === question.id)
      if (
        displayed?.type !== 'marketing' ||
        !displayed.purposeLabel ||
        input.consentLabels?.[question.id] !== displayed.purposeLabel
      ) {
        throw createError({ statusCode: 409, data: { code: 'SIGNUP_FORM_CHANGED' } })
      }
      requested.push({
        purposeId: question.purposeId,
        label: displayed.purposeLabel,
        wording: displayed.label,
        answers: formAnswers.filter(({ questionId }) => questionId === question.id)
      })
    }
    const recent = await rows<{ purpose_id: string }>(
      `SELECT DISTINCT i.purpose_id FROM marketing.topic_invitation i
       JOIN marketing.contact c ON c.store_id=i.store_id AND c.id=i.contact_id
       WHERE i.store_id=$1 AND i.contact_id=$2 AND i.purpose_id=ANY($3::text[]) AND i.signup_form_id=$4
         AND i.expires_at>now() AND i.revoked_at IS NULL
         AND (c.withdrawn_at IS NULL OR c.withdrawn_at<i.created_at)
         AND NOT EXISTS (
           SELECT 1 FROM marketing.permission p WHERE p.store_id=i.store_id AND p.contact_id=i.contact_id
             AND p.purpose_id=i.purpose_id AND p.withdrawn_at>=i.created_at
         )`,
      [form.store_id, contact.id, requested.map(({ purposeId }) => purposeId), form.id],
      tx
    )
    const pending = new Set(recent.map(({ purpose_id }) => purpose_id))
    const toConfirm = requested.filter(({ purposeId }) => !pending.has(purposeId))
    if (!toConfirm.length) {
      return
    }
    const workflows = await rows<{ workflow_id: string; purpose_id: string; condition: SignupTrigger['condition'] }>(
      `SELECT t.workflow_id,v.purpose_id,t.condition FROM marketing.signup_workflow_trigger t
       JOIN marketing.workflow w ON w.id=t.workflow_id AND w.store_id=t.store_id
       JOIN marketing.workflow_version v ON v.workflow_id=w.id AND v.store_id=w.store_id AND v.revision=w.revision
       WHERE t.store_id=$1 AND t.form_id=$2 AND w.archived_at IS NULL
         AND v.purpose_id=ANY($3::text[]) ORDER BY t.workflow_id`,
      [form.store_id, form.id, toConfirm.map(({ purposeId }) => purposeId)],
      tx
    )
    for (const consent of toConfirm) {
      await queueTopicConfirmation(tx, {
        storeId: form.store_id,
        contactId: contact.id,
        purposeId: consent.purposeId,
        label: consent.label,
        locale: copy.locale,
        signup: {
          formId: form.id,
          workflowIds: workflows
            .filter(
              ({ purpose_id, condition }) =>
                purpose_id === consent.purposeId && matchesSignupCondition(condition, answers)
            )
            .map(({ workflow_id }) => workflow_id),
          answers: consent.answers,
          wording: consent.wording
        }
      })
    }
  })
}
