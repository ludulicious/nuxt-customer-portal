export type PortalAudience =
  | 'public'
  | 'authenticated'
  | 'organizationAdmin'
  | 'admin'
  | 'providerAuthenticated'
  | 'providerAdmin'
  | 'clientAuthenticated'
  | 'clientAdmin'
  | 'clientOrganizationAdmin'
export type PortalOrganizationRole = 'owner' | 'admin' | 'member'
export type PortalOrganizationType = 'PROVIDER' | 'CLIENT'

export interface PortalBadge {
  label: string | number
  color?: 'primary' | 'neutral' | 'success' | 'info' | 'warning' | 'error'
  variant?: 'solid' | 'outline' | 'soft' | 'subtle'
  square?: boolean
  class?: string
}

export type PortalBadgeValue = string | number | PortalBadge

export interface PortalNavigationItem {
  id: string
  labelKey: string
  icon?: string
  to: string
  audiences: PortalAudience[]
  location?: 'main' | 'admin'
  order?: number
  badge?: PortalBadgeValue
}

export interface PortalDashboardWidget {
  id: string
  component: string
  area: 'attention' | 'main' | 'aside'
  size: 'full' | 'half' | 'third'
  order: number
}

export interface PortalModuleMenuItem {
  id: string
  labelKey: string
  icon?: string
  to: string
  exact?: boolean
  audiences: PortalAudience[]
  order?: number
  badge?: PortalBadgeValue
}

export interface PortalModuleContribution {
  id: string
  labelKey: string
  icon?: string
  badge?: PortalBadgeValue
  to: string
  routePrefixes: string[]
  audiences: PortalAudience[]
  navigationAudiences?: PortalAudience[]
  order?: number
  menuItems?: readonly PortalModuleMenuItem[]
}

export interface PortalModuleMenuContribution {
  moduleId: string
  item: PortalModuleMenuItem
}

export interface PortalRolePolicy<Action extends string = string> {
  owner: readonly Action[]
  admin: readonly Action[]
  member: readonly Action[]
}

export type PortalFeaturePolicy<Action extends string = string> =
  | PortalRolePolicy<Action>
  | {
      PROVIDER: PortalRolePolicy<Action>
      CLIENT: PortalRolePolicy<Action>
    }

export interface PortalClientIntegration {
  moduleId: string
  labelKey: string
  descriptionKey?: string
  detailComponent?: string
}

export interface PortalSurfaceContribution {
  id: string
  surface: 'invoices.client.history' | 'administration.organization.detail' | 'administration.portal-settings'
  component: string
  labelKey?: string
  order?: number
}

export type PortalEmailLocale = 'en' | 'nl'

export interface PortalEmailPlaceholder {
  key: string
  labelKey: string
  descriptionKey?: string
  example: string
}

export interface PortalEmailText {
  subject: string
  body: string
  footer?: string
}

export interface PortalEmailDefinition {
  id: string
  labelKey: string
  descriptionKey?: string
  defaults: Record<PortalEmailLocale, PortalEmailText>
  placeholders: readonly PortalEmailPlaceholder[]
}

export interface PortalApiScopeDefinition {
  id: string
  action: string
  labelKey: string
  descriptionKey?: string
}

export interface PortalFeatureDefinition<Action extends string = string> {
  id: string
  navigation?: readonly PortalNavigationItem[]
  modules?: readonly PortalModuleContribution[]
  moduleMenuItems?: readonly PortalModuleMenuContribution[]
  dashboardWidgets?: readonly PortalDashboardWidget[]
  surfaces?: readonly PortalSurfaceContribution[]
  clientIntegration?: PortalClientIntegration
  emails?: readonly PortalEmailDefinition[]
  /** API capabilities this module intentionally exposes to organization API keys. */
  apiScopes?: readonly PortalApiScopeDefinition[]
  policy: PortalFeaturePolicy<Action>
}
