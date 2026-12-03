import { createHash, randomUUID } from 'node:crypto'
import { createError } from 'h3'
import { z } from 'zod'
import type { PoolClient } from 'pg'
import {
  checkoutAnswerSchema,
  checkoutFormId,
  checkoutFormListSchema,
  checkoutFormPreviewSchema,
  checkoutFormSchema,
  checkoutFormSchemaFor,
  type CheckoutAnswer,
  defaultCheckoutFormSchema,
  type CheckoutForm,
  type CheckoutFormInput,
  type CheckoutFormOption,
  type CheckoutFormPreview,
  type CheckoutFormSnapshot,
  type CheckoutFormSubmission,
  type CheckoutMarketingOptions,
  type CheckoutQuestion,
  type CheckoutPurposeLabel,
  type PublicCheckoutForm,
  type PublicCheckoutQuestion
} from '../../shared/checkout-forms'
import { checkoutAppearanceSchema } from '../../shared/checkout-appearance'
import { markdownStyleSchema } from '../../shared/markdown-style'
import type { Locale, Page, Product } from '../../shared/types'
import { rows, transaction } from './database'
import { parseInput } from './validation'
import { renderDescription } from './markdown'

interface CheckoutMarketing {
  options(storeId: string): Promise<CheckoutMarketingOptions | null>
  ready(storeId: string): Promise<boolean>
  purposeLabels(storeId: string, ids: string[], tx?: PoolClient): Promise<CheckoutPurposeLabel[]>
  workflowMatches(
    storeId: string,
    formId: string,
    tx: PoolClient
  ): Promise<{ questionId: string; workflowId: string; purposeId: string | null }[]>
}

let marketing: CheckoutMarketing | undefined
export function registerCheckoutMarketing(integration: CheckoutMarketing) {
  marketing = integration
}
export const checkoutMarketingOptions = async (storeId: string) => (await marketing?.options(storeId)) ?? null
export const checkoutMarketingReady = async (storeId: string) =>
  (await marketing?.ready(storeId).catch(() => false)) ?? false

type FormRow = Pick<CheckoutForm, 'id' | 'revision' | 'archived' | 'name'> & {
  definition: Omit<CheckoutFormInput, 'name'>
}
const toForm = ({ definition, ...row }: FormRow): CheckoutForm => ({ ...row, questions: definition.questions })

export async function listCheckoutForms(storeId: string, input: unknown): Promise<Page<CheckoutForm>> {
  const q = parseInput(checkoutFormListSchema, input)
  const where = 'store_id=$1 AND name ILIKE $2 AND ($3::boolean IS NULL OR archived=$3)'
  const args = [storeId, `%${q.search}%`, q.status === 'all' ? null : q.status === 'archived']
  const [count] = await rows<{ count: number }>(
    `SELECT count(*)::int AS count FROM products.checkout_form WHERE ${where}`,
    args
  )
  const found = await rows<FormRow>(
    `SELECT id,name,definition,revision,archived FROM products.checkout_form WHERE ${where}
     ORDER BY ${q.sortBy === 'name' ? 'lower(name)' : 'updated_at'} ${q.sortDir === 'asc' ? 'ASC' : 'DESC'},id LIMIT 20 OFFSET $4`,
    [...args, (q.page - 1) * 20]
  )
  const total = count?.count ?? 0
  return {
    items: found.map(toForm),
    pagination: { page: q.page, pageSize: 20, totalItems: total, totalPages: Math.ceil(total / 20) }
  }
}

export const checkoutFormOptions = (storeId: string) =>
  rows<CheckoutFormOption>(
    'SELECT id,name FROM products.checkout_form WHERE store_id=$1 AND NOT archived ORDER BY lower(name),id',
    [storeId]
  )

export async function getCheckoutForm(storeId: string, id: string, tx?: PoolClient, lock?: 'share' | 'update') {
  const [row] = await rows<FormRow>(
    `SELECT id,name,definition,revision,archived FROM products.checkout_form WHERE store_id=$1 AND id=$2${lock === 'share' ? ' FOR SHARE' : lock === 'update' ? ' FOR UPDATE' : ''}`,
    [storeId, id],
    tx
  )
  if (!row) {
    throw createError({ statusCode: 404, message: 'Checkout form not found' })
  }
  return toForm(row)
}

export async function requireActiveCheckoutForm(storeId: string, id: string, tx: PoolClient) {
  const form = await getCheckoutForm(storeId, id, tx, 'share')
  if (form.archived) {
    throw createError({ statusCode: 409, message: 'Choose an active checkout form' })
  }
  return form
}

export async function checkoutFormLanguages(storeId: string, tx?: PoolClient) {
  const [settings] = await rows<{ languages: Locale[]; defaultLocale: Locale }>(
    'SELECT languages,default_locale AS "defaultLocale" FROM products.store WHERE organization_id=$1',
    [storeId],
    tx
  )
  return settings ?? { languages: ['en', 'nl'] as Locale[], defaultLocale: 'en' as const }
}

export async function saveCheckoutForm(storeId: string, input: unknown, id?: string) {
  const parsed = parseInput(checkoutFormSchema, input)
  const formId = id ?? randomUUID()
  const options = parsed.questions.some((question) => question.type === 'marketing')
    ? await checkoutMarketingOptions(storeId)
    : null
  try {
    return await transaction(async (tx) => {
      const { languages } = await checkoutFormLanguages(storeId, tx)
      const { name, ...definition } = parseInput(checkoutFormSchemaFor(languages), parsed)
      const current = id ? await getCheckoutForm(storeId, id, tx, 'update') : undefined
      const signupQuestions = definition.questions.filter((question) => question.type === 'marketing')
      const matches = current?.questions.some((question) => question.type === 'marketing')
        ? await marketing?.workflowMatches(storeId, formId, tx)
        : undefined
      if (matches?.some(({ questionId }) => !signupQuestions.some((question) => question.id === questionId))) {
        throw createError({
          statusCode: 409,
          message: 'Remove the workflow start trigger before removing the question',
          data: { code: 'WORKFLOW_TRIGGER_IN_USE' }
        })
      }
      for (const question of signupQuestions) {
        const previous = current?.questions.find((item) => item.id === question.id && item.type === 'marketing')
        if (
          (!question.purposeId && (options || !previous)) ||
          (question.purposeId &&
            (previous?.type !== 'marketing' || question.purposeId !== previous.purposeId) &&
            !options?.purposes.some((item) => item.id === question.purposeId))
        ) {
          throw createError({ statusCode: 409, message: 'Choose an available consent purpose' })
        }
        if (
          matches?.some(
            (match) => match.questionId === question.id && match.purposeId && match.purposeId !== question.purposeId
          )
        ) {
          throw createError({
            statusCode: 409,
            message: 'Remove the workflow start trigger before changing the consent purpose',
            data: { code: 'WORKFLOW_TRIGGER_IN_USE' }
          })
        }
        if (
          question.segmentId &&
          (previous?.type !== 'marketing' || question.segmentId !== previous.segmentId) &&
          !options?.segments.some((item) => item.id === question.segmentId)
        ) {
          throw createError({ statusCode: 409, message: 'Choose an available marketing segment' })
        }
      }
      const [saved] = await rows<FormRow>(
        `INSERT INTO products.checkout_form(id,store_id,name,definition) VALUES($1,$2,$3,$4)
         ON CONFLICT(id) DO UPDATE SET name=$3,definition=$4,revision=products.checkout_form.revision+1,updated_at=now()
         RETURNING id,name,definition,revision,archived`,
        [formId, storeId, name, definition],
        tx
      )
      return toForm(saved!)
    })
  } catch (error) {
    if ((error as { code?: string }).code === '23505') {
      throw createError({
        statusCode: 409,
        message: 'A checkout form with this name already exists',
        data: { field: 'name' }
      })
    }
    throw error
  }
}

export async function setCheckoutFormArchived(storeId: string, id: string, archived: boolean) {
  await transaction(async (tx) => {
    await getCheckoutForm(storeId, id, tx, 'update')
    if (archived) {
      const [usage] = await rows<{ assigned: boolean }>(
        `SELECT EXISTS(SELECT 1 FROM products.product WHERE store_id=$1 AND checkout_form_id=$2)
          OR EXISTS(SELECT 1 FROM products.offer o JOIN products.product p ON p.id=o.product_id
                    WHERE p.store_id=$1 AND o.checkout_form_id=$2 AND o.enabled AND NOT o.archived AND o.ends_at>now()) AS assigned`,
        [storeId, id],
        tx
      )
      if (usage?.assigned) {
        throw createError({ statusCode: 409, message: 'Remove active checkout form assignments before archiving' })
      }
    }
    await tx.query('UPDATE products.checkout_form SET archived=$3,updated_at=now() WHERE store_id=$1 AND id=$2', [
      storeId,
      id,
      archived
    ])
  })
  return getCheckoutForm(storeId, id)
}

export async function setProductCheckoutForm(storeId: string, productId: string, input: unknown) {
  const { checkoutFormId } = parseInput(defaultCheckoutFormSchema, input)
  return transaction(async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`product:${productId}`])
    if (checkoutFormId) {
      await requireActiveCheckoutForm(storeId, checkoutFormId, tx)
    }
    const result = await tx.query(
      'UPDATE products.product SET checkout_form_id=$3,updated_at=now() WHERE store_id=$1 AND id=$2',
      [storeId, productId, checkoutFormId]
    )
    if (!result.rowCount) {
      throw createError({ statusCode: 404, message: 'Product not found' })
    }
    return { checkoutFormId }
  })
}

export function renderCheckoutQuestions(
  questions: CheckoutQuestion[],
  locale: Locale,
  purposes: CheckoutPurposeLabel[] = []
): PublicCheckoutQuestion[] {
  return questions.map((question) => {
    const label = checkoutCopy(question.label, locale)
    const base = { id: question.id, label, labelHtml: renderDescription(label), required: question.required }
    if (question.type === 'choice' || question.type === 'multiple') {
      return {
        ...base,
        type: question.type,
        options: question.options.map((item) => ({ id: item.id, label: checkoutCopy(item.label, locale) }))
      }
    }
    if (question.type === 'slider') {
      return { ...base, type: question.type, scale: question.scale }
    }
    if (question.type === 'marketing') {
      const topic = purposes.find((item) => item.id === question.purposeId)
      return { ...base, type: question.type, purposeLabel: topic ? checkoutCopy(topic.label, locale) : undefined }
    }
    return { ...base, type: question.type }
  })
}

function checkoutCopy(value: Record<Locale, string>, locale: Locale) {
  return value[locale] || value[locale === 'en' ? 'nl' : 'en']
}

function questionPurposeIds(questions: CheckoutQuestion[]) {
  return questions.flatMap((question) =>
    question.type === 'marketing' && question.purposeId ? [question.purposeId] : []
  )
}

export async function previewCheckoutForm(storeId: string, input: unknown): Promise<CheckoutFormPreview> {
  const { locale, questions } = parseInput(checkoutFormPreviewSchema, input)
  const [store] = await rows<{ checkout_appearance: unknown; markdown_style: unknown }>(
    'SELECT checkout_appearance, markdown_style FROM products.store WHERE organization_id=$1',
    [storeId]
  )
  return {
    questions: renderCheckoutQuestions(
      questions,
      locale,
      await marketing?.purposeLabels(storeId, questionPurposeIds(questions))
    ),
    appearance: checkoutAppearanceSchema.parse(store?.checkout_appearance ?? {}),
    markdownStyle: markdownStyleSchema.parse(store?.markdown_style ?? {})
  }
}

export async function resolveCheckoutForm(
  storeId: string,
  product: Product,
  locale: Locale,
  offerId?: string,
  tx?: PoolClient,
  marketingReady?: boolean
) {
  const offer = product.offers?.find((item) => item.id === offerId)
  const id = checkoutFormId(product.checkoutFormId, offer?.checkoutForm)
  if (!id) {
    return
  }
  const form = await getCheckoutForm(storeId, id, tx, tx ? 'share' : undefined)
  if (form.archived) {
    return
  }
  const purposeIds = questionPurposeIds(form.questions)
  const purposes =
    purposeIds.length && (marketingReady ?? (await checkoutMarketingReady(storeId)))
      ? ((await marketing?.purposeLabels(storeId, purposeIds, tx)) ?? [])
      : []
  const questions = renderCheckoutQuestions(
    form.questions.filter(
      (question) => question.type !== 'marketing' || purposes.some((purpose) => purpose.id === question.purposeId)
    ),
    locale,
    purposes
  )
  const scopedLabels = questions.flatMap((question) => (question.type === 'marketing' ? [question.purposeLabel] : []))
  const showSignup = scopedLabels.length > 0
  const labelRevision = showSignup
    ? createHash('sha256').update(JSON.stringify(scopedLabels)).digest('hex').slice(0, 16)
    : '0'
  const publicForm: PublicCheckoutForm = {
    revision: `${form.id}:${form.revision}:${locale}:${labelRevision}`,
    questions
  }
  const workflowMatches = showSignup && tx ? await marketing?.workflowMatches(storeId, form.id, tx) : undefined
  return { form, publicForm, workflowMatches }
}

export function captureCheckoutForm(
  resolved: Awaited<ReturnType<typeof resolveCheckoutForm>>,
  submission: CheckoutFormSubmission | undefined,
  at = new Date()
): CheckoutFormSnapshot | undefined {
  if (!resolved && !submission) {
    return
  }
  if (!resolved || !submission || resolved.publicForm.revision !== submission.revision) {
    throw createError({
      statusCode: 409,
      message: 'Checkout form has changed',
      data: { code: 'CHECKOUT_FORM_CHANGED' }
    })
  }
  const { form, publicForm, workflowMatches } = resolved
  const { answers } = parseInput(z.object({ answers: checkoutAnswerSchema(publicForm) }), submission)
  const consent = publicForm.questions.flatMap((question) => {
    if (question.type !== 'marketing' || answers[question.id] !== true) {
      return []
    }
    const signup = form.questions.find((item) => item.id === question.id && item.type === 'marketing')
    return [
      {
        questionId: question.id,
        wording: question.label,
        at: at.toISOString(),
        purposeLabel: question.purposeLabel,
        purposeId: signup?.type === 'marketing' ? signup.purposeId : null,
        segmentId: signup?.type === 'marketing' ? signup.segmentId : null,
        workflowIds:
          workflowMatches
            ?.filter(
              (match) =>
                match.questionId === question.id &&
                match.purposeId === (signup?.type === 'marketing' && signup.purposeId)
            )
            .map((match) => match.workflowId) ?? []
      }
    ]
  })
  return {
    formId: form.id,
    revision: publicForm.revision,
    name: form.name,
    answers: publicForm.questions.flatMap((question) => {
      const value = snapshotValue(question, answers[question.id])
      return value === undefined
        ? []
        : [
            {
              questionId: question.id,
              label: question.label,
              labelHtml: question.labelHtml,
              value
            }
          ]
    }),
    consent: consent.length ? consent : undefined
  }
}

function snapshotValue(
  question: PublicCheckoutQuestion,
  answer: CheckoutAnswer | undefined
): CheckoutAnswer | undefined {
  if (answer === '' || (Array.isArray(answer) && !answer.length)) {
    return
  }
  if (question.type === 'choice') {
    return question.options.find((option) => option.id === answer)?.label
  }
  if (question.type === 'multiple' && Array.isArray(answer)) {
    return question.options.filter((option) => answer.includes(option.id)).map((option) => option.label)
  }
  return answer
}
