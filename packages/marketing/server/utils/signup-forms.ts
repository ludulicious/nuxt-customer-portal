import { randomUUID } from 'node:crypto'
import { createError } from 'h3'
import type { PoolClient } from 'pg'
import { rows, transaction } from '@nuxt-customer-portal/products/server/utils/database'
import type { Locale, SignupForm, SignupFormOption, PublicSignupForm, Purpose } from '../../shared/types'
import type { SignupFormInput } from '../../shared/validation'
import { purposeLabel, requirePurpose } from './purposes'

const formColumns = 'id,name,slug,purpose_id AS "purposeId",copy,published,revision'
export const listSignupFormOptions = (storeId: string) =>
  rows<SignupFormOption>(
    'SELECT id,name,purpose_id AS "purposeId" FROM marketing.signup_form WHERE store_id=$1 ORDER BY lower(name),id',
    [storeId]
  )

export async function saveSignupForm(storeId: string, input: SignupFormInput, id?: string) {
  return transaction(async (tx) => {
    await requirePurpose(storeId, input.purposeId, tx)
    if (id) {
      const [current] = await rows<SignupForm>(
        `SELECT ${formColumns} FROM marketing.signup_form WHERE store_id=$1 AND id=$2 FOR UPDATE`,
        [storeId, id],
        tx
      )
      if (!current) {
        throw createError({ statusCode: 404 })
      }
      if (current.purposeId !== input.purposeId) {
        const [trigger] = await rows(
          'SELECT 1 FROM marketing.signup_workflow_trigger WHERE store_id=$1 AND form_id=$2 LIMIT 1',
          [storeId, id],
          tx
        )
        if (trigger) {
          throw createError({ statusCode: 409, data: { code: 'SIGNUP_PURPOSE_IN_USE' } })
        }
      }
      const [saved] = await rows<SignupForm>(
        `UPDATE marketing.signup_form SET name=$3,purpose_id=$4,copy=$5,published=$6,revision=revision+1
         WHERE store_id=$1 AND id=$2 RETURNING ${formColumns}`,
        [storeId, id, input.name, input.purposeId, input.copy, input.published],
        tx
      )
      return saved!
    }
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
      `INSERT INTO marketing.signup_form(id,store_id,name,slug,purpose_id,copy,published)
       VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING ${formColumns}`,
      [formId, storeId, input.name, slug, input.purposeId, input.copy, input.published],
      tx
    )
    return saved!
  })
}

interface LiveSignupForm {
  id: string
  store_id: string
  purpose_id: string
  revision: number
  copy: SignupForm['copy']
  default_locale: Locale
  languages: Locale[]
  label: Purpose['label']
}

export async function liveSignupForm(slug: string, tx?: PoolClient) {
  const [form] = await rows<LiveSignupForm>(
    `SELECT f.id,f.store_id,f.purpose_id,f.revision,f.copy,s.default_locale,s.languages,p.label
     FROM marketing.signup_form f
     JOIN products.store s ON s.id=true AND s.organization_id=f.store_id
     JOIN marketing.purpose p ON p.store_id=f.store_id AND p.id=f.purpose_id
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
    topic: purposeLabel(form.label, locale),
    revision: form.revision
  }
}
