const { chromium } = require('playwright')
const { execSync } = require('child_process')
const B = 'http://127.0.0.1:5173'; const stamp = Date.now(); let fails = 0
async function step(name, fn) { try { await fn(); console.log('PASS', name) } catch (e) { fails++; console.log('FAIL', name, '-', e.message.split('\n').slice(0, 4).join(' | ').slice(0, 450)) } }
const psql = (q) => execSync(`psql -Atc "${q}"`, { env: { ...process.env, PGHOST: '127.0.0.1', PGPORT: '54329', PGUSER: 'postgres', PGDATABASE: 'findit_test' } }).toString().trim()
async function signup(p, name, email) {
  await p.goto(B + '/signup'); await p.getByLabel('Full name').fill(name); await p.getByLabel('E-mail').fill(email)
  await p.locator('input[type=password]').nth(0).fill('Passw0rd!x'); await p.locator('input[type=password]').nth(1).fill('Passw0rd!x')
  await p.getByRole('button', { name: 'Create account' }).click(); await p.waitForSelector('text=' + name.split(' ')[0], { timeout: 15000 })
}
;(async () => {
  const b = await chromium.launch(); const errs = []
  const watch = (p) => { p.on('response', (r) => { if (r.status() >= 400 && /127.0.0.1:54321/.test(r.url())) console.log('   HTTP', r.status(), r.request().method(), r.url().replace(/\?.*/, '').slice(0, 120)) }); p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message.slice(0, 200))); p.on('console', (m) => { if (m.type() === 'error' && !/WebSocket|ERR_TUNNEL|Geolocation|geolocation/.test(m.text())) errs.push(m.text().slice(0, 200)) }) }

  // ---------- mobile
  const mctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); const M = await mctx.newPage(); watch(M)
  for (const [name, path] of [['landing', '/'], ['explore', '/explore'], ['map', '/map'], ['login', '/login']]) {
    await step(`mobile ${name}: no horizontal overflow`, async () => {
      await M.goto(B + path); await M.waitForTimeout(1800); await M.screenshot({ path: `shots/30-m-${name}.png` })
      const o = await M.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); if (o > 1) throw new Error('overflow ' + o + 'px')
    })
  }
  await step('mobile: signup, report form, dashboard fit', async () => {
    await signup(M, 'Mina Mobile', `m${stamp}@example.com`)
    for (const [n, path] of [['report', '/report-lost'], ['dashboard', '/dashboard'], ['matches', '/matches'], ['claims', '/claims'], ['profile', '/profile']]) {
      await M.goto(B + path); await M.waitForTimeout(1200); await M.screenshot({ path: `shots/31-m-${n}.png` })
      const o = await M.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); if (o > 1) throw new Error(`${n} overflow ${o}px`)
    }
  })
  await step('mobile: nav menu opens', async () => { await M.goto(B + '/'); await M.getByRole('button', { name: /menu/i }).first().click(); await M.waitForTimeout(500); await M.screenshot({ path: 'shots/32-m-menu.png' }) })

  // ---------- geolocation
  const gctx = await b.newContext({ viewport: { width: 1366, height: 850 }, permissions: ['geolocation'], geolocation: { latitude: 23.0396, longitude: 72.5660 } }); const G = await gctx.newPage(); watch(G)
  await step('map: Locate me (granted) shows user dot + nearby distances', async () => {
    await G.goto(B + '/map'); await G.waitForTimeout(1500); await G.getByRole('button', { name: /locate me|my location/i }).first().click(); await G.waitForSelector('.user-dot', { timeout: 8000 }); await G.screenshot({ path: 'shots/33-map-located.png' })
  })
  const dctx = await b.newContext({ viewport: { width: 1366, height: 850 } }); const D = await dctx.newPage(); watch(D)
  await step('map: Locate me (permission denied) shows friendly error, markers remain', async () => {
    await D.goto(B + '/map'); await D.waitForTimeout(1500); await D.getByRole('button', { name: /locate me|my location/i }).first().click(); await D.waitForSelector('text=/permission|denied|blocked|allow/i', { timeout: 8000 }); await D.screenshot({ path: 'shots/34-map-denied.png' })
    if ((await D.locator('.leaflet-marker-icon').count()) < 5) throw new Error('markers gone')
  })
  await step('map: marker click opens popup with item details; filters work', async () => {
    await D.locator('.leaflet-marker-icon').first().click({ force: true }); await D.waitForSelector('.leaflet-popup', { timeout: 5000 }); await D.screenshot({ path: 'shots/35-map-popup.png' })
    const before = await D.locator('.leaflet-marker-icon').count(); await D.getByRole('tab', { name: /^Lost$/ }).first().click(); await D.waitForTimeout(800)
    const after = await D.locator('.leaflet-marker-icon').count(); if (!(after < before && after > 0)) throw new Error(`lost filter ${before}->${after}`)
  })
  await step('map: heatmap toggle', async () => { await D.getByRole('button', { name: /heat/i }).first().click(); await D.waitForTimeout(800); await D.screenshot({ path: 'shots/36-map-heat.png' }) })

  // ---------- i18n, profile, flag, admin
  const U = await (await b.newContext({ viewport: { width: 1366, height: 850 } })).newPage(); watch(U)
  await step('i18n: switch to Hindi and Gujarati', async () => {
    await U.goto(B + '/'); const sel = U.locator('header select').first()
    await sel.selectOption('hi'); await U.waitForSelector('text=कुछ खो गया?'); await U.screenshot({ path: 'shots/37-hindi.png' })
    await sel.selectOption('gu'); await U.waitForSelector('text=કંઈક ખોવાયું?')
    await sel.selectOption('en'); await U.waitForSelector('text=Lost something?')
  })
  await step('profile: edit name+phone persists', async () => {
    await signup(U, 'Uma User', `u${stamp}@example.com`); await U.goto(B + '/profile'); await U.getByLabel('Full name').fill('Uma Updated'); await U.getByLabel('Phone').fill('+91 98250 12345'); await U.getByRole('button', { name: /Save changes/ }).click(); await U.waitForSelector('text=Profile saved')
    await U.reload(); await U.waitForTimeout(1200); if ((await U.getByLabel('Full name').inputValue()) !== 'Uma Updated') throw new Error('not persisted')
  })
  await step('flag a report from detail page', async () => {
    await U.goto(B + '/explore'); await U.locator('a[href^="/item/"]').first().click(); await U.getByRole('button', { name: /Report this|Flag|Report listing/i }).first().click(); await U.getByLabel(/Details/).fill('Looks like spam, duplicate listing.'); await U.getByRole('button', { name: 'Submit report' }).click(); await U.waitForSelector('text=/thank|flagged|received|reported/i', { timeout: 8000 })
  })
  await step('non-admin blocked from /admin (UI) and admin RPC (DB)', async () => {
    await U.goto(B + '/admin'); await U.waitForSelector('text=Administrators only', { timeout: 8000 })
    const r = await U.evaluate(async () => { const k = Object.keys(localStorage).find((x) => x.includes('auth-token')); const t = JSON.parse(localStorage.getItem(k)).access_token; const r = await fetch('http://127.0.0.1:54321/rest/v1/rpc/admin_overview', { method: 'POST', headers: { apikey: 'x', Authorization: 'Bearer ' + t, 'content-type': 'application/json' }, body: '{}' }); return r.status }); if (r === 200) throw new Error('admin rpc allowed')
  })
  await step('admin: console tabs, flag queue, moderation', async () => {
    psql(`update profiles set role='admin' where email='u${stamp}@example.com'`)
    await U.goto(B + '/admin'); await U.waitForSelector('text=Admin console', { timeout: 10000 }); await U.waitForSelector('text=Reports by category'); await U.screenshot({ path: 'shots/38-admin.png', fullPage: true })
    await U.getByRole('tab', { name: /^Flagged/ }).first().click(); await U.waitForSelector('text=Looks like spam'); await U.screenshot({ path: 'shots/39-admin-flags.png' })
    await U.getByRole('button', { name: 'Dismiss' }).first().click(); await U.waitForSelector('text=/Nothing to review|Flag dismissed/')
    for (const t of ['Reports', 'Users', 'Claims', 'Categories']) { await U.getByRole('tab', { name: new RegExp('^' + t) }).click(); await U.waitForTimeout(600) }
  })
  console.log('ERRORS', JSON.stringify(errs, null, 1)); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); await b.close()
})()
