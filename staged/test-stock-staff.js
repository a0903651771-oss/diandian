// End-to-end test of the Firebase platform against local emulators.
const puppeteer = require('puppeteer-core');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = '/tmp/fbrun2/public', PORT = 5066, PROJ = 'demo-project';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const srv = http.createServer((q, r) => { let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(b); }); });
const U = (qs) => `http://127.0.0.1:${PORT}/?${qs}&emu=1`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const FS = `http://127.0.0.1:8180/v1/projects/${PROJ}/databases/(default)/documents`;
const fv = v => v === null ? { nullValue: null } : typeof v === 'boolean' ? { booleanValue: v } : Number.isInteger(v) ? { integerValue: String(v) } : typeof v === 'number' ? { doubleValue: v } : v instanceof Date ? { timestampValue: v.toISOString() } : Array.isArray(v) ? { arrayValue: { values: v.map(fv) } } : typeof v === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fv(x)])) } } : { stringValue: String(v) };
const enc = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, fv(v)]));
const tzDay = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
async function getDoc(p) { const r = await fetch(`${FS}/${p}`, { headers: { Authorization: 'Bearer owner' } }); return r.ok ? r.json() : null; }
async function seed(p, fields) { const r = await fetch(`${FS}/${p}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'content-type': 'application/json' }, body: JSON.stringify({ fields }) }); if (!r.ok) throw new Error(await r.text()); }
async function signIn(page, email) {
  await page.evaluate(async (email) => { const c = firebase.auth.GoogleAuthProvider.credential(JSON.stringify({ sub: email, email, email_verified: true })); await firebase.auth().signInWithCredential(c); }, email);
}
const pickAll = p => p.evaluate(async () => { for (let k = 0; k < 10; k++) { const gp = [...document.querySelectorAll('#opt .grp')].find(g => /必選|請選|選択|選んで|choose one/.test((g.querySelector('h3 small') || {}).textContent || '') && !g.querySelector('.chip[aria-pressed=true]')); if (!gp) break; gp.querySelector('.chip:not([disabled])').click(); await new Promise(r => setTimeout(r, 60)); } });
async function patchDoc(p, obj) { const q = Object.keys(obj).map(k => 'updateMask.fieldPaths=' + k).join('&'); const r = await fetch(`${FS}/${p}?${q}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'content-type': 'application/json' }, body: JSON.stringify({ fields: enc(obj) }) }); if (!r.ok) throw new Error(await r.text()); }
const vis = (page, s) => page.$eval(s, e => !e.hidden && getComputedStyle(e).display !== 'none').catch(() => false);
const txt = (page, s) => page.$eval(s, e => e.innerText).catch(() => '');
/* 送出網頁時把模擬器的埠號換掉，才能跟 plat.js 同時跑 */
srv.removeAllListeners('request'); let SHIFT = 0;
srv.on('request', (q, r) => { let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } if (p.endsWith('app.js')) b = Buffer.from(b.toString().replace("useEmulator('127.0.0.1', 8080)", "useEmulator('127.0.0.1', 8180)").replace('127.0.0.1:9099', '127.0.0.1:9199')); r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', ...(SHIFT && /demo/.test(q.headers.referer || '') ? { date: new Date(Date.now() + SHIFT).toUTCString() } : {}) }); r.end(b); }); });
const tc = (page, q) => page.$eval(q, e => e.textContent).catch(() => '');
const until = async (f, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f().catch(() => false)) return true; await sleep(120); } return false; };
(async () => {
  await new Promise(r => srv.listen(PORT, r));
  await fetch(`http://127.0.0.1:8180/emulator/v1/projects/${PROJ}/databases/(default)/documents`, { method: 'DELETE' });
  const day = tzDay(new Date()), yest = tzDay(new Date(Date.now() - 864e5)), d3 = tzDay(new Date(Date.now() - 3 * 864e5));
  const menu = [{ id: 'egg', c: 'a', n: '滷蛋', d: '', p: 15, gs: [] }, { id: 'rice', c: 'a', n: '滷肉飯', d: '', p: 40, gs: [] }, { id: 'tea', c: 'a', n: '紅茶', d: '', p: 25, gs: [] }];
  const store = { name: '測試店', open: '00:00', close: '23:59', addr: '', tel: '', tables: 5, accepting: true, menu, cats: [{ id: 'a', n: '主餐' }], groups: [], hot: [], hotDay: '', prep: 8 };
  for (const s of ['aa1', 'bb1']) { await seed('stores/' + s, enc(store)); await seed('acl/' + s, enc({ owners: ['owner@example.com'] })); }
  await seed('admins/admin@example.com', { at: { stringValue: 'x' } });
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  const mk = async (w = 390, h = 844, all = true) => { const ctx = await browser.createBrowserContext(); const p = await ctx.newPage(); if (all) await p.evaluateOnNewDocument(() => document.addEventListener('DOMContentLoaded', () => { document.body.dataset.tab = 'all'; })); await p.evaluateOnNewDocument(() => { Object.defineProperty(navigator, 'languages', { get: () => ['zh-TW'] }); Object.defineProperty(navigator, 'language', { get: () => 'zh-TW' }); }); await p.setViewport({ width: w, height: h }); p.on('pageerror', e => errs.push('pageerror ' + e.message)); p.on('console', async m => { if (m.type() === 'error') errs.push('console ' + m.text() + ' ' + (await Promise.all(m.args().map(a => a.evaluate(x => x && (x.code || x.message) || String(x)).catch(() => '')))).join(' ')); }); return p; };
  const login = async (p, who, qs, sel) => { await p.goto(U(qs)); await until(() => vis(p, '#gate')); await signIn(p, who); return until(() => vis(p, sel)); };
  const cust = async (sid, t) => { const p = await mk(); await p.goto(U(`s=${sid}&t=${t}`)); await until(() => vis(p, '#shop')); await until(async () => (await p.$('.item')) !== null); await sleep(300); return p; };
  const add = (p, id, q = 1) => p.evaluate(async (id, q) => { const W = ms => new Promise(r => setTimeout(r, ms)); document.querySelector(`#menu .item[data-id="${id}"]`).click(); await W(80); for (let i = 1; i < q; i++) { document.querySelector('#opt [data-dq="1"]').click(); await W(20); } document.getElementById('add').click(); await W(120); const u = document.getElementById('upGo'); if (u && document.getElementById('up').classList.contains('open')) u.click(); }, id, q);
  const go = p => p.evaluate(() => document.getElementById('send').click());
  const sent = p => until(async () => /^A\d+/.test((await txt(p, '#done .no')).trim()), 12000);
  const card = (p, id) => p.$eval(`#menu .item[data-id="${id}"]:not(.hotc)`, e => e.innerText + (e.disabled ? '[X]' : ''));
  const stk = (p, id) => p.$eval(`[data-stk="${id}"]`, e => e.closest('.stk').querySelector('.stt').textContent);
  const setL = (p, id, v) => p.evaluate((id, v) => { document.getElementById('stockbox').open = true; const i = document.querySelector(`[data-stk="${id}"]`); i.focus(); i.value = v; i.dispatchEvent(new Event('change', { bubbles: true })); }, id, v);
  const cnt = async sid => { const d = await getDoc(`stores/${sid}/counters/${day}`); const f = d?.fields || {}; return { n: +(f.n?.integerValue || 0), s: Object.fromEntries(Object.entries(f.s?.mapValue?.fields || {}).map(([k, v]) => [k, +v.integerValue])) }; };

  const S1 = async () => {
  /* ---- 1. 剩幾份 ---- */
  const O = await mk(1280, 900); ok(await login(O, 'owner@example.com', 's=aa1&v=admin', '#store'), 'owner opens admin'); await sleep(1200);
  ok(await stk(O, 'egg') === '不限', 'no limit by default');
  const C0 = await cust('aa1', 1); await add(C0, 'egg', 2); await go(C0); ok(await sent(C0), 'order before any limit');
  await sleep(600); await setL(O, 'egg', '5');
  ok(await until(async () => (await stk(O, 'egg')) === '剩 5 份'), 'owner sets 5 left: ' + await stk(O, 'egg'));
  ok(await until(async () => (await cnt('aa1')).s.egg === 2), 'counter aligned with 2 already sold ' + JSON.stringify(await cnt('aa1')));
  ok(await until(async () => (await card(C0, 'egg')).includes('剩 5 份')), 'open customer page shows 5 left right away: ' + (await card(C0, 'egg')).replace(/\n/g, ' '));
  ok(!(await card(C0, 'rice')).includes('剩'), 'unlimited dish shows nothing');
  const C1 = await cust('aa1', 2); await add(C1, 'egg', 9);
  ok((await txt(C1, '#toast')).includes('只剩 5 份') || (await C1.$eval('#barbtn .n', e => e.textContent)) === '5', 'cannot pick more than 5: ' + await C1.$eval('#barbtn .n', e => e.textContent));
  await C1.evaluate(() => { document.querySelector('[data-dec]').click(); document.querySelector('[data-dec]').click(); }); await go(C1); ok(await sent(C1), 'buys 3');
  ok(await until(async () => (await stk(O, 'egg')) === '剩 2 份'), 'admin shows 2 left: ' + await stk(O, 'egg'));
  ok((await cnt('aa1')).s.egg === 5, 'counter 5 sold ' + JSON.stringify(await cnt('aa1')));
  /* 舊頁面還以為有 5 份：送出時被擋，單子不會成立 */
  await sleep(200); const C2 = await cust('aa1', 3); await add(C2, 'rice', 1); await C2.evaluate(() => { }); 
  const C3 = await cust('aa1', 4), C4 = await cust('aa1', 5); await add(C3, 'egg', 2); await add(C4, 'egg', 1); await add(C4, 'egg', 1);
  const before = (await cnt('aa1')).n; await Promise.all([go(C3), go(C4)]);
  await until(async () => { const a = [await txt(C3, '#done .no'), await txt(C4, '#done .no')].filter(x => /^A/.test(x)).length, b = [await tc(C3, '#err'), await tc(C4, '#err')].filter(x => /剛賣完了|只剩/.test(x)).length; return a === 1 && b === 1; }, 15000);
  const res = [await txt(C3, '#done .no'), await txt(C4, '#done .no')].filter(x => /^A/.test(x)).length, er = [await tc(C3, '#err'), await tc(C4, '#err')].join('|');
  ok(res === 1, 'two people race for the last 2: exactly one wins (' + res + ')'); ok(/剛賣完了|只剩/.test(er), 'loser is told: ' + er);
  ok((await cnt('aa1')).n === before + 1 && (await cnt('aa1')).s.egg === 7, 'no number burnt, sold = 7 ' + JSON.stringify(await cnt('aa1')));
  ok(await until(async () => (await stk(O, 'egg')) === '賣完了'), 'admin: sold out');
  ok(await until(async () => /egg:0/.test((await getDoc('stores/aa1/hb/live')).fields.lo?.stringValue || ''), 5000), 'sold out published at once');
  const C5 = await cust('aa1', 1); ok(await until(async () => (await card(C5, 'egg')).includes('[X]'), 5000), 'new customer sees sold out: ' + (await card(C5, 'egg')).replace(/\n/g, ' '));
  await add(C5, 'rice', 1); await go(C5); ok(await sent(C5), 'other dishes still sell');
  /* 取消一張 → 份數自動加回來 */
  await sleep(500); await O.evaluate(async () => { const W = ms => new Promise(r => setTimeout(r, ms)); const c = [...document.querySelectorAll('#ocards .oc')].find(e => /滷蛋 ×3/.test(e.textContent)); c.querySelector('[data-cancel]').click(); await W(200); document.querySelector('[data-cancel-ok]').click(); });
  ok(await until(async () => (await stk(O, 'egg')) === '剩 3 份'), 'cancel gives 3 back: ' + await stk(O, 'egg'));
  ok(await until(async () => (await cnt('aa1')).s.egg === 4, 10000), 'counter realigned after cancel ' + JSON.stringify(await cnt('aa1')));
  ok(await until(async () => { const h = await getDoc('stores/aa1/hb/live'); return /egg:3/.test(h.fields.lo?.stringValue || ''); }, 20000), 'remaining number published with the heartbeat');
  /* 有人亂改計數器 → 店家會校正 */
  await seed(`stores/aa1/counters/${day}`, enc({ n: (await cnt('aa1')).n, s: { egg: 99 } })); await O.evaluate(() => { document.dispatchEvent(new Event('x')); });
  await setL(O, 'rice', '20'); ok(await until(async () => (await cnt('aa1')).s.egg === 4, 12000), 'tampered counter repaired ' + JSON.stringify(await cnt('aa1')));
  /* 售完／恢復 */
  await O.evaluate(() => document.querySelector('[data-stkoff="tea"]').click()); await sleep(900);
  ok(await until(async () => (await card(C5, 'tea')).includes('今日售完')), 'staff-side sold-out button reaches customers');
  ok(await O.$eval('[data-mf="out"][data-id="tea"]', e => e.checked), 'menu list checkbox agrees');
  await O.evaluate(() => document.querySelector('[data-stkon="tea"]').click()); ok(await until(async () => !(await card(C5, 'tea')).includes('今日售完')), 'back on sale');
  await O.evaluate(() => { const c = document.querySelector('[data-mf="out"][data-id="tea"]'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); });
  ok(await until(async () => (await stk(O, 'tea')) === '今天售完'), 'menu list sold-out checkbox uses the same switch'); await sleep(700);
  await O.evaluate(() => document.getElementById('undoB').click()); ok(await until(async () => (await stk(O, 'tea')) === '不限'), 'undo works');
  await setL(O, 'egg', ''); ok(await until(async () => (await stk(O, 'egg')) === '不限'), 'blank = unlimited again');
  { const O2 = await mk(1280, 900); await login(O2, 'owner@example.com', 's=aa1&v=admin', '#store'); await until(async () => (await O2.$('[data-stk]')) !== null); await sleep(1500); await setL(O, 'egg', '9'); await sleep(900); await Promise.all([setL(O, 'rice', '7'), setL(O2, 'tea', '8')]);
    ok(await until(async () => { const q = (await getDoc('stores/aa1')).fields.lim.mapValue.fields.l.mapValue.fields; return q.rice?.integerValue === '7' && q.tea?.integerValue === '8' && q.egg?.integerValue === '9'; }), 'two devices set different dishes at once: both kept ' + JSON.stringify((await getDoc('stores/aa1')).fields.lim.mapValue.fields) + await tc(O, '#toast') + '|' + await tc(O2, '#toast')); }
  { const O2 = await mk(1280, 900); await login(O2, 'owner@example.com', 's=aa1&v=admin', '#store'); let good = 0; const N = 4;
    for (let k = 0; k < N; k++) { await patchDoc('stores/aa1', { lim: null }); await until(async () => (await stk(O, 'rice')) === '不限' && (await stk(O2, 'tea')) === '不限'); await sleep(500); await Promise.all([setL(O, 'rice', '7'), setL(O2, 'tea', '8')]); if (await until(async () => { const q = (await getDoc('stores/aa1')).fields.lim.mapValue?.fields.l.mapValue.fields; return q?.rice?.integerValue === '7' && q?.tea?.integerValue === '8'; }, 5000)) good++; await sleep(600); }
    ok(good === N, `first setting of the day from two devices at once: both kept ${good}/${N}`); }
  /* 改單超過份數要提醒 */
  await setL(O, 'egg', '0'); await until(async () => (await stk(O, 'egg')) === '賣完了'); await O.evaluate(async () => { const W = ms => new Promise(r => setTimeout(r, ms)); const c = [...document.querySelectorAll('#ocards .oc:not(.s4)')].find(e => /滷蛋/.test(e.textContent)); c.querySelector('[data-edit-o]').click(); await W(200); document.querySelector('[data-lq$="|1"]').click(); }); ok((await txt(O, '#toast')).includes('份數已經賣完'), 'warns when an edit goes over the limit: ' + await txt(O, '#toast')); await O.evaluate(async () => { const W = ms => new Promise(r => setTimeout(r, ms)); document.querySelector('[data-lq$="|-1"]').click(); await W(150); document.querySelector('[data-edit-done]').click(); }); await sleep(300);
  /* 昨天設定的限量今天不算 */
  await patchDoc('stores/aa1', { lim: { d: yest, c: yest, q: { egg: 0, rice: -1 }, l: { egg: 0 }, t: new Date(Date.now() - 864e5) } }); ok(await until(async () => !(await card(C5, 'egg')).includes('[X]') && !(await card(C5, 'rice')).includes('[X]')), "yesterday's limits expire by themselves");
  /* 店員點餐也會扣 */
  await setL(O, 'egg', '1'); await sleep(900); const P = await mk(1280, 900); ok(await login(P, 'owner@example.com', 's=aa1&v=pos', '#shop'), 'POS opens'); await sleep(1200);
  ok(await until(async () => (await card(P, 'egg')).includes('剩 1 份')), 'POS shows 1 left'); await add(P, 'egg', 1); await go(P); ok(await sent(P), 'POS sells the last one'); ok(await until(async () => (await card(P, 'egg')).includes('[X]')), 'POS: sold out');

  await O.evaluate(() => { document.body.dataset.tab = 'menu'; document.getElementById('stockbox').open = true; }); await setL(O, 'rice', '4'); await sleep(1500); await O.setViewport({ width: 390, height: 844 }); await O.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]); await O.screenshot({ path: '/tmp/t/stock_owner.png' }); await C1.evaluate(() => { document.querySelectorAll('[data-close]').forEach(b => b.click()); scrollTo(0, 420); }); await sleep(500); await C1.screenshot({ path: '/tmp/t/stock_cust.png' });
  };
  /* ---- 1b. 跨夜營業：過午夜份數要帶過去 ---- */
  const S2 = async () => { await seed('stores/demo', enc({ ...store, open: '18:00', close: '02:00' })); await seed('acl/demo', enc({ owners: ['owner@example.com'] }));
    const mid = new Date(day + 'T00:00:00+08:00').getTime() + 864e5, shift = mid - 25000 - Date.now(), tmr = tzDay(new Date(mid + 36e5)); SHIFT = shift;
    const night = p => p.evaluateOnNewDocument(sh => { const D = Date, n = D.now.bind(D); class X extends D { constructor(...a) { if (a.length) super(...a); else super(n() + sh); } } X.now = () => n() + sh; window.Date = X; }, shift);
    const N = await mk(1280, 900); await night(N); ok(await login(N, 'owner@example.com', 's=demo&v=admin', '#store'), 'night shop opens at 23:59'); await sleep(1000);
    await setL(N, 'egg', '3'); await sleep(400); await N.evaluate(() => document.querySelector('[data-stkoff="tea"]').click()); await sleep(800);
    const n1 = await mk(); await night(n1); await n1.goto(U('s=demo&t=1')); await until(async () => (await n1.$('.item')) !== null); await sleep(400); await add(n1, 'egg', 1); await go(n1); ok(await sent(n1), 'one sold before midnight: ' + await tc(n1, '#err')); ok(await until(async () => (await stk(N, 'egg')) === '剩 2 份'), '2 left before midnight');
    const c0 = await getDoc(`stores/demo/counters/${day}`); ok(!!c0, 'order numbered on the old day');
    await sleep(Math.max(0, mid - (shift + Date.now())) + 6000); ok((await card(n1, 'tea')).includes('今日售完'), 'sold-out stays sold out after midnight while still open');
    ok(await until(async () => (await getDoc('stores/demo')).fields.lim.mapValue.fields.c.stringValue === tmr, 25000), 'limit rolled to the new number day'); const f = (await getDoc('stores/demo')).fields.lim.mapValue.fields; ok(f.q.mapValue.fields.egg.integerValue === '2' && f.q.mapValue.fields.tea.integerValue === '-1' && f.d.stringValue === day, '2 left carried over, sold out kept ' + JSON.stringify(f.q.mapValue.fields));
    const n2 = await mk(); await night(n2); await n2.goto(U('s=demo&t=2')); await until(async () => (await n2.$('.item')) !== null); await sleep(500); await add(n2, 'egg', 2); await go(n2); ok(await sent(n2), 'buys 2 after midnight: ' + await tc(n2, '#err')); const cd = await getDoc(`stores/demo/counters/${tmr}`); ok(cd?.fields.s?.mapValue.fields.egg.integerValue === '2', 'counted on the new day'); };

  const S3 = async () => {
  /* ---- 2. 店員帳號 ---- */
  const D = await mk(1280, 900, false); await D.goto(U('s=bb1&v=admin')); await until(() => vis(D, '#gate')); await signIn(D, 'staff@example.com');
  ok(await until(async () => (await txt(D, '#gateT')).includes('沒有權限')), 'unknown account blocked'); ok((await txt(D, '#gateP')).includes('店員帳號'), 'blocked page explains how to be added');
  const OB = await mk(1280, 900); await login(OB, 'owner@example.com', 's=bb1&v=admin', '#store'); await sleep(1000);
  const addS = v => OB.evaluate(v => { const i = document.getElementById('staffin'); i.value = v; document.getElementById('staffadd').click(); }, v);
  await addS('not-an-email'); ok((await txt(OB, '#toast')).includes('Gmail'), 'bad email refused'); await addS('Staff@Example.com '); ok(await until(async () => (await txt(OB, '#stafflist')).includes('staff@example.com')), 'owner adds staff (lowercased)');
  await D.reload(); ok(await until(() => vis(D, '#store')), 'staff gets in'); await sleep(1500);
  ok(await vis(D, '.views a[href="#sec-report"]') === false && await vis(D, '.views a[href="#sec-set"]') === false && await vis(D, '.views a[href="#sec-qr"]') === false, 'staff: no report, settings, QR tabs');
  ok(!(await txt(D, '#stats')).includes('營業額') && (await txt(D, '#stats')).includes('待處理'), 'staff: no revenue number');
  await D.click('#tabMenu'); await sleep(300); ok(await vis(D, '#sec-stock') && !(await vis(D, '#sec-menu')), 'staff: "today" tab shows stock only'); ok((await txt(D, '#tabMenu')) === '今天供應', 'tab renamed');
  await D.click('.views a[href="#sec-pay"]'); await sleep(300); ok(!(await vis(D, '#closebox')), 'staff: no close-of-day');
  await D.goto(U('s=bb1&v=admin') + '#sec-report'); await D.reload(); await until(() => vis(D, '#store')); await sleep(1200); ok(!(await vis(D, '#sec-report')) && await vis(D, '#sec-orders'), 'typing the report address goes back to orders');
  await seed(`stores/bb1/orders/old1`, enc({ no: 'A001', day: d3, t: new Date(Date.now() - 3 * 864e5), st: 3, mode: 'dine', table: '1', pickL: '', name: '', phone: '', note: '', lines: [{ i: 'egg', c: {}, n: '滷蛋', o: '', q: 1, s: 15, up: 0 }], total: 15 }));
  await seed(`stores/bb1/days/${d3}`, enc({ total: 15, n: 1, final: 1 }));
  const c1 = await cust('bb1', 2); await add(c1, 'rice', 2); await go(c1); ok(await sent(c1), 'customer order for staff to handle');
  ok(await until(async () => (await txt(D, '#ocards')).includes('滷肉飯 ×2')), 'staff sees the order live');
  await D.evaluate(() => document.querySelector('#ocards [data-adv]').click()); ok(await until(async () => (await D.$('#ocards [data-back]')) !== null && !(await txt(D, '#ocards')).includes('沒有')), 'staff accepts'); await sleep(900);
  await D.evaluate(() => document.querySelector('#ocards [data-paid]').click()); await sleep(1200);
  const oid = await c1.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => /bb1/.test(k) && /mine/.test(localStorage[k])))).mine[0].id);
  let od = (await getDoc(`stores/bb1/orders/${oid}`)).fields; ok(od.paid?.booleanValue === true && od.pa?.integerValue === '80' && od.st.integerValue === '1', 'staff takes the money');
  await D.evaluate(async () => { const W = ms => new Promise(r => setTimeout(r, ms)); document.querySelector('#ocards [data-cancel]').click(); await W(200); document.querySelector('[data-cancel-ok]').click(); }); await sleep(1300);
  od = (await getDoc(`stores/bb1/orders/${oid}`)).fields; ok(od.st.integerValue === '4' && od.cby?.stringValue === 'staff@example.com', 'cancel records the staff account');
  await setL(D, 'egg', '3'); ok(await until(async () => (await getDoc('stores/bb1')).fields.lim?.mapValue.fields.q.mapValue.fields.egg?.integerValue === '3'), 'staff sets 3 left');
  await D.evaluate(() => document.getElementById('acc').click()); await sleep(200); await D.evaluate(() => document.querySelector('[data-pause="30"]').click()); ok(await until(async () => (await getDoc('stores/bb1')).fields.accepting.booleanValue === false), 'staff can pause'); await D.evaluate(() => document.getElementById('acc').click()); ok(await until(async () => (await getDoc('stores/bb1')).fields.accepting.booleanValue === true), 'staff can resume');
  const sn = await D.evaluate(async (d3, today, yest, oid) => {
    const db = firebase.firestore(), out = {}; const t = async (k, f) => { try { await f(); out[k] = 'ok'; } catch (e) { out[k] = e.code; } }; const S = 'stores/bb1';
    await t('menu', async () => { const m = (await db.doc(S).get()).data().menu; m[0].p = 1; await db.doc(S).update({ menu: m }); });
    await t('name', () => db.doc(S).update({ name: 'x' })); await t('flow', () => db.doc(S).update({ flow: 'pay' }));
    await t('days', () => db.collection(S + '/days').get()); await t('dayw', () => db.doc(`${S}/days/${today}`).set({ x: 1 }));
    await t('allOrders', () => db.collection(S + '/orders').get()); await t('old', () => db.collection(S + '/orders').where('day', '==', d3).get()); await t('from', () => db.collection(S + '/orders').where('day', '>=', d3).get());
    await t('recent', () => db.collection(S + '/orders').where('day', '>=', yest).get({ source: 'server' }));
    await t('oldEdit', () => db.doc(`${S}/orders/old1`).update({ st: 4 })); await t('addSelf', () => db.doc('acl/bb1').update({ owners: ['owner@example.com', 'staff@example.com'] })); await t('addStaff', () => db.doc('acl/bb1').update({ staff: ['staff@example.com', 'pal@example.com'] }));
    await t('pic', () => db.doc(S + '/pics/p0').set({ a: 'x' })); await t('ptsList', () => db.collection(S + '/pts').get()); await t('ptsDel', () => db.doc(S + '/pts/' + 'a'.repeat(40)).delete()); await t('ptsAdd', () => db.doc(S + '/pts/' + 'a'.repeat(40)).set({ p: 1, t: 1 }));
    await t('other', () => db.collection('stores/aa1/orders').where('day', '>=', yest).get({ source: 'server' })); await t('cntJump', () => db.doc(`${S}/counters/${today}`).update({ n: 500 })); await t('cntS', () => db.doc(`${S}/counters/${today}`).update({ s: { egg: 0 } })); return out;
  }, d3, day, yest, oid);
  for (const k of ['menu', 'name', 'flow', 'days', 'dayw', 'allOrders', 'old', 'from', 'oldEdit', 'addSelf', 'addStaff', 'pic', 'ptsList', 'ptsDel', 'other', 'cntJump']) ok(sn[k] === 'permission-denied', `staff denied: ${k} (${sn[k]})`);
  for (const k of ['recent', 'ptsAdd', 'cntS']) ok(sn[k] === 'ok', `staff allowed: ${k} (${sn[k]})`);
  const on = await OB.evaluate(async () => { const db = firebase.firestore(), out = {}; const t = async (k, f) => { try { await f(); out[k] = 'ok'; } catch (e) { out[k] = e.code; } }; await t('owners', () => db.doc('acl/bb1').update({ owners: ['owner@example.com', 'x@example.com'] })); await t('many', () => db.doc('acl/bb1').update({ staff: Array.from({ length: 21 }, (_, i) => i + '@x.co') })); return out; });
  ok(on.owners === 'permission-denied' && on.many === 'permission-denied', 'owner cannot change owners or add >20 staff');
  const anon = await c1.evaluate(async (today) => { const db = firebase.firestore(), out = {}; const t = async (k, f) => { try { await f(); out[k] = 'ok'; } catch (e) { out[k] = e.code; } }; await t('lim', () => db.doc('stores/bb1').update({ lim: firebase.firestore.FieldValue.delete() })); await t('s', () => db.doc(`stores/bb1/counters/${today}`).update({ s: { egg: 0 } })); await t('hb', () => db.doc('stores/bb1/hb/live').update({ lo: 'egg:0' })); await t('acl', () => db.doc('acl/bb1').get()); return out; }, day);
  ok(Object.values(anon).every(v => v === 'permission-denied'), 'customers cannot touch limits, sold count, heartbeat, staff list ' + JSON.stringify(anon));
  const DK = await mk(1280, 900); ok(await login(DK, 'staff@example.com', 's=bb1&v=kitchen', '#kds'), 'staff opens kitchen'); const DP = await mk(1280, 900); ok(await login(DP, 'staff@example.com', 's=bb1&v=pos', '#shop'), 'staff opens POS'); await sleep(1000);
  await DP.evaluate(() => { }); await add(DP, 'rice', 1); await DP.evaluate(() => { const c = document.getElementById('posPaid'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); }); await go(DP); ok(await sent(DP), 'staff POS order, already paid');
  /* 平台改店主名單不會把店員洗掉 */
  const A = await mk(1280, 900); await login(A, 'admin@example.com', 'v=platform', '#plat'); await until(async () => (await A.$('[data-owners="bb1"]')) !== null); await A.evaluate(() => { document.querySelector('[data-owners="bb1"]').value = 'owner@example.com, boss2@example.com'; document.querySelector('[data-own="bb1"]').click(); }); await sleep(900);
  const ac = (await getDoc('acl/bb1')).fields; ok(ac.owners.arrayValue.values.length === 2 && ac.staff?.arrayValue.values.length === 1, 'platform owner update keeps staff');
  /* 移除店員：馬上不能動 */
  await OB.evaluate(async () => { const b = () => document.querySelector('[data-staffdel]'); b().click(); await new Promise(r => setTimeout(r, 200)); b().click(); }); ok(await until(async () => (await txt(OB, '#stafflist')).includes('還沒有店員')), 'owner removes staff');
  const rm = await D.evaluate(async () => { try { await firebase.firestore().doc('stores/bb1').update({ accepting: false }); return 'ok'; } catch (e) { return e.code; } }); ok(rm === 'permission-denied', 'removed staff cannot write any more');
  await D.evaluate(() => document.querySelector('#ocards [data-adv]').click()); ok(await until(async () => (await tc(D, '#toast')).includes('沒有權限')), 'removed staff is told it is a permission problem: ' + await tc(D, '#toast'));
  await D.screenshot({ path: '/tmp/t/staff.png' });
  };
  const R = await Promise.allSettled([S1(), S2(), S3()]); R.forEach((r, i) => { if (r.status === 'rejected') { console.error(r.reason); ok(false, 'section ' + (i + 1) + ' crashed'); } });
  console.log('ERRORS', errs.filter(e => !/permission|PERMISSION|Missing or insufficient/.test(e)).slice(0, 10));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); await browser.close(); srv.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
