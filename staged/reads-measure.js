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
const PATCH = `;(function(){const W=window;W.__R={n:0,by:{}};const add=(k,v)=>{W.__R.n+=v;W.__R.by[k]=(W.__R.by[k]||0)+v;};
const F=firebase.firestore,D=F.DocumentReference.prototype,Q=F.Query.prototype,T=F.Transaction.prototype;
const key=r=>(r.path||((r._query||r._delegate&&r._delegate._query||{}).path||{}).segments?.join('/')||'q').replace(/orders\\/[^/]+$/,'orders/*').replace(/pts\\/.+/,'pts/*');
const dOn=D.onSnapshot;D.onSnapshot=function(...a){const self=this;let last;const i=a.findIndex(x=>typeof x==='function'||(x&&typeof x.next==='function'));if(i>=0){const f=a[i],cb=typeof f==='function'?f:f.next.bind(f);const w=s=>{if(!s.metadata.fromCache){const j=JSON.stringify(s.data()||null);if(j!==last){last=j;add('listen '+key(self),1);}}return cb(s);};a[i]=typeof f==='function'?w:{...f,next:w};}return dOn.apply(this,a);};
const qOn=Q.onSnapshot;Q.onSnapshot=function(...a){let first=true;const i=a.findIndex(x=>typeof x==='function'||(x&&typeof x.next==='function'));if(i>=0){const f=a[i],cb=typeof f==='function'?f:f.next.bind(f);const w=s=>{if(!s.metadata.fromCache){const c=s.docChanges().filter(x=>!x.doc.metadata.hasPendingWrites).length;const v=first?Math.max(1,s.size):c;if(v)add('listen query',v);first=false;}return cb(s);};a[i]=typeof f==='function'?w:{...f,next:w};}return qOn.apply(this,a);};
const dG=D.get;D.get=function(...a){add('get '+key(this),1);return dG.apply(this,a);};
const qG=Q.get;Q.get=function(...a){return qG.apply(this,a).then(s=>{add('get query',Math.max(1,s.size));return s;});};
const tG=T.get;T.get=function(r){add('tx '+key(r),1);return tG.call(this,r);};})();`;
(async () => {
  await new Promise(r => srv.listen(PORT, r));
  await fetch(`http://127.0.0.1:8080/emulator/v1/projects/${PROJ}/databases/(default)/documents`, { method: 'DELETE' });
  await seed('admins/admin@example.com', { at: { stringValue: 'x' } });
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const mk = async (w = 390, h = 844) => { const ctx = await browser.createBrowserContext(); const p = await ctx.newPage(); await p.setViewport({ width: w, height: h });
    await p.setRequestInterception(true); p.on('request', async q => { if (q.url().includes('firebase-firestore-compat.js')) { const b = fs.readFileSync(ROOT + '/vendor/firebase-firestore-compat.js', 'utf8'); q.respond({ status: 200, contentType: 'text/javascript', body: b + PATCH }); } else q.continue(); }); return p; };
  const A = await mk(1280, 900); await A.goto(U('v=platform')); await sleep(800); await signIn(A, 'admin@example.com'); await sleep(1000);
  await A.type('#p-id', 'demo'); await A.type('#p-name', '好日子麵館'); await A.type('#p-owners', 'owner@example.com'); await A.click('#pAdd'); await sleep(1500);
  await patchDoc('stores/demo', { open: '00:00', close: '23:59' });
  const O = await mk(1280, 900); await O.goto(U('s=demo&v=admin')); await sleep(800); await signIn(O, 'owner@example.com'); await sleep(2500);
  const K = await mk(1280, 800); await K.goto(U('s=demo&v=kitchen')); await sleep(800); await signIn(K, 'owner@example.com'); await sleep(2500);
  const N = +(process.argv[2] || 10), C = [];
  for (let i = 0; i < N; i++) { const c = await mk(); await c.goto(U('s=demo&t=' + (i % 9 + 1))); C.push(c); }
  await sleep(4000);
  const snap = async () => { const all = [['admin', O], ['kitchen', K], ...C.map((c, i) => ['c' + i, c])]; const r = {}; for (const [n, p] of all) r[n] = await p.evaluate(() => JSON.parse(JSON.stringify(window.__R || { n: 0, by: {} }))); return r; };
  const base = await snap();
  const t0 = Date.now(); const ORDERS = +(process.argv[3] || 10);
  for (let k = 0; k < ORDERS; k++) {
    const c = C[k % N];
    await c.evaluate(() => [...document.querySelectorAll('.item[data-id]:not([disabled])')][0].click()); await sleep(250); await pickAll(c);
    await c.evaluate(() => { document.getElementById('add').click(); document.querySelectorAll('[data-close]').forEach(b => b.click()); }); await sleep(300);
    await c.evaluate(() => document.getElementById('send').click()); await sleep(2500);
    // kitchen moves an older order on, as in a real rush
    await K.evaluate(() => { const b = document.querySelector('#kgrid [data-adv]'); b && b.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: Math.random() * 900, clientY: Math.random() * 700 })); }); await sleep(2500);
  }
  await sleep(65000); // one heartbeat / wait refresh cycle
  const end = await snap(), mins = (Date.now() - t0) / 60000;
  let tot = 0; const per = {}, by = {};
  for (const k of Object.keys(end)) { const d = end[k].n - base[k].n; per[k] = d; tot += d; for (const [b, v] of Object.entries(end[k].by)) { const dv = v - (base[k].by[b] || 0); if (dv) by[(k.startsWith('c') ? 'customer ' : k + ' ') + b] = (by[(k.startsWith('c') ? 'customer ' : k + ' ') + b] || 0) + dv; } }
  const initial = Object.values(base).reduce((a, x) => a + x.n, 0);
  console.log(JSON.stringify({ customers: N, orders: ORDERS, minutes: +mins.toFixed(1), initialLoad: initial, during: tot, perOrder: +(tot / ORDERS).toFixed(1), per, by }, null, 1));
  await browser.close(); srv.close(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
