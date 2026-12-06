const { start, login, BASE } = require('./lib.cjs');
const path = require('path');
const results = [];
let n = 0;
async function step(p, name, fn) {
  n++;
  const t = Date.now();
  try { await fn(); results.push({ n, name, ok: true, ms: Date.now() - t }); console.log(`PASS ${n} ${name}`); }
  catch (e) {
    const shot = `shots/fail-${String(n).padStart(2,'0')}.png`;
    await p.screenshot({ path: shot, fullPage: true }).catch(() => {});
    results.push({ n, name, ok: false, err: e.message.split('\n').slice(0, 4).join(' | '), shot });
    console.log(`FAIL ${n} ${name}\n   ${e.message.split('\n').slice(0,6).join('\n   ')}`);
  }
}
const expect = (c, msg) => { if (!c) throw new Error('Expected: ' + msg); };
const T = { timeout: 8000 };
const PHOTO = path.join(__dirname, 'photo.png');
process.chdir(__dirname); require('fs').mkdirSync('shots', { recursive: true });
const stamp = Date.now().toString().slice(-5);
const fillPlc = async (p, v) => { for (const [i, id] of ['p1', 'p2', 'p3'].entries()) await p.locator('#rf-plc-' + id).fill(String(v[i])); };

(async () => {
  const { b, ctx, p } = await start();
  const api = (url, opts = {}) => p.evaluate(async ([u, o]) => { const r = await fetch(u, o); return { status: r.status, body: await r.text() }; }, [url, opts]);

  // ---------- Auth ----------
  await step(p, 'Unauthenticated /api/data is rejected (401)', async () => {
    const r = await ctx.request.get(BASE + '/api/data');
    expect(r.status() === 401, 'status 401, got ' + r.status());
  });
  await step(p, 'Login with wrong password shows an error and stays on login', async () => {
    await login(p, 'admin', 'wrong-password');
    await p.getByRole('status').filter({ hasText: /.+/ }).or(p.getByRole('alert')).first().waitFor(T);
    expect(await p.getByRole('heading', { name: 'Sign in' }).isVisible(), 'still on login');
  });
  await step(p, 'Login as admin (owner) lands on Home', async () => {
    await login(p, 'admin', 'E2eTestPass123');
    await p.getByRole('heading', { name: /Good (morning|afternoon|evening), Admin/ }).waitFor(T);
  });
  await step(p, 'Session survives a reload', async () => {
    await p.reload(); await p.getByRole('heading', { name: /Admin/, level: 1 }).waitFor(T);
  });

  // ---------- Chem: readings ----------
  const vals = { 'Red Fox': '3', 'Active Foam': '17', 'Car Shampoo': '18.5', 'Microwax': '5', 'Drywax': '15', 'Doublebond': '4.8' };
  await step(p, 'Readings: value above capacity is rejected', async () => {
    await p.goto(BASE + '/#/readings/opening');
    await p.getByRole('spinbutton', { name: 'Red Fox' }).fill('999');
    const save = p.getByRole('button', { name: /Save Readings/ });
    const disabled = await save.isDisabled();
    if (!disabled) { await save.click(); await p.waitForTimeout(600); }
    const r = JSON.parse((await api('/api/data')).body);
    const tank = (r.data ?? r).tanks.find(t => t.id && JSON.stringify(t).includes('') && t.currentLitres > 25);
    expect(!tank, 'no tank stored above capacity');
    await p.getByRole('spinbutton', { name: 'Red Fox' }).fill('');
  });
  await step(p, 'Readings: save opening readings for all tanks', async () => {
    await p.goto(BASE + '/#/readings/opening'); await p.reload();
    for (const [k, v] of Object.entries(vals)) await p.getByRole('spinbutton', { name: k, exact: true }).fill(v);
    const save = p.getByRole('button', { name: /Save Readings \(\d+ entered\)/ });
    await save.click();
    await p.waitForTimeout(1000);
  });
  await step(p, 'Tanks screen reflects saved readings (after reload, from server)', async () => {
    await p.goto(BASE + '/#/tanks'); await p.reload();
    await p.getByRole('button', { name: /Red Fox .* 3 L of 25 L/ }).waitFor(T);
    await p.getByRole('button', { name: /Car Shampoo .* 18\.5 L of 25 L/ }).waitFor(T);
  });

  // ---------- Chem: car count ----------
  await step(p, 'Car count: confirm counts per program', async () => {
    await p.goto(BASE + '/#/cars');
    await p.getByRole('spinbutton', { name: 'Fresh' }).fill('120');
    await p.getByRole('spinbutton', { name: 'Shiny' }).fill('80');
    await p.getByRole('spinbutton', { name: 'Nano' }).fill('40');
    await p.getByLabel('Shift note (optional)').fill('E2E test note');
    await p.getByRole('button', { name: 'Confirm Car Count' }).click();
    await p.waitForTimeout(800);
    await p.goto(BASE + '/#/home'); await p.reload();
    await p.getByRole('heading', { name: /Admin/, level: 1 }).waitFor(T);
    expect(!(await p.getByRole('button', { name: "Today's car count is not confirmed" }).isVisible()), 'car count warning gone');
  });
  await step(p, 'Car count: negative number not accepted', async () => {
    await p.goto(BASE + '/#/cars');
    await p.getByRole('spinbutton', { name: 'Fresh' }).fill('-5');
    await p.getByRole('button', { name: 'Confirm Car Count' }).click();
    await p.waitForTimeout(800);
    const d = JSON.parse((await api('/api/data')).body); const data = d.data ?? d;
    const today = data.carDays.find(x => x.date === data.today);
    expect(!Object.values(today.cars).some(v => v < 0), 'no negative car count stored: ' + JSON.stringify(today.cars));
  });

  // ---------- Chem: refill ----------
  await step(p, 'Refill: fill Red Fox to full with a photo', async () => {
    await p.goto(BASE + '/#/refill');
    await p.getByRole('button', { name: 'Fill to full' }).click();
    // No PLC counters saved yet for this tank: the cars are typed once and today's counters are saved.
    await p.getByText('No PLC counters were saved').waitFor(T);
    await p.getByRole('spinbutton', { name: 'Cars washed since last refill' }).fill('2510');
    await fillPlc(p, [1000, 800, 600]);
    const litres = await p.getByRole('spinbutton', { name: 'Litres added (L)' }).inputValue();
    expect(Number(litres) === 22, 'fill to full = 22 L, got ' + litres);
    // Headless has no camera: the live-camera dialog must say so and close cleanly.
    await p.getByRole('button', { name: 'Take Photo' }).click();
    await p.getByRole('dialog', { name: 'Camera' }).getByRole('alert').waitFor(T);
    await p.getByRole('dialog', { name: 'Camera' }).getByRole('button', { name: 'Cancel' }).click();
    await p.getByRole('button', { name: 'Confirm Refill' }).click();
    await p.waitForTimeout(1000);
    await p.goto(BASE + '/#/tanks'); await p.reload();
    await p.getByRole('button', { name: /Red Fox .* 25 L of 25 L/ }).waitFor(T);
    const d = JSON.parse((await api('/api/data')).body); const data = d.data ?? d;
    const open = data.cycles.find(c => c.tankId === 't1' && !c.end);
    expect(JSON.stringify(open.counterStart) === JSON.stringify({ p1: 1000, p2: 800, p3: 600 }), 'counters saved on new cycle: ' + JSON.stringify(open.counterStart));
  });
  await step(p, 'Refill: "Use daily counts" fills the car fields from the daily counts', async () => {
    await p.goto(BASE + '/#/refill');
    for (const idx of [2, 1]) { // 2: Car Shampoo, all programs (one total); 1: Active Foam (per program)
      await p.getByRole('combobox', { name: 'Tank' }).selectOption({ index: idx });
      await p.getByRole('button', { name: 'Use daily counts' }).click();
      const fields = await p.locator('main input[id^=rf-cars-], main #rf-total').all();
      expect(fields.length > 0, 'car fields present');
      for (const f of fields) expect(/^\d+$/.test(await f.inputValue()), 'filled with a whole number, tank ' + idx);
    }
    await p.getByRole('combobox', { name: 'Tank' }).selectOption({ index: 2 });
    await p.getByRole('button', { name: 'Use daily counts' }).click();
    const shown = (await p.locator('main').innerText()).match(/Daily counts show: (\d+)/);
    expect(shown && await p.locator('#rf-total').inputValue() === shown[1], 'total equals the daily counts figure');
  });
  await step(p, 'Refill: overfilling beyond capacity is blocked', async () => {
    await p.goto(BASE + '/#/refill');
    await p.getByRole('combobox', { name: 'Tank' }).selectOption({ index: 1 }); // Active Foam 17/25
    await p.getByRole('spinbutton', { name: 'Litres added (L)' }).fill('50');
    for (const f of await p.locator('main input[id^=rf-cars-], main #rf-total').all()) await f.fill('100');
    await fillPlc(p, [1000, 800, 600]);
    await p.getByRole('button', { name: 'Confirm Refill' }).click();
    await p.waitForTimeout(800);
    const d = JSON.parse((await api('/api/data')).body); const data = d.data ?? d;
    expect(!data.tanks.some(t => t.currentLitres > 25), 'no tank above capacity: ' + data.tanks.map(t => t.currentLitres));
  });

  await step(p, 'PLC: manager sets Microwax starting counters in Setup', async () => {
    await p.goto(BASE + '/#/setup');
    await p.getByRole('button', { name: 'PLC Counters', exact: true }).click();
    await p.getByText('Not set').first().waitFor(T);
    for (const [prog, v] of [['Fresh', 10000], ['Shiny', 5000], ['Nano', 2000]]) await p.getByLabel('Microwax ' + prog).fill(String(v));
    await p.getByLabel('Microwax Nano').locator('xpath=ancestor::form').getByRole('button', { name: 'Save' }).click();
    await p.waitForTimeout(1000); await p.reload();
    await p.getByRole('button', { name: 'PLC Counters', exact: true }).click();
    expect(await p.getByLabel('Microwax Shiny').inputValue() === '5000', 'saved after reload');
  });
  await step(p, 'PLC: a lower counter is refused with a clear message', async () => {
    await p.goto(BASE + '/#/refill');
    await p.getByRole('combobox', { name: 'Tank' }).selectOption({ index: 3 }); // Microwax
    expect(!(await p.locator('main input[id^=rf-cars-], main #rf-total').count()), 'no typed-cars fields when counters exist');
    await p.getByRole('spinbutton', { name: 'Litres added (L)' }).fill('10');
    await fillPlc(p, [10600, 4999, 2200]);
    await p.getByRole('button', { name: 'Confirm Refill' }).click();
    await p.getByRole('alert').filter({ hasText: 'Shiny: the PLC counter (4999) is lower than at the last refill (5000)' }).waitFor(T);
  });
  await step(p, 'PLC: refill uses the counter difference for programs that use the chemical', async () => {
    await fillPlc(p, [10600, 5400, 2200]);
    await p.getByText('Cars for this chemical (PLC): 600').waitFor(T); // Microwax is not used by Fresh: 400 + 200
    await p.getByText('Not used by this chemical').waitFor(T);
    await p.getByRole('button', { name: 'Confirm Refill' }).click();
    await p.waitForTimeout(1000);
    const d = JSON.parse((await api('/api/data')).body); const data = d.data ?? d;
    const t = data.tanks.find(x => data.chemicals.find(c => c.id === x.chemId).nameEn === 'Microwax');
    const closed = data.cycles.find(c => c.tankId === t.id && c.end && c.counterEnd);
    const open = data.cycles.find(c => c.tankId === t.id && !c.end);
    console.log('   closed cycle cars', JSON.stringify(closed.cars), 'next start', JSON.stringify(open.counterStart));
    expect(JSON.stringify(closed.cars) === JSON.stringify({ p1: 0, p2: 400, p3: 200 }), 'cars from PLC difference');
    expect(JSON.stringify(open.counterStart) === JSON.stringify({ p1: 10600, p2: 5400, p3: 2200 }), 'next cycle starts from new counters');
    await p.getByText(/Refill logged|Cycle closed|Usage score/i).first().waitFor(T);
  });

  // ---------- Chem: detail ----------
  await step(p, 'Tank detail opens from Tanks and shows chart + cycle history', async () => {
    await p.goto(BASE + '/#/tanks');
    await p.getByRole('button', { name: /^Microwax/ }).click();
    await p.getByRole('heading', { name: 'Microwax', level: 1 }).waitFor(T);
    await p.getByRole('img', { name: /Level since last refill/ }).waitFor(T);
    expect(await p.getByRole('table').locator('tbody tr').count() > 0, 'cycle rows');
  });

  // ---------- Chem: alerts ----------
  await step(p, 'Alerts: acknowledge one and resolve one with a note', async () => {
    await p.goto(BASE + '/#/alerts');
    await p.getByRole('button', { name: 'Open', exact: true }).click();
    const before = await p.getByRole('button', { name: 'Acknowledge', exact: true }).count();
    await p.getByRole('button', { name: 'Acknowledge', exact: true }).first().click();
    await p.waitForTimeout(500);
    expect(await p.getByRole('button', { name: 'Acknowledge', exact: true }).count() === before - 1, 'one fewer acknowledge');
    await p.getByRole('button', { name: 'Resolve', exact: true }).first().click();
    await p.locator('main form input').fill('E2E resolved');
    await p.locator('main form button[type=submit]').click();
    await p.waitForTimeout(600);
    await p.getByRole('button', { name: 'Resolved', exact: true }).click();
    await p.getByText('E2E resolved').waitFor(T);
  });

  await step(p, 'Alerts: page title comes before the Team operations card', async () => {
    // The card only shows when something needs attention: report a serious issue first.
    const made = await api('/api/ops/issues', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'E2E attention ' + stamp, severity: 'high', area: 'other' }) });
    expect(made.status < 300, 'issue created, got ' + made.status + ' ' + made.body.slice(0, 80));
    await p.goto(BASE + '/#/alerts'); await p.reload();
    await p.getByRole('heading', { name: 'Operational Alerts' }).waitFor(T);
    await p.getByText('Team operations', { exact: false }).first().waitFor(T);
    const order = await p.evaluate(() => {
      const h = [...document.querySelectorAll('main h1')].find(e => /Operational Alerts/.test(e.textContent));
      const card = [...document.querySelectorAll('main h2')].find(e => /Team operations/i.test(e.textContent));
      return h.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING ? 'title-first' : 'card-first';
    });
    expect(order === 'title-first', 'title before card, got ' + order);
  });

  // ---------- Setup ----------
  await step(p, 'Setup: change target dose persists to server', async () => {
    await p.goto(BASE + '/#/setup');
    const f = p.getByRole('spinbutton', { name: 'Drywax Target dose (mL/car)' });
    await f.fill('11'); await f.blur(); await p.waitForTimeout(1200);
    await p.reload();
    expect(await p.getByRole('spinbutton', { name: 'Drywax Target dose (mL/car)' }).inputValue() === '11', 'dose 11 after reload');
  });
  await step(p, 'Dashboard: a tank past its reorder date is never shown as OK', async () => {
    await p.goto(BASE + '/#/home'); await p.reload();
    await p.getByRole('heading', { name: 'Tanks sorted by urgency' }).waitFor(T);
    const bad = await p.evaluate(() => [...document.querySelectorAll('main table tbody tr')]
      .filter(tr => tr.querySelector('td.text-crit') && /\bOK\b/.test(tr.lastElementChild.textContent))
      .map(tr => tr.textContent));
    expect(bad.length === 0, 'rows past reorder date marked OK: ' + bad.join(' | '));
  });
  await step(p, 'Setup: toggle program assignment persists', async () => {
    await p.goto(BASE + '/#/setup');
    await p.getByRole('button', { name: 'Programs', exact: true }).click();
    const row = p.locator('main').getByText('Drywax').locator('..').locator('..');
    const shiny = p.getByRole('button', { name: 'Shiny' }).nth(4);
    const was = await shiny.getAttribute('aria-pressed');
    await shiny.click(); await p.waitForTimeout(1000); await p.reload();
    await p.getByRole('button', { name: 'Programs', exact: true }).click();
    expect(await p.getByRole('button', { name: 'Shiny' }).nth(4).getAttribute('aria-pressed') !== was, 'toggled after reload');
  });

  // ---------- Users ----------
  const crewUser = 'crew' + stamp, leadUser = 'lead' + stamp;
  await step(p, 'Users: create a Team Leader and a Crew member', async () => {
    await p.goto(BASE + '/#/setup');
    await p.getByRole('button', { name: 'Users', exact: true }).click();
    for (const [name, user, role] of [['Lead Tester', leadUser, 'Team Leader'], ['Crew Tester', crewUser, 'Crew']]) {
      await p.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
      await p.getByRole('textbox', { name: 'Username' }).fill(user);
      await p.getByRole('combobox', { name: 'Role' }).selectOption({ label: role });
      await p.getByRole('textbox', { name: 'Password' }).fill('Password123');
      await p.getByRole('button', { name: 'Add Person' }).click();
      await p.getByRole('cell', { name: user, exact: true }).waitFor(T);
    }
  });
  await step(p, 'Users: short password (<8) rejected', async () => {
    await p.getByRole('textbox', { name: 'Name', exact: true }).fill('Short');
    await p.getByRole('textbox', { name: 'Username' }).fill('short' + stamp);
    await p.getByRole('textbox', { name: 'Password' }).fill('abc');
    const btn = p.getByRole('button', { name: 'Add Person' });
    if (!(await btn.isDisabled())) { await btn.click(); await p.waitForTimeout(600); }
    expect(!(await p.getByRole('cell', { name: 'short' + stamp }).isVisible()), 'user not created');
  });

  // ---------- Checklist templates ----------
  await step(p, 'Checklist template: create Opening checklist with a photo-required item', async () => {
    await p.goto(BASE + '/#/setup');
    await p.getByRole('button', { name: 'Checklists', exact: true }).click();
    await p.getByRole('button', { name: 'New checklist' }).click();
    await p.waitForTimeout(300);
    console.log(await p.locator('main').ariaSnapshot());
    await p.getByRole('textbox', { name: 'Name', exact: true }).fill('Opening E2E');
    const items = p.getByRole('textbox', { name: 'What to check' });
    await items.first().fill('Check foam nozzles');
    await p.getByRole('button', { name: 'Add item' }).click();
    await items.nth(1).fill('Photo of tunnel entrance');
    const photoReq = p.getByRole('checkbox', { name: /photo/i }).nth(1);
    if (await photoReq.count()) await photoReq.check();
    await p.getByRole('button', { name: 'Save' }).click();
    await p.getByText('Opening E2E').waitFor(T);
  });
  await step(p, 'Checklists: tick items; photo-required item needs a photo first', async () => {
    await p.goto(BASE + '/#/checklists'); await p.reload();
    await p.getByText('Opening E2E').first().waitFor(T);
    console.log(await p.locator('main').ariaSnapshot());
    const boxes = p.locator('main').getByRole('checkbox');
    await boxes.first().click();
    await p.waitForTimeout(600);
    await p.getByText(/1 of 2 done/).waitFor(T);
    const photoItem = p.getByRole('checkbox', { name: 'Photo of tunnel entrance' });
    await photoItem.click(); await p.waitForTimeout(800);
    const blocked = (await photoItem.getAttribute('aria-checked')) === 'false';
    console.log('   photo-required item blocked without photo:', blocked);
    expect(blocked, 'photo-required item not tickable without photo');
    await p.locator('main li').nth(1).locator('input[type=file]').setInputFiles(PHOTO);
    await p.locator('main li').nth(1).getByRole('button', { name: 'Open photo' }).first().waitFor({ timeout: 15000 });
    await photoItem.click();
    await p.getByText(/2 of 2 done|Completed by/).first().waitFor(T);
  });

  // ---------- Tasks ----------
  await step(p, 'Tasks: create task assigned to me, overdue due date', async () => {
    await p.goto(BASE + '/#/tasks');
    await p.getByRole('button', { name: 'New task' }).click();
    await p.getByRole('textbox', { name: 'What needs doing?' }).fill('E2E clean brushes ' + stamp);
    await p.getByRole('textbox', { name: 'Details (optional)' }).fill('Both side brushes');
    await p.getByRole('combobox', { name: 'Priority' }).selectOption({ label: 'High' });
    await p.getByRole('textbox', { name: 'Due date' }).fill('2026-12-01');
    await p.getByRole('combobox', { name: 'Assigned to' }).selectOption({ label: 'Admin (Me)' });
    await p.getByRole('button', { name: 'Add Task' }).click();
    await p.getByText('E2E clean brushes ' + stamp).waitFor(T);
    await p.getByRole('button', { name: 'Overdue', exact: true }).click();
    await p.getByText('E2E clean brushes ' + stamp).waitFor(T);
  });
  await step(p, 'Tasks: open task, add a comment and a photo', async () => {
    await p.getByText('E2E clean brushes ' + stamp).click();
    await p.waitForTimeout(400);
    console.log(await p.locator('main').ariaSnapshot());
    await p.getByPlaceholder('Write a comment…').fill('Started on it');
    await p.getByRole('button', { name: 'Send' }).click();
    await p.getByText('Started on it').waitFor(T);
    const input = p.locator('input[type=file]').first();
    await input.setInputFiles(PHOTO);
    await p.getByRole('button', { name: 'Open photo' }).first().waitFor({ timeout: 15000 });
  });
  await step(p, 'Tasks: mark done → appears under Done', async () => {
    await p.getByRole('button', { name: 'Mark done' }).first().click();
    await p.waitForTimeout(600);
    await p.getByRole('button', { name: 'Done', exact: true }).click();
    await p.getByText('E2E clean brushes ' + stamp).waitFor(T);
  });

  // ---------- Issues ----------
  await step(p, 'Issues: report, take on, create task, resolve', async () => {
    await p.goto(BASE + '/#/issues');
    await p.getByRole('button', { name: 'Report issue' }).click();
    await p.getByRole('textbox', { name: 'What is wrong?' }).fill('E2E dryer noise ' + stamp);
    await p.getByRole('combobox', { name: 'Where' }).selectOption({ label: 'Dryers' });
    await p.getByRole('combobox', { name: 'How serious' }).selectOption({ label: 'High' });
    await p.getByRole('button', { name: 'Send Report' }).click();
    await p.getByText('E2E dryer noise ' + stamp).waitFor(T);
    const card = p.getByRole('button', { name: new RegExp('E2E dryer noise ' + stamp) });
    if ((await card.getAttribute('aria-expanded')) !== 'true') await card.click();
    await p.waitForTimeout(400);
    console.log(await p.locator('main').ariaSnapshot());
    await p.getByRole('button', { name: "I'll take it" }).click();
    await p.waitForTimeout(500);
    await p.getByRole('button', { name: 'Create task' }).click();
    await p.waitForURL(/#\/tasks/, T);
    await p.goto(BASE + '/#/issues');
    const card2 = p.getByRole('button', { name: new RegExp('E2E dryer noise ' + stamp) });
    await card2.waitFor(T);
    if ((await card2.getAttribute('aria-expanded')) !== 'true') await card2.click();
    await p.getByRole('textbox', { name: 'What was done?' }).fill('Replaced bearing');
    await p.getByRole('button', { name: 'Resolve', exact: true }).click();
    await p.waitForTimeout(600);
    await p.getByRole('button', { name: 'Resolved', exact: true }).click();
    await p.getByText('E2E dryer noise ' + stamp).waitFor(T);
  });
  await step(p, 'Issues: task created from an issue I took on shows in my "Mine" list', async () => {
    await p.goto(BASE + '/#/tasks'); await p.reload();
    await p.getByRole('heading', { name: 'To-Do', level: 1 }).waitFor(T); await p.waitForTimeout(1000);
    await p.getByRole('button', { name: new RegExp('Fix: E2E dryer noise ' + stamp) }).waitFor({ timeout: 3000 });
  });
  await step(p, 'Issues: spawned task exists in To-Do', async () => {
    await p.goto(BASE + '/#/tasks');
    await p.getByRole('button', { name: 'All', exact: true }).click();
    await p.getByText(new RegExp('E2E dryer noise ' + stamp)).first().waitFor(T);
  });

  // ---------- Supplies ----------
  await step(p, 'Supplies: add item, use stock → low, request → ordered → received', async () => {
    await p.goto(BASE + '/#/supplies');
    await p.getByRole('button', { name: 'New item' }).click();
    await p.getByRole('textbox', { name: 'Name', exact: true }).fill('Microfiber towels ' + stamp);
    await p.getByRole('spinbutton', { name: 'Starting stock' }).first().fill('10');
    await p.locator('#si-m').fill('5');
    await p.getByRole('button', { name: 'Add Item' }).click();
    await p.getByText('Microfiber towels ' + stamp).first().waitFor(T);
    await p.getByRole('button', { name: new RegExp('Microfiber towels ' + stamp) }).first().click().catch(() => {});
    await p.waitForTimeout(400);
    console.log(await p.locator('main').ariaSnapshot());
    await p.getByRole('spinbutton', { name: 'Amount' }).fill('7');
    await p.getByRole('button', { name: 'Use', exact: true }).click();
    await p.getByText('Low', { exact: true }).first().waitFor(T);
    await p.getByRole('button', { name: 'Request more' }).click();
    await p.getByRole('spinbutton', { name: 'Quantity to order' }).fill('20');
    await p.getByRole('button', { name: /Request more|Save|Send/ }).last().click();
    await p.waitForTimeout(600);
    await p.getByRole('button', { name: 'Mark ordered' }).click(); await p.waitForTimeout(600);
    await p.getByRole('button', { name: 'Mark received' }).click(); await p.waitForTimeout(800);
    await p.reload();
    await p.getByText(/23/).first().waitFor(T);
  });

  // ---------- Language / theme ----------
  await step(p, 'Arabic switches to RTL, dark mode toggles', async () => {
    await p.goto(BASE + '/#/home');
    await p.getByRole('button', { name: 'Account' }).click();
    await p.getByRole('button', { name: 'العربية' }).click();
    await p.waitForTimeout(300);
    expect(await p.evaluate(() => document.documentElement.dir) === 'rtl', 'dir=rtl');
    await p.screenshot({ path: 'shots/arabic-home.png', fullPage: true });
    // menu stays open after switching language
    await p.getByRole('button', { name: 'English', exact: true }).click();
    await p.waitForTimeout(300);
    expect(await p.evaluate(() => document.documentElement.dir) !== 'rtl', 'back to ltr');
    await p.getByRole('button', { name: /theme|Dark|Light/i }).click();
    await p.waitForTimeout(300);
    expect(await p.evaluate(() => document.documentElement.classList.contains('dark')), 'dark class');
    await p.keyboard.press('Escape');
    await p.screenshot({ path: 'shots/dark-home.png', fullPage: true });
    await p.getByRole('button', { name: 'Account' }).click();
    await p.getByRole('button', { name: /theme|Dark|Light/i }).click();
    await p.keyboard.press('Escape');
  });

  console.log('ADMIN CONSOLE ERRORS', JSON.stringify(p.errs.filter(e => !/401/.test(e))));

  // ---------- Role-based access ----------
  await step(p, 'Logout returns to Sign in', async () => {
    await p.getByRole('button', { name: 'Account' }).click();
    await p.getByRole('button', { name: 'Sign Out' }).click();
    await p.getByRole('heading', { name: 'Sign in' }).waitFor(T);
    const r = await ctx.request.get(BASE + '/api/data');
    expect(r.status() === 401, 'API locked after logout, got ' + r.status());
  });
  await step(p, 'Crew: no Refill/Setup, cannot reach #/setup, server refuses setup action', async () => {
    await login(p, crewUser, 'Password123');
    await p.getByRole('heading', { name: /Crew/, level: 1 }).waitFor(T);
    await p.goto(BASE + '/#/tanks');
    expect(!(await p.getByRole('button', { name: 'Setup', exact: true }).isVisible()), 'no setup tab');
    expect(!(await p.getByRole('button', { name: 'Refill Entry', exact: true }).isVisible()), 'no refill tab');
    await p.goto(BASE + '/#/setup'); await p.waitForTimeout(500);
    expect(!(await p.getByRole('heading', { name: 'Manager Setup' }).isVisible()), 'setup not rendered');
    const d = JSON.parse((await api('/api/data')).body); const data = d.data ?? d;
    const post = (a) => api('/api/action', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(a) });
    const probes = {
      updateChemical: { type: 'updateChemical', id: data.chemicals[0].id, patch: { dose: 999 } },
      refill: { type: 'refill', tankId: data.tanks[1].id, litres: 1, cars: 1, by: 'x' },
      ackAlert: { type: 'ackAlert', id: data.alerts.find(a => a.status === 'open').id },
      setCounterStart: { type: 'setCounterStart', tankId: data.tanks[0].id, counter: { p1: 1, p2: 1, p3: 1 } },
      resolveAlert: { type: 'resolveAlert', id: data.alerts.find(a => a.status === 'open').id, note: 'x' },
    };
    for (const [k, a] of Object.entries(probes)) {
      const r = await post(a); console.log('   crew', k, '->', r.status, r.body.slice(0, 60));
      expect(r.status === 403, k + ' refused with 403, got ' + r.status);
    }
    const ok = await post({ type: 'saveCarDay', cars: { p1: 1, p2: 1, p3: 1 }, note: 'crew' });
    console.log('   crew saveCarDay ->', ok.status);
    expect(ok.status === 200, 'crew can save car count');
  });
  await step(p, 'Crew: Users API forbidden', async () => {
    const r = await api('/api/users');
    expect(r.status === 403, 'users list forbidden, got ' + r.status);
  });
  await step(p, 'Crew: cannot see Assign-to-others when creating task', async () => {
    await p.goto(BASE + '/#/tasks');
    await p.getByRole('button', { name: 'New task' }).click();
    const opts = await p.getByRole('combobox', { name: 'Assigned to' }).locator('option').allTextContents().catch(() => []);
    console.log('   crew assignee options', opts);
    expect(!opts.some(o => /Admin|Lead Tester/.test(o)), 'no other people offered');
  });
  await step(p, 'Team Leader: has Refill, no Setup', async () => {
    await p.getByRole('button', { name: 'Account' }).click();
    await p.getByRole('button', { name: 'Sign Out' }).click();
    await login(p, leadUser, 'Password123');
    await p.getByRole('heading', { name: /Lead/, level: 1 }).waitFor(T);
    await p.goto(BASE + '/#/tanks');
    await p.getByRole('button', { name: 'Refill Entry', exact: true }).waitFor(T);
    expect(!(await p.getByRole('button', { name: 'Setup', exact: true }).isVisible()), 'no setup tab');
    const r = await api('/api/users');
    expect(r.status === 403, 'team leader cannot list users, got ' + r.status);
    const res = await api('/api/action', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'toggleProgram', chemId: 'x', programId: 'p1' }) });
    expect(res.status === 403, 'team leader toggleProgram refused, got ' + res.status);
  });
  await step(p, 'Account lockout after 5 wrong passwords', async () => {
    await p.getByRole('button', { name: 'Account' }).click();
    await p.getByRole('button', { name: 'Sign Out' }).click();
    for (let i = 0; i < 5; i++) { await login(p, crewUser, 'nope' + i); await p.waitForTimeout(400); }
    await login(p, crewUser, 'Password123'); await p.waitForTimeout(800);
    expect(await p.getByRole('heading', { name: 'Sign in' }).isVisible(), 'still locked out with correct password');
    console.log('   lockout msg:', (await p.locator('[role=status],[role=alert]').allTextContents()).join(' / '));
  });
  console.log('ROLE CONSOLE ERRORS', JSON.stringify(p.errs.filter(e => !/40[13]/.test(e))));
  await b.close();

  // ---------- Mobile ----------
  const m = await start({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await step(m.p, 'Mobile: login, bottom nav visible, no horizontal overflow on each tab', async () => {
    await login(m.p, 'admin', 'E2eTestPass123');
    await m.p.getByRole('heading', { name: /Admin/, level: 1 }).waitFor(T);
    const over = [];
    for (const s of ['home','tanks','readings','refill','cars','alerts','setup','tasks','checklists','issues','supplies']) {
      await m.p.goto(BASE + '/#/' + s); await m.p.waitForTimeout(500);
      const w = await m.p.evaluate(() => document.documentElement.scrollWidth);
      if (w > 392) over.push(`${s}:${w}`);
      await m.p.screenshot({ path: `shots/mobile-${s}.png`, fullPage: true });
    }
    expect(over.length === 0, 'no overflow; got ' + over.join(', '));
  });
  console.log('MOBILE CONSOLE ERRORS', JSON.stringify(m.p.errs.filter(e => !/401/.test(e))));
  await m.b.close();

  const fails = results.filter(r => !r.ok);
  console.log(`\nSUMMARY: ${results.length - fails.length}/${results.length} passed`);
  require('fs').writeFileSync('results.json', JSON.stringify(results, null, 2));
})();
