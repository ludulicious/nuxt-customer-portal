import type { Plan } from '../../shared/subscriptions'

type PlanValidator = (plan: Readonly<Plan>) => void | Promise<void>
const validators = new Set<PlanValidator>()
export function registerPlanValidator(validate: PlanValidator) {
  validators.add(validate)
  return () => validators.delete(validate)
}
export async function validateOptions(plan: Plan) {
  for (const validate of validators) {
    await validate(structuredClone(plan))
  }
}
