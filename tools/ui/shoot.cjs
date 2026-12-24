/* Contact sheets of the gallery. node shoot.cjs <out.jpg> <w>x<h> <cols> <cellWidth> <view[:query]>... Playwright comes from PW, or a normal install. */
const { chromium } = require(process.env.PW || 'playwright'), fs = require('fs');
(async () => {
  const [, , out, size, cols, cell, ...views] = process.argv, [w, h] = size.split('x').map(Number), base = process.env.BASE || 'http://127.0.0.1:4876/tools/ui/gallery.html';
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: w, height: h } }), shots = [];
  p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') console.log('  !', m.text().slice(0, 200)); });
  p.on('pageerror', e => console.log('  ! page', e.message.slice(0, 300)));
  p.on('requestfailed', r => console.log('  ! failed', r.url().slice(-80)));
  p.on('response', r => { if (r.status() >= 400) console.log('  !', r.status(), r.url().slice(-80)); });
  for (const v of views) {
    const [name, q = ''] = v.split(':');
    await p.goto(`${base}?view=${name}&${q}`); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(+(process.env.WAIT || 1500));
    const bad = await p.evaluate(() => {
      const r = [], vis = e => { const s = getComputedStyle(e); return s.visibility !== 'hidden' && s.opacity !== '0' && e.getClientRects().length; };
      for (const e of document.querySelectorAll('#ui *')) {
        if (e.closest('svg,.sr,.map-view,.floats') || !vis(e)) continue;
        const own = [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()); if (!own) continue;
        const b = e.getBoundingClientRect(), scroll = e.closest('.scroll-body,.credits,[data-scroll]');
        const say = why => r.push(`${why}: ${e.className || e.tagName} "${e.textContent.trim().slice(0, 50)}"`);
        if (e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).display !== 'inline') say('wide');
        if (!scroll && (b.right > innerWidth + 1 || b.left < -1 || b.bottom > innerHeight + 1 || b.top < -1)) say('off screen');
        if (parseFloat(getComputedStyle(e).fontSize) < 11) say('tiny ' + getComputedStyle(e).fontSize);
      } return [...new Set(r)].slice(0, 12); });
    if (bad.length) console.log(v, '\n   ' + bad.join('\n   '));
    shots.push([v, (await p.screenshot({ type: 'jpeg', quality: 92 })).toString('base64')]);
  }
  if (shots.length === 1) fs.writeFileSync(out, Buffer.from(shots[0][1], 'base64'));
  else {
    const s = await b.newPage({ viewport: { width: cols * cell, height: 100 } });
    await s.setContent(`<body style="margin:0;background:#000;display:grid;grid-template-columns:repeat(${cols},${cell}px)">${shots.map(([n, d]) => `<img style="width:100%;display:block" src="data:image/jpeg;base64,${d}">`).join('')}`);
    await s.waitForTimeout(200); await s.screenshot({ path: out, fullPage: true, type: 'jpeg', quality: 88 });
  }
  await b.close();
})();
