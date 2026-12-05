import { transaction } from '@nuxt-customer-portal/products/server/utils/database'

export function syncClientContacts(storeId: string) {
  return transaction(async (tx) => {
    // Client profiles belong to the portal. Only the owning provider's Store can link them.
    const candidates = `
      SELECT p.organization_id AS client_id,o.name,p.preferred_locale AS locale,
        lower(trim(COALESCE(u.email,pending.email,NULLIF(trim(p.invoice_email),'')))) AS email
      FROM products.store store
      JOIN clients.client_profile p ON p.client_type='person' AND p.archived_at IS NULL
      JOIN public.organization o ON o.id=p.organization_id
      LEFT JOIN clients.personal_membership m ON m.organization_id=p.organization_id
      LEFT JOIN public."user" u ON u.id=m.user_id
      LEFT JOIN LATERAL (
        SELECT i.email FROM public.invitation i
        WHERE i.organization_id=p.organization_id AND i.status='pending'
        ORDER BY i.expires_at DESC,i.id LIMIT 1
      ) pending ON true
      WHERE store.organization_id=$1
        AND (NOT EXISTS(SELECT 1 FROM products.orders purchase WHERE purchase.client_id=p.organization_id)
         OR EXISTS(SELECT 1 FROM products.orders purchase
           WHERE purchase.client_id=p.organization_id AND purchase.store_id=$1
             AND purchase.status IN ('paid','accepted') AND purchase.snapshot->>'storeMode'='live'
             AND purchase.snapshot->>'planningChangeAppointmentId' IS NULL))
    `
    await tx.query(
      `WITH clients AS (${candidates})
       INSERT INTO marketing.contact(id,store_id,email,name,locale,unsubscribe_token)
       SELECT gen_random_uuid()::text,$1,email,name,CASE WHEN locale='en' THEN 'en' ELSE 'nl' END,gen_random_uuid()::text
       FROM (SELECT DISTINCT ON (email) email,name,locale FROM clients WHERE email IS NOT NULL ORDER BY email,client_id) people
       ON CONFLICT(store_id,email) DO NOTHING`,
      [storeId]
    )
    await tx.query(
      `WITH clients AS (${candidates})
       INSERT INTO marketing.client_contact(store_id,client_id,contact_id)
       SELECT $1,p.client_id,c.id FROM clients p JOIN marketing.contact c ON c.store_id=$1 AND c.email=p.email
       ORDER BY p.client_id
       ON CONFLICT (store_id,client_id) DO UPDATE SET contact_id=EXCLUDED.contact_id
       WHERE marketing.client_contact.contact_id<>EXCLUDED.contact_id`,
      [storeId]
    )
  })
}
