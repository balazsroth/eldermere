/* Drives the gallery by keyboard, gamepad and mouse and says what happened. PW=<playwright> node tools/ui/check.cjs */
const { chromium } = require(process.env.PW || 'playwright');
(async () => {
  const base = process.env.BASE || 'http://127.0.0.1:4876/tools/ui/gallery.html', b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 900 } });
  let fails = 0; const log = [], ok = (c, m) => { console.log(c ? '  ok  ' : '  FAIL', m); if (!c) fails++; };
  p.on('console', m => { if (m.text().startsWith('[action]')) log.push(m.text()); }); p.on('pageerror', e => ok(false, 'page error ' + e.message));
  const open = async q => { log.length = 0; await p.goto(`${base}?lang=en&reduced&${q}`); await p.waitForTimeout(500); };
  const foc = () => p.evaluate(() => { const e = document.activeElement; return e && e !== document.body ? (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 40) : null; });
  const ring = () => p.evaluate(() => { const e = document.activeElement, s = getComputedStyle(e); return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2; });
  const key = async (...k) => { for (const x of k) { await p.keyboard.press(x); await p.waitForTimeout(60); } };
  const text = s => p.evaluate(x => document.querySelector(x)?.textContent ?? null, s);

  console.log('title'); await open('view=title');
  await key('ArrowDown'); ok((await foc())?.startsWith('New character'), `down from the first item: ${await foc()}`); ok(await ring(), 'visible focus');
  await key('ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter'); await p.waitForTimeout(300); ok(await p.$('.settings, .set-body') !== null, 'Enter on Settings opens it');
  await key('KeyE'); ok((await text('[role=tab][aria-selected=true]')) === 'Sound', `E moves to the next tab: ${await text('[role=tab][aria-selected=true]')}`);
  await key('Escape'); await p.waitForTimeout(200); ok(await p.$('.title-menu') !== null, 'Escape goes back');

  console.log('settings'); await open('view=settings');
  const order = []; for (let i = 0; i < 14; i++) { await key('Tab'); order.push(await foc()); } console.log('       tab order:', order.join(' > ')); ok(!order.includes(null), 'Tab never leaves the layer');
  const sl = p.locator('[role=slider]').first(); await sl.focus(); const v0 = await sl.getAttribute('aria-valuenow'); await key('ArrowRight'); ok(await sl.getAttribute('aria-valuenow') !== v0, `slider by arrow: ${v0} > ${await sl.getAttribute('aria-valuenow')}`);
  const dd = p.locator('[aria-haspopup=listbox]').first(); await dd.focus(); await key('Enter'); ok(await p.$('[role=listbox]') !== null, 'dropdown opens with Enter'); await key('ArrowDown', 'Enter'); await p.waitForTimeout(150); console.log('       dropdown now:', await dd.textContent());
  const box = await sl.boundingBox(); await p.mouse.click(box.x + box.width * 0.9, box.y + box.height / 2); console.log('       slider by mouse:', await sl.getAttribute('aria-valuenow'));
  const sw = p.locator('[role=switch]').first(); const c0 = await sw.getAttribute('aria-checked'); await sw.click(); ok(await sw.getAttribute('aria-checked') !== c0, 'switch by mouse');
  await open('view=settings&tab=2'); await p.waitForTimeout(300); const kb = p.locator('.key-row button').first(); await kb.click(); await key('KeyT'); await p.waitForTimeout(100); ok((await kb.textContent()).includes('T'), `rebinding: ${await kb.textContent()}`);

  console.log('creator'); await open('view=creator');
  await key('ArrowDown'); console.log('       focus:', await foc()); await key('Enter'); ok((await text('.pick.is-on b')) !== null, `race: ${await text('.pick.is-on b')}`);
  for (let i = 0; i < 3; i++) { await p.locator('.creator-foot .btn').last().click(); await p.waitForTimeout(120); }
  await p.locator('.naming-field').fill('A'); ok(await p.locator('.creator-foot .btn').last().isDisabled(), 'one letter is refused');
  await p.locator('.naming-field').fill('Őzike'); await key('Enter'); ok(log.some(l => l.includes('createCharacter')), log.filter(l => l.includes('create')).pop() ?? 'createCharacter not called');
  await key('Escape'); await p.waitForTimeout(150); await key('Escape', 'Escape', 'Escape', 'Escape'); console.log('       after Escape:', await p.evaluate(() => document.querySelector('.confirm') ? 'asks' : 'left ' + document.querySelector('#ui').dataset.view));

  console.log('panels'); await open('view=inventory'); await key('ArrowRight', 'ArrowDown', 'ArrowLeft'); ok(await ring(), `grid by arrows: ${await foc()}`);
  await p.locator('.item-act .btn').first().click(); ok(log.some(l => /equip|use/.test(l)), log.pop() ?? 'no equip');
  await key('Escape'); await p.waitForTimeout(150); ok(await p.$('.inv') === null, 'Escape closes the bag');
  await open('view=dialogue'); await p.waitForTimeout(400); await key('Digit2'); ok(log.some(l => l.includes('choose 2')), 'number key chooses an answer: ' + log.join('|'));
  await open('view=skills'); await p.locator('.node.can').first().click(); await p.locator('.tal-detail .btn').click(); ok(log.some(l => l.includes('learnTalent')), log.pop() ?? 'no learn');
  await open('view=shop'); await p.locator('.shop-detail .btn').first().click(); ok(log.some(l => l.includes('buy')), log.pop() ?? 'no buy');
  await open('view=map'); await p.locator('.at-mereford').click(); await p.waitForTimeout(150); ok(await p.$('.map-info') !== null, 'place opens'); await p.mouse.move(700, 500); await p.mouse.wheel(0, -400); await p.waitForTimeout(500); console.log('       map width', await p.evaluate(() => document.querySelector('.map-sheet').getBoundingClientRect().width | 0));
  await open('view=pause'); await key('Escape'); await p.waitForTimeout(150); ok(await p.$('.pause') === null, 'Escape resumes');
  await open('view=multiplayer&tab=1'); await p.waitForTimeout(300); await p.locator('.code-in input').fill('483916'); await key('Enter'); ok(log.some(l => l.includes('join')), log.pop() ?? 'no join');
  await open('view=hud'); await p.evaluate(() => document.activeElement?.blur()); await key('Enter'); await p.waitForTimeout(120); ok(await p.$('.chat-in') !== null, 'Enter opens chat'); await p.keyboard.type('szia'); await key('Enter'); ok(log.some(l => l.includes('sendChat')), log.pop() ?? 'no chat'); 
  const pass = await p.evaluate(() => { let got = 0; addEventListener('keydown', () => got++, { once: true }); dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' })); return got; }); ok(pass === 1, 'the game still gets its keys while no panel is open');
  const under = await p.evaluate(() => document.elementFromPoint(800, 450)?.closest('#ui') === null); ok(under, 'the mouse reaches the canvas through the HUD');

  console.log('gamepad'); await p.addInitScript(() => { const g = { index: 0, id: 'x', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), timestamp: 0 }; navigator.getGamepads = () => [g]; window.press = n => { g.buttons[n] = { pressed: true, value: 1 }; let f = 4; const up = () => { if (f--) requestAnimationFrame(up); else { g.buttons[n] = { pressed: false, value: 0 }; window.done = true; } }; window.done = false; up(); }; });
  await open('view=title'); await p.evaluate(() => dispatchEvent(new Event('gamepadconnected'))); const pad = async n => { await p.evaluate(x => press(x), n); await p.waitForFunction(() => window.done); await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); await p.waitForTimeout(120); };
  await pad(13); ok((await foc())?.startsWith('New character') && await ring(), `d-pad down: ${await foc()}`); await pad(13); await pad(13); await pad(0); ok(await p.$('.mp-cols') !== null, 'A opens Play together'); await pad(5); ok((await text('[role=tab][aria-selected=true]')) === 'Join a room', 'RB next tab'); await pad(1); ok(await p.$('.title-menu') !== null, 'B goes back');
  console.log(fails ? `${fails} failed` : 'all passed'); await b.close();
})();
