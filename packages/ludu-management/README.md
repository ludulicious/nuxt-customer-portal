# `@nuxt-customer-portal/ludu-management`

Optional Nuxt layer module integrating `Ludu.Management` into `apps/saas-portal` (`EPIC-SMT`: `SMT-040`, `SMT-041`, `SMT-028`).

- **Zero impact when unconfigured**: defaults to `enabled: false`; registers no navigation entries and returns `404` from module routes unless explicitly configured.
- **Zero Ludu logic in `@nuxt-customer-portal/core`**: relies exclusively on public core exports (`auth`, `db`, `organization`, `member`).
- **Identity reuse**: links portal `organization.id` (`text`) → `Ludu.Management` `externalOrganizationId` and forwards `session.impersonatedBy` as `X-Ludu-Actor-Original`.

## Configuration

```env
NUXT_LUDU_MANAGEMENT_ENABLED=true
NUXT_PUBLIC_LUDU_MANAGEMENT_ENABLED=true
NUXT_LUDU_MANAGEMENT_BASE_URL=http://127.0.0.1:5650
NUXT_LUDU_MANAGEMENT_ADMIN_API_KEY=<secret>
```
