import type { Terms } from './agreement'
import type { Product } from './types'

export function planLabels(content: Product['content'], rights: string[]) {
  const active = (language: 'en' | 'nl') =>
    content[language].rightLabels?.filter((item) => item.label && rights.includes(item.right)) ?? []
  const en = active('en')
  const nl = active('nl')
  return en.length || nl.length ? { en, nl } : undefined
}

export function subscriptionBenefits(plan: Pick<Terms, 'rights' | 'rightLabels'>, locale: string) {
  const labels = plan.rightLabels
  const preferred = locale === 'nl' ? labels?.nl : labels?.en
  const fallback = locale === 'nl' ? labels?.en : labels?.nl
  return plan.rights.map(
    (right) =>
      preferred?.find((item) => item.right === right)?.label ||
      fallback?.find((item) => item.right === right)?.label ||
      right
  )
}
