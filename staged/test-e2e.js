// End-to-end test of the Firebase platform against local emulators.
const puppeteer = require('puppeteer-core');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = '/tmp/fbrun/public', PORT = 5055, PROJ = 'demo-project';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const srv = http.createServer((q, r) => { let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(b); }); });
const U = (qs) => `http://127.0.0.1:${PORT}/?${qs}&emu=1`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const FS = `http://127.0.0.1:8080/v1/projects/${PROJ}/databases/(default)/documents`;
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

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  await fetch(`${FS}`.replace('/documents', '/documents'), { method: 'DELETE' }).catch(() => { });
  await fetch(`http://127.0.0.1:8080/emulator/v1/projects/${PROJ}/databases/(default)/documents`, { method: 'DELETE' });
  await seed('admins/admin@example.com', { at: { stringValue: 'x' } });
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  const mk = async (w = 390, h = 844, langs = ['zh-TW', 'zh'], tabs = false) => { const ctx = await browser.createBrowserContext(); const p = await ctx.newPage(); if (!tabs) await p.evaluateOnNewDocument(() => document.addEventListener('DOMContentLoaded', () => { document.body.dataset.tab = 'all'; })); await p.evaluateOnNewDocument(l => { Object.defineProperty(navigator, 'languages', { get: () => l }); Object.defineProperty(navigator, 'language', { get: () => l[0] }); }, langs); await p.setViewport({ width: w, height: h }); p.on('pageerror', e => errs.push('pageerror ' + e.message)); p.on('response', r => { if (r.status() >= 400 && r.status() < 500) errs.push('HTTP ' + r.status() + ' ' + r.url().slice(0, 160)); }); p.on('console', async m => { if (m.type() === 'error') errs.push('console ' + m.text() + ' ' + (await Promise.all(m.args().map(a => a.evaluate(x => x && (x.code || x.message) || String(x)).catch(() => '')))).join(' ')); }); return p; };

  // 1. landing
  const L = await mk(); await L.goto(U('x=1')); await sleep(500);
  ok(await vis(L, '#landing'), 'landing shows');

  // 2. platform admin creates store
  const A = await mk(1280, 900); await A.goto(U('v=platform')); await sleep(800);
  ok(await vis(A, '#gate'), 'platform gate shows before sign-in');
  await signIn(A, 'stranger@example.com'); await sleep(800);
  ok((await txt(A, '#gateT')).includes('不是平台管理員'), 'non-admin rejected on platform');
  await A.evaluate(() => firebase.auth().signOut()); await sleep(300);
  await signIn(A, 'admin@example.com'); await sleep(1000);
  ok(await vis(A, '#plat'), 'admin sees platform');
  await A.type('#p-id', 'demo'); await A.type('#p-name', '好日子麵館'); await A.type('#p-owners', 'Owner@Example.com');
  await A.click('#pAdd'); await sleep(1200);
  ok((await txt(A, '#plist')).includes('好日子麵館'), 'store created and listed');
  await A.type('#p-id', 'demo'); await A.type('#p-name', 'dup'); await A.type('#p-owners', 'x@example.com'); await A.click('#pAdd'); await sleep(800);
  ok((await txt(A, '#toast')).includes('已經有人用了'), 'duplicate id rejected');
  await A.screenshot({ path: '/tmp/t/p_platform.png', fullPage: true });

  // 3. customer orders
  await patchDoc('stores/demo', { open: '00:00', close: '23:59' });
  const Cu = await mk(); await Cu.goto(U('s=demo&t=3')); await sleep(1200);
  ok(await vis(Cu, '#shop'), 'customer shop shows');
  ok((await txt(Cu, '#modeinfo')).includes('3 號桌'), 'table from URL');
  await Cu.screenshot({ path: '/tmp/t/p_cust.png' });
  await Cu.click('.item[data-id]'); await sleep(300); await pickAll(Cu); await Cu.click('#add'); await sleep(400);
  ok(await Cu.$eval('#up', e => e.classList.contains('open')), 'upsell opens');
  await Cu.click('#up [data-up]'); await sleep(300);
  if (await Cu.$eval('#opt', e => e.classList.contains('open'))) { await pickAll(Cu); await Cu.evaluate(() => document.getElementById('add').click()); await sleep(300); } else { await Cu.click('#upGo'); await sleep(300); }
  await Cu.evaluate(() => document.getElementById('send').click()); await sleep(1500);
  ok((await txt(Cu, '#done .no')).trim() === 'A001', 'order A001 sent: ' + (await txt(Cu, '#done .no')));
  await Cu.screenshot({ path: '/tmp/t/p_done.png' });

  // 3b. seed history: an order 3 days ago, an old order 100 days ago with phone, and a legacy-format store
  const d3 = new Date(Date.now() - 3 * 864e5), d100 = new Date(Date.now() - 100 * 864e5);
  await seed('stores/demo/orders/past3', enc({ no: 'A009', day: tzDay(d3), t: d3, st: 3, mode: 'dine', table: '2', pickL: '', name: '', phone: '', note: '', lines: [{ n: '滷肉飯', o: '', q: 3, s: 120, up: 0 }], total: 120 }));
  await seed('stores/demo/orders/old100', enc({ no: 'A001', day: tzDay(d100), t: d100, st: 3, mode: 'take', table: '', pickL: '12:00', name: '林小姐', phone: '0911222333', note: '', lines: [{ n: '滷肉飯', o: '', q: 1, s: 40, up: 0 }], total: 40 }));
  await seed('stores/oldshop', enc({ name: '老店', open: '10:00', close: '20:00', addr: '', tel: '', tables: 2, accepting: true, menu: [{ id: 'n1', c: 'noodle', n: '牛肉麵', d: '', p: 150, g: 'noodle' }, { id: 'd1', c: 'drink', n: '紅茶', d: '', p: 30, g: 'drink' }], hot: [], hotDay: '' }));
  await seed('acl/oldshop', enc({ owners: ['owner@example.com'] }));

  // 4. owner
  const O = await mk(1280, 900); await O.goto(U('s=demo&v=admin')); await sleep(800);
  await signIn(O, 'nobody@example.com'); await sleep(900);
  ok((await txt(O, '#gateT')).includes('沒有權限'), 'non-owner rejected on admin');
  await O.evaluate(() => firebase.auth().signOut()); await sleep(300);
  await signIn(O, 'owner@example.com'); await sleep(1500);
  ok(await vis(O, '#store'), 'owner sees store');
  ok((await txt(O, '#ocards')).includes('A001'), 'owner sees A001');
  ok((await O.$$('#qrs .qcard')).length === 11, 'QR cards: 1 takeout + 10 tables');
  await sleep(2500);
  const days3 = await getDoc(`stores/demo/days/${tzDay(d3)}`);
  ok(days3 && days3.fields.total.integerValue === '120' && days3.fields.final, 'daily summary created for past day');
  ok((await txt(O, '#rep')).includes('滷肉飯'), 'report includes past day items');
  const old = await getDoc('stores/demo/orders/old100');
  ok(old.fields.phone.stringValue === '' && old.fields.name.stringValue === '', 'phone/name purged after 90 days');
  const recent = await getDoc('stores/demo/orders/past3');
  ok(recent.fields.total.integerValue === '120', 'recent order untouched');
  // categories
  await O.evaluate(() => { document.getElementById('catbox').open = true; document.getElementById('optbox').open = true; });
  await O.type('#ncat', '套餐'); await O.click('#ncatB'); await sleep(900);
  ok((await O.$$eval('#catlist .crow', r => r.length)) === 6, 'category added');
  // new option group
  await O.click('#ngB'); await sleep(600);
  await O.evaluate(() => { const c = [...document.querySelectorAll('.gcard')].pop(); c.open = true; const n = c.querySelector('[data-gf=n]'); n.value = '杯型'; n.dispatchEvent(new Event('change', { bubbles: true })); });
  await sleep(300);
  await O.evaluate(() => { const c = [...document.querySelectorAll('.gcard')].pop(); c.open = true; const os = c.querySelectorAll('[data-of=n]'); os[0].value = '中杯'; os[0].dispatchEvent(new Event('change', { bubbles: true })); });
  await sleep(300);
  await O.evaluate(() => { const c = [...document.querySelectorAll('.gcard')].pop(); c.open = true; const os = c.querySelectorAll('[data-of=n]'); os[1].value = '大杯'; os[1].dispatchEvent(new Event('change', { bubbles: true })); });
  await sleep(300);
  await O.evaluate(() => { const c = [...document.querySelectorAll('.gcard')].pop(); c.open = true; const ps = c.querySelectorAll('[data-of=p]'); ps[1].value = '10'; ps[1].dispatchEvent(new Event('change', { bubbles: true })); });
  await sleep(300);
  // new item in 套餐 category
  await O.select('#nc', await O.$eval('#nc', s => [...s.options].find(o => o.text === '套餐').value));
  await O.type('#nn', '珍珠奶茶'); await O.type('#np', '50'); await O.click('#nadd'); await sleep(600);
  await O.evaluate(() => { const g = [...document.querySelectorAll('.mopts label')].find(l => l.innerText.includes('杯型')); g.querySelector('input').click(); });
  await sleep(1500);
  const sdoc = await getDoc('stores/demo');
  ok(sdoc.fields.cats.arrayValue.values.length === 6 && sdoc.fields.groups.arrayValue.values.some(v => v.mapValue.fields.n.stringValue === '杯型'), 'cats & groups saved to store');
  // photo upload for n1
  await O.evaluate(() => document.querySelector('[data-mpic=n1]').click());
  const fi = await O.$('#picIn'); await fi.uploadFile('/tmp/t/p_cust.png'); await sleep(2500);
  ok(await O.$('.mrow [data-mpicdel=n1]') !== null, 'owner sees photo uploaded');
  await O.screenshot({ path: '/tmp/t/p_menu.png', fullPage: true });
  // second order from another customer -> alert
  const C2 = await mk(); await C2.goto(U('s=demo')); await sleep(1000);
  await C2.evaluate(() => document.querySelector('[data-mode=take]').click()); await sleep(200);
  await C2.click('.item[data-id="d1"]').catch(async () => { await C2.click('.item[data-id]'); }); await sleep(300); await pickAll(C2); await C2.click('#add'); await sleep(300);
  await C2.evaluate(() => { const b = document.querySelector('#up [data-close]'); b && b.click(); });
  await C2.evaluate(() => document.getElementById('barbtn').click()); await sleep(300);
  await C2.type('#cname', '王先生'); await C2.type('#cphone', '0912345678'); await C2.click('#send'); await sleep(1500);
  ok((await txt(C2, '#done .no')).trim() === 'A002', 'takeout order A002');
  await sleep(800);
  ok(await vis(O, '#alert'), 'owner alert for new order');
  ok((await txt(O, '#alertT')).includes('A002'), 'alert mentions A002');
  await O.click('#alertB');
  // advance A001 twice -> customer sees step 2
  const adv = async no => O.evaluate(no => { const c = [...document.querySelectorAll('.oc')].find(x => x.innerText.includes(no)); c.querySelector('[data-adv]').click(); }, no);
  await adv('A001'); await sleep(1000); await adv('A001'); await sleep(1500);
  ok((await txt(Cu, '#done [data-track]')).includes('送餐中') && (await Cu.$eval('#done .trk li.now', e => e.innerText)) === '送餐中', 'customer tracker updated live');
  // undo
  await O.click('#undoB'); await sleep(1000);
  ok((await Cu.$eval('#done .trk li.now', e => e.innerText)) === '製作中', 'undo reverted for customer');
  // edit quantity
  await O.evaluate(() => { const c = [...document.querySelectorAll('.oc')].find(x => x.innerText.includes('A001')); c.querySelector('[data-edit-o]').click(); }); await sleep(200);
  await O.evaluate(() => { const c = [...document.querySelectorAll('.oc')].find(x => x.innerText.includes('A001')); c.querySelector('[data-lq$="|1"]').click(); const c2 = [...document.querySelectorAll('.oc')].find(x => x.innerText.includes('A001')); c2.querySelector('[data-edit-done]').click(); }); await sleep(800);
  ok((await txt(O, '#ocards')).includes('已修改'), 'order edited');
  // cancel A002
  await O.evaluate(() => { const c = [...document.querySelectorAll('.oc')].find(x => x.innerText.includes('A002')); c.querySelector('[data-cancel]').click(); }); await sleep(200);
  await O.evaluate(() => document.querySelector('[data-cancel-ok]').click()); await sleep(1200);
  ok((await txt(C2, '#done [data-track]')).includes('已取消'), 'customer sees cancelled');
  // menu: mark item sold out -> customer sees
  await O.evaluate(() => { const i = document.querySelector('[data-mf=out][data-id=n1]'); i.click(); }); await sleep(1500);
  ok(await Cu.$eval('.item[data-id=n1]', e => e.disabled), 'sold-out syncs to customer');
  ok(await Cu.$('.item[data-id=n1] img.ph') !== null, 'customer sees photo');
  ok((await txt(Cu, '#cats')).includes('套餐'), 'customer sees new category');
  await Cu.evaluate(() => { document.querySelectorAll('[data-close]').forEach(b => b.click()); });
  await sleep(300);
  await Cu.evaluate(() => { [...document.querySelectorAll('.item')].find(b => b.innerText.includes('珍珠奶茶')).click(); }); await sleep(400);
  ok((await txt(Cu, '#opt')).includes('杯型') && (await txt(Cu, '#opt')).includes('大杯'), 'custom option group shown');
  await Cu.evaluate(() => { [...document.querySelectorAll('#opt .chip')].find(b => b.innerText.includes('大杯')).click(); }); await sleep(200);
  ok((await txt(Cu, '#add')).includes('$60'), 'option price applied: ' + (await txt(Cu, '#add')));
  await Cu.click('#add'); await sleep(400);
  await Cu.evaluate(() => { document.querySelectorAll('[data-close]').forEach(b => b.click()); });
  await Cu.screenshot({ path: '/tmp/t/p_cust2.png' });
  // settings
  await O.evaluate(() => { document.getElementById('set-tables').value = '4'; document.getElementById('saveSet').click(); }); await sleep(1200);
  ok((await O.$$('#qrs .qcard')).length === 5, 'QR updates after tables change');
  ok((await txt(O, '#rep')).includes('近 7 天營業額'), 'report rendered');
  await O.screenshot({ path: '/tmp/t/p_owner.png', fullPage: true });
  // pause
  await O.click('#acc'); await sleep(300); await O.click('[data-pause="0"]'); await sleep(1200);
  ok(await vis(Cu, '#paused'), 'customer sees paused banner');
  const C3 = await mk(); await C3.goto(U('s=demo')); await sleep(1000);
  const r3 = await C3.evaluate(async () => { try { await firebase.firestore().collection('stores/demo/orders').add({ no: 'Z', day: '2026-12-17', t: firebase.firestore.FieldValue.serverTimestamp(), st: 0, mode: 'dine', table: '1', pickL: '', name: '', phone: '', note: '', lines: [{ n: 'x', q: 1, s: 1 }], total: 1 }); return 'ok'; } catch (e) { return e.code; } });
  ok(r3 === 'permission-denied', 'order blocked while paused: ' + r3);
  await O.click('#acc'); await sleep(800);

  // 5. rule negatives as anonymous customer
  const neg = await C3.evaluate(async () => {
    const db = firebase.firestore(), out = {};
    const t = async (k, f) => { try { await f(); out[k] = 'ok'; } catch (e) { out[k] = e.code; } };
    await t('listOrders', () => db.collection('stores/demo/orders').get());
    await t('readAcl', () => db.doc('acl/demo').get());
    await t('editStore', () => db.doc('stores/demo').update({ name: 'hacked' }));
    await t('createStore', () => db.doc('stores/evil').set({ name: 'e', open: '1', close: '2', addr: '', tel: '', tables: 1, accepting: true, menu: [] }));
    await t('fakeStatus', () => db.collection('stores/demo/orders').add({ no: 'Z', day: '2026-12-17', t: firebase.firestore.FieldValue.serverTimestamp(), st: 3, mode: 'dine', table: '1', pickL: '', name: '', phone: '', note: '', lines: [{ n: 'x' }], total: 1 }));
    await t('extraField', () => db.collection('stores/demo/orders').add({ no: 'Z', day: '2026-12-17', t: firebase.firestore.FieldValue.serverTimestamp(), st: 0, mode: 'dine', table: '1', pickL: '', name: '', phone: '', note: '', lines: [{ n: 'x' }], total: 1, paid: true }));
    await t('counterJump', () => db.doc('stores/demo/counters/2099-01-01').set({ n: 50 }));
    await t('validOrder', () => db.collection('stores/demo/orders').add({ no: 'Z', day: '2026-12-17', t: firebase.firestore.FieldValue.serverTimestamp(), st: 0, mode: 'dine', table: '1', pickL: '', name: '', phone: '', note: '', lines: [{ n: 'x' }], total: 1 }));
    return out;
  });
  ok(neg.listOrders === 'permission-denied', 'anon cannot list orders');
  ok(neg.readAcl === 'permission-denied', 'anon cannot read owners');
  ok(neg.editStore === 'permission-denied', 'anon cannot edit store');
  ok(neg.createStore === 'permission-denied', 'anon cannot create store');
  ok(neg.fakeStatus === 'permission-denied', 'cannot create order with st 3');
  ok(neg.extraField === 'permission-denied', 'cannot add extra fields');
  ok(neg.counterJump === 'permission-denied', 'cannot jump counter');
  ok(neg.validOrder === 'permission-denied', 'order without a counter number denied');
  // owner cannot touch other fields / other store
  const oneg = await O.evaluate(async () => {
    const db = firebase.firestore(), out = {};
    const t = async (k, f) => { try { await f(); out[k] = 'ok'; } catch (e) { out[k] = e.code; } };
    await t('ownAcl', () => db.doc('acl/demo').set({ owners: ['owner@example.com', 'hacker@example.com'] }));
    const s = await db.collection('stores/demo/orders').limit(1).get();
    await t('orderTotal', () => s.docs[0].ref.update({ name: 'x' }));
    await t('delOrder', () => s.docs[0].ref.delete());
    return out;
  });
  ok(oneg.ownAcl === 'permission-denied', 'owner cannot change owner list');
  ok(oneg.orderTotal === 'permission-denied', 'owner cannot change customer name');
  ok(oneg.delOrder === 'permission-denied', 'owner cannot delete orders');

  // 6. kitchen
  const K = await mk(1280, 800); await K.goto(U('s=demo&v=kitchen')); await sleep(800); await signIn(K, 'owner@example.com'); await sleep(1500);
  ok(await vis(K, '#kds'), 'kitchen view shows');
  const kn = (await K.$$('#kgrid .kc')).length;
  ok(kn >= 1, 'kitchen shows pending tickets: ' + kn);
  await K.screenshot({ path: '/tmp/t/p_kitchen.png' });
  await K.evaluate(() => document.querySelector('#kgrid [data-adv]').click()); await sleep(800);

  // 6b. legacy store migrates on owner open
  const OL = await mk(1280, 900); await OL.goto(U('s=oldshop&v=admin')); await sleep(800); await signIn(OL, 'owner@example.com'); await sleep(2500);
  const od = await getDoc('stores/oldshop');
  ok(od.fields.cats && od.fields.groups && od.fields.menu.arrayValue.values[0].mapValue.fields.gs.arrayValue.values.length === 4, 'legacy store migrated to cats/groups');
  const CL = await mk(); await CL.goto(U('s=oldshop')); await sleep(1200);
  await CL.click('.item[data-id=n1]'); await sleep(300);
  ok((await txt(CL, '#opt')).includes('辣度') && (await txt(CL, '#opt')).includes('大碗'), 'migrated options render for customer');
  const negP = await C3.evaluate(async () => { try { await firebase.firestore().doc('stores/demo/pics/p0').set({ n1: 'data:image/jpeg;base64,AAAA' }); return 'ok'; } catch (e) { return e.code; } });
  ok(negP === 'permission-denied', 'anon cannot write photos');
  const negD = await C3.evaluate(async () => { try { await firebase.firestore().doc('stores/demo/days/2026-01-01').get(); return 'ok'; } catch (e) { return e.code; } });
  ok(negD === 'permission-denied', 'anon cannot read daily summaries');

  // 8. 12/19: loyalty card, wait estimate, weekly advice, landing/legal
  ok((await txt(L, '#landing')).includes('常見問題') && !(await txt(L, '#landing')).includes('聯絡我們'), 'new landing with FAQ, no contact');
  const LG = await mk(); await LG.goto(U('v=privacy')); await sleep(600);
  ok(await vis(LG, '#legal') && await vis(LG, '#lg-privacy') && !(await vis(LG, '#lg-terms')) && (await txt(LG, '#legal')).includes('個人資料保護法'), 'privacy page');
  await LG.goto(U('v=terms')); await sleep(600);
  ok(await vis(LG, '#lg-terms') && (await txt(LG, '#legal')).includes('準據法'), 'terms page');
  await O.evaluate(() => { document.getElementById('set-open').value = '00:00'; document.getElementById('set-close').value = '23:59'; document.getElementById('set-prep').value = '6'; document.getElementById('saveSet').click(); }); await sleep(1000);
  await O.evaluate(() => { const c = document.getElementById('loy-on'); c.checked = true; document.getElementById('loy-need').value = '3'; document.getElementById('loy-gift').value = '滷蛋一顆'; document.getElementById('saveLoy').click(); }); await sleep(1200);
  let sd = await getDoc('stores/demo');
  ok(sd.fields.loy && sd.fields.loy.mapValue.fields.need.integerValue === '3' && sd.fields.prep.integerValue === '6', 'loyalty + prep settings saved');
  await O.evaluate(() => document.getElementById('acc').click()); await sleep(300); await O.evaluate(() => document.getElementById('acc').click()); await sleep(2500);
  sd = await getDoc('stores/demo');
  { const hb = await getDoc('stores/demo/hb/live'); ok(hb && hb.fields.m && +hb.fields.m.integerValue > 0, 'wait estimate published with the heartbeat: ' + JSON.stringify(hb && hb.fields.m)); }
  const C4 = await mk(); await C4.goto(U('s=demo&t=2')); await sleep(1200);
  ok(await vis(C4, '#wait') && (await txt(C4, '#wait')).includes('分鐘'), 'customer sees wait time: ' + (await txt(C4, '#wait')));
  await C4.evaluate(() => { document.querySelector('.item[data-id]:not([disabled])').click(); }); await sleep(300); await pickAll(C4); await C4.evaluate(() => document.getElementById('add').click()); await sleep(400);
  await C4.evaluate(() => document.querySelectorAll('[data-close]').forEach(b => b.click())); await sleep(200);
  ok(!!(await C4.$('#lon')), 'loyalty checkbox in cart');
  ok(!(await C4.$('#lphone')), 'no phone box before consent');
  await C4.evaluate(() => { const c = document.getElementById('lon'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); }); await sleep(300);
  ok(!!(await C4.$('#lphone')) && (await C4.$eval('#cart', e => e.textContent)).includes('同意'), 'phone box + consent text after tick');
  await C4.evaluate(() => { const i = document.getElementById('lphone'); i.value = '12'; i.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('send').click(); }); await sleep(800);
  ok((await C4.$eval('#err', e => e.textContent)).includes('集點'), 'bad loyalty phone rejected');
  await C4.evaluate(() => { const i = document.getElementById('lphone'); i.value = '0912-345-678'; i.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('send').click(); }); await sleep(1800);
  ok((await txt(C4, '#done')).includes('+1 點'), 'done screen mentions loyalty');
  const oid4 = await C4.evaluate(() => JSON.parse(localStorage.getItem('dd-demo')).mine[0].id), lk = await C4.evaluate(() => JSON.parse(localStorage.getItem('dd-demo')).lk);
  let od4 = await getDoc('stores/demo/orders/' + oid4);
  ok(/^[0-9a-f]{40}$/.test(lk) && od4.fields.lp.stringValue === lk && !JSON.stringify(od4).includes('0912'), 'order stores hashed key only, no phone');
  await sleep(1000);
  for (let i = 0; i < 2; i++) { await O.evaluate(id => document.querySelector(`[data-adv="${id}"]`).click(), oid4); await sleep(1200); }
  od4 = await getDoc('stores/demo/orders/' + oid4);
  let pd = await getDoc('stores/demo/pts/' + lk);
  ok(pd && pd.fields.p.integerValue === '1' && od4.fields.lpd && od4.fields.rt && od4.fields.rt.timestampValue, 'point awarded once at ready + ready time saved');
  await O.evaluate(id => document.querySelector(`[data-back="${id}"]`).click(), oid4); await sleep(900);
  await O.evaluate(id => document.querySelector(`[data-adv="${id}"]`).click(), oid4); await sleep(1200);
  pd = await getDoc('stores/demo/pts/' + lk);
  ok(pd.fields.p.integerValue === '1', 'no double point after back/forward');
  await sleep(500);
  ok((await txt(C4, '#loyc')).includes('1 點') && (await txt(C4, '#loyc')).includes('再 2 點'), 'customer loyalty card shows progress: ' + (await txt(C4, '#loyc')));
  await O.evaluate(() => { document.getElementById('loy-q').value = '0912345678'; document.getElementById('loyFind').click(); }); await sleep(1000);
  ok((await txt(O, '#loyres')).includes('1 點'), 'owner lookup by phone');
  for (let i = 0; i < 2; i++) { await O.evaluate(() => document.querySelector('[data-loy=add]').click()); await sleep(700); }
  await O.evaluate(() => document.querySelector('[data-loy=redeem]').click()); await sleep(1000);
  pd = await getDoc('stores/demo/pts/' + lk);
  ok(pd.fields.p.integerValue === '0' && pd.fields.r.integerValue === '1', 'owner add + redeem works');
  await sleep(500);
  ok((await txt(C4, '#loyc')).includes('再 3 點'), 'customer card resets after redeem');
  await O.screenshot({ path: '/tmp/t/p_owner_loy.png', fullPage: true });
  await C4.screenshot({ path: '/tmp/t/p_cust_loy.png' });
  const negL = await C3.evaluate(async (lk) => {
    const db = firebase.firestore(), out = {};
    const t = async (k, f) => { try { await f(); out[k] = 'ok'; } catch (e) { out[k] = e.code; } };
    await t('selfPoint', () => db.doc('stores/demo/pts/' + lk).set({ p: 99 }));
    await t('listPts', () => db.collection('stores/demo/pts').get());
    await t('readOwn', () => db.doc('stores/demo/pts/' + lk).get());
    await t('badLp', () => db.collection('stores/demo/orders').add({ no: 'Z', day: '2026-12-17', t: firebase.firestore.FieldValue.serverTimestamp(), st: 0, mode: 'dine', table: '1', pickL: '', name: '', phone: '', note: '', lines: [{ n: 'x' }], total: 1, lp: '0912345678' }));
    await t('fakeWait', () => db.doc('stores/demo').update({ wait: { m: 1, n: 0 } }));
    await t('selfAwardOrder', () => db.collection('stores/demo/orders').add({ no: 'Z', day: '2026-12-17', t: firebase.firestore.FieldValue.serverTimestamp(), st: 0, mode: 'dine', table: '1', pickL: '', name: '', phone: '', note: '', lines: [{ n: 'x' }], total: 1, lpd: 1 }));
    return out;
  }, lk);
  ok(negL.selfPoint === 'permission-denied' && negL.listPts === 'permission-denied' && negL.badLp === 'permission-denied' && negL.fakeWait === 'permission-denied' && negL.selfAwardOrder === 'permission-denied' && negL.readOwn === 'ok', 'loyalty/wait rules: ' + JSON.stringify(negL));
  // weekly advice with 3 weeks of summaries
  ok((await txt(O, '#rep .advbox')).includes('本週經營建議'), 'advice box shown');
  for (let k = 2; k <= 22; k++) {
    if (k === 3) continue;
    const d = tzDay(new Date(Date.now() - k * 864e5)), dow = new Date(d + 'T12:00:00+08:00').getUTCDay(), n = dow === 3 ? 4 : 14, hours = Array(24).fill(0); hours[12] = n - 2; hours[15] = dow === 3 ? 0 : 1; hours[18] = 1;
    await seed('stores/demo/days/' + d, enc({ total: n * 90 * (k <= 8 ? 1.2 : 1) | 0, n, up: 30, items: [{ n: '紅燒牛肉麵', q: n }, { n: '燙青菜', q: 3 }], hours, final: 1 }));
  }
  const O2 = await mk(1280, 900); await O2.goto(U('s=demo&v=admin')); await sleep(800); await signIn(O2, 'owner@example.com'); await sleep(3000);
  const advT = await txt(O2, '#rep .advbox');
  ok(advT.includes("上週營業額") && advT.includes("週三") && advT.includes("最空"), "advice uses real numbers: " + advT.replace(/\n/g, ' | ').slice(0, 300));
  await O2.screenshot({ path: '/tmp/t/p_advice.png', clip: await O2.$eval('#sec-report', e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y + scrollY, width: r.width, height: Math.min(900, r.height) }; }) });

  // 9. 12/25: price check, order number integrity, double-submit cooldown, sound tip
  const menu0 = (await getDoc('stores/demo')).fields.menu.arrayValue.values.map(v => v.mapValue.fields).find(m => !m.out || m.out.integerValue === '0');
  const itemId = menu0.id.stringValue, itemName = menu0.n.stringValue;
  const tam = await C3.evaluate(async (itemId, itemName) => {
    const db = firebase.firestore(), FV = firebase.firestore.FieldValue, out = {};
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const cref = db.doc(`stores/demo/counters/${day}`);
    const mk = (no, total, s) => ({ no, day, t: FV.serverTimestamp(), st: 0, mode: 'dine', table: '9', pickL: '', name: '', phone: '', note: 'TAMPER', lines: [{ i: itemId, c: {}, n: itemName, o: '', q: 1, s, up: 0 }], total });
    try { await db.runTransaction(async tx => { const c = await tx.get(cref); const n = c.exists ? c.data().n + 1 : 1; if (c.exists) tx.update(cref, { n }); else tx.set(cref, { n }); tx.set(db.collection('stores/demo/orders').doc(), mk('A' + String(n).padStart(3, '0'), 1, 1)); }); out.tamper = 'ok'; } catch (e) { out.tamper = e.code; }
    const cur = (await cref.get()).data().n;
    try { await db.collection('stores/demo/orders').add(mk('A' + String(cur).padStart(3, '0'), 1, 1)); out.dupNo = 'ok'; } catch (e) { out.dupNo = e.code; }
    try { await db.collection('stores/demo/orders').add(mk('A' + String(cur + 1).padStart(3, '0'), 1, 1)); out.noCounter = 'ok'; } catch (e) { out.noCounter = e.code; }
    return out;
  }, itemId, itemName);
  ok(tam.tamper === 'ok', 'properly numbered order accepted: ' + tam.tamper);
  ok(tam.dupNo === 'permission-denied' && tam.noCounter === 'permission-denied', 'forged/duplicate order numbers denied: ' + JSON.stringify(tam));
  await sleep(1500);
  const tcard = await O.evaluate(() => [...document.querySelectorAll('#ocards .oc')].find(c => c.textContent.includes('TAMPER'))?.innerText || '');
  ok(tcard.includes('金額不符') && tcard.includes('應收'), 'owner warned about tampered price: ' + tcard.replace(/\n/g, ' ').slice(0, 160));
  const clean = await O.evaluate(() => [...document.querySelectorAll('#ocards .oc')].filter(c => !c.textContent.includes('TAMPER') && c.textContent.includes('金額不符')).length);
  ok(clean === 0, 'normal orders not flagged: ' + clean);
  // cooldown: C4 just ordered; immediate second order blocked
  await C4.evaluate(() => { document.querySelectorAll('[data-close]').forEach(b => b.click()); document.querySelector('.item[data-id]:not([disabled])').click(); }); await sleep(300);
  await pickAll(C4); await C4.evaluate(() => document.getElementById('add').click()); await sleep(300);
  await C4.evaluate(() => { document.querySelectorAll('[data-close]').forEach(b => b.click()); localStorage.setItem('dd-demo', JSON.stringify({ ...JSON.parse(localStorage.getItem('dd-demo')), lastSent: Date.now() })); });
  await C4.evaluate(() => document.getElementById('send').click()); await sleep(500);
  ok(/秒後才能再送|已經送出/.test(await C4.$eval('#err', e => e.textContent)), 'double order within 20s blocked');
  ok(await O.$('#sndtip') !== null, 'sound tip element present');

  // 10. 12/25 batch 1: reservations, offline, hours, required choices, sold-out
  const tomorrow = tzDay(new Date(Date.now() + 864e5));
  await seed('stores/demo/orders/res1', enc({ no: 'A001', day: tomorrow, t: new Date(), st: 0, mode: 'take', table: '', pickL: '明天 11:15', name: '預約客', phone: '', note: 'RESERVE-TOMORROW', lines: [{ n: '滷肉飯', o: '', q: 1, s: 40, up: 0 }], total: 40 }));
  await sleep(1500);
  const resCard = await O.evaluate(() => [...document.querySelectorAll('#ocards .oc')].find(c => c.textContent.includes('RESERVE-TOMORROW'))?.innerText || '');
  ok(resCard.includes('明天的預約'), 'tomorrow reservation visible in admin: ' + resCard.replace(/\n/g, ' ').slice(0, 80));
  ok(!(await txt(K, '#kgrid')).includes('預約客') && !(await K.evaluate(() => document.getElementById('kgrid').textContent.includes('RESERVE'))), 'reservation not in kitchen queue yet');
  // reservation seen next day: owner of tomorrow sees it as today's -> simulate via day filter: order with day=today and t=yesterday 22:00 shows
  const yest22 = new Date(Date.now() - 864e5);
  await seed('stores/demo/orders/res0', enc({ no: 'A001', day: tzDay(), t: yest22, st: 0, mode: 'take', table: '', pickL: '11:15', name: '昨晚預約', phone: '', note: 'RESERVED-LAST-NIGHT', lines: [{ n: '滷肉飯', o: '', q: 1, s: 40, up: 0 }], total: 40 }));
  await sleep(1500);
  ok((await txt(O, '#ocards')).includes('RESERVED-LAST-NIGHT'), 'order placed last night for today shows today');
  ok(await K.evaluate(() => { const t = document.getElementById('kgrid').textContent; return t.includes('RESERVED-LAST-NIGHT') || t.includes('11:15 取'); }), 'and it is in the kitchen (queue or 稍後)');
  // offline store
  await seed('stores/shop2', enc({ name: '第二家', open: '00:00', close: '23:59', addr: '', tel: '', tables: 2, accepting: true, menu: [{ id: 'x1', c: 'c1', n: '陽春麵', d: '', p: 40, gs: [] }], cats: [{ id: 'c1', n: '主餐' }], groups: [], hot: [], hotDay: '' }));
  await seed('acl/shop2', enc({ owners: ['owner@example.com'] }));
  const C5 = await mk(); await C5.goto(U('s=shop2&t=1')); await sleep(1500);
  ok(await vis(C5, '#offline'), 'customer sees "go to counter" when admin not open');
  await C5.evaluate(() => document.querySelector('.item[data-id=x1]').click()); await sleep(300); await C5.evaluate(() => document.getElementById('add').click()); await sleep(300);
  await C5.evaluate(() => document.getElementById('send').click()); await sleep(600);
  ok((await C5.$eval('#err', e => e.textContent)).includes('櫃台'), 'order blocked while admin offline');
  const O5 = await mk(1280, 900); await O5.goto(U('s=shop2&v=admin')); await sleep(800); await signIn(O5, 'owner@example.com'); await sleep(2500);
  for (let k = 0; k < 30 && await vis(C5, '#offline'); k++) await sleep(1000);
  ok(!(await vis(C5, '#offline')), 'banner clears once admin is open (within 30 s)');
  await C5.evaluate(() => document.getElementById('send').click()); await sleep(1800);
  ok((await txt(C5, '#done .no')).trim() === 'A001', 'order goes through after admin opens');
  // hours: overnight + closed now
  const tpHM = ms => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ms));
  await O5.evaluate((a, b) => { document.getElementById('set-open').value = a; document.getElementById('set-close').value = b; document.getElementById('saveSet').click(); }, tpHM(Date.now() - 60 * 6e4), tpHM(Date.now() - 120 * 6e4)); await sleep(1500);
  ok((await txt(C5, '#open')).includes('營業中'), 'overnight hours show open: ' + (await txt(C5, '#hours')));
  await O5.evaluate((a, b) => { document.getElementById('set-open').value = a; document.getElementById('set-close').value = b; document.getElementById('saveSet').click(); }, tpHM(Date.now() + 60 * 6e4), tpHM(Date.now() + 120 * 6e4)); await sleep(1500);
  ok((await txt(C5, '#open')).includes('休息中'), 'closed hours show closed');
  await C5.evaluate(() => { document.querySelectorAll('[data-close]').forEach(b => b.click()); const s = JSON.parse(localStorage.getItem('dd-shop2')); s.lastSent = 0; localStorage.setItem('dd-shop2', JSON.stringify(s)); }); await C5.reload(); await sleep(1500);
  await C5.evaluate(() => document.querySelector('.item[data-id=x1]').click()); await sleep(300); await C5.evaluate(() => document.getElementById('add').click()); await sleep(300);
  await C5.evaluate(() => document.getElementById('send').click()); await sleep(600);
  ok((await C5.$eval('#err', e => e.textContent)).includes('沒有營業'), 'dine-in blocked when closed');
  await O5.evaluate(() => { document.getElementById('set-open').value = '00:00'; document.getElementById('set-close').value = '23:59'; document.getElementById('set-open2').value = '17:00'; document.querySelector('[data-off="0"]').checked = true; document.getElementById('saveSet').click(); }); await sleep(1000);
  ok((await txt(O5, '#toast')).includes('兩格'), 'half-filled second shift rejected');
  await O5.evaluate(() => { document.getElementById('set-open2').value = ''; document.getElementById('saveSet').click(); }); await sleep(1200);
  const s2 = await getDoc('stores/shop2');
  ok(s2.fields.off && s2.fields.off.arrayValue.values[0].integerValue === '0' && (await txt(C5, '#hours')).includes('公休'), 'closed day saved and shown: ' + (await txt(C5, '#hours')));
  // required choice (demo store groups have no default)
  const reqT = await Cu.evaluate(async () => {
    const W = ms => new Promise(r => setTimeout(r, ms));
    document.querySelectorAll('[data-close]').forEach(b => b.click());
    for (const it of [...document.querySelectorAll('.item[data-id]:not([disabled])')]) { it.click(); await W(150); if (document.getElementById('opt').textContent.includes('必選一項')) break; document.querySelectorAll('[data-close]').forEach(b => b.click()); }
    document.getElementById('add').click(); await W(200);
    return document.getElementById('opt').textContent + ' | toast ' + document.getElementById('toast').textContent;
  });
  ok(reqT.includes('請選一項') && reqT.includes('請先選'), 'required choice must be picked: ' + reqT.slice(-40));
  // option sold out
  await O.evaluate(() => document.querySelector('[data-of=x]').click()); await sleep(1500);
  const firstOpt = await O.evaluate(() => { const i = document.querySelector('[data-of=x]'); return document.querySelector(`[data-of=n][data-gid="${i.dataset.gid}"][data-oi="${i.dataset.oi}"]`).value; });
  const optOut = await Cu.evaluate(n => [...document.querySelectorAll('#opt .chip')].filter(c => c.textContent.includes(n)).map(c => c.disabled + ':' + c.textContent), firstOpt);
  ok(optOut.length === 0 || optOut.some(x => x.startsWith('true') && x.includes('售完')), 'option sold-out disabled for customer: ' + JSON.stringify(optOut));
  await O.evaluate(() => document.querySelector('[data-of=x]').click()); await sleep(800);
  // item sold-out auto-restores next day
  await O.evaluate(async () => { const db = firebase.firestore(), r = db.doc('stores/demo'), d = (await r.get()).data(); d.menu.forEach(m => { if (m.id === 'n1') { m.out = 1; m.outD = '2020-01-01'; } }); await r.update({ menu: d.menu, lim: firebase.firestore.FieldValue.delete() }); }); await sleep(1500);
  ok(!(await Cu.$eval('.item[data-id=n1]', e => e.disabled)), 'yesterday sold-out item available again');
  // photos cached
  const pv = (await getDoc('stores/demo')).fields.picV;
  const cached = await Cu.evaluate(() => { const c = JSON.parse(localStorage.getItem('dd-pics-demo') || 'null'); return c ? c.v + ':' + Object.keys(c.p).length : 'none'; });
  ok(pv && +pv.integerValue >= 1 && cached !== 'none' && +cached.split(':')[1] >= 1, 'photo version + local cache: ' + (pv && pv.integerValue) + ' / ' + cached);

  // 11. 12/25 batch 2: foreign-language menu, large text, staff ordering, table checkout
  const E = await mk(390, 844, ['en-US', 'en']); await E.goto(U('s=demo&t=2')); await sleep(1800);
  ok((await txt(E, '#modeinfo')).includes('Dine in') && (await txt(E, '#menu')).includes('Braised pork rice'), 'English phone sees English menu: ' + (await txt(E, '#modeinfo')));
  ok((await txt(E, '#menu')).includes('滷肉飯'), 'English menu still shows Chinese name small');
  await E.screenshot({ path: '/tmp/t/p_en.png' });
  await E.evaluate(() => document.querySelector('[data-lang=ja]').click()); await sleep(300);
  ok((await txt(E, '#menu')).includes('ルーローハン') && (await txt(E, '#modeinfo')).includes('店内'), 'switch to Japanese');
  await O.evaluate(() => { const i = document.querySelector('[data-tr=ja][data-k="滷肉飯"]'); i.value = '魯肉飯（テスト）'; i.dispatchEvent(new Event('input', { bubbles: true })); }); await sleep(2500);
  ok((await txt(E, '#menu')).includes('魯肉飯（テスト）'), 'owner translation overrides built-in');
  ok((await getDoc('stores/demo')).fields.i18n.mapValue.fields.ja.mapValue.fields['滷肉飯'].stringValue === '魯肉飯（テスト）', 'translation saved to store');
  await E.evaluate(async () => { const W = ms => new Promise(r => setTimeout(r, ms)); [...document.querySelectorAll('.item[data-id]')].find(b => b.textContent.includes('魯肉飯（テスト）')).click(); await W(300); document.getElementById('add').click(); await W(300); });
  ok((await txt(E, '#opt')).includes('1 つ選んでください') || (await txt(E, '#toast')).includes('選んでください'), 'Japanese required-choice hint');
  await pickAll(E); await E.evaluate(() => document.getElementById('add').click()); await sleep(400);
  await E.evaluate(() => { document.querySelectorAll('[data-close]').forEach(b => b.click()); document.getElementById('send').click(); }); await sleep(1800);
  ok((await txt(E, '#done')).includes('注文を送信しました'), 'Japanese order placed');
  const jaOrder = await O.evaluate(() => [...document.querySelectorAll('#ocards .oc')].find(c => c.textContent.includes('2 號桌'))?.textContent || '');
  ok(jaOrder.includes('滷肉飯') && !jaOrder.includes('ルーロー'), 'kitchen/admin gets Chinese item names');
  await E.evaluate(() => document.querySelector('[data-lang=zh]').click()); await sleep(200);
  ok((await txt(E, '#modeinfo')).includes('內用'), 'switch back to Chinese');
  await E.evaluate(() => document.getElementById('bigBtn').click()); await sleep(200);
  const z = await E.evaluate(() => getComputedStyle(document.getElementById('shop')).zoom);
  await E.reload(); await sleep(1500);
  ok(+z > 1.1 && await E.evaluate(() => document.body.classList.contains('bigt') && document.documentElement.lang === 'zh-Hant'), 'large text on and remembered: zoom ' + z);
  await E.screenshot({ path: '/tmp/t/p_big.png' });
  // staff ordering
  const P = await mk(1280, 900); await P.goto(U('s=demo&v=pos')); await sleep(800);
  ok(await vis(P, '#gate'), 'staff ordering needs sign-in');
  await signIn(P, 'owner@example.com'); await sleep(2000);
  ok(await vis(P, '#posbar') && await vis(P, '#shop'), 'staff ordering screen shows');
  await P.evaluate(() => [...document.querySelectorAll('.item[data-id]')].find(b => b.textContent.includes('滷肉飯')).click()); await sleep(300); await pickAll(P); await P.evaluate(() => document.getElementById('add').click()); await sleep(400);
  ok(!(await P.$eval('#up', e => e.classList.contains('open'))), 'no upsell popup for staff');
  await P.evaluate(() => document.querySelector('#cart [data-mode=take]').click()); await sleep(300);
  ok((await txt(P, '#pick')).includes('現場'), 'staff takeout can pick "now"');
  await P.screenshot({ path: '/tmp/t/p_pos.png' });
  await P.evaluate(() => { const c = document.getElementById('posPaid'); c.click(); document.getElementById('onote').value = 'POS-TEST'; document.getElementById('onote').dispatchEvent(new Event('input', { bubbles: true })); }); await sleep(200);
  await P.evaluate(() => document.getElementById('send').click()); await sleep(1800);
  ok((await txt(P, '#done')).includes('已送到廚房') && (await txt(P, '#done')).includes('已收款'), 'staff order sent without name/phone: ' + (await txt(P, '#done')).replace(/\n/g, ' ').slice(0, 60));
  const posCard = await O.evaluate(() => [...document.querySelectorAll('#ocards .oc')].find(c => c.textContent.includes('POS-TEST'))?.textContent || '');
  ok(posCard.includes('店員點的') && posCard.includes('已收款') && posCard.includes('外帶 現場'), 'admin sees staff order marked paid');
  ok(await K.evaluate(() => document.getElementById('kgrid').textContent.includes('POS-TEST')), 'staff order in kitchen');
  const forged = await Cu.evaluate(async () => { const db = firebase.firestore(), day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(new Date()); const cref = db.doc(`stores/demo/counters/${day}`), oref = db.collection('stores/demo/orders').doc(); try { await db.runTransaction(async tx => { const c = await tx.get(cref); const n = (c.exists ? c.data().n : 0) + 1; tx.set(cref, { n }); tx.set(oref, { no: 'A' + String(n).padStart(3, '0'), day, t: firebase.firestore.FieldValue.serverTimestamp(), st: 0, mode: 'dine', table: '1', pickL: '', name: '', phone: '', note: 'FAKEPAID', lines: [{ n: 'x', o: '', q: 1, s: 1, up: 0 }], total: 1, src: 'pos', paid: true }); }); return 'allowed'; } catch (e) { return 'denied'; } });
  ok(forged === 'denied', 'customer cannot fake a paid staff order');
  // table checkout: two orders at table 5
  for (let k = 0; k < 2; k++) {
    const C = await mk(); await C.goto(U('s=demo&t=5')); await sleep(1500);
    await C.evaluate(() => [...document.querySelectorAll('.item[data-id]')].find(b => b.textContent.includes('滷肉飯')).click()); await sleep(300); await pickAll(C); await C.evaluate(() => document.getElementById('add').click()); await sleep(300);
    await C.evaluate(() => { document.querySelectorAll('[data-close]').forEach(b => b.click()); document.getElementById('send').click(); }); await sleep(1800);
  }
  await sleep(800);
  const t5 = await O.evaluate(() => [...document.querySelectorAll('#paylist .pc')].find(c => c.querySelector('b').textContent.startsWith('5 號桌'))?.textContent || '');
  ok(t5.includes('2 張單') && t5.includes('整桌一起收 $80'), 'table 5 shows two orders merged: ' + t5.replace(/\s+/g, ' ').slice(0, 80));
  await O.evaluate(() => document.querySelector('[data-paytab="5"]').click()); await sleep(1500);
  ok(!(await txt(O, '#paylist')).includes('5 號桌'), 'table 5 paid in one tap');
  const paidN = await O.evaluate(async () => (await firebase.firestore().collection('stores/demo/orders').where('table', '==', '5').get()).docs.filter(d => d.data().paid === true).length);
  ok(paidN === 2, 'both table-5 orders marked paid in database: ' + paidN);
  await O.evaluate(() => document.getElementById('undoB')?.click()); await sleep(1500);
  ok((await txt(O, '#paylist')).includes('5 號桌'), 'undo payment works');
  await O.evaluate(() => document.querySelector('[data-paytab="5"]').click()); await sleep(1000);
  await O.screenshot({ path: '/tmp/t/p_pay.png', fullPage: false });

  // 12. 12/25 round 3: takeout link, split table payment, order gating
  const TL = await mk(); await TL.goto(U('s=demo')); await sleep(1500);
  ok((await txt(TL, '#modeinfo')).includes('外帶自取'), 'link without table opens as takeout: ' + (await txt(TL, '#modeinfo')));
  const orderAt = async (table, note) => {
    const C = await mk(); await C.goto(U('s=demo&t=' + table)); await sleep(1500);
    await C.evaluate(() => [...document.querySelectorAll('.item[data-id]')].find(b => b.textContent.includes('滷肉飯')).click()); await sleep(300); await pickAll(C); await C.evaluate(() => document.getElementById('add').click()); await sleep(300);
    await C.evaluate(n => { document.querySelectorAll('[data-close]').forEach(b => b.click()); const t = document.getElementById('onote'); t.value = n; t.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('send').click(); }, note); await sleep(1800);
    return C;
  };
  await orderAt(6, 'T6-A'); await orderAt(6, 'T6-B'); await sleep(800);
  const t6 = await O.evaluate(() => { const c = [...document.querySelectorAll('#paylist .pc')].find(c => c.querySelector('b').textContent.startsWith('6 號桌')); return c ? { n: c.querySelectorAll('.pso').length, txt: c.textContent } : null; });
  ok(t6 && t6.n === 2 && t6.txt.includes('整桌一起收'), 'table 6 lists each order separately: ' + JSON.stringify(t6 && t6.n));
  await O.evaluate(() => { const c = [...document.querySelectorAll('#paylist .pc')].find(c => c.querySelector('b').textContent.startsWith('6 號桌')); c.querySelector('.pso [data-payo]').click(); }); await sleep(1500);
  const t6b = await O.evaluate(() => { const c = [...document.querySelectorAll('#paylist .pc')].find(c => c.querySelector('b').textContent.startsWith('6 號桌')); return c ? c.textContent : ''; });
  ok(t6b && !t6b.includes('整桌一起收') && t6b.includes('收款 $40'), 'paying one order leaves the other: ' + t6b.replace(/\s+/g, ' ').slice(0, 60));
  await O.evaluate(() => document.querySelector('[data-paytab="6"]').click()); await sleep(1200);
  ok(!(await txt(O, '#paylist')).includes('6 號桌'), 'rest of table 6 paid');
  // confirm mode
  await O.evaluate(() => document.querySelector('input[name=flow][value=confirm]').click()); await sleep(1500);
  ok((await getDoc('stores/demo')).fields.flow.stringValue === 'confirm', 'owner switched to staff-confirm mode');
  const C7 = await orderAt(7, 'CONFIRM-ME'); await sleep(1000);
  ok((await txt(C7, '#done')).includes('店員確認後'), 'customer told staff will confirm');
  ok(!(await K.evaluate(() => document.getElementById('kgrid').textContent.includes('CONFIRM-ME'))) && (await txt(K, '#kcount')).includes('等店員接單'), 'unconfirmed order kept out of kitchen: ' + (await txt(K, '#kcount')));
  const c7 = await O.evaluate(() => { const c = [...document.querySelectorAll('#ocards .oc')].find(c => c.textContent.includes('CONFIRM-ME')); return c ? c.textContent : ''; });
  ok(c7.includes('還沒送進廚房'), 'admin warns order not in kitchen yet');
  await O.evaluate(() => { const c = [...document.querySelectorAll('#ocards .oc')].find(c => c.textContent.includes('CONFIRM-ME')); c.querySelector('[data-adv]').click(); }); await sleep(1500);
  ok(await K.evaluate(() => document.getElementById('kgrid').textContent.includes('CONFIRM-ME')), 'after staff confirms, kitchen gets it');
  // pay-first mode
  await O.evaluate(() => document.querySelector('input[name=flow][value=pay]').click()); await sleep(1500);
  const C8 = await orderAt(8, 'PAY-FIRST'); await sleep(1000);
  ok((await txt(C8, '#done')).includes('付款後廚房才會開始做'), 'customer told to pay first');
  ok(!(await K.evaluate(() => document.getElementById('kgrid').textContent.includes('PAY-FIRST'))), 'unpaid order kept out of kitchen');
  await O.evaluate(() => { const c = [...document.querySelectorAll('#ocards .oc')].find(c => c.textContent.includes('PAY-FIRST')); c.querySelector('[data-advpay]').click(); }); await sleep(1800);
  ok(await K.evaluate(() => document.getElementById('kgrid').textContent.includes('PAY-FIRST')), 'after payment, kitchen gets it');
  ok((await txt(C8, '#done')).includes('製作中') || (await txt(C8, '#mine')).includes('廚房正在做'), 'customer sees cooking after payment');
  await orderAt(9, 'PAY-TABLE'); await sleep(800);
  await O.evaluate(() => document.querySelector('[data-paytab="9"]').click()); await sleep(1500);
  ok(await K.evaluate(() => document.getElementById('kgrid').textContent.includes('PAY-TABLE')), 'collecting at checkout also sends to kitchen');
  await P.evaluate(() => { document.querySelectorAll('[data-close]').forEach(b => b.click()); }); await sleep(200);
  await P.evaluate(() => [...document.querySelectorAll('.item[data-id]')].find(b => b.textContent.includes('滷肉飯')).click()); await sleep(300); await pickAll(P); await P.evaluate(() => document.getElementById('add').click()); await sleep(300);
  await P.evaluate(() => { const t = document.getElementById('onote'); t.value = 'POS-PAYMODE'; t.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('send').click(); }); await sleep(1800);
  ok(await K.evaluate(() => document.getElementById('kgrid').textContent.includes('POS-PAYMODE')), 'staff orders go straight to kitchen even in pay-first mode');
  await O.screenshot({ path: '/tmp/t/p_flow.png' });
  await O.evaluate(() => document.querySelector('input[name=flow][value=auto]').click()); await sleep(1000);

  // 13. round 4: duplicate-order protection, store templates + setup checklist, pickup board
  const D1 = await mk(); await D1.goto(U('s=demo&t=3')); await sleep(1500);
  const addOne = async (pg, note) => { await pg.evaluate(() => [...document.querySelectorAll('.item[data-id]')].find(b => b.textContent.includes('滷肉飯')).click()); await sleep(300); await pickAll(pg); await pg.evaluate(() => document.getElementById('add').click()); await sleep(300); await pg.evaluate(n => { document.querySelectorAll('[data-close]').forEach(b => b.click()); const t = document.getElementById('onote'); t.value = n; t.dispatchEvent(new Event('input', { bubbles: true })); }, note); };
  await addOne(D1, 'DUP-1');
  await D1.evaluate(() => { const db = firebase.firestore(), orig = db.runTransaction.bind(db); db.runTransaction = async f => { db.runTransaction = orig; await orig(f); throw new Error('lost ack'); }; document.getElementById('send').click(); }); await sleep(2500);
  const nDup1 = await O.evaluate(async () => (await firebase.firestore().collection('stores/demo/orders').where('note', '==', 'DUP-1').get()).size);
  ok((await txt(D1, '#done .no')).trim().startsWith('A') && nDup1 === 1, 'order saved but reply lost: customer still sees the number, one order: ' + nDup1);
  const D2 = await mk(); await D2.goto(U('s=demo&t=4')); await sleep(1500);
  await addOne(D2, 'DUP-2');
  await D2.evaluate(() => { const db = firebase.firestore(), orig = db.runTransaction.bind(db), DR = Object.getPrototypeOf(db.doc('stores/demo')); window.__og = DR.get; window.__ot = orig; db.runTransaction = async f => { throw new Error('offline'); }; DR.get = function () { return Promise.reject(new Error('offline')); }; document.getElementById('send').click(); }); await sleep(9000);
  ok((await D2.$eval('#err', e => e.textContent)).includes('送出失敗'), 'customer sees failure when nothing can be confirmed: ' + (await D2.$eval('#err', e => e.textContent)) + ' | ' + (await txt(D2, '#done .no')));
  await D2.evaluate(() => { Object.getPrototypeOf(firebase.firestore().doc('stores/demo')).get = window.__og; firebase.firestore().runTransaction = window.__ot; document.getElementById('send').click(); }); await sleep(2500);
  const nDup2 = await O.evaluate(async () => (await firebase.firestore().collection('stores/demo/orders').where('note', '==', 'DUP-2').get()).size);
  ok((await txt(D2, '#done .no')).trim().startsWith('A') && nDup2 === 1, 'pressing send again does not create a second order: ' + nDup2);
  // template + setup checklist
  await A.evaluate(() => { document.getElementById('p-id').value = 'shop3'; document.getElementById('p-name').value = '阿明便當'; document.getElementById('p-owners').value = 'owner@example.com'; document.getElementById('p-tpl').value = 'snack'; document.getElementById('pAdd').click(); }); await sleep(2000);
  const C9 = await mk(); await C9.goto(U('s=shop3')); await sleep(1500);
  ok((await txt(C9, '#menu')).includes('雞腿便當') && (await txt(C9, '#modeinfo')).includes('外帶'), 'snack template menu ready for customers');
  const O9 = await mk(1280, 900); await O9.goto(U('s=shop3&v=admin')); await sleep(800); await signIn(O9, 'owner@example.com'); await sleep(2500);
  ok(await vis(O9, '#obox') && (await txt(O9, '#obsum')).includes('還差 6 項'), 'new store shows setup checklist: ' + (await txt(O9, '#obsum')));
  await O9.evaluate(() => document.querySelector('[data-ob=menu]').click()); await sleep(1200);
  await O9.evaluate(() => { document.getElementById('set-addr').value = '台北市測試路 1 號'; document.getElementById('set-tel').value = '02-1234-5678'; document.getElementById('saveSet').click(); }); await sleep(1500);
  ok((await txt(O9, '#obsum')).includes('還差 3 項'), 'checklist counts down after setup: ' + (await txt(O9, '#obsum')));
  ok((await txt(O9, '#qrs')).includes('不會用手機'), 'QR cards tell people they can order with staff');
  await O9.screenshot({ path: '/tmp/t/p_ob.png' });
  // pickup board
  const BD = await mk(1280, 720); await BD.goto(U('s=demo&v=board')); await sleep(800); await signIn(BD, 'owner@example.com'); await sleep(2500);
  ok(await vis(BD, '#board'), 'pickup board shows');
  await BD.evaluate(() => document.getElementById('bstart').click()); await sleep(200);
  const dupNo = (await txt(D1, '#done .no')).trim();
  ok((await txt(BD, '#bcook')).includes(dupNo), 'board lists cooking order ' + dupNo);
  await O.evaluate(n => { const c = [...document.querySelectorAll('#ocards .oc')].find(c => c.textContent.includes('DUP-1')); c.querySelector('[data-adv]').click(); }, dupNo); await sleep(1200);
  await O.evaluate(() => { const c = [...document.querySelectorAll('#ocards .oc')].find(c => c.textContent.includes('DUP-1')); c.querySelector('[data-adv]').click(); }); await sleep(1800);
  ok(await BD.evaluate(n => [...document.querySelectorAll('#bready .bn')].some(b => b.textContent === n && b.classList.contains('hot')), dupNo), 'ready number pops on the board');
  await BD.screenshot({ path: '/tmp/t/p_board.png' });

  // 14. round 5: admin tabs, badges, tidy layout
  const TB = await mk(1280, 900, undefined, true); await TB.goto(U('s=shop3&v=admin')); await sleep(800); await signIn(TB, 'owner@example.com'); await sleep(2500);
  ok(await TB.evaluate(() => document.body.dataset.tab) === 'orders' && await vis(TB, '#sec-orders') && !(await vis(TB, '#sec-menu')), 'admin opens on the orders tab only');
  await TB.evaluate(() => document.querySelector('.views a[href="#sec-menu"]').click()); await sleep(400);
  ok(await vis(TB, '#sec-menu') && !(await vis(TB, '#sec-orders')) && !(await vis(TB, '#stats')), 'menu tab shows only the menu');
  ok(await TB.evaluate(() => document.querySelector('.views a[aria-current=page]').getAttribute('href')) === '#sec-menu', 'current tab is highlighted');
  await TB.screenshot({ path: '/tmp/t/p_tab_menu.png' });
  await TB.evaluate(() => document.querySelector('.views a[href="#sec-orders"]').click()); await sleep(400);
  await TB.screenshot({ path: '/tmp/t/p_tab_orders.png' });
  await TB.evaluate(() => document.querySelector('#oblist a[href="#sec-set"]').click()); await sleep(400);
  ok(await vis(TB, '#sec-set') && !(await vis(TB, '#obox')), 'setup checklist link jumps to the settings tab');
  await TB.goto(U('s=demo&v=admin') + '#sec-pay'); await sleep(2500);
  ok(await TB.evaluate(() => document.body.dataset.tab) === 'pay', 'link with #sec-pay opens the pay tab');
  ok(await TB.evaluate(() => { const b = document.getElementById('bdgP'); return !b.hidden && +b.textContent > 0; }), 'pay tab shows how many still unpaid');
  ok(!(await TB.$eval('#gsheet', e => e.textContent)).includes('ABCDEFG'.slice(0, 3)) && (await TB.$eval('#gsheet th', e => e.textContent)) === '時間', 'order sheet is a plain table');
  await TB.screenshot({ path: '/tmp/t/p_tab_pay.png' });
  await TB.setViewport({ width: 390, height: 844 }); await TB.evaluate(() => document.querySelector('.views a[href="#sec-orders"]').click()); await sleep(500); await TB.screenshot({ path: '/tmp/t/p_tab_m.png' });

  // 15. menu photo import (text from AI) + flow radios on phone
  const IM = await mk(1280, 900); await IM.goto(U('s=shop3&v=admin')); await sleep(800); await signIn(IM, 'owner@example.com'); await sleep(2500);
  const impTxt = `# 麵類\n紅燒牛肉麵 小 150 大 180 | 燉 6 小時的牛腱\n陽春麵 40\n乾麵 35/50\n【小菜】\n燙青菜 $35\n滷蛋……15元\n皮蛋豆腐 ?\n# 便當\n雞腿便當 130`;
  await IM.evaluate(t => { document.getElementById('impbox').open = true; const e = document.getElementById('impText'); e.value = t; e.dispatchEvent(new Event('input', { bubbles: true })); }, impTxt); await sleep(800);
  const impPv = await txt(IM, '#impPrev');
  ok(impPv.includes('看懂了 6 道菜') && impPv.includes('皮蛋豆腐') && impPv.includes('小 $150'), 'import preview reads 6 dishes and flags the unreadable line: ' + impPv.slice(0, 60));
  await IM.screenshot({ path: '/tmp/t/p_imp.png', clip: await IM.$eval('#impbox', e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y + scrollY, width: r.width, height: Math.min(r.height, 1400) }; }) });
  const impBefore = await IM.evaluate(async () => (await firebase.firestore().doc('stores/shop3').get()).data().menu.length);
  await IM.evaluate(() => document.getElementById('impAdd').click()); await sleep(2500);
  const s3 = await IM.evaluate(async () => (await firebase.firestore().doc('stores/shop3').get()).data());
  const beef = s3.menu.find(m => m.n === '紅燒牛肉麵'), bento = s3.menu.filter(m => m.n === '雞腿便當');
  ok(s3.menu.length === impBefore + 3 && bento.length === 1 && bento[0].p === 130, 'import adds new dishes and updates the existing 雞腿便當 price: ' + (s3.menu.length - impBefore));
  const sg = beef && s3.groups.find(g => g.id === beef.gs[0]);
  ok(beef && beef.p === 150 && sg && sg.o.map(o => o.n + o.p).join() === '小0,大30' && s3.cats.some(c => c.n === '麵類'), 'sizes become a 份量 choice and categories are created');
  const C10 = await mk(); await C10.goto(U('s=shop3')); await sleep(1500);
  ok((await txt(C10, '#menu')).includes('紅燒牛肉麵') && (await txt(C10, '#menu')).includes('燉 6 小時的牛腱'), 'customers see the imported menu');
  await IM.evaluate(t => { const e = document.getElementById('impText'); e.value = '# 飯類\n滷肉飯 35'; e.dispatchEvent(new Event('input', { bubbles: true })); }, ''); await sleep(600);
  await IM.evaluate(() => document.getElementById('impRep').click()); await sleep(300);
  ok((await IM.$eval('#impRep', e => e.textContent)).includes('再按一次') && (await IM.evaluate(async () => (await firebase.firestore().doc('stores/shop3').get()).data().menu.length)) > 1, 'replace asks for a second press first');
  await IM.evaluate(() => document.getElementById('impRep').click()); await sleep(2500);
  ok((await IM.evaluate(async () => (await firebase.firestore().doc('stores/shop3').get()).data().menu.map(m => m.n).join())) === '滷肉飯', 'replace leaves only the new menu');
  await IM.evaluate(() => document.getElementById('undoB').click()); await sleep(2500);
  ok((await IM.evaluate(async () => (await firebase.firestore().doc('stores/shop3').get()).data().menu.length)) === impBefore + 3, 'undo brings the old menu back');
  await IM.setViewport({ width: 390, height: 844 }); await IM.evaluate(() => document.getElementById('sec-set').scrollIntoView()); await sleep(400);
  ok(await IM.evaluate(() => [...document.querySelectorAll('input[name=flow]')].every(r => r.getBoundingClientRect().width >= 12) && document.documentElement.scrollWidth <= innerWidth + 1), 'flow choices visible on a phone and no sideways scroll');

  // 16. busy hour: simultaneous sends, stale devices, offline banner
  const BU = []; for (let i = 0; i < 4; i++) { const c = await mk(); await c.goto(U('s=demo&t=' + (11 + i))); BU.push(c); } await sleep(1800);
  for (const [i, c] of BU.entries()) { await c.evaluate(() => [...document.querySelectorAll('.item[data-id]')].find(b => b.textContent.includes('滷肉飯')).click()); await sleep(250); await pickAll(c); await c.evaluate(n => { document.getElementById('add').click(); document.querySelectorAll('[data-close]').forEach(b => b.click()); const t = document.getElementById('onote'); t.value = n; t.dispatchEvent(new Event('input', { bubbles: true })); }, 'BURST-' + i); }
  await Promise.all(BU.map(c => c.evaluate(() => document.getElementById('send').click()))); await sleep(9000);
  const bnos = await Promise.all(BU.map(c => txt(c, '#done .no')));
  const nB = await O.evaluate(async () => (await firebase.firestore().collection('stores/demo/orders').where('note', '>=', 'BURST-').where('note', '<', 'BURST.').get()).docs.map(d => d.data().no));
  ok(bnos.every(n => /^A\d{3}$/.test(n.trim())) && new Set(nB).size === 4 && nB.length === 4, '4 customers sending at the same moment all get their own number: ' + bnos.map(s => s.trim()).join(','));
  // stale kitchen cannot revive a cancelled order
  const K2 = await mk(1280, 800); await K2.goto(U('s=demo&v=kitchen')); await sleep(800); await signIn(K2, 'owner@example.com'); await sleep(2500);
  const victim = await O.evaluate(async () => { const s = await firebase.firestore().collection('stores/demo/orders').where('note', '==', 'BURST-0').get(); return s.docs[0].id; });
  await K2.setOfflineMode(true); await sleep(2500);
  ok(await vis(K2, '#netbar'), 'kitchen shows the red no-connection bar when offline');
  await O.evaluate(async id => { await firebase.firestore().doc('stores/demo/orders/' + id).update({ st: 4, prevSt: 0 }); }, victim); await sleep(800);
  await K2.evaluate(id => { const b = document.querySelector(`[data-adv="${id}"]`); b && b.click(); }, victim); await sleep(1500);
  await K2.setOfflineMode(false); await sleep(6000);
  const vst = await O.evaluate(async id => (await firebase.firestore().doc('stores/demo/orders/' + id).get()).data().st, victim);
  ok(vst === 4, 'an offline kitchen tap does not bring a cancelled order back: st=' + vst);
  ok(!(await vis(K2, '#netbar')), 'red bar goes away when back online');
  // two devices: admin edits, stale kitchen advance is rejected instead of overwriting
  const v2 = await O.evaluate(async () => (await firebase.firestore().collection('stores/demo/orders').where('note', '==', 'BURST-1').get()).docs[0].id);
  await K2.setOfflineMode(true); await sleep(1500);
  await O.evaluate(async id => { await firebase.firestore().doc('stores/demo/orders/' + id).update({ st: 1 }); }, v2); await sleep(500);
  await K2.evaluate(id => { const b = document.querySelector(`[data-adv="${id}"]`); b && b.click(); }, v2); await sleep(500);
  await K2.setOfflineMode(false); await sleep(6000);
  const v2st = await O.evaluate(async id => (await firebase.firestore().doc('stores/demo/orders/' + id).get()).data().st, v2);
  ok(v2st === 1, 'stale kitchen view does not overwrite a newer status: st=' + v2st);
  // double tap in the kitchen only moves one step
  const v3 = await O.evaluate(async () => (await firebase.firestore().collection('stores/demo/orders').where('note', '==', 'BURST-2').get()).docs[0].id);
  await K2.evaluate(id => { const b = document.querySelector(`[data-adv="${id}"]`); b.click(); setTimeout(() => { const c = document.querySelector(`[data-adv="${id}"]`); c && c.click(); }, 120); }, v3); await sleep(3000);
  ok((await O.evaluate(async id => (await firebase.firestore().doc('stores/demo/orders/' + id).get()).data().st, v3)) === 1, 'double tap in the kitchen moves the order only one step');
  // admin offline: marking paid is not silently kept
  const v4 = await O.evaluate(async () => (await firebase.firestore().collection('stores/demo/orders').where('note', '==', 'BURST-3').get()).docs[0].id);
  await O.setOfflineMode(true); await sleep(2500);
  ok(await vis(O, '#netbar') && (await txt(O, '#live')).includes('沒有連線'), 'admin shows no-connection instead of 即時連線中');
  await O.evaluate(id => { const b = document.querySelector(`[data-paid="${id}"]`); b && b.click(); }, v4); await sleep(12000);
  await O.setOfflineMode(false); await sleep(5000);
  const v4p = await O.evaluate(async id => !!(await firebase.firestore().doc('stores/demo/orders/' + id).get()).data().paid, v4);
  const v4ui = await O.evaluate(id => { const c = [...document.querySelectorAll('#ocards .oc')].find(c => c.querySelector(`[data-paid="${id}"]`)); return c ? !!c.querySelector('.pill.paid') : null; }, v4);
  ok(v4ui === v4p, 'payment tapped while offline: screen and database agree (saved=' + v4p + ')');

  // 17. setup blockers from the guide writer
  await patchDoc('stores/shop3', { tables: 0 });
  const C11 = await mk(); await C11.goto(U('s=shop3&t=2')); await sleep(1500);
  ok(!(await vis(C11, '#heroMode .seg')) && (await txt(C11, '#modeinfo')).includes('外帶'), 'tables = 0: customers only see takeout');
  const hb0 = await getDoc('stores/demo/hb/live');
  const PO = await mk(1280, 900); await PO.goto(U('s=demo&v=pos')); await sleep(800); await signIn(PO, 'owner@example.com'); await sleep(2500);
  const hb1 = await getDoc('stores/demo/hb/live');
  ok(hb1 && (!hb0 || hb1.updateTime !== hb0.updateTime), 'staff ordering page also keeps the store marked as open');
  const TM = await mk(390, 844, undefined, true); await TM.goto(U('s=shop3&v=admin')); await sleep(800); await signIn(TM, 'owner@example.com'); await sleep(2500);
  ok(await TM.evaluate(() => [...document.querySelectorAll('.views a')].every(a => { const r = a.getBoundingClientRect(); return r.right <= innerWidth && r.left >= 0; })), 'all admin tabs fit on a phone screen');
  ok(await TM.evaluate(() => document.getElementById('links').innerHTML.includes('openExternalBrowser=1')), 'owner links open outside LINE');
  await TM.screenshot({ path: '/tmp/t/p_tabs_m.png' });

  // 18. round 2 from the busy-hour tester + kitchen notices
  await patchDoc('stores/demo', { flow: 'confirm' }); await sleep(1000);
  const K3 = await mk(1280, 800); await K3.goto(U('s=demo&v=kitchen')); await sleep(800); await signIn(K3, 'owner@example.com'); await sleep(2500);
  await K3.evaluate(() => document.getElementById('alertB')?.click()); await sleep(300);
  const CF = await mk(); await CF.goto(U('s=demo&t=21')); await sleep(1500);
  await CF.evaluate(() => [...document.querySelectorAll('.item[data-id]')].find(b => b.textContent.includes('滷肉飯')).click()); await sleep(250); await pickAll(CF);
  await CF.evaluate(() => { document.getElementById('add').click(); document.querySelectorAll('[data-close]').forEach(b => b.click()); const t = document.getElementById('onote'); t.value = 'CONF-1'; t.dispatchEvent(new Event('input', { bubbles: true })); }); await sleep(300);
  await CF.evaluate(() => document.getElementById('send').click()); await sleep(2500);
  ok(!(await vis(K3, '#alert')), 'confirm mode: kitchen does not ring before staff accepts');
  const cid = await O.evaluate(async () => (await firebase.firestore().collection('stores/demo/orders').where('note', '==', 'CONF-1').get()).docs[0].id);
  await O.evaluate(id => document.querySelector(`[data-adv="${id}"]`).click(), cid); await sleep(2500);
  ok(await vis(K3, '#alert') && (await txt(K3, '#kgrid')).includes('CONF-1'), 'confirm mode: kitchen rings when staff accepts');
  await patchDoc('stores/demo', { flow: 'auto' }); await sleep(800);
  // cancelled while in the kitchen -> card stays with a notice
  await O.evaluate(async id => { await firebase.firestore().doc('stores/demo/orders/' + id).update({ st: 4, prevSt: 1 }); }, cid); await sleep(2000);
  ok((await txt(K3, '#kgrid')).includes('已取消，不用做了'), 'kitchen keeps a cancelled order with a clear notice');
  await K3.evaluate(() => document.querySelector('[data-kack]').click()); await sleep(400);
  ok(!(await txt(K3, '#kgrid')).includes('已取消，不用做了'), 'notice goes away after 知道了');
  // two different orders tapped quickly both move
  const two = await O.evaluate(async () => { const s = await firebase.firestore().collection('stores/demo/orders').where('st', '==', 0).get(); return s.docs.filter(d => d.data().day <= new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(new Date())).slice(0, 2).map(d => d.id); });
  if (two.length === 2) {
    await K3.evaluate(ids => { document.querySelector(`[data-adv="${ids[0]}"]`).dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 100, clientY: 300 })); setTimeout(() => document.querySelector(`[data-adv="${ids[1]}"]`).dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 500, clientY: 300 })), 300); }, two); await sleep(3000);
    const sts = await O.evaluate(async ids => Promise.all(ids.map(async id => (await firebase.firestore().doc('stores/demo/orders/' + id).get()).data().st)), two);
    ok(sts.every(x => x === 1), 'kitchen can start two different orders quickly: ' + sts);
  } else ok(true, 'skip quick-two (not enough new orders)');
  // offline payment: no 復原 bar
  const v5 = await O.evaluate(async () => (await firebase.firestore().collection('stores/demo/orders').where('note', '==', 'BURST-3').get()).docs[0].id);
  await O.evaluate(() => document.getElementById('undo').classList.remove('on'));
  await O.setOfflineMode(true); await sleep(1500);
  await O.evaluate(id => document.querySelector(`[data-paid="${id}"]`)?.click(), v5); await sleep(1500);
  ok(!(await O.$eval('#undo', e => e.classList.contains('on'))), 'no 復原 bar when the payment was not saved');
  await O.setOfflineMode(false); await sleep(4000);

  // 19. kitchen recall list + phone clock running fast
  const rk = await O.evaluate(async () => { const s = await firebase.firestore().collection('stores/demo/orders').where('st', '==', 1).get(); return s.docs[0]?.id; });
  if (rk) {
    await sleep(1000);
    await K3.evaluate(id => document.querySelector(`[data-adv="${id}"]`).dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 900, clientY: 600 })), rk); await sleep(2500);
    ok(await K3.evaluate(id => !!document.querySelector(`.krecent [data-krec="${id}"]`), rk), 'kitchen shows the order in 剛做好');
    await K3.evaluate(id => document.querySelector(`[data-krec="${id}"]`).click(), rk); await sleep(2500);
    ok(await O.evaluate(async id => (await firebase.firestore().doc('stores/demo/orders/' + id).get()).data().st, rk) === 1 && await K3.evaluate(id => !!document.querySelector(`[data-adv="${id}"]`), rk), 'kitchen can call a finished order back');
  } else ok(false, 'no cooking order for recall test');
  await seed('stores/shop2/hb/live', enc({ at: new Date() }));
  const CK = await mk(); await CK.evaluateOnNewDocument(() => { const n = Date.now; Date.now = () => n() + 4 * 60000; });
  await CK.goto(U('s=shop2&t=1')); await sleep(2500);
  ok(!(await vis(CK, '#offline')), 'phone clock 4 min fast: still sees the store as open');

  // 20. round 3 from the tester: ASAP vs reservation, cancel race, list order, restore, staff-page notice
  const nearMid = tzDay(new Date(Date.now() + 65 * 60000)) !== tzDay(new Date());
  const hmT = ms => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ms));
  await seed('stores/demo/orders/asap1', enc({ no: 'A901', day: tzDay(), t: new Date(), st: 0, mode: 'take', table: '', pickL: '最快 ' + hmT(Date.now() + 50 * 60000), name: 'ASAP', phone: '', note: 'ASAP-1', lines: [{ n: '滷肉飯', o: '', q: 1, s: 40, up: 0 }], total: 40 }));
  await seed('stores/demo/orders/resv1', enc({ no: 'A902', day: tzDay(), t: new Date(), st: 0, mode: 'take', table: '', pickL: hmT(Date.now() + 60 * 60000), name: 'RESV', phone: '', note: 'RESV-1', lines: [{ n: '滷肉飯', o: '', q: 3, s: 120, up: 0 }], total: 120 }));
  await sleep(2500);
  ok(await K3.evaluate(() => { const a = [...document.querySelectorAll('#kgrid > article')].some(c => c.textContent.includes('ASAP-1')); const l = document.querySelector('.klater')?.textContent || ''; return a && !l.includes('A901'); }), '最快 takeout goes straight into the queue');
  if (nearMid) ok(true, 'skip reservation check near midnight'); else ok(await K3.evaluate(() => { const d = document.querySelector('details[data-kl="resv1"]'); return !!d && d.textContent.includes('3 份') && !!d.querySelector('[data-adv="resv1"]'); }), 'reservation sits in 稍後 with items and an early-start button');
  { const kt = await txt(K3, '#kgrid'); ok(!/-\d+\s*分/.test(kt), 'no negative minutes in the kitchen: ' + (kt.match(/.{0,20}-\d.{0,20}/) || [''])[0]); }
  // list order: waiting/cooking before ready
  await O.evaluate(() => { document.body.dataset.tab = 'all'; });
  const ordR = await O.evaluate(() => { const c = [...document.querySelectorAll('#ocards > .oc')].filter(e => !e.querySelector('.pill').textContent.includes('明天')).map(e => e.className); const f2 = c.findIndex(x => / s2/.test(x)), l0 = c.map(x => / s[01]/.test(x)).lastIndexOf(true); return f2 < 0 || l0 < f2 ? true : c.map((x, i) => i + ':' + x.replace('oc ', '') + ':' + '').join(' | '); }); ok(ordR === true, 'admin list shows waiting and cooking orders before ready ones ' + ordR);
  // cancel at the same moment the kitchen moves it on
  await O.evaluate(() => document.querySelector('[data-cancel="asap1"]').click()); await sleep(400);
  await Promise.all([K3.evaluate(() => document.querySelector('[data-adv="asap1"]').dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 50, clientY: 50 }))), O.evaluate(() => document.querySelector('[data-cancel-ok="asap1"]').click())]);
  await sleep(4000);
  ok(await O.evaluate(async () => (await firebase.firestore().doc('stores/demo/orders/asap1').get()).data().st) === 4, 'cancel wins even if the kitchen tapped at the same moment');
  ok((await txt(K3, '#kgrid')).includes('已取消，不用做了'), 'kitchen shows the cancelled notice');
  await O.evaluate(async () => firebase.firestore().doc('stores/demo/orders/asap1').update({ st: 0, prevSt: firebase.firestore.FieldValue.delete() })); await sleep(2500);
  ok(await K3.evaluate(() => !document.querySelector('.kgone') && [...document.querySelectorAll('#kgrid > article')].some(c => c.textContent.includes('ASAP-1'))), 'restored order shows once, without the cancelled card');
  // staff page: online order notice stays until 知道了
  await seed('stores/demo/orders/onl1', enc({ no: 'A903', day: tzDay(), t: new Date(), st: 0, mode: 'dine', table: '3', pickL: '', name: '', phone: '', note: 'ONL-1', lines: [{ n: '滷肉飯', o: '', q: 1, s: 40, up: 0 }], total: 40 }));
  await sleep(5000);
  ok(await vis(PO, '#alert') && (await txt(PO, '#alertT')).includes('A903'), 'staff page keeps the online-order notice up');
  await PO.evaluate(() => document.getElementById('alertB').click()); await sleep(300);
  ok(!(await vis(PO, '#alert')), 'notice closes with 知道了');

  // 21. rule-change items: money owed after edits, refund on cancel, change table, staff orders while paused
  const fsGet = (id) => O.evaluate(async id => (await firebase.firestore().doc('stores/demo/orders/' + id).get()).data(), id);
  await seed('stores/demo/orders/pa1', enc({ no: 'A951', day: tzDay(), t: new Date(), st: 1, mode: 'dine', table: '4', pickL: '', name: '', phone: '', note: 'PA-1', lines: [{ n: '滷肉飯', o: '', q: 1, s: 40, up: 0 }], total: 40 }));
  await seed('stores/demo/orders/mv1', enc({ no: 'A952', day: tzDay(), t: new Date(), st: 1, mode: 'dine', table: '4', pickL: '', name: '', phone: '', note: 'MV-1', lines: [{ n: '滷肉飯', o: '', q: 1, s: 40, up: 0 }], total: 40 }));
  await sleep(2500); await O.evaluate(() => { document.body.dataset.tab = 'all'; });
  await O.evaluate(() => document.querySelector('[data-paid="pa1"]').click()); await sleep(2500);
  ok((await fsGet('pa1')).pa === 40, 'marking paid records the amount received');
  await O.evaluate(() => document.querySelector('[data-edit-o="pa1"]').click()); await sleep(400);
  await O.evaluate(() => document.querySelector('[data-lq="pa1|0|1"]').click()); await sleep(300);
  await O.evaluate(() => document.querySelector('[data-edit-done="pa1"]').click()); await sleep(2500);
  const owe1 = await O.evaluate(() => [...document.querySelectorAll('#ocards .oc')].find(c => c.querySelector('[data-paid="pa1"]'))?.querySelector('.warn.owe')?.textContent || '');
  ok(owe1.includes('補收 $40'), 'edited paid order asks to collect the difference: ' + owe1.trim());
  if (!owe1) console.log('DBG pa1', JSON.stringify(await fsGet('pa1')), await O.evaluate(() => [...document.querySelectorAll('#ocards .oc')].find(c => c.textContent.includes('PA-1'))?.innerText.slice(0, 300)), await txt(O, '#toast'));
  ok((await txt(O, '#paylist')).includes('補收'), 'checkout page lists the money still owed');
  await O.evaluate(() => document.querySelector('#ocards [data-settle="pa1"]')?.click()); await sleep(2500);
  ok((await fsGet('pa1')).pa === 80 && !(await O.evaluate(() => !!document.querySelector('#ocards [data-settle="pa1"]'))), '已補收 clears it');
  await O.evaluate(() => document.querySelector('[data-cancel="pa1"]').click()); await sleep(400);
  ok((await txt(O, '#ocards')).includes('已收 $80，取消後要退'), 'cancel confirm says how much to refund');
  await O.evaluate(() => document.querySelector('[data-cancel-ok="pa1"]').click()); await sleep(2500);
  ok((await txt(O, '#paylist')).includes('要退 $80'), 'cancelled paid order shows the refund on the checkout page');
  await O.evaluate(() => document.querySelector('#paylist [data-settle="pa1"]').click()); await sleep(2500);
  { const d = await fsGet('pa1'); ok(d.st === 4 && !d.paid && d.pa == null, '已退款 marks it unpaid'); if (!(d.st === 4 && !d.paid && d.pa == null)) console.log('DBG refund', JSON.stringify(d), await txt(O, '#toast'), (await txt(O, '#paylist')).slice(0, 200)); }
  // change table
  await O.evaluate(() => document.querySelector('[data-mv="mv1"]').click()); await sleep(400);
  const mvTo = await O.evaluate(() => { const s = document.getElementById('mvSel'); s.value = [...s.options].map(o => o.value).filter(v => v !== '4').pop(); const v = s.value; document.querySelector('[data-mv-ok="mv1"]').click(); return v; }); await sleep(2500);
  if ((await fsGet('mv1')).table !== mvTo) console.log('DBG mv', mvTo, await txt(O, '#toast'), await O.evaluate(() => [...document.querySelectorAll('#ocards .oc')].find(c => c.textContent.includes('MV-1'))?.innerText.slice(0, 200)));
  ok((await fsGet('mv1')).table === mvTo && (await txt(K3, '#kgrid')).includes(`內用 ${mvTo} 桌`), 'order moves to table ' + mvTo + ', kitchen sees it');
  // a customer cannot change the table or the amount received
  const cuW = await CF.evaluate(async () => { try { await firebase.firestore().doc('stores/demo/orders/mv1').update({ table: '1' }); return 'ok'; } catch (e) { return e.code; } });
  ok(cuW !== 'ok', 'customers cannot change the table: ' + cuW);
  // pause online orders: staff page still works
  await patchDoc('stores/demo', { accepting: false }); await sleep(1500);
  ok(await vis(PO, '#posPause') && !(await vis(PO, '#paused')), 'staff page says online is paused but keeps working');
  await addOne(PO, 'POS-PAUSED'); await sleep(300);
  await PO.evaluate(() => document.getElementById('send').click()); await sleep(4000);
  ok(await O.evaluate(async () => !(await firebase.firestore().collection('stores/demo/orders').where('note', '==', 'POS-PAUSED').get()).empty), 'staff can still send an order while online orders are paused');
  const cuP = await CF.evaluate(async () => { const db = firebase.firestore(); try { await db.collection('stores/demo/orders').add({ no: 'A999', day: '2026-12-25', t: firebase.firestore.FieldValue.serverTimestamp(), st: 0, mode: 'dine', table: '1', pickL: '', name: '', phone: '', note: 'X', lines: [{ n: 'a', q: 1, s: 1 }], total: 1 }); return 'ok'; } catch (e) { return e.code; } });
  ok(cuP !== 'ok', 'customers still blocked while paused: ' + cuP);
  await patchDoc('stores/demo', { accepting: true }); await sleep(1000);

  // 22. night batch: suspicious orders wait, notes, payment method, close of day, cancel log, timed pause, busy cap
  const nowMs = Date.now();
  await seed('stores/demo/orders/big1', enc({ no: 'A961', day: tzDay(), t: new Date(), st: 0, mode: 'take', table: '', pickL: '最快 12:00', name: '大單', phone: '0911222333', note: 'BIG-1', lines: [{ n: '滷肉飯', o: '', q: 30, s: 1200, up: 0 }], total: 1200 }));
  for (const [i, m] of [[1, 8], [2, 7], [3, 6], [4, 5], [5, 3], [6, 1]]) await seed('stores/demo/orders/bur' + i, enc({ no: 'A97' + i, day: tzDay(), t: new Date(nowMs - m * 60000), st: 0, mode: 'dine', table: '18', pickL: '', name: '', phone: '', note: 'BUR-' + i, lines: [{ n: '滷肉飯', o: '', q: 1, s: 40, up: 0 }], total: 40 }));
  await seed('stores/demo/orders/pm1', enc({ no: 'A981', day: tzDay(), t: new Date(), st: 1, mode: 'dine', table: '5', pickL: '', name: '', phone: '', note: 'PM-1', lines: [{ n: '滷肉飯', o: '', q: 1, s: 40, up: 0 }], total: 40 }));
  await sleep(3000);
  const kt = await txt(K3, '#kgrid');
  const khold = await K3.evaluate(() => [...document.querySelectorAll('#kgrid .khold')].map(c => c.textContent).join(' || '));
  ok(khold.includes('A961') && (await txt(O, '#ocards')).includes('外帶金額比較大'), 'big takeout waits for staff, with a reason (kitchen shows it to confirm)');
  ok(kt.includes('BUR-5') && khold.includes('A976') && !khold.includes('A975') && (await txt(O, '#ocards')).includes('18 號桌 10 分鐘內第 6 張'), 'sixth order from one table in 10 minutes waits for staff');
  await K3.evaluate(() => document.querySelector('.khold [data-adv="big1"]').dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 700, clientY: 100 }))); await sleep(2500);
  ok((await fsGet('big1')).st === 1 && !(await K3.evaluate(() => !!document.querySelector('.khold [data-adv="big1"]'))), 'kitchen can confirm a held order and it starts');
  // notes are shorter
  ok(await CF.evaluate(() => { const n = document.getElementById('onote'); return !n || n.maxLength === 60; }), 'order note limited to 60 characters');
  // payment method + who cancelled
  await O.evaluate(() => document.querySelector('[data-pm="other"]').click()); await sleep(200);
  await O.evaluate(() => document.querySelector('[data-paid="pm1"]').click()); await sleep(2500);
  { const d = await fsGet('pm1'); ok(d.paid && d.pm === 'other' && d.pa === 40, 'payment method saved with the payment'); }
  await O.evaluate(() => document.querySelector('[data-pm="cash"]').click()); await sleep(200);
  await O.evaluate(() => document.querySelector('[data-cancel="bur3"]').click()); await sleep(300); await O.evaluate(() => document.querySelector('[data-cancel-ok="bur3"]').click()); await sleep(2500);
  { const d = await fsGet('bur3'); ok(d.st === 4 && d.cby === 'owner@example.com' && d.cat, 'cancel records who and when'); }
  const forge = await O.evaluate(async () => { try { await firebase.firestore().doc('stores/demo/orders/bur2').update({ st: 4, cby: 'someone@else.com', cat: firebase.firestore.FieldValue.serverTimestamp() }); return 'ok'; } catch (e) { return e.code; } });
  ok(forge !== 'ok', 'cannot write someone else as the canceller: ' + forge);
  // close of day
  await O.evaluate(() => { document.getElementById('closebox').open = true; const f = document.getElementById('clFloat'); f.value = '500'; f.dispatchEvent(new Event('input', { bubbles: true })); const d = document.getElementById('clDrawer'); d.value = '500'; d.dispatchEvent(new Event('input', { bubbles: true })); }); await sleep(400);
  const cd = await txt(O, '#closeDiff'); ok(/現金(多|少) \$\d+|剛好/.test(cd), 'close of day shows the cash difference: ' + cd.slice(0, 60));
  ok((await txt(O, '#closeSum')).includes('已收其他') && (await txt(O, '#closeSum')).includes('還沒收款'), 'close of day lists cash, other and unpaid');
  await O.evaluate(() => document.getElementById('clSave').click()); await sleep(2000);
  { const dd = await getDoc('stores/demo/days/' + tzDay()); ok(dd && dd.fields.close && dd.fields.close.mapValue.fields.drawer, 'close-of-day record saved'); }
  // timed pause
  await O.evaluate(() => document.getElementById('acc').click()); await sleep(300);
  ok(await vis(O, '#accOpts'), 'pause asks for how long');
  await O.evaluate(() => document.querySelector('[data-pause="30"]').click()); await sleep(2000);
  { const sd = await getDoc('stores/demo'); ok(sd.fields.accepting.booleanValue === false && sd.fields.pu, 'paused with a resume time'); }
  ok((await txt(O, '#acc')).includes('自動恢復'), 'button shows when it resumes');
  await patchDoc('stores/demo', { pu: new Date(Date.now() - 60000) }); await sleep(3000);
  { const sd = await getDoc('stores/demo'); ok(sd.fields.accepting.booleanValue === true, 'timed pause resumes by itself'); }
  // too many waiting: takeout online orders pause
  await patchDoc('stores/demo', { cap: 3 }); await seed('stores/demo/hb/live', enc({ at: new Date(), m: 20, n: 9 }));
  const CB = await mk(); await CB.goto(U('s=demo')); await sleep(1800);
  await CB.evaluate(() => document.querySelector('[data-mode=take]').click()); await sleep(200);
  await addOne(CB, 'CAP-1'); await sleep(300);
  await CB.evaluate(() => document.getElementById('barbtn').click()); await sleep(300);
  await CB.evaluate(() => { const n = document.getElementById('cname'); if (n) { n.value = '測'; n.dispatchEvent(new Event('input', { bubbles: true })); } const p = document.getElementById('cphone'); if (p) { p.value = '0912000111'; p.dispatchEvent(new Event('input', { bubbles: true })); } document.getElementById('send').click(); }); await sleep(1500);
  ok((await CB.$eval('#err', e => e.textContent).catch(() => '')).includes('單子比較多'), 'takeout pauses when too many orders are waiting');
  await patchDoc('stores/demo', { cap: 0 });

  // 7. XSS attempt via menu art/name by owner
  await O.evaluate(async () => { const db = firebase.firestore(); const s = (await db.doc('stores/demo').get()).data(); s.menu.push({ id: 'zz', c: 'side', n: '<img src=x onerror=window.__x=1>', p: 10, a: { t: 'bowl', a: '"><script>window.__x=1</script>' } }); await db.doc('stores/demo').update({ menu: s.menu }); });
  await sleep(1200);
  ok(!(await Cu.evaluate(() => window.__x)), 'no XSS from menu data');
  ok(await Cu.$('.item[data-id=zz]') !== null, 'weird item rendered safely');

  console.log('ERRORS', errs.filter(e => !/permission|PERMISSION|Missing or insufficient/.test(e)).slice(0, 10));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await browser.close(); srv.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
