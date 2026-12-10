import type { FormAnswer, FormQuestion } from '@nuxt-customer-portal/core/shared/forms'
import type { Locale, SignupForm } from './types'
import type { SignupTrigger } from './validation'

export function signupConsentText(locale: Locale, topic: string) {
  return locale === 'nl'
    ? `Met je aanmelding vraag je om e-mails over ${topic}.`
    : `By signing up, you’re asking to receive email about ${topic}.`
}

export function signupQuestionPurposeIds(questions: FormQuestion[]) {
  return questions.flatMap((question) =>
    question.type === 'marketing' && question.purposeId ? [question.purposeId] : []
  )
}

export function signupFormHasPurpose(form: Pick<SignupForm, 'purposeId' | 'questions'>, purposeId: string) {
  return form.purposeId === purposeId || signupQuestionPurposeIds(form.questions).includes(purposeId)
}

export function validSignupCondition(questions: FormQuestion[], condition: SignupTrigger['condition']) {
  if (!condition) {
    return true
  }
  const { questionId, value } = condition
  const question = questions.find(({ id }) => id === questionId)
  switch (question?.type) {
    case 'checkbox':
      return typeof value === 'boolean' && (value || !question.required)
    case 'marketing':
      return !question.purposeId && typeof value === 'boolean'
    case 'choice':
    case 'multiple':
      return question.options.some(({ id }) => id === value)
    case 'slider': {
      const { min, max, step } = question.scale
      return typeof value === 'number' && value >= min && value <= max && (value - min) % step === 0
    }
    case 'short':
    case 'long':
      return typeof value === 'string' && value.length > 0 && value.length <= (question.type === 'short' ? 300 : 3000)
    default:
      return false
  }
}

export function matchesSignupCondition(
  condition: SignupTrigger['condition'],
  answers: Record<string, FormAnswer | undefined>
) {
  if (!condition) {
    return true
  }
  const answer = answers[condition.questionId]
  if (typeof answer === 'string' && typeof condition.value === 'string') {
    return answer.toLowerCase() === condition.value.toLowerCase()
  }
  if (Array.isArray(answer)) {
    return typeof condition.value === 'string' && answer.includes(condition.value)
  }
  return answer === condition.value
}
