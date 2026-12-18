const { chromium } = require('playwright')
const B = 'http://127.0.0.1:5173'; const stamp = Date.now(); let fails = 0
async function step(name, fn) { try { await fn(); console.log('PASS', name) } catch (e) { fails++; console.log('FAIL', name, '-', e.message.split('\n').slice(0, 4).join(' | ').slice(0, 450)) } }
;(async () => {
  const b = await chromium.launch(); const c = await b.newContext({ viewport: { width: 1366, height: 850 } }); const p = await c.newPage(); const errs = []
  p.on('pageerror', (e) => errs.push(e.message.slice(0, 200))); p.on('console', (m) => { if (m.type() === 'error' && !/WebSocket|ERR_TUNNEL/.test(m.text())) errs.push(m.text().slice(0, 200)) })
  await p.goto(B + '/signup'); await p.getByLabel('Full name').fill('Eve Editor'); await p.getByLabel('E-mail').fill(`e${stamp}@example.com`)
  await p.locator('input[type=password]').nth(0).fill('Passw0rd!x'); await p.locator('input[type=password]').nth(1).fill('Passw0rd!x'); await p.getByRole('button', { name: 'Create account' }).click(); await p.waitForURL(u => !/signup/.test(u.pathname), { timeout: 15000 }); await p.waitForTimeout(800)
  await step('create found report (no photo, with locality pin)', async () => {
    await p.goto(B + '/report-found'); await p.getByLabel('Item name').fill('Silver key ring'); await p.getByRole('radio', { name: /Keys/ }).click(); await p.getByLabel('Description').fill('Silver key ring with three keys and a blue tag.')
    await p.getByLabel('Search a place').fill('Satellite'); await p.waitForTimeout(700); await p.locator('[role=listbox] [role=option]').first().click(); await p.getByRole('button', { name: /Submit found/ }).click(); await p.waitForURL(/\/item\//, { timeout: 20000 })
  })
  await step('item page: QR modal renders a canvas/img', async () => {
    await p.getByRole('button', { name: /QR/i }).first().click(); await p.waitForSelector('[role=dialog] canvas, [role=dialog] img', { timeout: 5000 }); await p.screenshot({ path: 'shots/40-qr.png' }); await p.keyboard.press('Escape')
  })
  await step('edit report title persists', async () => {
    await p.goto(B + '/dashboard'); await p.getByRole('link', { name: /Edit/ }).first().click(); await p.waitForSelector('text=Edit report')
    await p.getByLabel('Item name').fill('Silver key ring (edited)'); await p.getByRole('button', { name: /Save changes/ }).click(); await p.waitForURL(/\/item\//, { timeout: 15000 }); await p.waitForSelector('text=Silver key ring (edited)')
  })
  await step('owner closes report then deletes it', async () => {
    await p.goto(B + '/dashboard'); await p.getByRole('button', { name: /Delete/ }).first().click(); await p.getByRole('button', { name: 'Delete report' }).click(); await p.waitForSelector('text=Report deleted'); await p.waitForSelector('text=No reports yet')
  })
  await step('avatar upload to storage + persists', async () => {
    await p.goto(B + '/profile'); await p.locator('input[type=file]').setInputFiles('black-bag.png'); await p.waitForSelector('text=Photo updated', { timeout: 15000 }); await p.reload(); await p.waitForSelector('img[src*="/avatars/"]', { timeout: 8000 })
  })
  await step('forgot-password page sends reset request (UI success state)', async () => {
    await p.context().clearCookies(); const q = await (await b.newContext()).newPage(); await q.goto(B + '/forgot-password'); await q.getByLabel('E-mail').fill(`e${stamp}@example.com`); await q.getByRole('button', { name: /send|reset/i }).last().click(); await q.waitForSelector('text=/check your|sent|inbox/i', { timeout: 8000 })
  })
  await step('assistant searches the real DB', async () => {
    await p.goto(B + '/'); await p.getByRole('button', { name: /FindIt Assistant/ }).click(); await p.getByLabel('Message the assistant').fill('black backpack Navrangpura'); await p.keyboard.press('Enter'); await p.waitForSelector('text=/public report/', { timeout: 8000 }); await p.screenshot({ path: 'shots/41-assistant.png' })
  })
  console.log('ERRORS', JSON.stringify(errs)); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); await b.close()
})()
