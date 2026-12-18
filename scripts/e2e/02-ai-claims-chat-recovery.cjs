const { chromium } = require('playwright')
const B = 'http://127.0.0.1:5173'; const stamp = Date.now(); let fails = 0
async function step(name, fn) { try { await fn(); console.log('PASS', name) } catch (e) { fails++; console.log('FAIL', name, '-', e.message.split('\n').slice(0, 4).join(' | ').slice(0, 450)) } }
async function signup(p, name, email) {
  await p.goto(B + '/signup'); await p.getByLabel('Full name').fill(name); await p.getByLabel('E-mail').fill(email)
  await p.locator('input[type=password]').nth(0).fill('Passw0rd!x'); await p.locator('input[type=password]').nth(1).fill('Passw0rd!x')
  await p.getByRole('button', { name: 'Create account' }).click(); await p.waitForSelector('text=' + name.split(' ')[0], { timeout: 15000 })
}
async function fillCommon(p, kind, f) {
  await p.goto(`${B}/report-${kind}`); await p.waitForSelector('text=Photographs')
  await p.getByLabel('Upload photographs').setInputFiles('black-bag.png')
  if (f.ai) { await p.getByRole('button', { name: /Apply to form/ }).click({ timeout: 15000 }) }
  else { await p.getByLabel('Item name').fill(f.title); await p.getByRole('radio', { name: /Bags/ }).click(); await p.getByLabel('Main colour').fill('Black'); await p.getByLabel('Description').fill(f.desc) }
  await p.getByLabel('Search a place').fill('Navrangpura'); await p.waitForTimeout(700); await p.locator('[role=listbox] [role=option]').first().click(); await p.waitForTimeout(400)
  await p.getByLabel(/Verification question/).fill(f.q)
}
;(async () => {
  const b = await chromium.launch(); const errs = []
  const mk = async (vp = { width: 1366, height: 850 }) => { const c = await b.newContext({ viewport: vp }); const p = await c.newPage(); p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message.slice(0, 200))); p.on('console', (m) => { if (m.type() === 'error' && !/WebSocket|ERR_TUNNEL/.test(m.text())) errs.push(m.text().slice(0, 200)) }); return p }
  const A = await mk(), F = await mk()
  await signup(A, 'Anil Owner', `o${stamp}@example.com`); await signup(F, 'Fiza Finder', `f${stamp}@example.com`)

  await step('A: AI suggestions from mock Gemini fill the form (editable, not auto-submitted)', async () => {
    await fillCommon(A, 'lost', { ai: true, q: 'What sticker is on the laptop sleeve?' })
    const title = await A.getByLabel('Item name').inputValue(); const colour = await A.getByLabel('Main colour').inputValue()
    if (!/backpack/i.test(title)) throw new Error('title not applied: ' + title)
    console.log('   applied title/colour:', title, '/', colour)
    await A.screenshot({ path: 'shots/20-lost-ai-applied.png' })
    await A.getByRole('button', { name: /Submit lost/ }).click(); await A.waitForURL(/\/item\//, { timeout: 20000 })
  })
  await step('F: found report with private notes', async () => {
    await fillCommon(F, 'found', { title: 'Black backpack found', desc: 'Black nylon backpack with red zipper pulls found on a bench near Navrangpura.', q: 'What sticker is on the laptop sleeve?' })
    await F.getByLabel(/Private details/).fill('Sleeve has a mountain sticker'); await F.getByRole('button', { name: /Submit found/ }).click(); await F.waitForURL(/\/item\//, { timeout: 20000 })
  })
  await step('A: re-score with (mock) Gemini → AI-analysed label', async () => {
    await A.goto(B + '/matches'); await A.waitForSelector('text=Black backpack found', { timeout: 15000 })
    await A.waitForSelector('text=AI-analysed', { timeout: 20000 })
    await A.screenshot({ path: 'shots/21-match-ai.png' })
  })
  await step('A: claim the found item from match modal', async () => {
    await A.goto(B + '/matches'); await A.waitForSelector('text=Black backpack found')
    await A.locator('div:has(> div:has-text("Black backpack found"))').getByRole('button', { name: /View details/ }).first().click().catch(async () => { await A.getByRole('button', { name: /View details/ }).first().click() })
    await A.waitForSelector('text=Score breakdown'); await A.screenshot({ path: 'shots/22-match-modal.png' })
    await A.getByRole('button', { name: /looks like mine/ }).click()
    await A.getByLabel(/Why is this yours/).fill('I lost it near the metro on Friday evening, black Wildcraft with red zips.')
    await A.getByLabel(/laptop sleeve/).fill('A mountain sticker'); await A.getByLabel(/Other identifying/).fill('Keychain with a small blue elephant')
    await A.getByRole('button', { name: 'Send claim' }).click(); await A.waitForURL(/\/claims\?c=/, { timeout: 15000 })
  })
  await step('F: sees claim + private answers, approves', async () => {
    await F.goto(B + '/claims'); await F.waitForSelector('text=Anil', { timeout: 15000 }); await F.getByText('Black backpack found').first().click()
    await F.waitForSelector('text=A mountain sticker'); await F.screenshot({ path: 'shots/23-claim-review.png', fullPage: true })
    await F.getByRole('button', { name: 'Approve' }).first().click(); await F.getByRole('button', { name: /Approve & continue/ }).click()
    await F.waitForSelector('text=Safe handover', { timeout: 10000 })
  })
  await step('F: plan handover + chat message', async () => {
    await F.getByRole('button', { name: /Plan handover/ }).click(); await F.getByLabel(/Meeting place/).fill('Navrangpura bus stand police chowky')
    await F.getByRole('button', { name: 'Share plan' }).click(); await F.waitForSelector('text=Navrangpura bus stand police chowky')
    await F.getByLabel('Message').fill('Hi Anil, can you meet at 6pm?'); await F.getByRole('button', { name: 'Send', exact: true }).click(); await F.waitForSelector('text=can you meet at 6pm')
  })
  await step('A: receives approval notification, sees chat + plan, replies', async () => {
    await A.goto(B + '/notifications'); await A.waitForSelector('text=/approved/i', { timeout: 10000 })
    await A.goto(B + '/claims'); await A.getByText('Black backpack found').first().click(); await A.waitForSelector('text=can you meet at 6pm', { timeout: 15000 })
    await A.getByLabel('Message').fill('Yes, 6pm works!'); await A.getByRole('button', { name: 'Send', exact: true }).click(); await A.waitForSelector('text=6pm works')
    await A.screenshot({ path: 'shots/24-claim-chat.png', fullPage: true })
  })
  await step('F: marks handed over; A confirms recovery', async () => {
    await F.getByRole('button', { name: /handed it over/ }).click(); await F.waitForSelector('text=/Handed over/')
    await A.reload(); await A.getByText('Black backpack found').first().click()
    await A.getByRole('button', { name: /got my item back/ }).click(); await A.getByRole('button', { name: /Yes, I have my item/ }).click(); await A.waitForSelector('text=/Recovered/i', { timeout: 10000 })
    await A.screenshot({ path: 'shots/25-recovered.png', fullPage: true })
  })
  await step('Dashboard shows recovered count for A', async () => { await A.goto(B + '/dashboard'); await A.waitForSelector('text=AI-recommended matches'); await A.waitForTimeout(1500); await A.screenshot({ path: 'shots/26-dashboard.png', fullPage: true })
    const stale = await A.locator('a[href^="/matches?m="]').count(); if (stale) throw new Error(stale + ' match(es) for an already-recovered report still listed as active')
    await A.waitForSelector('text=No potential matches yet') })
  console.log('ERRORS', JSON.stringify(errs, null, 1)); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); await b.close()
})()
