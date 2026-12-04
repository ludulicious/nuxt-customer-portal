import type {
  FormAnswer,
  FormAnswerSnapshot,
  FormPurposeLabel,
  FormQuestion,
  PublicFormQuestion
} from '../../shared/forms'
import type { PortalLanguage as Locale } from '../../shared/languages'

export function renderFormQuestions(
  questions: FormQuestion[],
  locale: Locale,
  renderMarkdown: (source: string) => string,
  purposes: FormPurposeLabel[] = []
): PublicFormQuestion[] {
  return questions.map((question) => {
    const label = localizedCopy(question.label, locale)
    const base = { id: question.id, label, labelHtml: renderMarkdown(label), required: question.required }
    if (question.type === 'choice' || question.type === 'multiple') {
      return {
        ...base,
        type: question.type,
        options: question.options.map((item) => ({ id: item.id, label: localizedCopy(item.label, locale) }))
      }
    }
    if (question.type === 'slider') {
      return { ...base, type: question.type, scale: question.scale }
    }
    if (question.type === 'marketing') {
      const topic = purposes.find((item) => item.id === question.purposeId)
      return { ...base, type: question.type, purposeLabel: topic ? localizedCopy(topic.label, locale) : undefined }
    }
    return { ...base, type: question.type }
  })
}

function localizedCopy(value: Record<Locale, string>, locale: Locale) {
  return value[locale] || value[locale === 'en' ? 'nl' : 'en']
}

export function snapshotFormAnswers(
  questions: PublicFormQuestion[],
  answers: Record<string, FormAnswer | undefined>
): FormAnswerSnapshot[] {
  return questions.flatMap((question) => {
    const value = snapshotValue(question, answers[question.id])
    return value === undefined
      ? []
      : [{ questionId: question.id, label: question.label, labelHtml: question.labelHtml, value }]
  })
}

function snapshotValue(question: PublicFormQuestion, answer: FormAnswer | undefined): FormAnswer | undefined {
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
