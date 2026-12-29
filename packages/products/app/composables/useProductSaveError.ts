export function useProductSaveError() {
  const { t } = useI18n()
  return (error: unknown) => {
    const data = (error as { data?: { data?: { field?: string; code?: string; plans?: string[] } } })?.data?.data
    const field = data?.field
    const message =
      data?.code === 'fallbackInUse' && data.plans?.length
        ? t('products.fallbackInUse', { plans: data.plans.join(', ') })
        : field === 'subscription.fallback'
          ? t('products.invalidFallback')
          : t('products.saveFailed')
    return { field, message }
  }
}
