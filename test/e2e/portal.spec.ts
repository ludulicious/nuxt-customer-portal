import { withVerificationMail } from './verification-mail'
import { expect, test, type Response as PlaywrightResponse } from '@playwright/test'
import { defaultPortalSettings } from '../../packages/saas-configuration/shared/settings'
import { Pool } from 'pg'
import sharp from 'sharp'
import { randomBytes } from 'node:crypto'
import { PROFILE_IMAGE_INPUT_LIMIT, PROFILE_IMAGE_STORED_LIMIT } from '../../packages/core/shared/profile-image'

test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([{ name: 'cookie-consent', value: 'accepted', url: baseURL! }])
})

test('normal portal supports sign-in and onboarding without demo access', async ({ page }, info) => {
  test.skip(info.project.name.startsWith('demo'))
  await page.goto('/login')
  await expect(page.locator('form')).toBeVisible()
  await expect(page.locator('[data-demo-banner]')).toHaveCount(0)
  await page.getByRole('textbox', { name: /^Email/ }).fill('owner@example.test')
  await page.getByLabel(/^Password/).fill('Portal-e2e-password-2026!')
  await page.locator('form button[type=submit]').click()
  await expect(page).toHaveURL(/\/(onboarding|dashboard)$/)
  const bootstrap = await (await page.request.get('/api/portal/bootstrap')).json()
  if (!bootstrap.completed) {
    await expect(page.locator('form')).toBeVisible()
    const complete = await page.request.post('/api/admin/portal-settings/complete', {
      data: { settings: defaultPortalSettings('Test Portal') }
    })
    expect(complete.ok(), await complete.text()).toBeTruthy()
    await page.goto('/dashboard')
  }
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(page.locator('main')).toBeVisible()
  expect((await page.request.get('/api/demo/users')).status()).toBe(404)
  expect((await page.request.post('/api/demo/switch', { data: { userId: 'demo-admin' } })).status()).toBe(404)
  await page.goto('/admin/portal-settings')
  await expect(page.locator('form')).toBeVisible()
  await expect(page.locator('form button[type=submit]')).toBeEnabled()
  await page.getByRole('textbox', { name: /^Portal name/ }).fill('Test Portal Verified')
  const saved = page.waitForResponse(
    (response) => response.url().endsWith('/api/admin/portal-settings') && response.request().method() === 'PUT'
  )
  await page.locator('form button[type=submit]').click()
  expect((await saved).status()).toBe(200)
  await page.reload()
  await expect(page.getByRole('textbox', { name: /^Portal name/ })).toHaveValue('Test Portal Verified')
  await page.screenshot({ path: info.outputPath('normal-settings.png'), fullPage: true })
})

test('demo exposes seeded workflows, role switching and read-only settings', async ({ page }, info) => {
  test.skip(!info.project.name.startsWith('demo'))
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/dashboard')
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(page.locator('[data-demo-banner]')).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Explore as' })).toBeVisible()
  await page.goto('/login')
  await expect(page).toHaveURL(/\/dashboard$/)
  expect((await (await page.request.get('/api/portal/bootstrap')).json()).completed).toBe(true)
  for (const path of [
    '/admin/timesheets',
    '/admin/invoices',
    '/admin/requests',
    '/admin/products',
    '/admin/planning'
  ]) {
    await page.goto(path)
    await expect(page).toHaveURL(new RegExp(path + '$'))
    await expect(page.locator('main')).toBeVisible()
    await expect(page.getByText('500', { exact: true })).toHaveCount(0)
  }
  await page.goto('/admin/portal-settings')
  await expect(page.getByText('Demo settings are read-only.', { exact: false })).toBeVisible()
  await expect(page.locator('form button[type=submit]')).toBeDisabled()
  await expect(page.getByRole('textbox', { name: /^Portal name/ })).toBeDisabled()
  const rejected = await page.request.put('/api/admin/portal-settings', { data: {} })
  expect(rejected.status()).toBe(403)
  expect((await rejected.json()).data.code).toBe('DEMO_RESTRICTED')
  await page.screenshot({ path: info.outputPath('demo-settings.png'), fullPage: true })
  const identities = await (await page.request.get('/api/demo/users')).json()
  expect(identities).toHaveLength(7)
  for (const identity of identities) {
    expect((await page.request.post('/api/demo/switch', { data: { userId: identity.id } })).ok()).toBeTruthy()
    const session = await (await page.request.get('/api/auth/get-session')).json()
    expect(session.user.id).toBe(identity.id)
  }
  await page.goto('/dashboard')
  await expect(page.locator('[data-demo-banner]')).toBeVisible()
  await page.getByRole('combobox', { name: 'Explore as' }).click()
  await page.getByRole('option').filter({ hasText: 'Alex Morgan' }).click()
  await expect(page.getByRole('combobox', { name: 'Explore as' })).toContainText('Alex Morgan')
  await page.screenshot({ path: info.outputPath('demo-dashboard.png'), fullPage: true })
  expect(errors).toEqual([])
})

test('profile images stay small through startup, uploads, profile edits and removal', async ({
  page,
  baseURL
}, info) => {
  test.skip(info.project.name.startsWith('demo'))
  const databaseUrl = process.env.E2E_DATABASE_URL!
  expect(new URL(databaseUrl).pathname).toMatch(/^\/portal_[a-z0-9_]+_e2e$/)
  const pool = new Pool({ connectionString: databaseUrl })
  const authHeaders = {
    origin: baseURL!,
    'x-forwarded-for': info.project.name === 'portal-mobile' ? '192.0.2.42' : '192.0.2.41'
  }
  try {
    const original = await sharp(randomBytes(640 * 640 * 3), { raw: { width: 640, height: 640, channels: 3 } })
      .png()
      .toBuffer()
    const legacyImage = `data:image/png;base64,${original.toString('base64')}`
    const seeded = await pool.query(
      'update "user" set name=$1, first_name=$2, last_name=$3, image=$4 where email=$5 returning id',
      ['Portal Owner', 'Portal', 'Owner', legacyImage, 'owner@example.test']
    )
    const userId = seeded.rows[0].id
    const signedIn = await page.request.post('/api/auth/sign-in/email', {
      headers: authHeaders,
      data: { email: 'owner@example.test', password: 'Portal-e2e-password-2026!' }
    })
    expect(signedIn.ok(), await signedIn.text()).toBeTruthy()
    // An established workspace avoids the expected extra session refresh when
    // the portal automatically selects an organization for a new session.
    const organizations = await (await page.request.get('/api/auth/organization/list')).json()
    const active = await page.request.post('/api/auth/organization/set-active', {
      headers: authHeaders,
      data: { organizationId: organizations[0].id }
    })
    expect(active.ok(), await active.text()).toBeTruthy()
    const state = await (await page.request.get('/api/portal/bootstrap')).json()
    if (!state.completed) {
      const complete = await page.request.post('/api/admin/portal-settings/complete', {
        data: { settings: defaultPortalSettings('Test Portal') }
      })
      expect(complete.ok(), await complete.text()).toBeTruthy()
    }
    const sessions: PlaywrightResponse[] = []
    const privateProxyRequests: string[] = []
    page.on('response', (response) => {
      if (new URL(response.url()).pathname === '/api/auth/get-session') {
        sessions.push(response)
      }
      if (response.url().includes('/_ipx/') && response.url().includes('/api/portal/images/')) {
        privateProxyRequests.push(response.url())
      }
    })
    await page.goto('/dashboard')
    await expect(page.locator('main')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Welcome back, Portal Owner' })).toBeVisible()
    expect(sessions).toHaveLength(1)
    const initial = await sessions[0]!.json()
    expect(JSON.stringify(initial).length).toBeLessThan(4000)
    expect(initial.user.image).toContain(`/api/portal/images/user/${userId}/avatar?v=`)
    expect(new URL(initial.user.image).origin).toBe(new URL(info.project.use.baseURL!).origin)
    await expect(page.locator(`img[src="${initial.user.image}"]`).first()).toHaveJSProperty('naturalWidth', 96)
    expect(privateProxyRequests).toEqual([])
    await page.goto('/settings')
    const form = page.locator('form').filter({ has: page.locator('input[type=file]') })
    await expect(form).toBeVisible()
    await form.locator('input[type=file]').setInputFiles({
      name: 'oversized.png',
      mimeType: 'image/png',
      buffer: Buffer.alloc(PROFILE_IMAGE_INPUT_LIMIT + 1)
    })
    await expect(form.getByText('Choose an image smaller than 5 MB')).toBeVisible()
    await form
      .locator('input[type=file]')
      .setInputFiles({ name: 'portrait.png', mimeType: 'image/png', buffer: original })
    const save = page.waitForResponse(
      (response) => new URL(response.url()).pathname === '/api/profile' && response.request().method() === 'PATCH'
    )
    await form.locator('button[type=submit]').click()
    expect((await save).status()).toBe(200)
    const stored = (await pool.query('select image from "user" where id=$1', [userId])).rows[0].image as string
    expect(stored).toMatch(/^data:image\/webp;base64,/)
    expect(Buffer.from(stored.split(',')[1]!, 'base64').length).toBeLessThanOrEqual(PROFILE_IMAGE_STORED_LIMIT)
    await form.getByRole('textbox', { name: /^Display Name/i }).fill('Portal Owner edited')
    const edited = page.waitForResponse(
      (response) => new URL(response.url()).pathname === '/api/profile' && response.request().method() === 'PATCH'
    )
    await form.locator('button[type=submit]').click()
    expect((await edited).status()).toBe(200)
    expect((await pool.query('select image from "user" where id=$1', [userId])).rows[0].image).toBe(stored)
    const invalid = await page.request.patch('/api/profile', { data: { image: 'data:image/png;base64,AAAA' } })
    expect(invalid.status()).toBe(400)
    expect((await invalid.json()).data.code).toBe('PROFILE_IMAGE_INVALID')
    const authUpdate = await page.request.post('/api/auth/update-user', {
      headers: authHeaders,
      data: { image: legacyImage }
    })
    expect(authUpdate.ok(), await authUpdate.text()).toBeTruthy()
    const afterAuthUpdate = (await pool.query('select image from "user" where id=$1', [userId])).rows[0].image as string
    expect(Buffer.from(afterAuthUpdate.split(',')[1]!, 'base64').length).toBeLessThanOrEqual(PROFILE_IMAGE_STORED_LIMIT)
    const current = await (await page.request.get('/api/auth/get-session')).json()
    const roundTrip = await page.request.post('/api/auth/update-user', {
      headers: authHeaders,
      data: { image: current.user.image }
    })
    expect(roundTrip.ok(), await roundTrip.text()).toBeTruthy()
    expect((await pool.query('select image from "user" where id=$1', [userId])).rows[0].image).toBe(afterAuthUpdate)
    const profileRoundTrip = await page.request.patch('/api/profile', { data: { image: current.user.image } })
    expect(profileRoundTrip.ok(), await profileRoundTrip.text()).toBeTruthy()
    expect((await pool.query('select image from "user" where id=$1', [userId])).rows[0].image).toBe(afterAuthUpdate)
    const removed = await page.request.patch('/api/profile', { data: { image: null } })
    expect(removed.ok(), await removed.text()).toBeTruthy()
    expect((await removed.json()).user.image).toBeNull()
    expect((await pool.query('select image from "user" where id=$1', [userId])).rows[0].image).toBeNull()
  } finally {
    await pool.end()
  }
})

test('approval cards load summaries alongside periods and fetch time details on demand', async ({
  page,
  baseURL
}, info) => {
  test.skip(info.project.name.startsWith('demo'))
  const signedIn = await page.request.post('/api/auth/sign-in/email', {
    headers: {
      origin: baseURL!,
      'x-forwarded-for': info.project.name === 'portal-mobile' ? '192.0.2.52' : '192.0.2.51'
    },
    data: { email: 'owner@example.test', password: 'Portal-e2e-password-2026!' }
  })
  expect(signedIn.ok(), await signedIn.text()).toBeTruthy()
  const organizations = await (await page.request.get('/api/auth/organization/list')).json()
  expect(
    (
      await page.request.post('/api/auth/organization/set-active', {
        headers: { origin: baseURL! },
        data: { organizationId: organizations[0].id }
      })
    ).ok()
  ).toBeTruthy()
  const request = {
    id: 'performance-request',
    workspaceClientId: 'performance-link',
    clientName: 'Performance client',
    supplierName: 'Test Portal',
    startsOn: '2020-01-01',
    endsOn: '2020-01-31',
    revision: 1,
    status: 'PENDING',
    version: 1,
    supplementary: false,
    replacesId: null,
    replacesIds: [],
    message: null,
    totalMinutes: 120,
    people: ['Test person'],
    submissions: [],
    reviewerUserId: null,
    reviewedAt: null
  }
  let releaseSummary!: () => void
  const periodsStarted = new Promise<void>((resolve) => {
    releaseSummary = resolve
  })
  let summaryCalls = 0
  let detailCalls = 0
  await page.route('**/api/timesheets/admin/review-periods?**', async (route) => {
    releaseSummary()
    await route.fulfill({ json: { periods: [], startsOn: '2020-01-01' } })
  })
  await page.route('**/api/timesheets/admin/review-requests?**', async (route) => {
    const url = new URL(route.request().url())
    expect(url.searchParams.get('summary')).toBe('true')
    expect(url.searchParams.get('month')).toBe('2020-01')
    summaryCalls++
    // A sequential implementation cannot render the cards until this barrier releases.
    await periodsStarted
    await route.fulfill({ json: [request] })
  })
  await page.route('**/api/timesheets/admin/review-requests/performance-request', async (route) => {
    detailCalls++
    await route.fulfill({
      json: {
        ...request,
        entries: [
          {
            id: 'entry',
            date: '2020-01-06',
            weekStartsOn: '2020-01-06',
            personId: 'person',
            person: 'Test person',
            project: 'Test project',
            activity: 'Work',
            minutes: 120,
            note: 'Loaded on demand',
            submissionId: 'submission'
          }
        ],
        history: [
          {
            action: 'SENT',
            actor: 'Portal Owner',
            actorId: 'owner',
            comment: 'Review these hours',
            createdAt: '2020-02-01'
          }
        ]
      }
    })
  })
  await page.goto('/timesheets/client-approvals?reviewMonth=2020-01')
  await expect(page.getByRole('heading', { name: 'Performance client', exact: true })).toBeVisible()
  expect(summaryCalls).toBe(1)
  expect(detailCalls).toBe(0)
  await page.getByRole('button', { name: 'View details', exact: true }).click()
  await expect(page.getByRole('dialog').getByText('Loaded on demand')).toBeVisible()
  await expect(page.getByRole('dialog').getByText('Review these hours')).toBeVisible()
  expect(detailCalls).toBe(1)
  await page.goto('/timesheets/client-approvals?request=performance-request')
  await expect(page.getByRole('dialog').getByText('Loaded on demand')).toBeVisible()
  await expect(page).toHaveURL(/reviewMonth=2020-01/)
})

test('startup branding is compact while originals remain editable', async ({ page, baseURL }, info) => {
  test.skip(info.project.name.startsWith('demo'))
  const pool = new Pool({ connectionString: process.env.E2E_DATABASE_URL! })
  const signedIn = await page.request.post('/api/auth/sign-in/email', {
    headers: {
      origin: baseURL!,
      'x-forwarded-for': info.project.name === 'portal-mobile' ? '192.0.2.62' : '192.0.2.61'
    },
    data: { email: 'owner@example.test', password: 'Portal-e2e-password-2026!' }
  })
  expect(signedIn.ok(), await signedIn.text()).toBeTruthy()
  const organizations = await (await page.request.get('/api/auth/organization/list')).json()
  const organizationId = organizations[0].id
  expect(
    (
      await page.request.post('/api/auth/organization/set-active', {
        headers: { origin: baseURL! },
        data: { organizationId }
      })
    ).ok()
  ).toBeTruthy()
  const saved = await (await page.request.get('/api/admin/portal-settings')).json()
  const original = (await pool.query('select logo, metadata from organization where id=$1', [organizationId])).rows[0]
  try {
    const image =
      'data:image/png;base64,' +
      (
        await sharp(randomBytes(640 * 640 * 3), { raw: { width: 640, height: 640, channels: 3 } })
          .png()
          .toBuffer()
      ).toString('base64')
    await pool.query('update organization set logo=$1, metadata=$2 where id=$3', [
      image,
      JSON.stringify({ avatarLogo: image }),
      organizationId
    ])
    const settings = structuredClone(saved.settings)
    settings.appearance.headerBranding = 'full-logo'
    settings.branding.logoLight = image
    settings.branding.markLight = image
    const update = await page.request.put('/api/admin/portal-settings', { data: { settings } })
    expect(update.ok(), await update.text()).toBeTruthy()
    const publicResponse = await page.request.get('/api/portal/public')
    const publicText = await publicResponse.text()
    expect(publicText.length).toBeLessThan(20_000)
    expect(publicText).not.toContain('data:image/')
    const branding = JSON.parse(publicText).branding
    const logo = await page.request.get(branding.logoLight)
    expect(logo.ok()).toBeTruthy()
    expect(logo.headers()['cache-control']).toContain('public,')
    expect((await sharp(await logo.body()).metadata()).width).toBe(512)
    const mark = await page.request.get(branding.markLight)
    expect((await sharp(await mark.body()).metadata()).width).toBe(96)
    const listed = await (await page.request.get('/api/auth/organization/list')).json()
    expect(JSON.stringify(listed).length).toBeLessThan(5000)
    expect(JSON.stringify(listed)).not.toContain('data:image/')
    const permissions = await (await page.request.get('/api/auth/permissions')).json()
    expect(JSON.stringify(permissions).length).toBeLessThan(15_000)
    expect(JSON.stringify(permissions)).not.toContain('data:image/')
    const privateLogo = await page.request.get(permissions.activeOrganization.logo)
    expect(privateLogo.ok()).toBeTruthy()
    expect(privateLogo.headers()['cache-control']).toContain('private,')
    expect((await sharp(await privateLogo.body()).metadata()).width).toBe(512)
    expect((await (await page.request.get('/api/admin/portal-settings')).json()).settings.branding.logoLight).toBe(
      image
    )
    expect((await pool.query('select logo from organization where id=$1', [organizationId])).rows[0].logo).toBe(image)
    await page.goto('/dashboard')
    await expect(page.locator(`img[src="${branding.logoLight}"]`).first()).toHaveJSProperty('naturalWidth', 512)
  } finally {
    await pool.query('update organization set logo=$1, metadata=$2 where id=$3', [
      original.logo,
      original.metadata,
      organizationId
    ])
    await page.request.put('/api/admin/portal-settings', { data: { settings: saved.settings } })
    await pool.end()
  }
})

test('organization activation stays on the list and the header opens a single switcher', async ({
  page,
  baseURL,
  isMobile
}, info) => {
  test.skip(info.project.name.startsWith('demo'))
  const connectionString = process.env.E2E_DATABASE_URL!
  expect(new URL(connectionString).pathname).toMatch(/_e2e$/)
  const pool = new Pool({ connectionString })
  const client = 'navigation-' + randomBytes(5).toString('hex')
  const headers = { origin: baseURL!, 'x-forwarded-for': isMobile ? '192.0.2.82' : '192.0.2.81' }
  try {
    const signed = await page.request.post('/api/auth/sign-in/email', {
      headers,
      data: { email: 'owner@example.test', password: 'Portal-e2e-password-2026!' }
    })
    expect(signed.ok(), await signed.text()).toBeTruthy()
    const [provider] = await (await page.request.get('/api/auth/organization/list')).json()
    const active = await page.request.post('/api/auth/organization/set-active', {
      headers,
      data: { organizationId: provider.id }
    })
    expect(active.ok(), await active.text()).toBeTruthy()
    if (!(await (await page.request.get('/api/portal/bootstrap')).json()).completed) {
      const completed = await page.request.post('/api/admin/portal-settings/complete', {
        data: { settings: defaultPortalSettings('Test Portal') }
      })
      expect(completed.ok(), await completed.text()).toBeTruthy()
    }
    await pool.query(
      "INSERT INTO organization(id,name,slug,organization_type,created_at) VALUES($1,$1,$1,'CLIENT',now())",
      [client]
    )
    await pool.query(
      `INSERT INTO member(id,organization_id,user_id,role,created_at) SELECT $1,$1,id,'owner',now() FROM "user" WHERE email='owner@example.test'`,
      [client]
    )

    await page.goto('/my-organizations')
    const row = page.getByRole('article').filter({ hasText: client })
    await row.getByRole('button', { name: 'Set active' }).click()
    await expect(row.getByText('Active', { exact: true })).toBeVisible()
    await expect(page).toHaveURL(/\/my-organizations$/)
    await page.reload()
    await expect(row.getByText('Active', { exact: true })).toBeVisible()

    const switcher = page.getByRole('dialog', { name: 'Switch organization' })
    const openSwitcher = async () => {
      if (isMobile) {
        await page.getByRole('button', { name: 'Open menu' }).click()
      }
      await page.getByRole('button', { name: 'Switch organization' }).click()
      await expect(page.locator('[role="dialog"]')).toHaveCount(1)
      await expect(switcher.getByRole('combobox')).toHaveText(client)
    }
    await openSwitcher()
    await page.keyboard.press('Escape')
    await expect(page.locator('[role="dialog"]')).toHaveCount(0)
    await openSwitcher()
    await switcher.getByRole('combobox').click()
    await page.getByRole('option', { name: provider.name, exact: true }).click()
    await expect(page).toHaveURL(/\/dashboard$/)
    await expect(page.locator('[role="dialog"]')).toHaveCount(0)
    await page.goto('/my-organizations')
    await expect(row.getByRole('button', { name: 'Set active' })).toBeVisible()
    await row.getByRole('link', { name: client }).click()
    await expect(page).toHaveURL('/admin/organizations/' + client + '?from=my-organizations')
  } finally {
    await pool.query('DELETE FROM member WHERE organization_id=$1', [client])
    await pool.query('DELETE FROM organization WHERE id=$1', [client])
    await pool.end()
  }
})

test('subscription publication, client access, cancellation and tenant boundaries', async ({
  page,
  browser,
  baseURL
}, info) => {
  test.skip(info.project.name.startsWith('demo'))
  // This journey spans catalogue setup, checkout, customer actions, renewals and reporting.
  test.slow()
  const connectionString = process.env.E2E_DATABASE_URL!
  expect(new URL(connectionString).pathname).toMatch(/_e2e$/)
  const pool = new Pool({ connectionString })
  const suffix = randomBytes(5).toString('hex')
  const family = 'maintenance-' + suffix
  const paid = family + '-plus'
  const headers = {
    origin: baseURL!,
    'x-forwarded-for': info.project.name === 'portal-mobile' ? '192.0.2.72' : '192.0.2.71'
  }
  // Keep browser session checks in the same test client bucket as the API requests.
  await page.setExtraHTTPHeaders({ 'x-forwarded-for': headers['x-forwarded-for'] })
  const switchTo = async (organizationId: string) => {
    const response = await page.request.post('/api/auth/organization/set-active', { headers, data: { organizationId } })
    expect(response.ok(), await response.text()).toBeTruthy()
  }
  const provider = (await pool.query("SELECT id FROM organization WHERE organization_type='PROVIDER'")).rows[0].id
  const customer = 'customer-' + suffix
  const originalStore = (await pool.query('SELECT enabled,mode,currencies FROM products.store')).rows[0]
  const originalInvoiceSettings = (
    await pool.query('SELECT country,default_vat_rate_basis_points FROM invoices.settings WHERE organization_id=$1', [
      provider
    ])
  ).rows[0]
  let saved
  try {
    const signed = await page.request.post('/api/auth/sign-in/email', {
      headers,
      data: { email: 'owner@example.test', password: 'Portal-e2e-password-2026!' }
    })
    expect(signed.ok(), await signed.text()).toBeTruthy()
    await switchTo(provider)
    const state = await (await page.request.get('/api/portal/bootstrap')).json()
    if (!state.completed) {
      const response = await page.request.post('/api/admin/portal-settings/complete', {
        data: { settings: defaultPortalSettings('Test Portal') }
      })
      expect(response.ok(), await response.text()).toBeTruthy()
    }
    saved = (await (await page.request.get('/api/admin/portal-settings')).json()).settings
    const settings = {
      ...saved,
      clients: { ...saved.clients, allowedTypes: ['person', 'organization'] },
      enabledModules: [...new Set([...saved.enabledModules, 'products', 'invoice-products'])]
    }
    const enabled = await page.request.put('/api/admin/portal-settings', { data: { settings } })
    expect(enabled.ok(), await enabled.text()).toBeTruthy()
    await pool.query("UPDATE products.store SET enabled=true,mode='sandbox',currencies=ARRAY['EUR']")
    await pool.query(
      "INSERT INTO organization(id,name,slug,organization_type,created_at) VALUES($1,$1,$1,'CLIENT',now())",
      [customer]
    )
    await pool.query(
      `INSERT INTO member(id,organization_id,user_id,role,created_at) SELECT $1,$1,id,'owner',now() FROM "user" WHERE email='owner@example.test'`,
      [customer]
    )
    await pool.query(
      "INSERT INTO invoices.settings(organization_id,country,default_vat_rate_basis_points) VALUES($1,'NL',2100) ON CONFLICT(organization_id) DO UPDATE SET country='NL',default_vat_rate_basis_points=2100",
      [provider]
    )
    await pool.query('INSERT INTO clients.client_profile(organization_id,official_name,address) VALUES($1,$1,$2)', [
      customer,
      'Teststraat 1, 1234 AB Amsterdam\nNL'
    ])
    await pool.query("INSERT INTO products.category(id,store_id,code,name) VALUES($1,$2,$1,'Maintenance')", [
      family,
      provider
    ])
    const { emptyProduct } = await import('../../packages/products/shared/validation')
    const { newPlan } = await import('../../packages/products/shared/subscriptions')
    const copy = { title: family, description: 'Maintenance plan', summary: 'Basic support' }
    const product = {
      ...emptyProduct(),
      type: 'subscription',
      isFree: true,
      slug: family,
      categoryId: family,
      prices: [],
      subscription: { ...newPlan(), family, rights: ['Support'] },
      content: { en: copy, nl: copy }
    }
    const invalid = await page.request.post('/api/products/admin/products', {
      data: { ...product, isFree: false, subscription: { ...product.subscription, intervals: 'both' } }
    })
    expect(invalid.status()).toBe(400)
    expect((await page.request.get('/api/store/v1/products?type=subscription')).status()).toBe(401)
    const created = await page.request.post('/api/products/admin/products', { data: product })
    expect(created.ok(), await created.text()).toBeTruthy()
    const { id } = await created.json()
    expect((await page.request.get('/api/store/product/' + family)).status()).toBe(404)
    await pool.query('INSERT INTO products.media_upload(id,store_id,committed_media_id) VALUES($1,$2,$1)', [
      family,
      provider
    ])
    await pool.query(
      `INSERT INTO products.media_file(id,store_id,upload_id,role,name,content_type,size,object_key,ready)
       VALUES($1,$2,$1,'original','test.png','image/png',100,$1,true)`,
      [family, provider]
    )
    await pool.query(
      `INSERT INTO products.media(id,store_id,title,alt,original_file_id,image_file_id)
       VALUES($1,$2,'Maintenance','Maintenance',$1,$1)`,
      [family, provider]
    )
    await pool.query(
      `INSERT INTO products.asset(id,product_id,name,content_type,size,visibility,object_key,ready,media_id,media_variant,image_purpose)
       VALUES($1,$2,'test.png','image/png',100,'public',$1,true,$1,'image','detail')`,
      [family, id]
    )
    const publish = await page.request.put('/api/products/admin/products/' + id, {
      data: {
        ...product,
        status: 'published',
        imageIds: [family],
        thumbnailImageId: family,
        galleryImageIds: [family],
        detailImageIds: [family]
      }
    })
    expect(publish.ok(), await publish.text()).toBeTruthy()
    const roleLookups: string[] = []
    page.on('request', (request) => {
      if (request.url().includes('/get-active-member-role')) {
        roleLookups.push(request.url())
      }
    })
    const fallbacks = '/api/products/admin/fallbacks'
    expect(await (await page.request.get(fallbacks)).json()).toContainEqual({ id, slug: family, family, title: family })
    // Serve fixture bytes without provisioning an external media bucket.
    const serveTestImages = (target: typeof page) =>
      target.route(
        (url) =>
          url.pathname === '/api/store/media/' + family ||
          url.pathname === '/api/store/media/' + paid ||
          url.pathname === '/api/products/admin/products/' + paid + '/images/' + paid ||
          url.pathname === '/api/products/admin/products/' + id + '/images/' + family,
        (route) =>
          route.fulfill({
            contentType: 'image/svg+xml',
            body: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><circle cx="16" cy="16" r="15"/></svg>'
          })
      )
    await serveTestImages(page)
    await test.step('save a customer description separately from the access code', async () => {
      await page.goto('/admin/products/' + id)
      await page.getByRole('button', { name: 'Edit product information' }).click()
      await page.getByRole('textbox', { name: 'Support', exact: true }).fill('Get help from our team')
      await page.getByRole('button', { name: 'Save', exact: true }).click()
      await expect(page.getByText('Get help from our team', { exact: true })).toBeVisible()
      const { plans } = await (await page.request.get('/api/store/product/' + family)).json()
      expect(plans[0].rights).toEqual(['Support'])
      expect(plans[0].benefits).toEqual(['Get help from our team'])
    })
    await page.goto('/store/' + family)
    await expect(page.getByText('Maintenance', { exact: true })).toBeVisible()
    await expect(page.getByRole('img', { name: family })).toHaveJSProperty('naturalWidth', 32)
    await expect(page.getByRole('heading', { name: family })).toBeVisible()
    await expect(page.getByText(copy.description)).toBeVisible()
    await page.locator('aside summary').click()
    await expect(page.locator('aside details li')).toHaveText('Get help from our team')
    const join = page.getByRole('link', { name: /Join free/ })
    await expect(join).toHaveAttribute('href', /store\/checkout\/.*version=/)
    const freeCheckout = await join.getAttribute('href')
    await page.goto('/admin/products/subscriptions')
    await expect(page.getByRole('heading', { name: 'Subscriptions' })).toBeVisible()
    await switchTo(customer)
    expect((await page.request.get('/api/products/admin/subscriptions')).status()).toBe(403)
    expect((await page.request.get('/api/products/admin/subscriptions/overview')).status()).toBe(403)
    expect((await page.request.get('/api/products/admin/overview')).status()).toBe(403)
    expect((await page.request.get(fallbacks)).status()).toBe(403)
    const account = await (await page.request.get('/api/products/subscriptions')).json()
    const plan = account.plans.find((p: { family: string }) => p.family === family)
    expect(plan).toBeTruthy()
    const selection = { family, organizationId: customer, version: plan.version, productId: id, revision: 0 }
    const stale = await page.request.post('/api/products/subscriptions/free', {
      data: { ...selection, version: '0'.repeat(64) }
    })
    expect(stale.status()).toBe(409)
    const denied = await page.request.post('/api/products/subscriptions/free', {
      data: { ...selection, organizationId: provider }
    })
    expect(denied.status()).toBe(409)
    await page.goto('/subscriptions?plan=' + id + '&version=' + plan.version)
    await expect(page.locator('main form')).toContainText('Get help from our team')
    await page.goto(freeCheckout!)
    await expect(page.getByRole('button', { name: 'Join free' })).toBeDisabled()
    await page.getByRole('checkbox', { name: /I agree/ }).click()
    await page.getByRole('button', { name: 'Join free' }).click()
    await expect(page.getByText('Your subscription has been updated.')).toBeVisible()
    await page.getByRole('link', { name: 'Subscriptions', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Cancel subscription' })).toBeVisible()
    const duplicate = await page.request.post('/api/products/subscriptions/free', { data: selection })
    expect(duplicate.ok(), await duplicate.text()).toBeTruthy()
    await switchTo(provider)
    const adminUrl = '/api/products/admin/subscriptions'
    const command = {
      ...selection,
      revision: 1,
      action: 'suspend',
      days: 1,
      reason: 'Test suspension',
      amount: null,
      rights: ''
    }
    const suspended = await page.request.post(adminUrl, { data: command })
    expect(suspended.ok(), await suspended.text()).toBeTruthy()
    expect((await page.request.post(adminUrl, { data: command })).status()).toBe(409)
    const found = await page.request.get(adminUrl + '?status=suspended&search=' + family)
    expect(found.ok(), await found.text()).toBeTruthy()
    const { items } = await found.json()
    expect(items).toHaveLength(1)
    expect(items[0].history[0].reason).toContain('Test suspension')
    expect(items[0].history[0].actor.original).toBe(items[0].history[0].actor.effective)
    await page.goto('/admin/products/subscriptions')
    const card = page.getByRole('button', { name: new RegExp(customer + ' .*' + family) })
    await card.click()
    await page.getByRole('combobox', { name: 'Action' }).click()
    await expect(page.getByRole('option', { name: 'Restore access' })).toBeVisible()
    await expect(page.getByRole('option', { name: 'Assign plan' })).toHaveCount(0)
    await page.keyboard.press('Escape')
    const duplicateAssignment = await page.request.post(adminUrl, {
      data: { ...command, action: 'assign', revision: 0 }
    })
    expect(duplicateAssignment.status()).toBe(409)
    expect((await duplicateAssignment.json()).data.code).toBe('subscriptionExists')
    const restored = await page.request.post(adminUrl, {
      data: { ...command, action: 'restore', revision: 2, reason: 'Restore access' }
    })
    expect(restored.ok(), await restored.text()).toBeTruthy()
    await switchTo(customer)
    await page.goto('/subscriptions')
    await page.getByRole('button', { name: 'Cancel subscription' }).click()
    await page.getByRole('checkbox', { name: /I agree/ }).click()
    await page.getByRole('button', { name: 'Confirm', exact: true }).click()
    await expect(page.getByText('Cancelled', { exact: true })).toBeVisible()
    const record = await pool.query('SELECT revision FROM products.subscription WHERE organization_id=$1', [customer])
    expect(record.rows[0].revision).toBe(4)
    await switchTo(provider)
    const assigned = await page.request.post(adminUrl, {
      data: { ...command, action: 'assign', revision: 4, rights: 'Support, Priority' }
    })
    expect(assigned.ok(), await assigned.text()).toBeTruthy()
    await switchTo(customer)
    await page.reload()
    const subscriptionCard = page.getByRole('article').filter({ hasText: 'Get help from our team' })
    await expect(subscriptionCard.getByText('Free', { exact: true })).toBeVisible()
    await expect(subscriptionCard.getByRole('listitem')).toHaveText(['Get help from our team', 'Priority'])
    await test.step('show only issued portal invoices on the subscription overview', async () => {
      const invoice = {
        date: new Date().toISOString(),
        currency: 'EUR',
        total: 1500,
        tax: 260,
        paid: 1500,
        refunded: 0,
        credited: 0,
        status: 'paid'
      }
      for (const [revision, number, url] of [
        [1, 'PORTAL-001', '/invoices/' + suffix],
        [2, 'PORTAL-002', '/invoices/two-' + suffix],
        [3, 'TEST', null]
      ] as const) {
        const id = 'pi_' + suffix + revision
        await pool.query(
          `UPDATE products.subscription_event SET payment_id=$1, receipt=$2
           WHERE subscription_id=(SELECT id FROM products.subscription WHERE organization_id=$3) AND revision=$4`,
          [id, { ...invoice, id, number, url }, customer, revision]
        )
      }
      await page.reload()
      await expect(subscriptionCard.getByRole('link', { name: 'View invoice' })).toHaveCount(0)
      const history = subscriptionCard.locator('details').filter({ hasText: 'Subscription invoices' })
      const firstInvoice = history.getByRole('link', { name: 'PORTAL-001' })
      await expect(firstInvoice).toHaveAttribute('href', `/invoices/${suffix}?from=subscriptions`)
      await expect(firstInvoice).not.toHaveAttribute('target', '_blank')
      await expect(history.getByRole('link', { name: 'PORTAL-002' })).toHaveAttribute(
        'href',
        `/invoices/two-${suffix}?from=subscriptions`
      )
      await expect(history.getByRole('listitem')).toHaveCount(2)
      await expect(history.getByRole('link')).toHaveText(['PORTAL-002', 'PORTAL-001'])
      await expect(history).toContainText('Tax €2.60')
      await history.locator('summary').click()
      await expect(history.getByRole('link')).toHaveCount(0)
    })
    await test.step('review a pinned yearly trial through the external catalog and organization switcher', async () => {
      const paidCopy = { ...copy, title: paid }
      const paidProduct = {
        ...product,
        slug: paid,
        status: 'published',
        imageIds: [paid],
        thumbnailImageId: paid,
        galleryImageIds: [paid],
        detailImageIds: [paid],
        isFree: false,
        content: { en: paidCopy, nl: paidCopy },
        subscription: {
          ...product.subscription,
          intervals: 'both',
          annual: { EUR: 12000 },
          trialDays: 31,
          reminderDays: 3,
          fallback: family
        }
      }
      await pool.query('INSERT INTO products.product(id,store_id,slug,data) VALUES($1,$2,$1,$3)', [
        paid,
        provider,
        paidProduct
      ])
      await pool.query(
        "INSERT INTO products.price(id,product_id,currency,amount,tax_behavior) VALUES($1,$1,'EUR',1200,'inclusive')",
        [paid]
      )
      await pool.query(
        `INSERT INTO products.asset(id,product_id,name,content_type,size,visibility,object_key,ready,media_id,media_variant,image_purpose)
         VALUES($1,$1,'test.png','image/png',100,'public',$1,true,$2,'image','detail')`,
        [paid, family]
      )
      await switchTo(provider)
      await test.step('configure separate payment retry and reminder days on the paid product', async () => {
        await page.goto('/admin/products/' + paid)
        await page.getByRole('button', { name: 'Edit prices' }).click()
        for (const [label, day] of [
          ['Try the payment again', 'Day 1'],
          ['Send payment reminders', 'Day 3']
        ] as const) {
          await page.getByRole('button', { name: label, exact: true }).click({ timeout: 5000 })
          await page.getByRole('option', { name: day, exact: true }).click()
          await page.keyboard.press('Escape')
          await expect(page.getByRole('option', { name: day, exact: true })).toHaveCount(0)
        }
        await page.getByRole('button', { name: 'Save', exact: true }).click()
        await expect(page.getByRole('button', { name: 'Edit prices' })).toBeVisible()
        const { rows } = await pool.query('SELECT data FROM products.product WHERE id=$1', [paid])
        expect(rows[0].data.subscription.retryDays.sort()).toEqual([1, 2, 4])
        expect(rows[0].data.subscription.paymentReminderDays.sort()).toEqual([3, 4, 6])
      })
      const token = await page.request.post('/api/admin/api-keys', {
        data: { name: paid, scopes: ['products.catalog:read'] }
      })
      expect(token.ok()).toBeTruthy()
      const key = await token.json()
      let link: URL
      try {
        const response = await page.request.get('/api/store/v1/products/' + paid + '?currency=EUR', {
          headers: { authorization: 'Bearer ' + key.key }
        })
        expect(response.ok(), await response.text()).toBeTruthy()
        const { plans } = await response.json()
        expect(plans.map((p: { amount: number }) => p.amount)).toEqual([1200, 12000])
        link = new URL(plans[1].purchaseUrl)
      } finally {
        const revoked = await page.request.delete('/api/admin/api-keys/' + key.id)
        expect(revoked.ok()).toBeTruthy()
      }
      const path = link.pathname + link.search
      const guestOptions = {
        baseURL,
        viewport: page.viewportSize(),
        extraHTTPHeaders: { 'x-forwarded-for': headers['x-forwarded-for'] }
      }
      await test.step('register and verify a new customer without leaving the selected offer', async () => {
        const guest = await browser.newPage(guestOptions)
        await serveTestImages(guest)
        const email = 'subscriber-' + suffix + '@example.test'
        const endpoint = '/api/store/checkout/subscription-client'
        const company = info.project.name === 'portal-mobile'
        try {
          await withVerificationMail(pool, email, async (code) => {
            await guest.goto(path)
            const submit = guest.getByRole('button', { name: 'Create account' })
            await submit.click()
            await expect(guest.locator('input[autocomplete=given-name]')).toHaveAttribute('aria-invalid', 'true')
            await guest.locator('input[autocomplete=given-name]').fill('Sam')
            await guest.locator('input[autocomplete=family-name]').fill('Example')
            await guest.locator('input[autocomplete=email]').fill(email)
            await guest.locator('textarea').fill('Teststraat 1, 1234 AB Amsterdam')
            await guest.locator('textarea').blur()
            await expect(guest.locator('textarea')).not.toHaveAttribute('aria-invalid', 'true')
            await guest.getByRole('button', { name: 'Country' }).click()
            await guest.getByRole('option', { name: 'Netherlands (NL)', exact: true }).click()
            await expect(guest.getByRole('button', { name: 'Country' })).toContainText('Netherlands (NL)')
            if (company) {
              await guest.getByRole('button', { name: 'Buying as a company?' }).click()
              await guest.locator('[autocomplete=organization]').click()
              await guest.locator('[autocomplete=organization]').fill('Studio Example')
              await guest.getByLabel('VAT number').fill('NL123456789B01')
            }
            const password = guest.locator('[autocomplete=new-password]')
            await guest.getByRole('button', { name: /Already have an account/ }).click()
            await expect(guest.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible()
            await guest.getByRole('button', { name: 'Back to checkout' }).click()
            await expect(guest.locator('input[autocomplete=email]')).toHaveValue(email)
            await expect(guest.locator('textarea')).toHaveValue('Teststraat 1, 1234 AB Amsterdam')
            await expect(guest.getByRole('button', { name: 'Country' })).toContainText('Netherlands (NL)')
            await password.click()
            await password.fill('Portal-e2e-password-2026!')
            await password.blur()
            await expect(password).not.toHaveAttribute('aria-invalid', 'true')
            await submit.click()
            await expect(guest.getByText('Verify Your Email')).toBeVisible()
            expect((await guest.request.post(endpoint, { headers, data: {} })).status()).toBe(401)
            await expect.poll(code).toMatch(/^\d{6}$/)
            const otp = guest.locator('input[autocomplete=one-time-code]')
            const verify = guest.getByRole('button', { name: 'Verify email and continue' })
            if (info.project.name === 'portal-desktop') {
              await otp.fill(code() === '000000' ? '111111' : '000000')
              await verify.click()
              await expect(guest.getByText('Invalid verification code')).toBeVisible()
            } else {
              await guest.route(
                '/api/auth/email-otp/verify-email',
                (route) => route.fulfill({ status: 429, json: { message: 'Too many requests' } }),
                { times: 1 }
              )
              await otp.fill(code())
              await verify.click()
              await expect(guest.getByText('Too many attempts. Wait a minute and try again.')).toBeVisible()
            }
            await otp.fill(code())
            const profile = guest.waitForResponse((response) => new URL(response.url()).pathname === endpoint, {
              timeout: 10000
            })
            await verify.click()
            const response = await profile
            expect(response.ok(), await response.text()).toBeTruthy()
            const data = response.request().postDataJSON()
            expect(data).not.toHaveProperty('password')
            expect(data).not.toHaveProperty('otp')
            expect(data.billing).toMatchObject({
              email,
              name: 'Sam Example',
              country: 'NL',
              type: company ? 'organization' : 'person'
            })
            await expect(guest).toHaveURL(path)
            await expect(guest.locator('div.billing-form')).toContainText('Teststraat 1')
            if (company) {
              await expect(guest.locator('div.billing-form')).toContainText('NL123456789B01')
            }
            await expect(guest.getByRole('button', { name: 'Add payment method' })).toBeDisabled()
            expect((await guest.request.post(endpoint, { headers, data })).status()).toBe(409)
            expect(
              (
                await guest.request.post(endpoint, {
                  headers,
                  data: { ...data, billing: { ...data.billing, email: 'owner@example.test' } }
                })
              ).status()
            ).toBe(403)
          })
        } finally {
          await guest.close()
          const { rows } = await pool.query(
            'SELECT organization_id FROM clients.client_profile WHERE invoice_email=$1',
            [email]
          )
          for (const { organization_id: organizationId } of rows) {
            await pool.query('DELETE FROM member WHERE organization_id=$1', [organizationId])
            await pool.query('DELETE FROM timesheets.workspace_client WHERE client_organization_id=$1', [
              organizationId
            ])
            await pool.query('DELETE FROM clients.client_module WHERE organization_id=$1', [organizationId])
            await pool.query('DELETE FROM clients.client_profile WHERE organization_id=$1', [organizationId])
            await pool.query('DELETE FROM organization WHERE id=$1', [organizationId])
          }
          await pool.query('DELETE FROM "user" WHERE email=$1', [email])
        }
      })
      await test.step('choose a yearly trial, sign in and confirm within the public checkout', async () => {
        const guest = await browser.newPage(guestOptions)
        await serveTestImages(guest)
        try {
          // A separate browser context does not inherit the suite's cookie preference.
          await guest.context().addCookies([{ name: 'cookie-consent', value: 'accepted', url: baseURL! }])
          const privateRequests: string[] = []
          guest.on('request', (request) => {
            if (
              /\/api\/(products\/(checkout-(profile|clients)|subscriptions)|personal-client\/address)/.test(
                request.url()
              )
            ) {
              privateRequests.push(request.url())
            }
          })
          await guest.goto('/store/' + paid)
          await guest.getByText('Review terms', { exact: true }).click()
          await expect(guest.locator('details').getByText('Support', { exact: true })).toBeVisible()
          await expect(guest.locator('details')).toContainText('before the trial ends')
          expect(privateRequests).toEqual([])
          await expect(guest.getByRole('link', { name: 'Subscribe · EUR / Month' })).toBeVisible()
          const subscribe = guest.getByRole('link', { name: 'Subscribe · EUR / Year' })
          await expect(subscribe).toHaveAttribute('href', link.href)
          await subscribe.click()
          await expect(guest).toHaveURL(path)
          await expect(guest.getByRole('heading', { name: 'Subscription checkout' })).toBeVisible()
          await expect(guest.locator('aside')).toContainText('€120.00 / Year')
          await expect(guest.locator('aside')).toContainText('31 days')
          expect(privateRequests).toEqual([])
          await guest.getByRole('button', { name: /Already have an account/ }).click()
          await guest.getByRole('textbox', { name: /^Email/ }).fill('owner@example.test')
          await guest
            .locator('.checkout-sign-in')
            .getByLabel(/^Password/)
            .fill('Portal-e2e-password-2026!')
          await guest.getByRole('button', { name: 'Sign in', exact: true }).click()
          await guest.getByRole('combobox').click()
          await guest.getByRole('option', { name: customer, exact: true }).click()
          await expect(guest.getByRole('button', { name: 'Add payment method' })).toBeDisabled()
          await guest.getByRole('checkbox', { name: /I agree/ }).click()
          await expect(guest.getByRole('button', { name: 'Add payment method' })).toBeEnabled()
          await expect(guest).toHaveURL(path)
          await expect(guest.getByText(/€120.00 per Year, including €20.83 tax/)).toBeVisible()
          // Inspect the checkout handoff without opening a real billing session.
          const checkout = '/api/products/subscriptions/checkout'
          const returned = '/subscriptions?payment=return&family=' + family
          await guest.route(checkout, (route) => route.fulfill({ json: { url: returned } }))
          const summary = await (await guest.request.get('/api/products/subscriptions')).json()
          const selectedPlan = summary.plans.find(
            (p: { version: string }) => p.version === link.searchParams.get('version')
          )
          expect(selectedPlan).toBeTruthy()
          let verified = false
          await guest.route('**/api/products/subscriptions?*', (route) =>
            route.fulfill({
              json: {
                ...summary,
                plans: [
                  ...summary.plans,
                  { ...selectedPlan, currency: 'USD', productId: 'other', version: 'other', title: 'Dollar plan' }
                ],
                subscriptions: [
                  {
                    ...summary.subscriptions.find((s: { family: string }) => s.family === family),
                    revision: 6,
                    awaitingPayment: !verified,
                    data: { terms: selectedPlan, status: verified ? 'active' : 'pending', trialUsed: true, end: null }
                  }
                ]
              }
            })
          )
          const reconcile = '/api/products/subscriptions/reconcile'
          const wrongAccount = await guest.request.post(reconcile, {
            headers,
            data: { organizationId: provider, family, revision: 6 }
          })
          expect(wrongAccount.status()).toBe(403)
          await guest.route(reconcile, (route) => {
            expect(route.request().postDataJSON()).toEqual({ organizationId: customer, family, revision: 6 })
            verified = true
            return route.fulfill({ json: { pending: false } })
          })
          const submitted = guest.waitForRequest((request) => new URL(request.url()).pathname === checkout)
          await guest.getByRole('button', { name: 'Add payment method' }).click()
          expect((await submitted).postDataJSON()).toMatchObject({
            productId: paid,
            organizationId: customer,
            version: link.searchParams.get('version'),
            amount: 12000,
            total: 12000,
            agreed: true,
            trialDays: 31
          })
          await expect(guest).toHaveURL(returned)
          await expect(guest.getByText('Active', { exact: true })).toBeVisible()
          expect(verified).toBe(true)
          await expect(guest.getByRole('button', { name: 'Compare plans' })).toHaveCount(0)
          await guest.getByRole('link', { name: 'Change plan' }).click()
          await expect(guest).toHaveURL('/subscriptions/plans?family=' + family)
          await expect(guest.locator('article[aria-current="true"]')).toContainText(paid)
          await expect(guest.getByText('Dollar plan')).toHaveCount(0)
          await expect(guest.getByRole('main').getByRole('combobox')).toHaveCount(0)
          await expect(guest.getByRole('button', { name: 'Yearly' })).toHaveAttribute('aria-pressed', 'true')
          await guest.getByRole('button', { name: 'Monthly' }).click()
          await expect(guest.getByRole('button', { name: 'Select ' + paid, exact: true })).toBeVisible()
          await guest.getByRole('link', { name: 'Back to subscriptions' }).click()
          await expect(guest).toHaveURL('/subscriptions')
        } finally {
          await guest.close()
        }
      })
      await page.goto(path)
      await expect(page.getByText(/Choose a client account/)).toBeVisible()
      await page.getByRole('combobox').click()
      await page.getByRole('option', { name: customer, exact: true }).click()
      const confirmation = page.getByRole('main').locator('form')
      await expect(confirmation).toContainText('€120.00 / Year')
      await expect(confirmation).toContainText('After 31 trial days')
      await expect(confirmation).toContainText('A payment card is required')
      await expect(page).toHaveURL(path)
      await test.step('older portal links still support organization switching and dismissal', async () => {
        await switchTo(provider)
        const legacy = '/subscriptions' + link.search
        await page.goto(legacy)
        if (info.project.name === 'portal-mobile') {
          await page.getByRole('button', { name: 'Open menu' }).click()
        }
        await page.getByRole('button', { name: 'Switch organization' }).click()
        await page.getByRole('dialog', { name: 'Switch organization' }).getByRole('combobox').click()
        await page.getByRole('option', { name: customer, exact: true }).click()
        await expect(confirmation).toContainText('€120.00 / Year')
        await expect(page).toHaveURL(legacy)
        await page.keyboard.press('Escape')
        await expect(confirmation).toHaveCount(0)
      })
      await test.step('show a payment action when the trial was already used', async () => {
        await pool.query(
          "UPDATE products.subscription SET data=jsonb_set(data,'{trialUsed}','true') WHERE organization_id=$1 AND family=$2",
          [customer, family]
        )
        await page.goto(path)
        const payment = page.getByRole('button', { name: 'Continue with payment' })
        await expect(payment).toBeDisabled()
        await page.getByRole('checkbox', { name: /I agree/ }).click()
        await expect(payment).toBeEnabled()
      })
      await pool.query(
        "UPDATE products.product SET data=jsonb_set(data,'{subscription,annual,EUR}','15000') WHERE id=$1",
        [paid]
      )
      await page.goto(path)
      await expect(page.getByText(/This offer has changed/)).toBeVisible()
      await expect(confirmation).toHaveCount(0)
      const staleCheckout = await page.request.post('/api/products/subscriptions/checkout', {
        data: {
          ...selection,
          productId: paid,
          version: link.searchParams.get('version'),
          revision: 5,
          trialDays: 31,
          amount: 12000
        }
      })
      expect(staleCheckout.status()).toBe(409)
    })
    await test.step('preview an upgrade and schedule a downgrade without charging the current period', async () => {
      const now = Date.now()
      const start = new Date(now - 15 * 86400000).toISOString()
      const end = new Date(now + 15 * 86400000).toISOString()
      const active = {
        status: 'active',
        start,
        end,
        trialUsed: true,
        terms: {
          ...plan,
          productId: 'starter',
          title: 'Starter',
          version: 'a'.repeat(64),
          interval: 'month',
          amount: 600,
          currency: 'EUR',
          changes: true,
          renew: true
        },
        billing: { checkout: 'cs_' + suffix, portal: { rate: 2100 } }
      }
      await pool.query('UPDATE products.subscription SET data=$1 WHERE organization_id=$2', [active, customer])
      await page.goto('/subscriptions')
      await page.getByRole('link', { name: 'Change plan' }).click()
      await expect(page.locator('article[aria-current="true"]')).toContainText('Starter')
      const review = page.getByRole('main').locator('form')
      await page.getByRole('button', { name: 'Yearly' }).click()
      await page.getByRole('button', { name: 'Select ' + paid, exact: true }).click()
      await expect(review).toContainText('€0.00')
      await expect(review).toContainText('€150.00')
      await review.getByRole('button', { name: 'Cancel', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Yearly' })).toHaveAttribute('aria-pressed', 'true')
      await page.getByRole('button', { name: 'Monthly' }).click()
      await page.getByRole('button', { name: 'Select ' + paid, exact: true }).click()
      await expect(review).toContainText('€3.00')
      await expect(review).toContainText('€12.00')
      await expect(review.getByRole('button', { name: 'Continue with payment' })).toBeDisabled()
      await review.getByRole('button', { name: 'Cancel', exact: true }).click()
      await page.getByRole('button', { name: 'Select ' + family, exact: true }).click()
      await expect(review).toContainText('€0.00')
      await expect(review).toContainText('Until then, you keep your current plan')
      await review.getByRole('checkbox').click()
      await review.getByRole('button', { name: 'Confirm', exact: true }).click()
      await expect(page.getByRole('main').getByText('Saved', { exact: true })).toBeVisible()
      await expect(page.getByText(family + ' starts on', { exact: false })).toBeVisible()
      const { rows } = await pool.query('SELECT data FROM products.subscription WHERE organization_id=$1', [customer])
      expect(rows[0].data.terms.productId).toBe('starter')
      expect(rows[0].data.scheduled).toMatchObject({ at: end, terms: { productId: id, interval: 'free' } })
      const missed = {
        ...active,
        terms: { ...active.terms, fallback: family },
        status: 'past_due',
        end: new Date(now - 3600000).toISOString(),
        graceEnd: new Date(now + 6 * 86400000).toISOString(),
        billing: { portal: { rate: 2100, recovery: { nextAttempt: new Date(now + 86400000).toISOString() } } }
      }
      await pool.query('UPDATE products.subscription SET data=$1 WHERE organization_id=$2', [missed, customer])
      await page.goto('/subscriptions')
      await expect(page.getByText(/Payment failed. Please pay by/)).toBeVisible()
      await expect(page.getByText(/try your saved card again/)).toBeVisible()
      await expect(page.getByText(/switch to the free plan/)).toBeVisible()
      await test.step('review a failed renewal and its reminders in both provider views', async () => {
        const endpoint = adminUrl + '/renewals'
        expect((await page.request.get(endpoint)).status()).toBe(403)
        const prior = {
          ...active,
          end: missed.end,
          billing: { portal: { intent: 'pi_declined', method: 'pm_test', rate: 2100 } }
        }
        await pool.query(
          `
          INSERT INTO products.subscription_event(id,subscription_id,revision,actor,reason,previous,current_state,pending)
          SELECT $1,id,revision+1,'{}','Payment failure',$2,data,'{}' FROM products.subscription WHERE organization_id=$3`,
          ['declined-' + suffix, prior, customer]
        )
        await pool.query(
          `
          INSERT INTO products.subscription_notice(id,subscription_id,renewal_kind,renewal_at)
          SELECT $1,id,'failure',$2 FROM products.subscription WHERE organization_id=$3`,
          ['notice-' + suffix, missed.end, customer]
        )
        await switchTo(provider)
        await page.goto('/admin/products/subscriptions?search=' + encodeURIComponent(customer))
        await expect(page.getByRole('button', { name: new RegExp(customer + ' .*Starter') })).toBeVisible()
        await page.getByRole('button', { name: 'Renewals', exact: true }).click()
        const renewal = page.getByRole('button', { name: /Renewal for / })
        await renewal.click()
        await expect(page.getByText('Next payment attempt', { exact: true })).toBeVisible()
        await expect(page.getByText('Payment deadline', { exact: true })).toBeVisible()
        const activity = page.locator('main ol > li')
        await expect(activity).toHaveText([/Payment attempt failed/, /Payment failure email sent/])
        await page.getByRole('tab', { name: 'Renewals' }).click()
        await expect(page).toHaveURL(/tab=renewals/)
        await expect(page.locator('main ul').getByText('Past due', { exact: true })).toBeVisible()
        await page.getByLabel('Product', { exact: true }).fill('unknown product')
        await page.getByRole('button', { name: 'Filter', exact: true }).click()
        await expect(page.getByText('No renewals found.')).toBeVisible()
        await page.getByRole('button', { name: 'Clear filters' }).click()
        await expect(renewal).toBeVisible()
        await page.getByLabel('From', { exact: true }).fill('2027-03-01')
        await page.getByLabel('Through', { exact: true }).fill('2027-02-01')
        await page.getByRole('button', { name: 'Filter', exact: true }).click()
        await expect(page.getByText('Choose an end date on or after the start date.')).toBeVisible()
        await page.getByRole('button', { name: 'Clear filters' }).click()
        await expect(page.getByText('Choose an end date on or after the start date.')).toHaveCount(0)
        const success = { ...active, start: missed.end }
        const invoice = {
          id: 'renewal-' + suffix,
          number: 'RENEWAL-001',
          url: '/invoices/renewal-' + suffix,
          currency: 'EUR',
          total: 600,
          refunded: 0
        }
        await pool.query(
          `INSERT INTO products.subscription_event(id,subscription_id,revision,actor,reason,previous,current_state,pending,payment_id,receipt)
          SELECT $1,id,revision+2,'{}','Recovery',$2,$3,'{}',$1,$4 FROM products.subscription WHERE organization_id=$5`,
          [
            'recovery-' + suffix,
            { ...missed, billing: { portal: { action: { kind: 'recover' } } } },
            success,
            invoice,
            customer
          ]
        )
        await pool.query('UPDATE products.subscription SET data=$1 WHERE organization_id=$2', [success, customer])
        await page.reload()
        await expect(page.locator('main ul').getByText('Scheduled', { exact: true })).toHaveCount(3)
        await expect(page.getByRole('link', { name: invoice.number })).toHaveAttribute('href', '/admin' + invoice.url)
        await renewal.last().click()
        await expect(activity).toHaveText([/Payment attempt failed/, /Payment failure email sent/, /Payment succeeded/])
        await expect(page.getByText('Next payment attempt', { exact: true })).not.toBeVisible()
        await page.goto('/admin/products/overview')
        await expect(page.getByRole('heading', { name: 'Store overview' })).toBeVisible()
        const orderValue = page.getByRole('region', { name: 'Order value' })
        await expect(orderValue).toHaveCount(0)
        await expect(page.getByRole('heading', { name: 'Orders', exact: true })).toHaveCount(0)
        const kpis = page.getByRole('region', { name: 'Recurring revenue' })
        await expect(kpis.getByText('€6.00', { exact: true })).toBeVisible()
        await expect(kpis.getByText('€72.00', { exact: true })).toBeVisible()
        await expect(page.getByRole('link', { name: /Next renewal/ })).toContainText('Starter')
        await expect(
          page.locator('main dl').filter({ hasText: 'Subscriptions due to renew' }).locator('dd')
        ).toHaveText('1')
        await page.getByRole('link', { name: 'Active paid 1' }).click()
        await expect(page).toHaveURL(/status=active/)
        await expect(page.getByRole('button', { name: new RegExp(customer + ' .*Starter') })).toBeVisible()
        await page.goto('/admin/products/subscriptions?tab=overview')
        await expect(page).toHaveURL(/\/admin\/products\/overview$/)
        await page.getByRole('link', { name: /Next renewal/ }).click()
        await expect(page).toHaveURL(/tab=renewals/)
        await expect(page.locator('main ul').getByText('Scheduled', { exact: true })).toHaveCount(3)

        const service = 'service-' + suffix
        try {
          await pool.query('INSERT INTO products.product(id,store_id,slug,data) VALUES($1,$2,$1,$3)', [
            service,
            provider,
            { type: 'service', status: 'published' }
          ])
          await pool.query(
            "INSERT INTO products.price(id,product_id,currency,amount,tax_behavior) VALUES($1,$1,'EUR',600,'inclusive')",
            [service]
          )
          for (const mode of ['sandbox', 'live']) {
            const orderId = service + mode
            await pool.query(
              `INSERT INTO products.orders(id,store_id,request_id,request_hash,email,snapshot,status,total,refunded,processing,notified)
               VALUES($1,$2,$1,'hash','order@example.test',$3,'paid',1200,200,'complete',true)`,
              [orderId, provider, { storeMode: mode }]
            )
            await pool.query(
              `INSERT INTO products.order_line(id,order_id,position,product_id,price_id,quantity,snapshot,unit_amount)
               VALUES($1,$2,0,$3,$3,1,$4,600),($5,$2,1,$3,$3,1,$4,600)`,
              [
                orderId + 'a',
                orderId,
                service,
                { title: service, product: { type: 'service' }, price: { currency: 'EUR' } },
                orderId + 'b'
              ]
            )
          }
          await page.goto('/admin/products/overview')
          await expect(orderValue.getByText('€10.00', { exact: true })).toBeVisible()
          await expect(orderValue).toContainText('Refunded €2.00')
          await expect(kpis.getByText('€6.00', { exact: true })).toBeVisible()
          await page.getByRole('link', { name: 'Paid 1', exact: true }).click()
          await expect(page).toHaveURL(/orders\?status=paid&mode=sandbox$/)
          const cards = page.getByRole('link', { name: /^Open order / })
          await expect(cards).toHaveCount(1)
          await expect(cards).toContainText('Test order')
          await page.reload()
          await expect(cards).toHaveCount(1)
          await page.goBack()
          await page.getByRole('link', { name: 'Failed 0', exact: true }).click()
          await expect(page.getByRole('heading', { name: 'No matching orders' })).toBeVisible()
          await page.getByRole('button', { name: 'Clear filters' }).click()
          await expect(cards).toHaveCount(2)
          await page.goto('/admin/products/overview')
          await expect(orderValue).toBeVisible()
          await pool.query(
            `UPDATE products.product SET data=jsonb_set(data,'{status}','"archived"') WHERE id=ANY($1::text[])`,
            [[id, paid]]
          )
          await page.reload()
          await expect(orderValue).toBeVisible()
          await expect(kpis).toHaveCount(0)
          await expect(page.getByRole('heading', { name: 'Subscriptions', exact: true })).toHaveCount(0)
        } finally {
          await pool.query('DELETE FROM products.orders WHERE id=ANY($1::text[])', [
            [service + 'sandbox', service + 'live']
          ])
          await pool.query('DELETE FROM products.price WHERE product_id=$1', [service])
          await pool.query('DELETE FROM products.product WHERE id=$1', [service])
        }
        await switchTo(customer)
      })
    })
    expect(roleLookups).toEqual([])
    await pool.query("UPDATE member SET role='member' WHERE organization_id=$1", [customer])
    expect((await page.request.get('/api/products/subscriptions')).status()).toBe(403)
  } finally {
    await switchTo(provider)
    if (saved) {
      await page.request.put('/api/admin/portal-settings', { data: { settings: saved } })
    }
    await pool.query(
      'DELETE FROM products.subscription_notice WHERE subscription_id IN (SELECT id FROM products.subscription WHERE organization_id=$1)',
      [customer]
    )
    await pool.query(
      'DELETE FROM products.subscription_event WHERE subscription_id IN (SELECT id FROM products.subscription WHERE organization_id=$1)',
      [customer]
    )
    await pool.query('DELETE FROM products.subscription WHERE organization_id=$1', [customer])
    await pool.query('DELETE FROM clients.client_profile WHERE organization_id=$1', [customer])
    if (originalInvoiceSettings) {
      await pool.query(
        'UPDATE invoices.settings SET country=$1,default_vat_rate_basis_points=$2 WHERE organization_id=$3',
        [originalInvoiceSettings.country, originalInvoiceSettings.default_vat_rate_basis_points, provider]
      )
    } else {
      await pool.query('DELETE FROM invoices.settings WHERE organization_id=$1', [provider])
    }
    await pool.query('DELETE FROM member WHERE organization_id=$1', [customer])
    await pool.query('DELETE FROM organization WHERE id=$1', [customer])
    await pool.query('DELETE FROM products.price WHERE product_id=$1', [paid])
    await pool.query('DELETE FROM products.product WHERE id=$1', [paid])
    await pool.query('DELETE FROM products.price WHERE product_id IN (SELECT id FROM products.product WHERE slug=$1)', [
      family
    ])
    await pool.query('DELETE FROM products.product WHERE slug=$1', [family])
    await pool.query('DELETE FROM products.media WHERE id=$1', [family])
    await pool.query('DELETE FROM products.media_upload WHERE id=$1', [family])
    await pool.query('DELETE FROM products.category WHERE id=$1', [family])
    await pool.query('UPDATE products.store SET enabled=$1,mode=$2,currencies=$3', [
      originalStore?.enabled ?? false,
      originalStore?.mode ?? 'sandbox',
      originalStore?.currencies ?? ['EUR']
    ])
    await pool.end()
  }
})
