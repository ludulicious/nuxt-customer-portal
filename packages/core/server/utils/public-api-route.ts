export function isPublicStoreRoute(method: string, pathname: string) {
  return (
    (method === 'GET' &&
      (/^\/api\/store\/purchases\/[^/]+(?:\/files\/[^/]+|\/details)?$/.test(pathname) ||
        /^\/api\/store\/v1\/products(?:\/[^/]+)?$/.test(pathname) ||
        /^\/api\/store\/(product|media)\/[^/]+$/.test(pathname) ||
        /^\/api\/store\/planning\/[^/]+\/availability$/.test(pathname) ||
        pathname === '/api/store/page-texts/order-details' ||
        pathname === '/api/store/planning/hold' ||
        /^\/api\/store\/sandbox-checkout\/[^/]+$/.test(pathname))) ||
    (method === 'POST' &&
      ([
        '/api/store/checkout',
        '/api/store/webhooks/stripe',
        '/api/store/planning/holds',
        '/api/planning/google/notifications'
      ].includes(pathname) ||
        /^\/api\/store\/sandbox-checkout\/[^/]+$/.test(pathname))) ||
    (method === 'DELETE' && pathname === '/api/store/planning/hold')
  )
}

// Media endpoints authenticate administrator sessions or scoped API keys themselves.
export function isMediaLibraryRoute(method: string, pathname: string) {
  if (!['GET', 'POST', 'PUT', 'DELETE'].includes(method)) {
    return false
  }
  return pathname === '/api/products/media' || pathname.startsWith('/api/products/media/')
}

// Recipient endpoints validate their public signup slug, download token, consent token or provider signature.
export function isPublicMarketingRoute(method: string, pathname: string) {
  if ((method === 'GET' || method === 'POST') && /^\/api\/marketing\/signup\/[a-z0-9-]+$/.test(pathname)) {
    return true
  }
  if (method === 'GET') {
    return /^\/api\/marketing\/download\/[a-f0-9]{64}$/.test(pathname)
  }
  return (
    method === 'POST' &&
    (/^\/api\/marketing\/permission\/(?:unsubscribe|unsubscribe-preferences|unsubscribe-topic|preferences|confirm-details|confirm-topic-details|confirm-topic|confirm)$/.test(
      pathname
    ) ||
      /^\/api\/marketing\/webhooks\/[^/]+$/.test(pathname))
  )
}
