import { randomUUID } from 'node:crypto'
import { createError } from 'h3'
import type { PoolClient } from 'pg'
import { renderFormQuestions } from '@nuxt-customer-portal/core/server/utils/form-questions'
import { rows, transaction } from '@nuxt-customer-portal/products/server/utils/database'
import { renderDescription } from '@nuxt-customer-portal/products/server/utils/markdown'
import type { Locale, SignupForm, SignupFormOption, PublicSignupForm, Purpose } from '../../shared/types'
import type { SignupFormInput, SignupTrigger } from '../../shared/validation'
import { signupFormHasPurpose, signupQuestionPurposeIds, validSignupCondition } from '../../shared/signup-form'
import { checkoutPurposeLabels, purposeLabel, requirePurpose } from './purposes'

const formColumns = 'id,name,slug,purpose_id AS "purposeId",copy,published,revision,questions'
export const listSignupFormOptions = (storeId: string) =>
  rows<SignupFormOption>(
    `SELECT id,name,COALESCE(purpose_id,guide->>'newsletterId') AS "purposeId",questions FROM marketing.signup_form WHERE store_id=$1 AND (purpose_id IS NOT NULL OR guide->>'newsletterId' IS NOT NULL) ORDER BY lower(name),id`,
    [storeId]
  )

async function validateQuestionPurposes(storeId: string, questions: SignupForm['questions'], tx: PoolClient) {
  const ids = [...new Set(signupQuestionPurposeIds(questions))]
  const purposes = await checkoutPurposeLabels(storeId, ids, tx)
  if (purposes.length !== ids.length) {
    throw createError({ statusCode: 409, data: { code: 'INVALID_SIGNUP_CONSENT_PURPOSE' } })
  }
}

export async function saveSignupForm(storeId: string, input: SignupFormInput, id?: string) {
  return transaction(async (tx) => {
    await requirePurpose(storeId, input.purposeId, tx)
    if (id) {
      const [current] = await rows<SignupForm>(
        `SELECT ${formColumns} FROM marketing.signup_form WHERE store_id=$1 AND id=$2 AND guide IS NULL FOR UPDATE`,
        [storeId, id],
        tx
      )
      if (!current) {
        throw createError({ statusCode: 404 })
      }
      const questions = input.questions ?? current.questions
      await validateQuestionPurposes(storeId, questions, tx)
      const triggers = await rows<Pick<SignupTrigger, 'condition'> & { purposeId: string }>(
        `SELECT t.condition,v.purpose_id AS "purposeId" FROM marketing.signup_workflow_trigger t
         JOIN marketing.workflow w ON w.id=t.workflow_id AND w.store_id=t.store_id
         JOIN marketing.workflow_version v ON v.workflow_id=w.id AND v.store_id=w.store_id AND v.revision=w.revision
         WHERE t.store_id=$1 AND t.form_id=$2 AND w.archived_at IS NULL`,
        [storeId, id],
        tx
      )
      if (
        triggers.some(
          ({ purposeId }) =>
            !signupFormHasPurpose({ purposeId: input.purposeId, questions }, purposeId) ||
            (purposeId === current.purposeId && current.purposeId !== input.purposeId)
        )
      ) {
        throw createError({ statusCode: 409, data: { code: 'SIGNUP_PURPOSE_IN_USE' } })
      }
      if (triggers.some(({ condition }) => !validSignupCondition(questions, condition))) {
        throw createError({ statusCode: 409, data: { code: 'SIGNUP_QUESTION_IN_USE' } })
      }
      const [saved] = await rows<SignupForm>(
        `UPDATE marketing.signup_form SET name=$3,purpose_id=$4,copy=$5,published=$6,questions=$7,revision=revision+1
         WHERE store_id=$1 AND id=$2 RETURNING ${formColumns}`,
        [storeId, id, input.name, input.purposeId, input.copy, input.published, JSON.stringify(questions)],
        tx
      )
      return saved!
    }
    await validateQuestionPurposes(storeId, input.questions ?? [], tx)
    const formId = randomUUID()
    const stem = input.name
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 90)
      .replace(/^-|-$/g, '')
    const slug = `${stem || 'signup'}-${formId.slice(0, 8)}`
    const [saved] = await rows<SignupForm>(
      `INSERT INTO marketing.signup_form(id,store_id,name,slug,purpose_id,copy,published,questions)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING ${formColumns}`,
      [
        formId,
        storeId,
        input.name,
        slug,
        input.purposeId,
        input.copy,
        input.published,
        JSON.stringify(input.questions ?? [])
      ],
      tx
    )
    return saved!
  })
}

interface LiveSignupForm {
  id: string
  store_id: string
  purpose_id: string
  guide: Pick<import('../../shared/workspace').Guide, 'newsletterId' | 'fileIds' | 'askPhone' | 'message'> | null
  revision: number
  copy: SignupForm['copy']
  questions: SignupForm['questions']
  default_locale: Locale
  languages: Locale[]
  label: Purpose['label']
  questionPurposes: Pick<Purpose, 'id' | 'label'>[]
}

export async function liveSignupForm(slug: string, tx?: PoolClient) {
  const [form] = await rows<LiveSignupForm>(
    `SELECT f.id,f.store_id,f.purpose_id,f.guide,f.revision,f.copy,f.questions,s.default_locale,s.languages,p.label,
       COALESCE((SELECT jsonb_agg(jsonb_build_object('id',q.id,'label',q.label))
         FROM marketing.purpose q WHERE q.store_id=f.store_id AND q.id IN (
           SELECT question->>'purposeId' FROM jsonb_array_elements(f.questions) AS question
           WHERE question->>'type'='marketing'
         )),'[]') AS "questionPurposes"
     FROM marketing.signup_form f
     JOIN products.store s ON s.id=true AND s.organization_id=f.store_id
     LEFT JOIN marketing.purpose p ON p.store_id=f.store_id AND p.id=COALESCE(f.purpose_id,f.guide->>'newsletterId')
     WHERE f.slug=$1 AND f.published AND s.enabled AND s.mode='live'
     ${tx ? 'FOR SHARE OF f,s' : ''}`,
    [slug],
    tx
  )
  if (!form) {
    throw createError({ statusCode: 404 })
  }
  return form
}

export function publicSignupCopy(form: LiveSignupForm, requested?: Locale): PublicSignupForm {
  const languages = form.languages.filter((language) => form.copy[language].title)
  const locale =
    (requested && languages.includes(requested) && requested) ||
    (languages.includes(form.default_locale) && form.default_locale) ||
    languages[0] ||
    (form.copy.en.title ? 'en' : 'nl')
  return {
    ...form.copy[locale],
    locale,
    languages: languages.length ? languages : [locale],
    topic: form.label ? purposeLabel(form.label, locale) : '',
    ...(form.guide
      ? {
          guide: {
            askPhone: form.guide.askPhone,
            newsletter: form.label ? purposeLabel(form.label, locale) : null,
            newsletterId: form.guide.newsletterId
          }
        }
      : {}),
    questions: renderFormQuestions(
      form.questions.filter(
        (question) =>
          question.type !== 'marketing' ||
          !question.purposeId ||
          form.questionPurposes.some(({ id }) => id === question.purposeId)
      ),
      locale,
      renderDescription,
      form.questionPurposes
    ),
    revision: form.revision
  }
}
