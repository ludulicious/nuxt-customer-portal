import type { PoolClient } from 'pg'
import type { Order } from '../../shared/types'

export interface SubscriptionDocument {
  clientId: string
  profile: import('../../shared/agreement').PortalBilling
  payment: string
  title: string
  currency: string
  net: number
  tax: number
  total: number
  originalInvoiceId?: string
  refunded?: number
}
export interface OrderIntegration {
  subscriptionSender?(storeId: string): Promise<{ country: string | null; defaultVatRateBasisPoints: number }>
  subscriptionInvoice?(tx: PoolClient, input: SubscriptionDocument): Promise<{ id: string; number: string }>
  subscriptionTotals?(amount: number, inclusive: boolean, rate: number): { net: number; tax: number; total: number }
  paymentState?(
    invoiceId: string,
    tx?: Pick<PoolClient, 'query'>
  ): Promise<{ paid: number; outstanding: number; status?: string }>
  assertReady(storeId: string): Promise<void>
  invoice(client: PoolClient, order: Order, actorId: string): Promise<string>
  refund(client: PoolClient, order: Order, actorId: string): Promise<void>
  notify(order: Order, actorId: string): Promise<void>
}
let integration: OrderIntegration | undefined
export const registerOrderIntegration = (value: OrderIntegration) => {
  integration = value
}
export const optionalOrderIntegration = () => integration
export const orderIntegration = () => {
  if (!integration) {
    throw new Error('Install and enable invoice-products before opening checkout')
  }
  return integration
}
export type FulfillmentHook = (client: PoolClient, order: Order) => Promise<void>
const hooks: FulfillmentHook[] = []
/** Hooks run within the paid-order transaction and must be idempotent by order ID. */
export const registerOrderFulfillmentHook = (hook: FulfillmentHook) => {
  hooks.push(hook)
}
export const runOrderFulfillmentHooks = async (client: PoolClient, order: Order) => {
  for (const hook of hooks) {
    await hook(client, order)
  }
}

export interface PlanningOrderIntegration {
  purchaseAppointments?(order: Order): Promise<import('../../shared/purchase-appointment').PurchaseAppointment[]>
  prepareCheckout(
    event: import('h3').H3Event,
    input: import('zod').z.infer<typeof import('../../shared/validation').checkoutSchema>
  ): Promise<void>
  bind(event: import('h3').H3Event, client: PoolClient, order: Order, holdToken: string): Promise<void>
  prepareOrder(order: Order): Promise<void>
  confirm(client: PoolClient, order: Order): Promise<void>
}
let planning: PlanningOrderIntegration | undefined
export const registerPlanningOrderIntegration = (value: PlanningOrderIntegration) => {
  planning = value
}
export const planningOrderIntegration = () => planning
