const { chromium } = require('playwright')
const B = 'http://127.0.0.1:5173'
const stamp = Date.now()
const results = []
async function step(name, fn) { try { await fn(); results.push(['PASS', name]); console.log('PASS', name) } catch (e) { results.push(['FAIL', name]); console.log('FAIL', name, '-', e.message.split('\n').slice(0,4).join(' | ').slice(0, 400)) } }

async function signup(p, name, email) {
  await p.goto(B + '/signup'); await p.getByLabel('Full name').fill(name); await p.getByLabel('E-mail').fill(email)
  await p.locator('input[type=password]').nth(0).fill('Passw0rd!x'); await p.locator('input[type=password]').nth(1).fill('Passw0rd!x')
  await p.getByRole('button', { name: 'Create account' }).click()
}
async function report(p, kind, f) {
  await p.goto(`${B}/report-${kind}`); await p.waitForSelector('text=Photographs')
  if (f.photo) { await p.getByLabel('Upload photographs').setInputFiles(f.photo); await p.waitForTimeout(800) }
  await p.getByLabel('Item name').fill(f.title)
  if (f.category) await p.getByRole('radio', { name: new RegExp(f.category, 'i') }).click()
  await p.getByLabel('Main colour').fill(f.colour); await p.getByLabel('Description').fill(f.desc)
  await p.getByLabel('Locality').fill(f.locality)
  await p.getByLabel('Search a place').fill(f.locality); await p.waitForTimeout(600)
  await p.locator('[role=listbox] [role=option]').first().click(); await p.waitForTimeout(500)
  if (kind === 'found' && f.private) await p.getByLabel(/Private details/).fill(f.private)
  if (kind === 'lost') { await p.getByLabel(/Verification question/).fill('What sticker is on the laptop sleeve?'); await p.getByLabel(/Reward/).fill('500') }
}

;(async () => {
  const b = await chromium.launch()
  const errs = []
  const mk = async (vp = { width: 1366, height: 850 }) => { const c = await b.newContext({ viewport: vp }); const p = await c.newPage(); p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message.slice(0, 200))); p.on('console', (m) => { if (m.type() === 'error' && !/WebSocket|ERR_TUNNEL/.test(m.text())) errs.push(m.text().slice(0, 200)) }); return p }
  const A = await mk(); const Bp = await mk()
  const emailA = `owner${stamp}@example.com`, emailB = `finder${stamp}@example.com`

  await step('A: signup + auto session', async () => { await signup(A, 'Asha Owner', emailA); await A.waitForURL(/dashboard|\/$/, { timeout: 15000 }); await A.waitForSelector('text=Asha', { timeout: 10000 }) })
  await A.screenshot({ path: 'shots/10-dashboard-empty.png' })
  await step('A: logout then login', async () => {
    await A.getByRole('button', { name: /account|menu|AO/i }).first().click().catch(() => {})
    await A.getByText('Log out').first().click(); await A.waitForURL(B + '/', { timeout: 8000 }).catch(() => {})
    await A.goto(B + '/login'); await A.getByLabel('E-mail').fill(emailA); await A.getByLabel('Password').fill('Passw0rd!x'); await A.getByRole('button', { name: /log in/i }).last().click()
    await A.waitForSelector('text=Asha', { timeout: 10000 })
  })
  await step('A: session persists on reload', async () => { await A.goto(B + '/dashboard'); await A.waitForSelector('text=Asha'); })
  await step('A: bad login shows error', async () => {
    const c = await b.newContext(); const p = await c.newPage(); await p.goto(B + '/login'); await p.getByLabel('E-mail').fill('nobody@example.com'); await p.getByLabel('Password').fill('wrong-pass-1'); await p.getByRole('button', { name: /log in/i }).last().click(); await p.waitForSelector('[role=alert]', { timeout: 8000 }); await c.close()
  })

  await step('A: lost report form + photo + AI suggestion', async () => {
    await A.goto(B + '/report-lost'); await A.waitForSelector('text=Photographs')
    await A.getByLabel('Upload photographs').setInputFiles('black-bag.png'); await A.waitForTimeout(1500)
    await A.screenshot({ path: 'shots/11-lost-form-ai.png', fullPage: true })
    const txt = await A.locator('body').innerText()
    if (!/Black backpack|AI|suggest/i.test(txt)) throw new Error('no AI suggestion UI visible')
    const apply = A.getByRole('button', { name: /apply|use suggestions/i }).first(); if (await apply.count()) await apply.click()
  })
  await step('A: validation blocks empty submit', async () => {
    await A.goto(B + '/report-lost'); await A.getByRole('button', { name: /Submit lost/ }).click(); await A.waitForTimeout(500)
    if (!(await A.locator('text=/required|Enter|Pick/i').count())) throw new Error('no validation messages')
  })
  await step('A: submit lost report (real insert + upload)', async () => {
    await report(A, 'lost', { photo: 'black-bag.png', title: 'Black backpack with red zip', category: 'Bags', colour: 'Black', desc: 'Black nylon backpack with red zipper pulls and a small keychain, lost near the metro station.', locality: 'Navrangpura', private: 'Laptop sleeve inside with a sticker of a mountain' })
    await A.screenshot({ path: 'shots/12-lost-form-filled.png', fullPage: true })
    await A.getByRole('button', { name: /Submit lost/ }).click(); await A.waitForURL(/\/item\//, { timeout: 20000 })
  })
  const itemUrl = A.url(); console.log('lost item url', itemUrl)
  await A.screenshot({ path: 'shots/13-item-owner.png', fullPage: true })

  await step('B: signup + found report', async () => {
    await signup(Bp, 'Farhan Finder', emailB); await Bp.waitForSelector('text=Farhan', { timeout: 15000 })
    await report(Bp, 'found', { photo: 'black-bag.png', title: 'Black backpack found', category: 'Bags', colour: 'Black', desc: 'Black nylon backpack with red zip pullers found on a bench near Navrangpura bus stop.', locality: 'Navrangpura', private: 'Has a laptop sleeve with a mountain sticker' })
    const cust = Bp.getByLabel(/custody|who has/i); if (await cust.count()) await cust.first().selectOption({ index: 0 }).catch(() => {})
    await Bp.getByRole('button', { name: /Submit found/ }).click(); await Bp.waitForURL(/\/item\//, { timeout: 20000 })
  })
  await step('A: receives match notification + match page', async () => {
    await A.goto(B + '/notifications'); await A.waitForSelector('text=/match/i', { timeout: 15000 })
    await A.screenshot({ path: 'shots/14-notifications.png' })
    await A.goto(B + '/matches'); await A.waitForSelector('text=Black backpack', { timeout: 15000 })
    await A.screenshot({ path: 'shots/15-matches.png', fullPage: true })
    const t = await A.locator('body').innerText(); if (!/Fallback estimate|AI-analysed/.test(t)) throw new Error('engine label missing')
  })
  console.log('ERRORS', JSON.stringify(errs, null, 1))
  console.log(results.filter((r) => r[0] === 'FAIL').length ? 'SOME FAILED' : 'ALL PASSED')
  require('fs').writeFileSync('state.json', JSON.stringify({ emailA, emailB, itemUrl }))
  await b.close()
})()
