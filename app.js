/*! © 2026 點點單 版權所有。未經書面同意，不得重製、修改或散布本程式碼。第三方元件授權見 THIRD-PARTY-NOTICES.txt */
/* 線上點餐平台：客人點餐、店家後台、廚房畫面、平台管理 */
(() => {
'use strict';
const CFG = window.APP_CONFIG || {};
/* 搬家用：舊網址的 config.js 填 moveTo（例如 https://新網址/），舊的 QR 立牌掃了會自動帶到新網址，桌號不變 */
if (/^https:\/\//.test(CFG.moveTo || '') && !location.href.startsWith(CFG.moveTo)) { location.replace(CFG.moveTo + location.search + location.hash); return; }
if (CFG.hostName) document.querySelectorAll('.hostn').forEach(e => { e.textContent = CFG.hostName; });
const Q = new URLSearchParams(location.search.replace(/&amp;/gi, '&')); /* 有些聊天軟體會把 & 變成 &amp; */
const SID = (Q.get('s') || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 30);
const VIEW = Q.get('v') || '';
const EMU = Q.get('emu') === '1';

firebase.initializeApp(CFG.firebase);
const db = firebase.firestore(), auth = firebase.auth();
if (EMU) { db.useEmulator('127.0.0.1', 8080); auth.useEmulator('http://127.0.0.1:9099', { disableWarnings: true }); }
const FV = firebase.firestore.FieldValue, TS = firebase.firestore.Timestamp;

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const clone = x => JSON.parse(JSON.stringify(x));
const tzDay = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const dayStart = s => new Date(s + 'T00:00:00+08:00');
function dayAdd(d, k) { return tzDay(new Date(dayStart(d).getTime() + k * 864e5 + 12 * 36e5)); }
const toMs = t => t && t.toMillis ? t.toMillis() : (typeof t === 'number' ? t : Date.now());
const toMin = s => { const [a, b] = String(s || '0:0').split(':').map(Number); return (a || 0) * 60 + (b || 0); };
const money = n => '$' + Math.round(n || 0).toLocaleString();
const WDN = '日一二三四五六';
/* 台北時間的「現在幾分、星期幾」，不看客人手機的時區 */
function tpParts(d = new Date()) { const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' }).formatToParts(d); const g = t => (p.find(x => x.type === t) || {}).value; return { min: (+g('hour') % 24) * 60 + (+g('minute') || 0), wd: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(g('weekday')) }; }
const okHM = v => /^\d{1,2}:\d{2}$/.test(String(v || ''));
/* 某個星期幾的營業時段（分鐘），結束比開始早就是跨夜 */
/* 特別休假：stores.cfg.hol＝[{ f:'2027-02-05', t:'2027-02-09' }]，那幾天當成公休 */
const okDay = v => /^20\d\d-\d\d-\d\d$/.test(v) && !isNaN(dayStart(v)) && tzDay(dayStart(v)) === v;
const holL = () => (Array.isArray(STORE?.cfg?.hol) ? STORE.cfg.hol : []).filter(h => h && okDay(h.f) && okDay(h.t) && h.f <= h.t).slice(0, 40).sort((a, b) => a.f < b.f ? -1 : 1);
const holOn = d => holL().find(h => h.f <= d && d <= h.t);
const wdOf = d => new Date(d + 'T12:00:00Z').getUTCDay();
/* 休完之後第一個有營業的日子（避開每週公休和接著的休假） */
const reopen = d => { for (let i = 1; i < 120; i++) { const x = dayAdd(d, i); if (!holOn(x) && !(STORE.off || []).includes(wdOf(x))) return x; } return ''; };
const dayT = d => { const w = wdOf(d), m = `${+d.slice(5, 7)}/${+d.slice(8, 10)}`; return LANG === 'en' ? `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][w]} ${m}` : LANG === 'ja' ? `${m}（${'日月火水木金土'[w]}）` : `${m}（${WDN[w]}）`; };
const holT = h => { const r = reopen(h.t), a = h.f === h.t ? dayT(h.f) : `${dayT(h.f)}${LANG === 'en' ? ' – ' : '～'}${dayT(h.t)}`; return T('{a}休息', { a }) + (r ? T('，{c}開始營業', { c: dayT(r) }) : ''); };
/* 客人和後台要看到的：正在休的，或 14 天內要休的 */
const holNext = () => { const t = tzDay(), e = dayAdd(t, 14); return holL().find(h => h.t >= t && h.f <= e); };
function daySegs(wd, day) {
  if (day && holOn(day)) return [];
  wd = ((wd % 7) + 7) % 7; if ((STORE.off || []).includes(wd)) return [];
  return [[STORE.open, STORE.close], [STORE.open2, STORE.close2]].filter(([a, b]) => okHM(a) && okHM(b)).map(([a, b]) => { const x = toMin(a); let y = toMin(b); if (y <= x) y += 1440; return [x, y]; });
}
function hoursTxt() { const off = (STORE.off || []).slice().sort(), W = LANG === 'en' ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] : LANG === 'ja' ? '日月火水木金土' : WDN; return `${STORE.open}–${STORE.close}${okHM(STORE.open2) && okHM(STORE.close2) ? `、${STORE.open2}–${STORE.close2}` : ''}${off.length ? T('・每週{d}公休', { d: off.map(i => W[i]).join(LANG === 'en' ? ', ' : '、') }) : ''}`; }
/* 「今天」：跨夜營業的店，過了午夜到打烊後 1 小時內還算前一天，售完和剩幾份才不會半夜 12 點就重來 */
let SDC = null;
function sday() {
  const t = nowS(); if (SDC && SDC.s === STORE && t - SDC.t < 5000 && t >= SDC.t) return SDC.d;
  const d = new Date(t), c = tzDay(d), { min, wd } = tpParts(d);
  const v = STORE && min < 780 && daySegs(wd - 1, dayAdd(c, -1)).some(([, y]) => y > 1440 && min < y - 1440 + 60) ? dayAdd(c, -1) : c;
  SDC = { s: STORE, t, d: v }; return v;
}
/* 每道菜今天剩幾份：stores.lim = { d:哪一天, c:用哪天的計數器, q:{菜:今天總共可賣幾份，-1＝售完}, l:{菜:設定當下剩幾份}, t }
   賣掉幾份記在當天的單號計數器 counters/{day}.s，下單本來就會讀寫那一份，所以客人下單不會多花讀取次數。 */
let LO = null; /* 客人端：店家心跳帶來的剩餘數 */
const LIM = () => { const l = STORE && STORE.lim; return l && l.q && l.d === sday() ? l : null; };
const useOf = l => [l.i, ...(l.sub || []).map(x => x.i)]; /* 這一行會用掉哪些菜（套餐裡的也算） */
const soldQ = (id, day) => { let n = 0; (OWNV ? ORD : POSL || []).forEach(o => { if (o.day === day && o.st !== 4) o.lines.forEach(l => { n += useOf(l).filter(i => i === id).length * l.q; }); }); return n; };
/* 剩幾份：沒有限量回傳 null */
function leftOf(id) {
  const l = LIM(); if (!l || !(id in l.q)) return null; const q = +l.q[id]; if (q < 0) return 0;
  if (OWNV ? ORDREADY : POSL) return Math.max(0, q - soldQ(id, l.c));
  if (LO && LO.d === l.d && LO.at > (+l.t || 0) && id in LO.m) return Math.max(0, LO.m[id]);
  return l.l && Number.isFinite(+l.l[id]) ? Math.max(0, +l.l[id]) : null;
}
/* 牛肉、豬肉產地：食藥署規定餐廳要標（屠宰的國家）。存在每道菜的 beef、pork；填「無」表示確定沒有 */
const MEAT = [['beef', '牛肉'], ['pork', '豬肉']];
/* 素食、過敏原：店家自己標的（m.vg、m.al），不猜 */
const VEG = [['v', '全素'], ['e', '蛋素'], ['m', '奶素'], ['em', '蛋奶素'], ['o', '五辛素']], VEGT = { en: { v: 'Vegan', e: 'Vegetarian (egg)', m: 'Vegetarian (milk)', em: 'Vegetarian (egg & milk)', o: 'Vegetarian (with garlic/onion)' }, ja: { v: 'ヴィーガン', e: '卵ベジタリアン', m: '乳ベジタリアン', em: '卵・乳ベジタリアン', o: '五葷ベジタリアン' } };
const ALG = [['sh', '蝦蟹'], ['fi', '魚'], ['pn', '花生'], ['nt', '堅果'], ['se', '芝麻'], ['mk', '奶'], ['eg', '蛋'], ['gl', '麵粉（麩質）'], ['so', '黃豆'], ['mg', '芒果'], ['su', '亞硫酸鹽']], ALGT = { en: { sh: 'shellfish', fi: 'fish', pn: 'peanut', nt: 'tree nuts', se: 'sesame', mk: 'milk', eg: 'egg', gl: 'wheat/gluten', so: 'soy', mg: 'mango', su: 'sulfites' }, ja: { sh: 'えび・かに', fi: '魚', pn: '落花生', nt: 'ナッツ', se: 'ごま', mk: '乳', eg: '卵', gl: '小麦', so: '大豆', mg: 'マンゴー', su: '亜硫酸塩' } };
const vgOf = m => VEG.some(v => v[0] === m.vg) ? m.vg : '', alOf = m => Array.isArray(m.al) ? ALG.map(a => a[0]).filter(k => m.al.includes(k)) : [];
/* 選項也可以標：o.al 含什麼、o.nv 這個選項是葷的。客人選了過敏、只看素食、或這道菜標了素食時，在選項上寫出來 */
const oAl = o => Array.isArray(o.al) ? ALG.map(a => a[0]).filter(k => o.al.includes(k)) : [], oNo = { v: ['eg', 'mk', 'sh', 'fi'], o: ['eg', 'mk', 'sh', 'fi'], e: ['mk', 'sh', 'fi'], m: ['eg', 'sh', 'fi'], em: ['sh', 'fi'] };
function oTag(m, o) {
  const v = vgOf(m), A = [...AVOID(), ...(oNo[v] || [])], L = oAl(o).filter(k => A.includes(k)), w = [o.nv && (v || VGF()) ? T('葷的') : '', L.length ? T('含有{x}', { x: esc(L.map(k => alT(k, LANG)).join(LANG === 'en' ? ', ' : '、')) }) : ''].filter(Boolean);
  return w.length ? `<small class="need">${w.join(LANG === 'en' ? ' · ' : '、')}</small>` : '';
}
const oPm = (o, l) => [o.nv ? (l === 'en' ? 'not vegetarian' : l === 'ja' ? '肉・魚など' : '葷') : '', ...oAl(o).map(k => (l === 'en' ? 'contains ' : l === 'ja' ? '含む：' : '含') + alT(k, l))].filter(Boolean).join(l === 'en' ? ', ' : '、');
const vgT = (k, l) => (VEGT[l] || {})[k] || VEG.find(v => v[0] === k)?.[1] || '', alT = (k, l) => (ALGT[l] || {})[k] || ALG.find(a => a[0] === k)?.[1] || '';
const NOMEAT = /^(無|沒有|没有|-)$/;
const orgOf = (m, k) => { const v = typeof m[k] === 'string' ? m[k].trim() : ''; return NOMEAT.test(v) ? '' : v; };
const CTRY = {
  en: { '台灣': 'Taiwan', '臺灣': 'Taiwan', '澳洲': 'Australia', '美國': 'USA', '紐西蘭': 'New Zealand', '加拿大': 'Canada', '日本': 'Japan', '丹麥': 'Denmark', '西班牙': 'Spain', '荷蘭': 'Netherlands', '匈牙利': 'Hungary', '法國': 'France', '英國': 'UK', '芬蘭': 'Finland', '瑞典': 'Sweden', '巴拉圭': 'Paraguay', '尼加拉瓜': 'Nicaragua', '巴拿馬': 'Panama', '哥斯大黎加': 'Costa Rica', '宏都拉斯': 'Honduras', '豬油': 'lard', '、': ', ', '：': ': ', '（': ' (', '）': ')' },
  ja: { '台灣': '台湾', '臺灣': '台湾', '澳洲': 'オーストラリア', '美國': 'アメリカ', '紐西蘭': 'ニュージーランド', '加拿大': 'カナダ', '丹麥': 'デンマーク', '西班牙': 'スペイン', '荷蘭': 'オランダ', '匈牙利': 'ハンガリー', '法國': 'フランス', '英國': 'イギリス', '芬蘭': 'フィンランド', '瑞典': 'スウェーデン', '巴拉圭': 'パラグアイ', '尼加拉瓜': 'ニカラグア', '巴拿馬': 'パナマ', '哥斯大黎加': 'コスタリカ', '宏都拉斯': 'ホンジュラス', '豬油': 'ラード' }
};
const ORGW = { zh: ['牛肉產地', '豬肉產地', '（每道菜都有寫）'], en: ['Beef origin', 'Pork origin', ' (shown on each dish)'], ja: ['牛肉の原産地', '豚肉の原産地', '（各料理に表示）'] };
const orgT = (s, l) => Object.entries(CTRY[l] || {}).reduce((a, [k, v]) => a.split(k).join(v), s);
const orgSrc = i => [...new Set(STORE.menu.map(m => orgOf(m, MEAT[i][0])).filter(Boolean))];
const orgTag = (m, i, l) => `${ORGW[l][i]}${l === 'en' ? ': ' : '：'}${orgT(orgOf(m, MEAT[i][0]), l)}`;
/* 整家店的產地；不只一種來源時，每道菜旁邊也要寫 */
const orgAll = l => MEAT.map((_, i) => { const s = orgSrc(i); return s.length ? `${ORGW[l][i]}${l === 'en' ? ': ' : '：'}${s.map(x => orgT(x, l)).join(l === 'en' ? ', ' : '、')}${s.length > 1 ? ORGW[l][2] : ''}` : ''; }).filter(Boolean);
const orgLines = (m, l, all) => MEAT.map((_, i) => i).filter(i => orgOf(m, MEAT[i][0]) && (all || orgSrc(i).length > 1)).map(i => orgTag(m, i, l));
/* 從菜名、介紹和選項猜有沒有牛肉、豬肉，只用來提醒店家，不會自己填 */
const BEEFY = /牛(?!奶|乳|蒡|油|軋|肝菌|番茄|蕃茄|角|仔褲|舌餅|頭牌)|半筋半肉|沙朗|菲力|肋眼|丁骨|紐約客|安格斯/, PORKY = /豬|豚|肉|排骨|[貢摃]丸|福州丸|[香臘粉生脆]腸|臘味|燒臘|三寶|五花|叉燒|東坡|回鍋|培根|火腿|熱狗|餃|煎包|鍋貼|[餛餫]飩|雲吞|抄手|扁食|獅子頭|大腸|四神|肝連|嘴邊|骨仔|腰[子花]|黑白切|腿庫|蹄膀|里[肌脊]|松[阪板]|小籠包|湯包|燒賣|炸醬|麻婆|螞蟻上樹|打拋(?!雞)|魚香|米糕|油飯|碗粿|粽|胡椒餅|潤餅|擔仔|切仔|鹹粥|鹹湯圓|酸辣湯|大滷|木須|廣東粥|客家小炒|什錦|[刈割]包/;
const orgWord = (s, k) => k === 'beef' ? BEEFY.test(s.replace(/蝸牛|水牛城/g, '')) : PORKY.test(s.replace(/雞[捲卷]/g, '豬').replace(/半筋半肉|肉桂|果肉|[蟹蝦蛤蚵魚]肉|牛五花|紅豆粽|鹼粽|紫米糕|[雞牛羊鴨鵝](腿|胸)?肉?(絲|羹|片|丸|丁|排(?!骨))?/g, ' ').replace(/魚肉?(羹|片|丸)/g, ' ')); /* 先拿掉雞肉絲、魚丸、蝦肉這類，剩下還有「肉」「餃」就當作可能有豬肉：多提醒比漏掉好 */
const orgSure = (m, k) => !/素|植物肉|未來肉|蔬食/.test(m.n) && orgWord([m.n, m.d || '', ...gsOf(m).flatMap(g => g.o.map(o => o.n))].join(' '), k);
/* 分類叫「水餃」、菜名只寫「韭菜」時也提醒，但不自動填 */
const orgGuess = (m, k) => orgSure(m, k) || (!/素|植物肉|未來肉|蔬食/.test(m.n) && orgWord(STORE.cats.find(c => c.id === m.c)?.n || '', k));
const orgMiss = k => STORE.menu.filter(m => !String(m[k] || '').trim() && orgGuess(m, k));
const flagOut = m => !!m.out && (!m.outD || m.outD === sday());
/* 不同時段供應：stores.parts = [{ id, n 名稱, f 開始, t 結束, c:[分類], m:[菜] }]。沒放進任何時段的菜，整天都有。
   內用看現在幾點，外帶看客人選的取餐時間；店員點餐和後台不擋 */
const partsOf = m => (STORE.parts || []).filter(p => p.c.includes(m.c) || p.m.includes(m.id));
const partT = p => `${p.f}–${p.t}`, partTxt = m => partsOf(m).map(p => `${TX(p.n)} ${partT(p)}`.trim()).join(LANG === 'en' ? ', ' : '、');
const inPart = (p, min, more = 0, incl = false) => { const a = toMin(p.f); let b = toMin(p.t), x = min; if (b <= a) b += 1440; if (x < a) x += 1440; return x < b + more || (incl && x === b); };
let SMC = null;
function serveAt() {
  const t = nowS(); if (SMC && SMC.s === STORE && SMC.m === S.mode && SMC.p === S.pick && t - SMC.t < 5000 && t >= SMC.t) return SMC.r;
  let r = { min: tpParts(new Date(t)).min, pick: false };
  if (S.mode === 'take') { fixPick(); const L = slots(), v = L.includes(S.pick) ? S.pick : L[0], k = v && v.match(/(\d{1,2}):(\d{2})/); if (k) r = { min: +k[1] * 60 + +k[2], pick: true }; }
  SMC = { s: STORE, m: S.mode, p: S.pick, t, r }; return r;
}
const offP = (m, more = 0) => { const P = partsOf(m); if (!P.length) return false; const { min, pick } = serveAt(); return !P.some(p => inPart(p, min, pick ? 0 : more, pick)); };
const offT = (m, more) => !POS && !OWNV && offP(m, more);
const outNow = m => flagOut(m) || leftOf(m.id) === 0;
const isOut0 = m => outNow(m) || offT(m);
const isOut = m => isOut0(m) || reqOut(m);
const goneC = m => outNow(m) || offT(m, 10); /* 已經放進購物車的，時段剛過 10 分鐘內還可以送出 */
/* 選項今天售完有兩個地方：o.x（舊的，存在菜單裡，只有老闆能改）和 lim.q['opt-代碼']＝-1（店員也能改） */
const optKey = (gid, n) => { let h = 2166136261; for (const c of gid + '|' + n) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return 'opt-' + (h >>> 0).toString(16).padStart(8, '0'); };
const optRow = k => { if (!/^opt-[0-9a-f]{8}$/.test(k)) return null; for (const g of Object.values(GR)) { const o = g.o.find(o => optKey(g.id, o.n) === k); if (o) return { g, o, n: o.n }; } return null; };
const limItem = k => B(k) || optRow(k); /* 菜或選項；都不是就是已經刪掉的 */
const oX = o => !!o.x && o.x === sday();
const oOut = o => { if (oX(o)) return true; const l = LIM(); if (!l || !Object.keys(l.q).some(k => k.startsWith('opt-'))) return false; const g = Object.values(GR).find(g => g.o.includes(o)); return !!g && l.q[optKey(g.id, o.n)] < 0; };
const cartIds = l => [l.id, ...setP(l).map(x => x.i)];
const inCartQ = (id, skip = -1) => allC().reduce((a, l, i) => a + (i !== skip ? cartIds(l).filter(x => x === id).length * l.q : 0), 0);
/* 這一行裡超過剩餘數的那道菜 */
const overIn = l => cartIds(l).find(id => { const k = leftOf(id); return k !== null && inCartQ(id) > k; });
/* 正在選的這份（含套餐）最多還能點幾份 */
const maxQ = (l, skip) => Math.min(99, ...[...new Set(cartIds(l))].map(id => { const k = leftOf(id); return k === null ? 99 : Math.floor((k - inCartQ(id, skip)) / cartIds(l).filter(x => x === id).length); }));
/* 購物車加起來超過剩餘數的第一道菜 */
const overLim = () => { for (const l of allC()) { const id = overIn(l); if (id) return { m: B(id), k: leftOf(id) }; } return null; };
const DEMO = SID === (CFG.demoStore || 'demo');
let HB = null, HBW = null, hbPolled = 0;
/* 省讀取：客人端不一直聽心跳，開頁、每 2 分鐘（畫面開著時）和送單前各讀一次；等候時間也放在心跳裡 */
async function pollHb() { try { const h = await db.doc(`stores/${SID}/hb/live`).get(); const d = h.exists ? h.data() : {}; HB = d.at ? toMs(d.at) : 0; HBW = Number.isFinite(d.m) && d.at ? { m: d.m, n: d.n || 0, at: d.at } : null; hbPolled = Date.now();
  const was = LO && LO.k; if (typeof d.lo === 'string' && d.at) { LO = { k: d.ld + '|' + d.lo, d: String(d.ld || ''), at: toMs(d.at), m: {} }; d.lo.split(',').forEach(x => { const [i, v] = x.split(':'); if (i && Number.isFinite(+v)) LO.m[i] = +v; }); }
  if (LO && LO.k !== was && STORE && !OWNV && LIM()) { renderMenu(); softCart(); }
} catch (e) { } if (STORE && !OWNV) renderHeroC(); }
/* 手機時鐘可能不準：用網站回應的 Date 標頭估計誤差（不花資料庫額度） */
let SKEW = 0;
const nowS = () => Date.now() + SKEW;
async function syncClock() { try { const t0 = Date.now(), r = await fetch('config.js?clk=' + t0, { method: 'HEAD', cache: 'no-store' }), t1 = Date.now(), d = Date.parse(r.headers.get('date') || ''); if (d && t1 - t0 < 4000) { const k = d + 500 - (t0 + t1) / 2; SKEW = Math.abs(k) > 5000 ? k : 0; } } catch (e) { } }
const CLK = SID ? syncClock() : Promise.resolve();
const pauseOver = () => STORE.pu && nowS() > toMs(STORE.pu); /* 定時暫停：時間到自動恢復 */
const busyTxt = () => T('現在單子比較多，外帶線上單先暫停一下，請稍後再試或到櫃台點。') + (+STORE.tables > 0 ? T('內用可以照常點。') : '');
const BUSY = () => !POS && S.mode === 'take' && +STORE.cap > 0 && HBW && HBW.n >= +STORE.cap; /* 待做太多：先停外帶線上單 */
const PAUSED = () => !POS && STORE.accepting === false && !pauseOver(); /* 暫停線上接單只擋客人，店員點餐照常 */
const offlineNow = () => !DEMO && HB !== null && nowS() - HB > 330000; /* 心跳每 2 分鐘，客人每 2 分鐘讀一次 */
const base = location.origin + location.pathname;
const link = (sid, extra = '') => `${base}?s=${encodeURIComponent(sid)}${extra}${EMU ? '&emu=1' : ''}`;
/* 外文菜單：客人手機不是中文時自動切英文／日文，也可以自己切。
   畫面上的字用 T()；菜名、選項用 TX()：先看店家自己填的翻譯，再看內建常見詞，都沒有就顯示中文。送到廚房的單一律是中文。 */
const POS = VIEW === 'pos';
const LANGS = ['zh', 'en', 'ja'];
let LANG = 'zh';
if (SID && !VIEW) { try { const s = localStorage.getItem('dd-lang'); if (LANGS.includes(s)) LANG = s; else { const ls = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'zh']; if (!ls.some(l => /^zh/i.test(l))) LANG = ls.some(l => /^ja/i.test(l)) ? 'ja' : 'en'; } } catch (e) { } }
const I18N = {
  en: {
    '營業中': 'Open now', '休息中': 'Closed', '休息中，外帶可先預約': 'Closed · takeout pre-orders OK', '・每週{d}公休': ' · Closed every {d}', '{a}休息': 'Closed {a}', '，{c}開始營業': ', open again {c}',
    '內用': 'Dine in', '外帶自取': 'Takeout', '內用 · {n} 號桌': 'Dine in · Table {n}', '外帶自取 · 今天和明天都沒有可取餐的時間': 'Takeout · no pickup times today or tomorrow',
    '外帶自取 · 預約 {t} 取餐': 'Takeout · pickup at {t}', '外帶自取 · 最快 {t} 可取餐': 'Takeout · ready from {t}', '現場': 'Now', '明天': 'Tomorrow', '最快 {t}': 'Earliest {t}',
    '現在點，大約 {m} 分鐘可以好': 'Order now, ready in about {m} min', '（前面還有 {n} 張單）': ' ({n} orders ahead)',
    '店家的接單畫面現在沒有開，線上點餐可能沒人看到。請直接到櫃台點餐。': 'The shop is not watching online orders right now. Please order at the counter.',
    '店家目前暫停線上接單，可以先看菜單，請稍後再點或直接找店員。': 'Online ordering is paused. You can browse the menu, or order with the staff.',
    '搜尋餐點，例如 牛肉麵': 'Search, e.g. beef noodles', '隱私權政策': 'Privacy', '服務條款': 'Terms', '大字': 'Large text',
    '網路有點慢，連上後會自動通知店員；急的話請直接跟店員說': 'Slow connection. We will notify the staff once you are back online. If urgent, please ask them directly.', '加料和選項沒有標的不代表沒有，吃素或過敏請先問店員': 'Unmarked add-ons may still contain it. If you are vegetarian or have allergies, please ask the staff first.', '已通知店員': 'Staff notified', '我要結帳': 'Bill, please', '加水、餐具': 'Water / utensils', '請店員過來': 'Call staff', '店家的畫面現在沒有開，請直接跟店員說': 'The shop screen is off. Please tell the staff directly.', '已經通知店員了，請稍等一下': 'The staff has been notified. One moment, please.', '剛剛已經叫過了，店員看到就會過來': 'Already called. The staff will come soon.', '含有{x}': 'Contains {x}', '只看素食': 'Vegetarian only', '我有過敏': 'I have allergies', '點不能吃的，菜單會用紅字標出來。店家沒標的不代表沒有，過敏請一定要再跟店員確認。': 'Tap what you cannot eat and we will mark those dishes in red. Unmarked dishes may still contain it, so always check with the staff.', '不是素的': 'Not vegetarian', '葷的': 'Not vegetarian', '這張單改成 {t} 號桌了': 'This order is now for table {t}', '這張單改成外帶了': 'This order is now takeout', '正在跟朋友的手機同步，請等一下再按': 'Syncing with your friends. Please try again in a moment.', '套餐剛收起來，已改成單點': 'The set is no longer offered. Changed to the dish only.', '這樣現在不能點，請他改一下': 'Not available right now. Ask them to change it.', '找朋友一起點': 'Order together', '每個人用自己的手機，一起送出': 'Everyone uses their own phone, one order', '一起點中 · {n} 人': 'Ordering together · {n}', '各點各的，最後一個人按送出': 'Pick your own, then one person sends', '邀請朋友': 'Invite', '和朋友一起點': 'Order together', '朋友用手機相機掃這個，就會跟你點在同一張單。': 'Friends scan this with their camera to join your order.', '把連結傳給朋友': 'Share the link', '你的稱呼（朋友和店員看得到）': 'Your name (friends and staff can see it)', '例如 小美': 'e.g. Amy', '（你）': ' (you)', '每個人各點各的。都點好之後，其中一個人按送出就好，結帳時看得到每個人多少錢。': 'Everyone picks their own. When ready, one person sends the order. The cashier can see each person\'s total.', '不一起點了': 'Leave', '朋友點的': 'Friends\' items', '我點的': 'My items', '你還沒點，從菜單挑一樣吧。': 'Nothing yet. Pick something from the menu.', '✓ 點好了': '✓ ready', '還在選': 'still choosing', '這次不算{n}': 'Leave {n} out', '還沒有朋友加入，按「邀請朋友」給他們掃。': 'No friends yet. Tap Invite and let them scan.', '✓ 已經跟大家說你點好了': '✓ Your friends know you are ready', '我點好了，讓朋友送出': 'I\'m ready, a friend will send', '確定，現在就送出': 'Yes, send now', '大家一起送出': 'Send for everyone', '{n} 還在選，現在就一起送出嗎？確定的話再按一次': '{n} still choosing. Tap again to send now.', '朋友剛剛改了點的東西，請看一下再送出': 'A friend just changed something. Please check, then send.', '朋友已經送出了': 'A friend already sent it', '一次最多送 60 樣，請分兩次送': 'Up to 60 lines per order. Please send in two orders.', '第 {n} 位': 'Guest {n}', '{n} 加入了': '{n} joined', '這個一起點的連結已經結束了': 'This shared order has ended', '你已經不在一起點裡了，自己點的還在購物車': 'You are no longer in the shared order. Your items are still in your cart.', '這一桌已經有 {n} 支手機一起點了，請用其中一支點': 'This order already has {n} phones. Please use one of them.', '點太多了，請先送出一次再繼續': 'Too many items. Please send this order first.', '沒有成功，請檢查網路再試一次': 'That did not work. Check your connection and try again.', '{no} 送出去了。你後來加的還在購物車，可以再送一次': '{no} was sent. What you added later is still in your cart.', '大家的單送出去了，單號 {no}': 'Order sent for everyone: {no}', '已經改成自己點，你點的還在購物車': 'You are ordering alone now. Your items are still in your cart.', '已經跟大家說了': 'Friends notified', '{n} 的先不算了，他點的還在他的手機裡': '{n} is left out. Their items stay on their phone.', '連結已複製，貼給朋友就可以': 'Link copied', '複製這個連結給朋友': 'Copy this link for your friends',
    '其他時段才有': 'Served at other times', '想點的話，在購物車把取餐時間改到供應時間就可以。': 'To order these, change the pickup time in your cart.', '這個時間沒有供應（{t}）': 'Not served at this time ({t})', '{n} 只在 {t} 供應，請改取餐時間或移除': '{n} is only served {t}. Change the pickup time or remove it.', '{n} 只在 {t} 供應，請先移除': '{n} is only served {t}. Please remove it.', '現在沒有': 'not now', '{n} 現在不是供應時間，沒有放進來': '{n} is not served right now and was not added',
    '熱銷': 'Popular', '本店熱銷': 'Best sellers', '近 30 天實際銷量': 'last 30 days', '今日售完': 'Sold out today', '剩 {n} 份': '{n} left', '只剩 {n} 份': 'Only {n} left', '只剩 {n} 份，請減少數量': 'Only {n} left, please reduce the quantity', '「{n}」只剩 {k} 份，請減少數量': 'Only {k} of "{n}" left, please reduce the quantity', '賣出 {q} 份': '{q} sold',
    '找不到「{q}」，換個關鍵字試試。': 'Nothing found for "{q}".', '店家還沒有放菜單。': 'The menu is not ready yet.',
    '查看購物車': 'View cart', '桌號': 'Table', '取餐時間': 'Pickup time', '取餐人': 'Name', '例如 王先生': 'e.g. Alex', '手機': 'Mobile number',
    '手機只用來通知你取餐，不會拿來發廣告，90 天後自動刪除。': 'Your number is only used for this pickup, never for ads, and is deleted after 90 days.',
    '我要集點（每次消費 1 點，集滿 {n} 點送{g}）': 'Collect stamps (1 per visit; {n} stamps = {g})', '會用上面填的手機號碼集點。': 'We will use the number above.', '集點用的手機': 'Mobile number for stamps',
    '勾選代表你同意本店用手機號碼幫你記點數。號碼會先轉成一串代碼才存，只用來集點，不會拿來發廣告；想刪除點數可以跟店員說。': 'By ticking this you agree that we keep your stamps under your number. The number is stored only as a code, used only for stamps, never for ads. Ask the staff to delete it any time.',
    '購物車': 'Your order', '關閉': 'Close', '用餐方式': 'Dine in or takeout', '備註': 'Note', '剛賣完了，請移除': 'Just sold out, please remove',
    '「{o}」賣完了，請按修改': '"{o}" is sold out, tap Edit', '還沒選{g}，請按修改': 'Choose {g}, tap Edit', '修改': 'Edit', '減少': 'Less', '增加': 'More',
    '還沒點餐，從菜單挑一樣吧。': 'Nothing yet. Pick something from the menu.', '再加一點？': 'Add something?', '給店家的備註': 'Note for the shop', '例如 不要香菜、餐具兩副': 'e.g. no cilantro, 2 sets of cutlery',
    '現在單子比較多，外帶線上單先暫停一下，請稍後再試或到櫃台點。': 'We are very busy, so online takeout orders are paused for a while. Please try again later or order at the counter.', '內用可以照常點。': ' Dine-in orders are still open.',
    '加料、加量請用上面的選項；備註店家會盡量，不一定做得到。過敏請直接跟店員說。': 'Please use the options above for extras. We will try to follow your note but cannot promise. For allergies, please tell the staff directly.',
    '店員幫你換到 {n} 號桌了，加點會送到新的桌子': 'Staff moved you to table {n}. New orders will go there.', '價格剛剛改了，請看一下新的金額，沒問題再按送出': 'The price has just changed. Please check the new total, then press send again.', '{t} 號桌': 'Table {t}',
    '合計': 'Total', '付款方式': 'Payment', '用餐後櫃檯結帳': 'pay at the counter after eating', '取餐時付款': 'pay at pickup', '店家目前暫停接單，請稍後再試。': 'Ordering is paused. Please try again later.',
    '送出訂單': 'Place order', '可多選': 'choose any', '請選一項': 'please choose one', '必選一項': 'choose one', '套餐': 'Set meal', '要配套餐嗎？': 'Make it a set?', '單點': 'Just this', '可配套餐': 'Set available', '可配套餐 +${p}': 'Set +${p}', '選 {n} 樣': 'choose {n}', '最多選 {n} 樣，先取消一樣再換': 'Up to {n}. Unselect one to change.', '售完': 'sold out', '單品備註': 'Note for this item', '例如 湯分開裝': 'e.g. soup on the side',
    '更新': 'Update', '已更新': 'Updated', '加入購物車': 'Add', '要不要加點？': 'Anything else?', '{n} 已經放進購物車。要不要順便加點這些？': '{n} is in your order. Add one of these?', '已加入': 'Added', '＋ 加入': '+ Add',
    '繼續看菜單': 'Keep browsing', '去結帳': 'Checkout', '這張訂單已取消，有問題請找店員。': 'This order was cancelled. Please ask the staff.',
    '店家已收到，正在確認': 'The shop got your order', '廚房正在做你的餐點': 'The kitchen is cooking', '可以來拿了，報單號 {no} 就可以': 'Ready! Show number {no} at the counter', '餐點正在送到你的桌上': 'Your food is on its way', '謝謝光臨，歡迎再來': 'Thank you, see you again',
    '已送出': 'Sent', '製作中': 'Cooking', '可以取餐': 'Ready', '已取餐': 'Picked up', '送餐中': 'Serving', '已完成': 'Done',
    '{no} 可以取餐了！': '{no} is ready!', '{no} 的餐點來了': '{no} is coming to your table', '我的訂單 {no}': 'My order {no}', '不再顯示這張訂單': 'Hide this order', '集點 +{n}！': '+{n} stamp!',
    '我的集點卡': 'My stamp card', '這支手機不再顯示集點卡': 'Hide stamp card on this phone', '集滿了！結帳時跟店員說要兌換{g}': 'Card full! Ask the staff for {g}.', '目前 {p} 點，再 {r} 點就送{g}': '{p} stamps. {r} more for {g}.',
    '剛剛已經送出一張訂單，{s} 秒後才能再送（避免重複下單）': 'You just placed an order. Wait {s} s before sending again.', '{n} 剛賣完了，請先移除': '{n} just sold out, please remove it',
    '「{n}」還沒選{g}，請按「修改」選好': 'Please choose {g} for "{n}" (tap Edit)', '「{n}」的「{o}」今天賣完了，請按「修改」改選': '"{o}" for "{n}" is sold out today (tap Edit)',
    '店家的接單畫面現在沒有開，線上點餐送不到。請直接到櫃台點餐。': 'The shop is not receiving online orders right now. Please order at the counter.',
    '店家現在沒有營業，內用要在營業時間才能點。': 'The shop is closed. Dine-in orders only during opening hours.', '今天和明天都沒有可以取餐的時間。': 'No pickup times today or tomorrow.',
    '請填取餐人的稱呼': 'Please enter your name', '請重新選取餐時間': 'Choose a pickup time', '外帶自取 · 請重新選取餐時間': 'Takeout · please choose a pickup time', '你選的取餐時間（{t}）現在不能選了，請重新選取餐時間。': 'Your pickup time ({t}) is no longer available. Please choose another.', '最快的取餐時間變成 {t} 了，可以的話請再按一次送出。': 'The earliest pickup is now {t}. If that works, tap send again.', '請填正確的手機號碼': 'Please enter a valid mobile number', '集點要填正確的手機號碼，或取消勾選集點': 'Enter a valid number for stamps, or untick stamps',
    '送出中…': 'Sending…', '店家剛剛暫停接單了。': 'The shop just paused ordering.', '送出失敗，請再按一次，或直接跟店員點餐': 'Could not send. Try again, or order with the staff.',
    '電話後三碼 · 單號 {no}': 'Last 3 digits of your phone · Order {no}', '可以來拿了，報電話後三碼 {no} 就可以': 'Ready! Give the last 3 digits of your phone, {no}, at the counter', '請在 {t} 到店取餐，報電話後三碼 {no} 就可以': 'Pick up at {t}. Give the last 3 digits of your phone, {no}.', '請到櫃台付款並報電話後三碼 {no}，付款後廚房才會開始做。': 'Please pay at the counter and give the last 3 digits of your phone, {no}. We start cooking after payment.',
    '訂單已送出': 'Order placed', '{t} 號桌，餐點做好會直接送到桌邊': 'Table {t}. We will bring the food to you.', '請在 {t} 到店取餐，報單號 {no} 就可以': 'Pick up at {t}. Show number {no}.',
    '大約 {m} 分鐘可以好': 'Ready in about {m} min', '集點：這張單出餐後會自動 +1 點': 'You get 1 stamp when this order is served', '進度會自動更新，關掉後也可以在菜單上方看到。': 'Status updates by itself. You can also see it above the menu.',
    '上次點的': 'Your last order', '再點一次': 'Order again', '不再顯示': 'Hide', '{n} 今天沒有，沒有放進來': 'Not available today, left out: {n}', '{n} 只剩 {k} 份，已經幫你減少': 'Only {k} left of {n}, quantity reduced',
    '繼續點餐': 'Order more', '請先選{g}': 'Please choose {g}', '「{o}」今天賣完了，請改選': '"{o}" is sold out today', '已加入購物車': 'Added', '已加入 {n}': 'Added {n}',
    '價格為新台幣，菜名翻譯僅供參考。': 'Prices in NT$. Translations are for reference.', '店員確認後才會開始做': 'we start cooking once the staff confirms', '網路好像斷了，請確認連線後再按一次': 'You seem to be offline. Check your connection and try again.', '先到櫃台付款，付款後才開始做': 'pay at the counter first; we start cooking after payment', '店員確認後，廚房才會開始做。': 'The kitchen starts once the staff confirms your order.', '請到櫃台付款並報單號 {no}，付款後廚房才會開始做。': 'Please pay at the counter and show number {no}. We start cooking after payment.', '等店員確認': 'Waiting for the staff to confirm', '請到櫃台付款，付款後開始做': 'Please pay at the counter; we start after payment'
  },
  ja: {
    '營業中': '営業中', '休息中': '準備中', '休息中，外帶可先預約': '準備中・持ち帰りの予約可', '・每週{d}公休': '・定休日 {d}曜', '{a}休息': '{a}休業', '，{c}開始營業': '、{c}より営業',
    '內用': '店内', '外帶自取': '持ち帰り', '內用 · {n} 號桌': '店内 · {n}番テーブル', '外帶自取 · 今天和明天都沒有可取餐的時間': '持ち帰り · 今日と明日は受取時間がありません',
    '外帶自取 · 預約 {t} 取餐': '持ち帰り · {t} 受取', '外帶自取 · 最快 {t} 可取餐': '持ち帰り · 最短 {t} 受取', '現場': '今すぐ', '明天': '明日', '最快 {t}': '最短 {t}',
    '現在點，大約 {m} 分鐘可以好': '今注文すると約 {m} 分でできます', '（前面還有 {n} 張單）': '（前に {n} 件）',
    '店家的接單畫面現在沒有開，線上點餐可能沒人看到。請直接到櫃台點餐。': '現在お店はオンライン注文を確認していません。カウンターでご注文ください。',
    '店家目前暫停線上接單，可以先看菜單，請稍後再點或直接找店員。': 'オンライン注文を一時停止中です。メニューはご覧いただけます。店員にご注文ください。',
    '搜尋餐點，例如 牛肉麵': '検索（例：牛肉麺）', '隱私權政策': 'プライバシー', '服務條款': '利用規約', '大字': '大きい文字',
    '網路有點慢，連上後會自動通知店員；急的話請直接跟店員說': '通信が不安定です。つながり次第、店員に知らせます。お急ぎの場合は直接お声がけください', '加料和選項沒有標的不代表沒有，吃素或過敏請先問店員': '表示のないトッピングや選択肢にも含まれる場合があります。ベジタリアンやアレルギーの方は店員にご確認ください', '已通知店員': '店員に通知済み', '我要結帳': 'お会計', '加水、餐具': 'お水・食器', '請店員過來': '店員を呼ぶ', '店家的畫面現在沒有開，請直接跟店員說': 'お店の画面が開いていません。直接店員にお声がけください', '已經通知店員了，請稍等一下': '店員に知らせました。少々お待ちください', '剛剛已經叫過了，店員看到就會過來': 'すでに呼び出し済みです。まもなく伺います', '含有{x}': '{x}を含む', '只看素食': 'ベジタリアンのみ', '我有過敏': 'アレルギーがあります', '點不能吃的，菜單會用紅字標出來。店家沒標的不代表沒有，過敏請一定要再跟店員確認。': '食べられないものを選ぶと、該当する料理を赤字で表示します。表示がなくても含まれる場合があります。必ず店員にご確認ください。', '不是素的': '肉・魚などを含む', '葷的': '肉・魚などを含む', '這張單改成 {t} 號桌了': 'この注文は{t}番テーブルに変わりました', '這張單改成外帶了': 'この注文は持ち帰りに変わりました', '正在跟朋友的手機同步，請等一下再按': '友だちの端末と同期中です。少し待ってからもう一度押してください', '套餐剛收起來，已改成單點': 'セットの提供が終了したため、単品に変更しました', '這樣現在不能點，請他改一下': '今は注文できません。本人に変更してもらってください', '找朋友一起點': 'みんなで注文', '每個人用自己的手機，一起送出': 'それぞれのスマホで選んで、まとめて注文', '一起點中 · {n} 人': 'みんなで注文中 · {n}人', '各點各的，最後一個人按送出': '各自選んで、最後に1人が送信', '邀請朋友': '招待', '和朋友一起點': 'みんなで注文', '朋友用手機相機掃這個，就會跟你點在同一張單。': '友だちがカメラで読み取ると、同じ注文に参加できます。', '把連結傳給朋友': 'リンクを送る', '你的稱呼（朋友和店員看得到）': 'お名前（友だちと店員に表示されます）', '例如 小美': '例：ゆき', '（你）': '（あなた）', '每個人各點各的。都點好之後，其中一個人按送出就好，結帳時看得到每個人多少錢。': 'それぞれ選び終わったら、1人が送信してください。会計時に1人ずつの金額が分かります。', '不一起點了': 'やめる', '朋友點的': '友だちの注文', '我點的': '自分の注文', '你還沒點，從菜單挑一樣吧。': 'まだ何も選ばれていません。', '✓ 點好了': '✓ 選び終わりました', '還在選': '選んでいます', '這次不算{n}': '{n}を今回は除く', '還沒有朋友加入，按「邀請朋友」給他們掃。': 'まだ誰も参加していません。「招待」で読み取ってもらってください。', '✓ 已經跟大家說你點好了': '✓ 選び終わったことを伝えました', '我點好了，讓朋友送出': '選び終わりました（送信は友だち）', '確定，現在就送出': 'はい、今すぐ送信', '大家一起送出': 'まとめて注文する', '{n} 還在選，現在就一起送出嗎？確定的話再按一次': '{n}がまだ選んでいます。送信する場合はもう一度押してください', '朋友剛剛改了點的東西，請看一下再送出': '友だちが内容を変更しました。確認してから送信してください', '朋友已經送出了': '友だちがすでに送信しました', '一次最多送 60 樣，請分兩次送': '1回60品までです。2回に分けてください', '第 {n} 位': '{n}人目', '{n} 加入了': '{n}が参加しました', '這個一起點的連結已經結束了': 'この共同注文は終了しました', '你已經不在一起點裡了，自己點的還在購物車': '共同注文から外れました。自分の分はカートに残っています', '這一桌已經有 {n} 支手機一起點了，請用其中一支點': 'すでに{n}台が参加しています。どれか1台でご注文ください', '點太多了，請先送出一次再繼續': '品数が多すぎます。先に一度送信してください', '沒有成功，請檢查網路再試一次': 'うまくいきませんでした。通信を確認してもう一度お試しください', '{no} 送出去了。你後來加的還在購物車，可以再送一次': '{no}を送信しました。後から追加した分はカートに残っています', '大家的單送出去了，單號 {no}': 'みんなの注文を送信しました：{no}', '已經改成自己點，你點的還在購物車': '1人での注文に戻りました。カートはそのままです', '已經跟大家說了': '伝えました', '{n} 的先不算了，他點的還在他的手機裡': '{n}を除きました。選んだ内容は本人のスマホに残っています', '連結已複製，貼給朋友就可以': 'リンクをコピーしました', '複製這個連結給朋友': 'このリンクをコピーしてください',
    '其他時段才有': '他の時間帯のメニュー', '想點的話，在購物車把取餐時間改到供應時間就可以。': 'ご注文はカートで受取時間を変更してください。', '這個時間沒有供應（{t}）': 'この時間は提供していません（{t}）', '{n} 只在 {t} 供應，請改取餐時間或移除': '{n}は{t}のみの提供です。受取時間を変えるか削除してください', '{n} 只在 {t} 供應，請先移除': '{n}は{t}のみの提供です。削除してください', '現在沒有': '時間外', '{n} 現在不是供應時間，沒有放進來': '{n}は現在提供時間外のため追加していません',
    '熱銷': '人気', '本店熱銷': '人気メニュー', '近 30 天實際銷量': '直近 30 日', '今日售完': '本日完売', '剩 {n} 份': '残り{n}', '只剩 {n} 份': '残り{n}点です', '只剩 {n} 份，請減少數量': '残り{n}点です。数量を減らしてください', '「{n}」只剩 {k} 份，請減少數量': '「{n}」は残り{k}点です。数量を減らしてください', '賣出 {q} 份': '{q} 食',
    '找不到「{q}」，換個關鍵字試試。': '「{q}」は見つかりませんでした。', '店家還沒有放菜單。': 'メニューは準備中です。',
    '查看購物車': '注文を確認', '桌號': 'テーブル番号', '取餐時間': '受取時間', '取餐人': 'お名前', '例如 王先生': '例：田中', '手機': '携帯番号',
    '手機只用來通知你取餐，不會拿來發廣告，90 天後自動刪除。': '番号は受取の連絡だけに使い、広告には使いません。90 日後に自動で削除します。',
    '我要集點（每次消費 1 點，集滿 {n} 點送{g}）': 'スタンプを集める（1 回 1 個、{n} 個で{g}）', '會用上面填的手機號碼集點。': '上の番号でスタンプを記録します。', '集點用的手機': 'スタンプ用の携帯番号',
    '勾選代表你同意本店用手機號碼幫你記點數。號碼會先轉成一串代碼才存，只用來集點，不會拿來發廣告；想刪除點數可以跟店員說。': 'チェックすると、携帯番号でスタンプを記録することに同意したことになります。番号は暗号化して保存し、スタンプ以外には使いません。削除は店員にお申し付けください。',
    '購物車': 'ご注文', '關閉': '閉じる', '用餐方式': '店内／持ち帰り', '備註': 'メモ', '剛賣完了，請移除': '完売しました。削除してください',
    '「{o}」賣完了，請按修改': '「{o}」は完売です。変更を押してください', '還沒選{g}，請按修改': '{g}を選んでください（変更）', '修改': '変更', '減少': '減らす', '增加': '増やす',
    '還沒點餐，從菜單挑一樣吧。': 'まだ何も選ばれていません。', '再加一點？': 'もう一品いかがですか？', '給店家的備註': 'お店へのメモ', '例如 不要香菜、餐具兩副': '例：パクチー抜き、食器 2 人分',
    '現在單子比較多，外帶線上單先暫停一下，請稍後再試或到櫃台點。': 'ただいま混雑のため、テイクアウトのオンライン注文を一時停止しています。しばらくしてからお試しいただくか、レジでご注文ください。', '內用可以照常點。': '店内のご注文は可能です。',
    '加料、加量請用上面的選項；備註店家會盡量，不一定做得到。過敏請直接跟店員說。': 'トッピングや増量は上の選択肢からお選びください。備考はできるだけ対応しますが、ご希望に沿えない場合があります。アレルギーはスタッフに直接お伝えください。',
    '店員幫你換到 {n} 號桌了，加點會送到新的桌子': 'スタッフが {n} 番テーブルに変更しました。追加注文は新しいテーブルに届きます。', '價格剛剛改了，請看一下新的金額，沒問題再按送出': '価格が変更されました。新しい合計をご確認のうえ、もう一度送信してください。', '{t} 號桌': '{t} 番テーブル',
    '合計': '合計', '付款方式': 'お支払い', '用餐後櫃檯結帳': '食後にレジで', '取餐時付款': '受取時に', '店家目前暫停接單，請稍後再試。': '注文を一時停止中です。しばらくしてからお試しください。',
    '送出訂單': '注文する', '可多選': '複数可', '請選一項': '1 つ選んでください', '必選一項': '1 つ選択', '套餐': 'セット', '要配套餐嗎？': 'セットにしますか？', '單點': '単品', '可配套餐': 'セットあり', '可配套餐 +${p}': 'セット +${p}', '選 {n} 樣': '{n} つ選択', '最多選 {n} 樣，先取消一樣再換': '{n} つまでです。変える時は先に 1 つ外してください', '售完': '完売', '單品備註': 'この品のメモ', '例如 湯分開裝': '例：スープ別添え',
    '更新': '更新', '已更新': '更新しました', '加入購物車': '追加', '要不要加點？': 'ご一緒にいかがですか？', '{n} 已經放進購物車。要不要順便加點這些？': '{n}を追加しました。こちらもいかがですか？', '已加入': '追加済み', '＋ 加入': '＋ 追加',
    '繼續看菜單': 'メニューに戻る', '去結帳': '注文へ進む', '這張訂單已取消，有問題請找店員。': 'この注文はキャンセルされました。店員にお声がけください。',
    '店家已收到，正在確認': 'お店が注文を受け取りました', '廚房正在做你的餐點': '調理中です', '可以來拿了，報單號 {no} 就可以': 'できあがりました。番号 {no} をお伝えください', '餐點正在送到你的桌上': 'お席へお持ちします', '謝謝光臨，歡迎再來': 'ありがとうございました',
    '已送出': '送信済み', '製作中': '調理中', '可以取餐': '受取可', '已取餐': '受取済み', '送餐中': '配膳中', '已完成': '完了',
    '{no} 可以取餐了！': '{no} ができあがりました！', '{no} 的餐點來了': '{no} をお持ちします', '我的訂單 {no}': 'ご注文 {no}', '不再顯示這張訂單': 'この注文を非表示', '集點 +{n}！': 'スタンプ +{n}！',
    '我的集點卡': 'スタンプカード', '這支手機不再顯示集點卡': 'この端末で非表示', '集滿了！結帳時跟店員說要兌換{g}': 'たまりました！店員に{g}とお伝えください', '目前 {p} 點，再 {r} 點就送{g}': '現在 {p} 個。あと {r} 個で{g}',
    '剛剛已經送出一張訂單，{s} 秒後才能再送（避免重複下單）': '注文を送信したばかりです。{s} 秒後に再送できます。', '{n} 剛賣完了，請先移除': '{n}は完売しました。削除してください',
    '「{n}」還沒選{g}，請按「修改」選好': '「{n}」の{g}を選んでください（変更）', '「{n}」的「{o}」今天賣完了，請按「修改」改選': '「{n}」の「{o}」は本日完売です（変更）',
    '店家的接單畫面現在沒有開，線上點餐送不到。請直接到櫃台點餐。': '現在オンライン注文を受け付けていません。カウンターでご注文ください。',
    '店家現在沒有營業，內用要在營業時間才能點。': '営業時間外です。店内のご注文は営業時間中のみです。', '今天和明天都沒有可以取餐的時間。': '今日と明日は受取時間がありません。',
    '請填取餐人的稱呼': 'お名前を入力してください', '請重新選取餐時間': '受け取り時間を選び直してください', '外帶自取 · 請重新選取餐時間': 'お持ち帰り・受け取り時間を選び直してください', '你選的取餐時間（{t}）現在不能選了，請重新選取餐時間。': 'お選びの受け取り時間（{t}）は選べなくなりました。もう一度お選びください。', '最快的取餐時間變成 {t} 了，可以的話請再按一次送出。': '最短の受け取り時間が {t} になりました。よろしければもう一度送信してください。', '請填正確的手機號碼': '正しい携帯番号を入力してください', '集點要填正確的手機號碼，或取消勾選集點': 'スタンプには正しい番号が必要です',
    '送出中…': '送信中…', '店家剛剛暫停接單了。': 'たった今注文が停止されました。', '送出失敗，請再按一次，或直接跟店員點餐': '送信できませんでした。もう一度押すか、店員にご注文ください。',
    '電話後三碼 · 單號 {no}': '電話番号の下3桁 · 注文番号 {no}', '可以來拿了，報電話後三碼 {no} 就可以': 'できあがりました。電話番号の下3桁 {no} をお伝えください', '請在 {t} 到店取餐，報電話後三碼 {no} 就可以': '{t} にお越しください。電話番号の下3桁 {no} をお伝えください', '請到櫃台付款並報電話後三碼 {no}，付款後廚房才會開始做。': 'レジで電話番号の下3桁 {no} をお伝えしてお支払いください。お支払い後に調理を始めます。',
    '訂單已送出': '注文を送信しました', '{t} 號桌，餐點做好會直接送到桌邊': '{t}番テーブル。できあがったらお席へお持ちします', '請在 {t} 到店取餐，報單號 {no} 就可以': '{t} にお越しください。番号 {no} をお伝えください',
    '大約 {m} 分鐘可以好': '約 {m} 分でできます', '集點：這張單出餐後會自動 +1 點': 'お料理が出るとスタンプが 1 個たまります', '進度會自動更新，關掉後也可以在菜單上方看到。': '状況は自動で更新されます。メニューの上でも確認できます。',
    '上次點的': '前回のご注文', '再點一次': 'もう一度注文', '不再顯示': '表示しない', '{n} 今天沒有，沒有放進來': '本日はないため入れていません：{n}', '{n} 只剩 {k} 份，已經幫你減少': '{n} は残り {k} 点のため数を減らしました',
    '繼續點餐': '追加で注文', '請先選{g}': '{g}を選んでください', '「{o}」今天賣完了，請改選': '「{o}」は本日完売です', '已加入購物車': '追加しました', '已加入 {n}': '{n}を追加しました',
    '價格為新台幣，菜名翻譯僅供參考。': '価格は台湾ドルです。翻訳は参考です。', '店員確認後才會開始做': '店員の確認後に調理します', '網路好像斷了，請確認連線後再按一次': 'ネットに接続されていません。接続を確認してもう一度お試しください。', '先到櫃台付款，付款後才開始做': '先にレジでお支払い、お支払い後に調理します', '店員確認後，廚房才會開始做。': '店員が確認してから調理を始めます。', '請到櫃台付款並報單號 {no}，付款後廚房才會開始做。': 'レジで番号 {no} をお伝えしてお支払いください。お支払い後に調理を始めます。', '等店員確認': '店員の確認待ち', '請到櫃台付款，付款後開始做': 'レジでお支払いください。お支払い後に調理します'
  }
};
/* 內建常見詞（店家沒填翻譯時用） */
const MD = {
  en: { '早餐': 'Breakfast', '早午餐': 'Brunch', '午餐': 'Lunch', '下午茶': 'Afternoon', '晚餐': 'Dinner', '宵夜': 'Late night', '招牌麵': 'Signature noodles', '麵類': 'Noodles', '飯類': 'Rice', '小菜': 'Side dishes', '湯品': 'Soups', '湯': 'Soup', '湯類': 'Soups', '飲料': 'Drinks', '主餐': 'Mains', '套餐': 'Set meals', '便當': 'Bento', '點心': 'Snacks', '甜點': 'Desserts', '其他': 'Others', '湯麵': 'Noodle soup', '乾麵': 'Dry noodles',
    '紅燒牛肉麵': 'Braised beef noodle soup', '番茄牛肉麵': 'Tomato beef noodle soup', '麻醬乾麵': 'Sesame sauce noodles', '榨菜肉絲麵': 'Pork & pickled mustard noodle soup', '滷肉飯': 'Braised pork rice', '魯肉飯': 'Braised pork rice', '肉燥飯': 'Minced pork rice', '炸雞腿飯': 'Fried chicken leg rice', '雞腿飯': 'Chicken leg rice', '排骨飯': 'Pork chop rice', '雞肉飯': 'Shredded chicken rice', '蝦仁蛋炒飯': 'Shrimp & egg fried rice', '蛋炒飯': 'Egg fried rice', '炒飯': 'Fried rice',
    '牛肉麵': 'Beef noodle soup', '陽春麵': 'Plain noodle soup', '餛飩麵': 'Wonton noodles', '餛飩湯': 'Wonton soup', '炸醬麵': 'Zhajiang noodles', '擔仔麵': 'Danzai noodles', '水餃': 'Boiled dumplings', '鍋貼': 'Pan-fried dumplings',
    '燙青菜': 'Blanched greens', '滷蛋': 'Braised egg', '海帶豆干': 'Kelp & dried tofu', '豆干': 'Dried tofu', '海帶': 'Kelp', '皮蛋豆腐': 'Century egg tofu', '貢丸湯': 'Pork ball soup', '酸辣湯': 'Hot & sour soup', '蛋花湯': 'Egg drop soup', '味噌湯': 'Miso soup',
    '冬瓜茶': 'Winter melon tea', '古早味紅茶': 'Old-style black tea', '紅茶': 'Black tea', '綠茶': 'Green tea', '無糖豆漿': 'Unsweetened soy milk', '豆漿': 'Soy milk', '珍珠奶茶': 'Bubble milk tea', '奶茶': 'Milk tea',
    '燉 6 小時的牛腱心，湯頭微辣帶醬香': 'Beef shank stewed 6 hours, mildly spicy soy broth', '整顆牛番茄熬湯，酸甜順口': 'Broth with whole tomatoes, sweet and tangy', '芝麻醬加烏醋，拌開就香': 'Sesame paste and black vinegar, mix well', '清湯底，榨菜脆、肉絲嫩': 'Clear broth, crunchy pickles, tender pork',
    '肥瘦三比七，滷汁淋滿整碗': 'Braised pork belly over rice', '現炸雞腿配三樣季節小菜': 'Fried chicken leg with three seasonal sides', '粒粒分明，蝦仁給好給滿': 'Fluffy fried rice with plenty of shrimp', '當日時蔬，淋肉燥': 'Greens of the day with pork sauce', '滷汁浸一整晚': 'Soaked overnight in braising sauce',
    '冷盤，蒜香微辣': 'Cold dish, garlicky and a little spicy', '嫩豆腐配醬油膏、柴魚片': 'Silken tofu, soy glaze, bonito flakes', '新竹貢丸，撒芹菜末': 'Hsinchu pork balls with celery', '豆腐、筍絲、蛋花，白胡椒夠味': 'Tofu, bamboo shoots, egg, white pepper', '自家熬煮冬瓜磚': 'House-made winter melon syrup', '焦糖香，大杯': 'Caramel notes, large cup', '每天早上現磨': 'Freshly made every morning',
    '招牌': 'Signature', '人氣': 'Popular', '新品': 'New', '推薦': 'Pick',
    '麵條': 'Noodles', '份量': 'Size', '辣度': 'Spice', '加料': 'Add-ons', '飯量': 'Rice', '甜度': 'Sugar', '冰塊': 'Ice', '溫度': 'Temperature', '杯型': 'Cup size',
    '細麵': 'Thin', '寬麵': 'Wide', '一般': 'Regular', '正常': 'Regular', '大碗': 'Large', '小碗': 'Small', '不辣': 'Not spicy', '小辣': 'Mild', '中辣': 'Medium', '大辣': 'Hot', '加辣': 'Spicy',
    '加麵': 'Extra noodles', '加滷蛋': 'Braised egg', '加青菜': 'Greens', '加蛋': 'Egg', '加荷包蛋': 'Fried egg', '配貢丸湯': 'With pork ball soup', '少飯': 'Less rice', '加飯': 'More rice',
    '全糖': 'Full sugar', '少糖': 'Less sugar', '半糖': 'Half sugar', '微糖': 'Light sugar', '無糖': 'No sugar', '正常冰': 'Regular ice', '少冰': 'Less ice', '微冰': 'Light ice', '去冰': 'No ice', '冰的': 'Cold', '溫的': 'Warm', '熱的': 'Hot',
    '大杯': 'Large', '中杯': 'Medium', '小杯': 'Small', '小菜一份': 'a free side dish' },
  ja: { '早餐': '朝食', '早午餐': 'ブランチ', '午餐': '昼食', '下午茶': 'ティータイム', '晚餐': '夕食', '宵夜': '夜食', '招牌麵': '看板の麺', '麵類': '麺類', '飯類': 'ご飯もの', '小菜': '小皿料理', '湯品': 'スープ', '湯': 'スープ', '湯類': 'スープ', '飲料': 'ドリンク', '主餐': 'メイン', '套餐': 'セット', '便當': '弁当', '點心': '点心', '甜點': 'デザート', '其他': 'その他', '湯麵': '汁麺', '乾麵': '汁なし麺',
    '紅燒牛肉麵': '牛肉麺（醤油煮込み）', '番茄牛肉麵': 'トマト牛肉麺', '麻醬乾麵': 'ごまだれ和え麺', '榨菜肉絲麵': 'ザーサイと豚肉の麺', '滷肉飯': 'ルーローハン', '魯肉飯': 'ルーローハン', '肉燥飯': '豚そぼろご飯', '炸雞腿飯': '鶏もも唐揚げご飯', '雞腿飯': '鶏ももご飯', '排骨飯': 'パーコーご飯', '雞肉飯': '鶏肉飯', '蝦仁蛋炒飯': 'エビ卵チャーハン', '蛋炒飯': '卵チャーハン', '炒飯': 'チャーハン',
    '牛肉麵': '牛肉麺', '陽春麵': 'シンプル汁麺', '餛飩麵': 'ワンタン麺', '餛飩湯': 'ワンタンスープ', '炸醬麵': 'ジャージャー麺', '擔仔麵': '担仔麺', '水餃': '水餃子', '鍋貼': '焼き餃子',
    '燙青菜': '茹で青菜', '滷蛋': '煮卵', '海帶豆干': '昆布と押し豆腐', '豆干': '押し豆腐', '海帶': '昆布', '皮蛋豆腐': 'ピータン豆腐', '貢丸湯': '肉団子スープ', '酸辣湯': 'サンラータン', '蛋花湯': '卵スープ', '味噌湯': '味噌汁',
    '冬瓜茶': '冬瓜茶', '古早味紅茶': '昔ながらの紅茶', '紅茶': '紅茶', '綠茶': '緑茶', '無糖豆漿': '無糖豆乳', '豆漿': '豆乳', '珍珠奶茶': 'タピオカミルクティー', '奶茶': 'ミルクティー',
    '燉 6 小時的牛腱心，湯頭微辣帶醬香': '6 時間煮込んだ牛すね肉、ややピリ辛', '整顆牛番茄熬湯，酸甜順口': 'トマト丸ごとのスープ、甘酸っぱい', '芝麻醬加烏醋，拌開就香': 'ごまだれと黒酢、よく混ぜて', '清湯底，榨菜脆、肉絲嫩': 'あっさりスープ、ザーサイと豚肉',
    '肥瘦三比七，滷汁淋滿整碗': '豚バラ煮込みをたっぷり', '現炸雞腿配三樣季節小菜': '揚げたて鶏ももと季節の小皿 3 品', '粒粒分明，蝦仁給好給滿': 'パラパラ、エビたっぷり', '當日時蔬，淋肉燥': '本日の青菜、そぼろがけ', '滷汁浸一整晚': '一晩漬け込み',
    '冷盤，蒜香微辣': '冷菜、にんにく風味でピリ辛', '嫩豆腐配醬油膏、柴魚片': '絹豆腐、甘い醤油、かつお節', '新竹貢丸，撒芹菜末': '新竹の肉団子、セロリ入り', '豆腐、筍絲、蛋花，白胡椒夠味': '豆腐、たけのこ、卵、白こしょう', '自家熬煮冬瓜磚': '自家製冬瓜シロップ', '焦糖香，大杯': 'カラメルの香り、大きめ', '每天早上現磨': '毎朝手作り',
    '招牌': '看板', '人氣': '人気', '新品': '新商品', '推薦': 'おすすめ',
    '麵條': '麺の種類', '份量': '量', '辣度': '辛さ', '加料': 'トッピング', '飯量': 'ご飯の量', '甜度': '甘さ', '冰塊': '氷', '溫度': '温度', '杯型': 'サイズ',
    '細麵': '細麺', '寬麵': '太麺', '一般': '普通', '正常': '普通', '大碗': '大盛り', '小碗': '小盛り', '不辣': '辛くない', '小辣': '小辛', '中辣': '中辛', '大辣': '大辛', '加辣': '辛め',
    '加麵': '麺大盛り', '加滷蛋': '煮卵', '加青菜': '青菜', '加蛋': '卵', '加荷包蛋': '目玉焼き', '配貢丸湯': '肉団子スープ付き', '少飯': 'ご飯少なめ', '加飯': 'ご飯大盛り',
    '全糖': '普通の甘さ', '少糖': '甘さ控えめ', '半糖': '甘さ半分', '微糖': '微糖', '無糖': '無糖', '正常冰': '氷普通', '少冰': '氷少なめ', '微冰': '氷ほんの少し', '去冰': '氷なし', '冰的': '冷たい', '溫的': '温かい', '熱的': 'ホット',
    '大杯': 'L', '中杯': 'M', '小杯': 'S', '小菜一份': '小皿料理 1 品' }
};
const T = (s, v) => { let r = (LANG !== 'zh' && I18N[LANG] && I18N[LANG][s]) || s; if (v) r = r.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? ''); return r; };
const TX = s => { if (LANG === 'zh' || !s) return s || ''; const st = STORE && STORE.i18n && STORE.i18n[LANG]; return (st && typeof st[s] === 'string' && st[s].trim()) || (MD[LANG] && MD[LANG][s]) || s; };

const SPICY={n:'辣度',o:[['不辣',0],['小辣',0],['中辣',0],['大辣',0]]};
const G={
 noodle:[{n:'麵條',o:[['細麵',0],['寬麵',0]]},{n:'份量',o:[['一般',0],['大碗',20]]},SPICY,{n:'加料',m:1,o:[['加麵',15],['加滷蛋',15],['加青菜',20]]}],
 dry:[{n:'份量',o:[['一般',0],['大碗',15]]},SPICY,{n:'加料',m:1,o:[['加滷蛋',15],['配貢丸湯',30]]}],
 rice:[{n:'份量',o:[['小碗',0],['大碗',15]]},{n:'加料',m:1,o:[['加滷蛋',15],['加荷包蛋',15]]}],
 plate:[{n:'飯量',o:[['正常',0],['少飯',0],['加飯',10]]},{n:'加料',m:1,o:[['加滷蛋',15]]}],
 side:[{n:'辣度',o:[['不辣',0],['加辣',0]]}],
 drink:[{n:'甜度',o:[['正常',0],['少糖',0],['無糖',0]]},{n:'冰塊',o:[['正常冰',0],['少冰',0],['去冰',0]]}],
 ice:[{n:'溫度',o:[['冰的',0],['溫的',0]]}]
};
const C=[['noodle','招牌麵'],['rice','飯類'],['side','小菜'],['soup','湯品'],['drink','飲料']];
const DEFMENU=[
 {id:'n1',c:'noodle',n:'紅燒牛肉麵',d:'燉 6 小時的牛腱心，湯頭微辣帶醬香',p:180,tag:'招牌',g:'noodle',a:{t:'bowl',a:'#9a3d1c',b:'#f1d08a',c:'#5e2410'}},
 {id:'n2',c:'noodle',n:'番茄牛肉麵',d:'整顆牛番茄熬湯，酸甜順口',p:190,g:'noodle',a:{t:'bowl',a:'#d8502e',b:'#f1d08a',c:'#7a2e14'}},
 {id:'n3',c:'noodle',n:'麻醬乾麵',d:'芝麻醬加烏醋，拌開就香',p:70,tag:'人氣',g:'dry',a:{t:'bowl',a:'#b8773a',b:'#f1d08a',c:'#8a5a2b',dry:1}},
 {id:'n4',c:'noodle',n:'榨菜肉絲麵',d:'清湯底，榨菜脆、肉絲嫩',p:90,g:'noodle',a:{t:'bowl',a:'#e2bd72',b:'#f8e6b0',c:'#b98f45'}},
 {id:'r1',c:'rice',n:'滷肉飯',d:'肥瘦三比七，滷汁淋滿整碗',p:40,tag:'人氣',g:'rice',a:{t:'rice',a:'#7a3a17',c:'#f5c542'}},
 {id:'r2',c:'rice',n:'炸雞腿飯',d:'現炸雞腿配三樣季節小菜',p:130,g:'plate',a:{t:'plate',a:'#c9782d',c:'#5aa04a'}},
 {id:'r3',c:'rice',n:'蝦仁蛋炒飯',d:'粒粒分明，蝦仁給好給滿',p:110,g:'plate',a:{t:'plate',a:'#f0c75a',c:'#f08a6a',fr:1}},
 {id:'s1',rec:1,c:'side',n:'燙青菜',d:'當日時蔬，淋肉燥',p:40,g:'side',a:{t:'small',a:'#4f9a3c',c:'#7a3a17',k:'veg'}},
 {id:'s2',rec:1,rf:['c:noodle','c:rice'],c:'side',n:'滷蛋',d:'滷汁浸一整晚',p:15,a:{t:'small',a:'#8a4a1e',c:'#f5c542',k:'egg'}},
 {id:'s3',c:'side',n:'海帶豆干',d:'冷盤，蒜香微辣',p:35,g:'side',a:{t:'small',a:'#34502a',c:'#a8763e',k:'kelp'}},
 {id:'s4',c:'side',n:'皮蛋豆腐',d:'嫩豆腐配醬油膏、柴魚片',p:45,a:{t:'small',a:'#f4efe0',c:'#3a2a1a',k:'tofu'}},
 {id:'t1',rec:1,rf:['m:n3','c:rice'],c:'soup',n:'貢丸湯',d:'新竹貢丸，撒芹菜末',p:35,a:{t:'bowl',a:'#e9dcc0',c:'#bfa57a',ball:1}},
 {id:'t2',c:'soup',n:'酸辣湯',d:'豆腐、筍絲、蛋花，白胡椒夠味',p:45,a:{t:'bowl',a:'#a5612b',c:'#f3d36b',egg:1}},
 {id:'d1',rec:1,c:'drink',n:'冬瓜茶',d:'自家熬煮冬瓜磚',p:30,g:'drink',a:{t:'cup',a:'#b8742c'}},
 {id:'d2',rec:1,c:'drink',n:'古早味紅茶',d:'焦糖香，大杯',p:30,g:'drink',a:{t:'cup',a:'#8a3d12'}},
 {id:'d3',c:'drink',n:'無糖豆漿',d:'每天早上現磨',p:30,g:'ice',a:{t:'cup',a:'#efe3c8'}}
];
const ST=['新訂單','製作中','可取餐','已完成','已取消'];
const NEXT=['接單','做好了','已取餐',''];


const DART = { noodle: { t: 'bowl', a: '#c2702f', b: '#f1d08a', c: '#7a3a17' }, rice: { t: 'rice', a: '#7a3a17', c: '#f5c542' }, side: { t: 'small', a: '#4f9a3c', c: '#7a3a17', k: 'veg' }, soup: { t: 'bowl', a: '#e9dcc0', c: '#bfa57a', ball: 1 }, drink: { t: 'cup', a: '#b8742c' } };
const LAB = { take: ['已送出', '製作中', '可以取餐', '已取餐'], dine: ['已送出', '製作中', '送餐中', '已完成'] };

/* drawings: light from top left */
const svg=(b,vb='0 0 120 90')=>`<svg viewBox="${vb}" aria-hidden="true">${b}</svg>`;
const shadow=(rx=46)=>`<ellipse cx="62" cy="83" rx="${rx}" ry="5" fill="#000" opacity=".16"/>`;
function art(x){
 if(x.t==='cup') return svg(shadow(24)+
  `<path d="M38 16h44l-6.5 64h-31z" fill="#fff" opacity=".5" stroke="#cfc8b9" stroke-width="1.5"/>
   <path d="M40.3 34h39.4l-4.4 44H44.7z" fill="${x.a}"/>
   <path d="M40.3 34h39.4l-.5 5H40.8z" fill="#fff" opacity=".25"/>
   <rect x="47" y="40" width="11" height="11" rx="2.5" fill="#fff" opacity=".4"/>
   <rect x="61" y="47" width="10" height="10" rx="2.5" fill="#fff" opacity=".3"/>
   <path d="M44 20l3 56" stroke="#fff" stroke-width="3" opacity=".55" stroke-linecap="round"/>
   <path d="M66 2l-5 50" stroke="#d7372b" stroke-width="5" stroke-linecap="round"/>`);
 if(x.t==='plate'){
  let f=`<ellipse cx="60" cy="59" rx="53" ry="17" fill="#d9d1c1"/><ellipse cx="60" cy="56" rx="53" ry="17" fill="#fbf8f2"/><ellipse cx="60" cy="56" rx="41" ry="12" fill="#f0ebe0"/>`;
  if(x.fr) f+=`<path d="M24 58Q60 16 96 58Q60 68 24 58Z" fill="${x.a}"/><path d="M34 50Q56 28 76 34" stroke="#fff" stroke-width="3" opacity=".4" fill="none" stroke-linecap="round"/>`+
   [[46,46],[64,40],[74,52],[52,56]].map(([a,b])=>`<path d="M${a} ${b}q6-7 12 0" stroke="${x.c}" stroke-width="4.5" fill="none" stroke-linecap="round"/>`).join('')+
   [[40,54],[60,50],[82,56],[68,58]].map(([a,b])=>`<circle cx="${a}" cy="${b}" r="2.4" fill="#5aa04a"/>`).join('');
  else f+=`<path d="M22 58Q40 30 62 56Q42 66 22 58Z" fill="#fffdf6"/><path d="M28 54Q40 40 52 50" stroke="#e8e2d4" stroke-width="2" fill="none"/>
   <path d="M60 52c4-16 26-22 34-10s-6 22-20 18l-8 6c-3 2-7-1-5-4z" fill="${x.a}"/><path d="M66 46c4-8 16-12 22-6" stroke="#fff" stroke-width="3" opacity=".35" fill="none" stroke-linecap="round"/>
   <path d="M54 62l-6 6" stroke="#f3eadb" stroke-width="5" stroke-linecap="round"/>
   <ellipse cx="44" cy="44" rx="9" ry="4" fill="${x.c}" transform="rotate(-20 44 44)"/><ellipse cx="38" cy="62" rx="7" ry="3.5" fill="#e9b949"/>`;
  return svg(shadow(50)+f);
 }
 if(x.t==='small'){
  let f=`<ellipse cx="60" cy="64" rx="44" ry="14" fill="#d9d1c1"/><ellipse cx="60" cy="61" rx="44" ry="14" fill="#fbf8f2"/><ellipse cx="60" cy="61" rx="34" ry="9" fill="#efe9dd"/>`;
  if(x.k==='veg') f+=[[40,52,-25],[56,48,10],[72,52,30],[50,58,-5],[66,58,15],[78,58,-30]].map(([a,b,r])=>`<ellipse cx="${a}" cy="${b}" rx="13" ry="5" fill="${x.a}" transform="rotate(${r} ${a} ${b})"/>`).join('')+`<ellipse cx="60" cy="52" rx="12" ry="4" fill="${x.c}" opacity=".85"/>`;
  if(x.k==='egg') f+=`<ellipse cx="52" cy="50" rx="15" ry="11" fill="${x.a}"/><ellipse cx="72" cy="54" rx="13" ry="9" fill="#9b5a28"/><ellipse cx="72" cy="54" rx="8" ry="5.5" fill="#f0e6d2"/><circle cx="72" cy="54" r="3.6" fill="${x.c}"/><ellipse cx="47" cy="45" rx="5" ry="3" fill="#fff" opacity=".3"/>`;
  if(x.k==='kelp') f+=[[38,52],[50,48],[62,54],[74,49]].map(([a,b])=>`<path d="M${a} ${b}q6-10 14 0q-6 8-14 0z" fill="${x.a}"/>`).join('')+[[46,56],[66,58],[56,52]].map(([a,b])=>`<rect x="${a}" y="${b-5}" width="12" height="9" rx="2" fill="${x.c}"/>`).join('');
  if(x.k==='tofu') f+=`<rect x="38" y="40" width="44" height="20" rx="4" fill="${x.a}"/><path d="M38 44h44" stroke="#fff" opacity=".5"/><path d="M42 48q18 10 36-2" stroke="${x.c}" stroke-width="5" fill="none" stroke-linecap="round"/><ellipse cx="52" cy="44" rx="6" ry="4" fill="#3b4a2c"/><ellipse cx="68" cy="45" rx="6" ry="4" fill="#3b4a2c"/><path d="M48 40l6-4M62 39l5-5M70 40l4-4" stroke="#d9a45a" stroke-width="2.5" stroke-linecap="round"/>`;
  return svg(shadow(40)+f);
 }
 const r=x.t==='rice';
 const [w,y,rx,ry]=r?[36,42,34,9]:[46,38,44,11];
 let f=`<path d="M${60-w} ${y}Q${60-w+2} 80 60 80Q${60+w-2} 80 ${60+w} ${y}Z" fill="#f4eee3"/>
  <path d="M${60+w} ${y}Q${60+w-2} 80 60 80Q${60+w-12} 74 ${60+w-6} ${y}Z" fill="#000" opacity=".07"/>
  <path d="M${60-w+6} ${y+16}Q60 ${y+30} ${60+w-6} ${y+16}" stroke="#d7372b" stroke-width="3" fill="none"/>
  <ellipse cx="60" cy="${y}" rx="${w}" ry="${ry+1.5}" fill="#e6dece"/>
  <ellipse cx="60" cy="${y+.5}" rx="${rx}" ry="${ry}" fill="${r?'#fffdf6':x.dry?x.b:x.a}"/>`;
 if(r) f+=`<ellipse cx="56" cy="${y}" rx="20" ry="5.5" fill="${x.a}"/><ellipse cx="51" cy="${y-1.5}" rx="6" ry="2" fill="#fff" opacity=".25"/>
  <ellipse cx="76" cy="${y}" rx="9" ry="5" fill="#9b5a28"/><ellipse cx="76" cy="${y}" rx="5" ry="3" fill="${x.c}"/>`;
 else{
  if(x.b) f+=[[-28,-2],[-14,3],[0,-3],[14,2]].map(([a,b])=>`<path d="M${60+a} ${y+b}q4-4 8 0t8 0" stroke="${x.b}" stroke-width="2.6" fill="none" stroke-linecap="round"/>`).join('');
  if(x.dry) f+=`<ellipse cx="60" cy="${y}" rx="15" ry="4.5" fill="${x.a}"/>`;
  if(x.ball) f+=[[46,0],[62,-3],[74,2]].map(([a,b])=>`<circle cx="${a}" cy="${y+b}" r="6.5" fill="${x.c}"/><circle cx="${a-2}" cy="${y+b-2}" r="2" fill="#fff" opacity=".35"/>`).join('');
  else if(x.egg) f+=[[40,-2],[56,3],[70,-3],[80,2]].map(([a,b])=>`<path d="M${a} ${y+b}q5-5 10 0" stroke="${x.c}" stroke-width="4" fill="none" stroke-linecap="round"/>`).join('')+`<rect x="48" y="${y-5}" width="7" height="7" rx="1.5" fill="#fbf6ea"/><rect x="64" y="${y}" width="7" height="7" rx="1.5" fill="#fbf6ea"/>`;
  else if(!x.dry) f+=[[44,-2,-15],[62,-4,10],[72,3,-5]].map(([a,b,rr])=>`<rect x="${a-8}" y="${y+b-4}" width="16" height="9" rx="3" fill="${x.c}" transform="rotate(${rr} ${a} ${y+b})"/>`).join('');
  f+=[[36,1],[52,4],[58,-5],[82,-2],[88,2]].map(([a,b])=>`<circle cx="${a}" cy="${y+b}" r="2.2" fill="#5aa04a"/>`).join('');
 }
 f+=`<path d="M${60-w+4} ${y-4}Q60 ${y-ry-6} ${60+w-14} ${y-ry-1}" stroke="#fff" stroke-width="1.6" fill="none" opacity=".7"/>`;
 return svg(shadow(r?36:46)+f);
}



/* 店家自己填的圖片設定只接受安全的值，避免被塞進程式碼 */
function safeArt(a) {
  if (!a || typeof a !== 'object') return null;
  const o = {};
  if (['bowl', 'rice', 'plate', 'small', 'cup'].includes(a.t)) o.t = a.t; else return null;
  ['a', 'b', 'c'].forEach(k => { if (/^#[0-9a-f]{3,8}$/i.test(a[k])) o[k] = a[k]; });
  if (['veg', 'egg', 'kelp', 'tofu'].includes(a.k)) o.k = a.k;
  ['dry', 'fr', 'ball', 'egg'].forEach(k => { if (a[k] === 1 || a[k] === true) o[k] = 1; });
  return o;
}
const drawn = m => { const d = DART[m.c] || DART.noodle, s = safeArt(m.a); return art(s ? { ...d, ...s } : d); };
/* 菜色照片：壓縮過的 JPEG，存在 stores/{店}/pics/{p0,p1…}，每份文件放多張 */
let PICS = {}, PICDOCS = {};
const okPic = u => typeof u === 'string' && u.length < 200000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(u);
const pic = m => okPic(PICS[m.id]) ? `<img class="ph" src="${PICS[m.id]}" alt="">` : drawn(m);
/* 客人端的照片：照片有改才重新下載（看 stores/{店}.picV），其他時候用手機裡存的 */
let picVer = null;
async function loadPics(cb) {
  const v = +STORE.picV || 0, key = 'dd-pics-' + SID; if (picVer === v) return; picVer = v;
  try { const c = JSON.parse(localStorage.getItem(key) || 'null'); if (c && c.v === v && c.p && typeof c.p === 'object') { PICS = c.p; return cb(); } } catch (e) { }
  try { const sn = await db.collection(`stores/${SID}/pics`).get(); const P2 = {}; sn.docs.forEach(d => Object.assign(P2, d.data())); PICS = P2; cb(); try { localStorage.setItem(key, JSON.stringify({ v, p: PICS })); } catch (e) { } } catch (e) { console.error(e); }
}
function watchPics(cb) {
  db.collection(`stores/${SID}/pics`).onSnapshot(sn => { PICDOCS = {}; PICS = {}; sn.docs.forEach(d => { PICDOCS[d.id] = d.data(); Object.assign(PICS, d.data()); }); cb && cb(); }, e => console.error(e));
}
/* 分類和選項由店家自己設定；舊資料（寫死的麵館格式）自動轉換 */
let GR = {};
function legacyGroups() {
  const groups = [], seen = {}, map = {};
  const LBL = { noodle: '湯麵', dry: '乾麵', rice: '飯', plate: '便當', side: '小菜', drink: '飲料', ice: '豆漿' }, from = {};
  Object.entries(G).forEach(([k, arr]) => { map[k] = arr.map(g => { const key = JSON.stringify(g); if (!seen[key]) { const id = 'g' + (groups.length + 1); seen[key] = id; from[id] = k; groups.push({ id, n: g.n, m: g.m ? 1 : 0, o: g.o.map(([n, p]) => ({ n, p })) }); } return seen[key]; }); });
  const cnt = {}; groups.forEach(g => { cnt[g.n] = (cnt[g.n] || 0) + 1; });
  groups.forEach(g => { if (cnt[g.n] > 1) g.n = `${g.n}（${LBL[from[g.id]] || from[g.id]}）`; });
  return { groups, map };
}
/* 套餐：點某些菜可以加價，再從每一組裡挑幾樣。存在 stores.sets：
   { id, n 名稱, p 加多少, on 開放給客人, r 一定要配, w 哪些菜可以配（c:分類、m:菜）, sl:[{ id, n 組名, k 選幾樣, o:[{ i 哪道菜, p 再加多少 }] }] } */
function normParts(v) {
  const ids = L => (Array.isArray(L) ? L : []).map(s => String(s ?? '').replace(/[^\w-]/g, '').slice(0, 30)).filter(Boolean).slice(0, 150), tm = s => okHM(s) ? String(s).padStart(5, '0') : '00:00';
  return (Array.isArray(v) ? v : []).filter(p => p && p.id).slice(0, 8).map(p => ({ id: String(p.id).replace(/[^\w-]/g, '').slice(0, 30), n: String(p.n ?? '').slice(0, 12), f: tm(p.f), t: tm(p.t), c: ids(p.c), m: ids(p.m) }));
}
function normSets(v) {
  const id = s => String(s ?? '').replace(/[^\w-]/g, '').slice(0, 30), pr = p => Math.min(9999, Math.max(0, Math.round(+p || 0)));
  const opt = L => (Array.isArray(L) ? L : []).slice(0, 30).map(o => ({ i: id(o?.i), p: pr(o?.p) })).filter(o => o.i), kk = k => Math.min(9, Math.max(1, Math.round(+k || 1)));
  const slot = L => (Array.isArray(L) ? L : []).filter(g => g && g.id).slice(0, 6).map(g => ({ id: id(g.id), ...(g.n != null ? { n: String(g.n).slice(0, 20) } : {}), k: kk(g.k), o: opt(g.o) }));
  return (Array.isArray(v) ? v : []).filter(s => s && s.id).slice(0, 20).map(s => ({ id: id(s.id), n: String(s.n ?? '').slice(0, 20), p: pr(s.p), on: s.on ? 1 : 0, ...(s.r ? { r: 1 } : {}), w: (Array.isArray(s.w) ? s.w : []).filter(k => /^[cm]:[\w-]{1,30}$/.test(k)).slice(0, 80), sl: slot(s.sl), ...(+s.pt > 0 ? { pt: +s.pt } : {}), ...(Array.isArray(s.ph) ? { ph: s.ph.slice(-5).filter(h => h && h.v).map(h => ({ t: +h.t || 0, v: { p: pr(h.v.p), sl: slot(h.v.sl) } })) } : {}) }));
}
const slotO = g => g.o.filter(o => B(o.i)); /* 已經刪掉的菜不算 */
const setWhy = s => { if (!s.w.some(k => k.startsWith('c:') ? STORE.menu.some(m => m.c === k.slice(2)) : B(k.slice(2)))) return '還沒選哪些菜可以配這個套餐'; if (!s.sl.length) return '還沒有可以選的東西'; const g = s.sl.find(g => slotO(g).length < g.k); return g ? `「${g.n || '沒有名字'}」要選 ${g.k} 樣，但只放了 ${slotO(g).length} 道` : ''; };
const setsFor = m => m ? STORE.sets.filter(s => s.on && (s.w.includes('m:' + m.id) || s.w.includes('c:' + m.c)) && !setWhy(s)) : [];
const setOut = (s, f = isOut0) => s.sl.some(g => slotO(g).filter(o => !f(B(o.i))).length < g.k); /* 賣到湊不滿一份 */
/* 一定要配套餐的菜，套餐湊不滿就等於點不了 */
const reqOut = (m, f) => { const L = setsFor(m); return L.some(s => s.r) && L.every(s => setOut(s, f)); };
const reqSet = m => setsFor(m).some(s => s.r);
const setOf = l => l.st ? setsFor(B(l.id)).find(s => s.id === l.st.id) || null : null;
/* 購物車這一行的套餐挑了哪些：g 哪一組、i 菜、ch 選項、p 再加多少 */
const setP = l => { const s = setOf(l); return s ? s.sl.flatMap(g => (Array.isArray(l.st.s?.[g.id]) ? l.st.s[g.id] : []).filter(x => B(x?.i)).map(x => ({ g: g.id, i: x.i, ch: x.ch || {}, p: g.o.find(o => o.i === x.i)?.p, m: B(x.i) })).filter(x => x.p !== undefined)) : []; };
/* 一選就幫客人填好沒得選的（剛好只有這幾樣） */
const newSt = s => ({ id: s.id, s: Object.fromEntries(s.sl.map(g => { const L = slotO(g).filter(o => !isOut0(B(o.i))); return [g.id, L.length === g.k ? L.map(o => ({ i: o.i, ch: defCh(B(o.i)) })) : []]; })) });
/* 店家改過套餐後，把購物車裡的整理成現在有的樣子；套餐沒了就變回單點 */
function stFix(l) {
  if (!l.st) return l; const s = setOf(l); if (!s) { const { st, ...r } = l; return { ...r, sx: 1 }; } /* sx：購物車裡寫一行，讓客人知道變成單點了 */
  const P = setP(l); return { ...l, st: { id: s.id, s: Object.fromEntries(s.sl.map(g => [g.id, P.filter(x => x.g === g.id).slice(0, g.k).map(x => ({ i: x.i, ch: chOk({ id: x.i, ch: x.ch }) ? x.ch : defCh(x.m) }))])) } };
}
function normStore(x) {
  x.menu = Array.isArray(x.menu) ? x.menu.filter(m => m && typeof m === 'object') : [];
  x.menu.forEach(m => { m.id = String(m.id ?? '').replace(/[^\w-]/g, '').slice(0, 30) || ('x' + Math.random().toString(36).slice(2, 8)); });
  if (!Array.isArray(x.cats) || !x.cats.length) { x.cats = C.map(([id, n]) => ({ id, n })); x._legacy = 1; }
  if (!Array.isArray(x.groups)) { const { groups, map } = legacyGroups(); x.groups = groups; x.menu.forEach(m => { if (!Array.isArray(m.gs)) m.gs = map[m.g] || []; }); x._legacy = 1; }
  x.cats = x.cats.filter(c => c && c.id).map(c => ({ id: String(c.id).replace(/[^\w-]/g, '').slice(0, 30), n: String(c.n ?? '').slice(0, 20) }));
  x.groups = x.groups.filter(g => g && g.id).map(g => ({ ...(+g.pt > 0 ? { pt: +g.pt } : {}), ...(Array.isArray(g.pp) ? { pp: g.pp.slice(0, 20).map(o => ({ n: String(o?.n ?? ''), p: +o?.p || 0 })) } : {}), ...(Array.isArray(g.ph) ? { ph: g.ph.slice(-5).filter(h => h && Array.isArray(h.o)).map(h => ({ t: +h.t || 0, o: h.o.slice(0, 20).map(o => ({ n: String(o?.n ?? ''), p: +o?.p || 0 })) })) } : {}), id: String(g.id).replace(/[^\w-]/g, '').slice(0, 30), n: String(g.n ?? '').slice(0, 20), m: g.m ? 1 : 0, ...(g.d ? { d: 1 } : {}), o: (Array.isArray(g.o) ? g.o : []).slice(0, 20).map(o => ({ n: String(o?.n ?? '').slice(0, 20), p: Math.max(0, Math.round(+o?.p || 0)), ...(o?.x ? { x: String(o.x).slice(0, 10) } : {}), ...(o?.nv ? { nv: 1 } : {}), ...(oAl(o || {}).length ? { al: oAl(o) } : {}) })).filter(o => o.n) }));
  x.sets = normSets(x.sets); x.parts = normParts(x.parts);
  const tmap = v => { const o = {}; if (v && typeof v === 'object' && !Array.isArray(v)) Object.entries(v).slice(0, 400).forEach(([k, t]) => { if (typeof t === 'string' && t.trim()) o[String(k).slice(0, 80)] = t.slice(0, 80); }); return o; };
  x.i18n = { en: tmap(x.i18n && x.i18n.en), ja: tmap(x.i18n && x.i18n.ja) };
  { const l = x.lim, ok = v => v && typeof v === 'object' && !Array.isArray(v), nm = v => Object.fromEntries(Object.entries(ok(v) ? v : {}).filter(([k, n]) => /^[\w-]{1,30}$/.test(k) && Number.isFinite(+n)).slice(0, 150).map(([k, n]) => [k, Math.max(-1, Math.min(9999, Math.round(+n)))])); x.lim = ok(l) && l.d ? { d: String(l.d), c: String(l.c || l.d), q: nm(l.q), l: nm(l.l), t: toMs(l.t) } : null; }
  x.off = Array.isArray(x.off) ? [...new Set(x.off.map(Number).filter(i => i >= 0 && i <= 6))] : [];
  x.menu.forEach(m => { if (!Array.isArray(m.gs)) m.gs = []; });
  GR = Object.fromEntries(x.groups.map(g => [g.id, g]));
  return x;
}
const gsOf = m => (m.gs || []).map(id => GR[id]).filter(g => g && g.o.length);
function catsOf() { const ids = new Set(STORE.cats.map(c => c.id)); return STORE.menu.some(m => !ids.has(m.c)) ? [...STORE.cats, { id: '_other', n: '其他' }] : STORE.cats; }
const inCat = (m, c) => c.id === '_other' ? !STORE.cats.some(x => x.id === m.c) : m.c === c.id;

/* 集點卡：手機號碼先轉成一串代碼（SHA-256）才存，資料庫裡沒有號碼本身 */
const LOY = () => { const l = STORE && STORE.loy; return l && l.on ? { need: Math.min(30, Math.max(3, Math.round(+l.need) || 10)), gift: String(l.gift || '小菜一份').slice(0, 30) } : null; };
/* 接單方式：auto 直接進廚房、confirm 店員按接單才進廚房、pay 收款後才進廚房（防止離開店的人亂點） */
const FLOW = () => ['confirm', 'pay'].includes(STORE && STORE.flow) ? STORE.flow : 'auto';
const KSEEN = new Set();
const kOk = o => { if (KSEEN.has(o.id)) return true; const r = o.src === 'pos' || o.st >= 1 || !!o.paid || (FLOW() === 'auto' && !susWhy(o)); if (r && FLOW() === 'auto') KSEEN.add(o.id); return r; };
/* 可疑的單先不進廚房，要店員按「接單」：外帶金額大、金額跟菜單對不上、同一桌或同一支電話 10 分鐘內第 3 張以上 */
function susWhy(o) {
  if (o.src === 'pos' || o.st !== 0 || typeof ORD === 'undefined') return '';
  if (o.mode === 'take' && payAmt(o) >= 1000) return `外帶金額比較大（$${payAmt(o)}），建議先打電話 ${o.phone || ''} 確認再做`;
  if (checkOrder(o) && !priceOld(o)) return '金額跟菜單算出來的不一樣，確認後再做'; /* 菜單是在下單後才改的，就不算可疑 */
  const same = ORD.filter(x => x.id !== o.id && x.src !== 'pos' && x.st !== 4 && x.t <= o.t && o.t - x.t < 10 * 60000 && (o.mode === 'dine' ? x.mode === 'dine' && x.table === o.table : o.phone && x.phone === o.phone));
  if (same.length >= 5) return o.mode === 'dine' ? `${o.table} 號桌 10 分鐘內第 ${same.length + 1} 張，確認真的有人點再做` : `同一支電話 10 分鐘內第 ${same.length + 1} 張，確認再做`;
  return '';
}
const digits = s => String(s || '').replace(/\D/g, '');
const okPhone = s => /^\d{8,15}$/.test(digits(s));
async function lkey(phone) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(SID + '|' + digits(phone))); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 40); }
const dots = (p, need) => `<div class="dots" aria-label="${p} / ${need} 點">${Array.from({ length: need }, (_, i) => `<i class="${i < p ? 'on' : ''}"></i>`).join('')}</div>`;
/* 等候時間：店家後台算好寫進 stores/{店}.wait，客人直接讀（超過 20 分鐘沒更新就不顯示） */
function waitNow() { const w = HBW || (STORE && STORE.wait); if (!w || !w.at || !(+w.m > 0) || Date.now() - toMs(w.at) > 20 * 60000 || !isOpen() || STORE.accepting === false) return null; return { m: Math.round(+w.m), n: Math.max(0, Math.round(+w.n || 0)) }; }
const waitTxt = w => T('現在點，大約 {m} 分鐘可以好', { m: w.m }) + (w.n ? T('（前面還有 {n} 張單）', { n: w.n }) : '');

/* ---------- 共用 ---------- */
let STORE = null;
let tt = 0;
function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('on'), 1900); }
function show(s) { $(s).classList.add('open'); $('#bd').classList.add('on'); $(s).scrollTop = 0; }
function hide() { ['#opt', '#done', '#cart', '#up', '#grp'].forEach(s => $(s).classList.remove('open')); $('#bd').classList.remove('on'); }
const wide = () => matchMedia('(min-width:960px)').matches;
function only(...ids) { ['#landing', '#legal', '#shop', '#store', '#kds', '#board', '#plat', '#gate', '#missing'].forEach(s => { $(s).hidden = !ids.includes(s); }); }
let ac = null;
function unlock() { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state !== 'running') ac.resume(); } catch (e) { } }
function ding(on = true) { if (!on || !ac) return; try { const t = ac.currentTime + .05;[[880, 0], [1320, .16], [880, .55], [1320, .71]].forEach(([f, d]) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime(.35, t + d + .02); g.gain.exponentialRampToValueAtTime(.001, t + d + .4); o.connect(g); g.connect(ac.destination); o.start(t + d); o.stop(t + d + .45); }); } catch (e) { } }
addEventListener('pointerdown', unlock, true);
/* 後台、廚房：螢幕不自動變暗，免得漏單 */
const OWNV = !!SID && (VIEW === 'admin' || VIEW === 'kitchen' || VIEW === 'board');
let wlock = null;
async function keepAwake() { if (!OWNV || wlock || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return; try { wlock = await navigator.wakeLock.request('screen'); wlock.addEventListener('release', () => { wlock = null; }); } catch (e) { } }
if (OWNV) { document.addEventListener('visibilitychange', keepAwake); addEventListener('pointerdown', keepAwake, true); }

function hero(name, sub1, sub2) {
  $('#logoC').textContent = (name || '點')[0]; $('#shopN1').textContent = name; $('#shopN2').textContent = name;
  $('#hours').textContent = sub1 || ''; $('#addr').textContent = sub2 || '';
  document.title = name;
  if (!$('#big').innerHTML) $('#big').innerHTML = svg(`<g class="steam"><path d="M44 30q-6-8 0-14t0-14"/><path d="M62 28q-6-8 0-14t0-14"/><path d="M80 30q-6-8 0-14t0-14"/></g><g transform="translate(0 30)">${art(DEFMENU[0].a).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g>`, '0 0 120 120');
}
function isOpen(d = new Date()) {
  const { min, wd } = tpParts(d);
  const c = tzDay(d); return daySegs(wd, c).some(([a, b]) => min >= a && min < b) || daySegs(wd - 1, dayAdd(c, -1)).some(([a, b]) => b > 1440 && min < b - 1440);
}
/* 外帶可以選的取餐時間：今天和明天的營業時段內，開門 15 分鐘後到打烊，每 15 分鐘一格 */
function slots() {
  const { min, wd } = tpParts(), win = [], c = tzDay();
  [-1, 0, 1].forEach(k => daySegs(wd + k, dayAdd(c, k)).forEach(([a, b]) => win.push([a + 1440 * k + 15, b + 1440 * k])));
  const out = []; const lead = Math.max(20, (!POS && waitNow()?.m) || 0); for (let t = Math.ceil((min + lead) / 15) * 15; t < 2880 && (t < 1440 || out.length < 24); t += 15) { if (win.some(([a, b]) => t >= a && t <= b)) { const m = t % 1440; out.push((t >= 1440 ? '明天 ' : '') + pad(Math.floor(m / 60)) + ':' + pad(m % 60)); } }
  return out;
}
const slotDay = v => String(v).startsWith('明天') ? dayAdd(tzDay(), 1) : tzDay();
function storeHero() {
  hero(STORE.name, hoursTxt(), [STORE.addr, STORE.tel].filter(Boolean).join(' · '));
  const o = isOpen(); $('#open').className = 'stat' + (o ? '' : ' off'); $('#open span').textContent = o ? T('營業中') : (slots().length ? T('休息中，外帶可先預約') : T('休息中'));
  const e = $('#hol'); if (e) { const h = POS ? null : holNext(); e.hidden = !h; e.className = h && h.f <= tzDay() && !isOpen() ? 'now' : ''; e.textContent = h ? holT(h) : ''; }
}

/* =====================================================================
   客人點餐
   ===================================================================== */
const CK = 'dd-' + (POS ? 'pos-' : '') + SID;
let S = { mode: 'dine', table: '1', pick: '', name: '', phone: '', note: '', cart: [], mine: [], lon: false, lphone: '', lk: '', paid: false };
let D = null, editAt = -1, q = '', upFor = '', upId = '';
const trk = {}, subs = {}, lastSt = {}, trkO = {};
/* 叫店員：0 不開、1 加水和請店員過來、2 再加「我要結帳」 */
const BELL = () => { const v = STORE?.cfg?.bell; return [0, 1, 2].includes(v) ? v : 1; }, CALLW = { pay: '我要結帳', water: '加水、餐具', help: '請店員過來' }, CALLT = {};
const B = id => STORE && STORE.menu.find(m => m.id === id);
const saveC = () => { try { localStorage.setItem(CK, JSON.stringify(S)); } catch (e) { } tabPush(); };
const optP = (m, ch) => { let p = 0; gsOf(m).forEach(g => { const v = ch[g.id]; g.o.forEach(o => { if (g.m ? (Array.isArray(v) && v.includes(o.n)) : v === o.n) p += o.p; }); }); return p; };
const unit = l => { const m = B(l.id); if (!m) return 0; const s = setOf(l); return (+m.p || 0) + optP(m, l.ch) + (s ? s.p + setP(l).reduce((a, x) => a + x.p + optP(x.m, x.ch), 0) : 0); };
const HIDE = ['一般', '正常', '正常冰'];
const chL = (m, ch) => gsOf(m).flatMap(g => { const v = ch[g.id]; return g.m ? (Array.isArray(v) ? v : []) : [v]; }).filter(v => v && !HIDE.includes(v));
/* 套餐寫成「套餐名：＋貢丸湯、＋燙青菜（不辣）」，跟在主餐的選項後面；廚房和後台看到＋就換行（oH） */
const setTxt = l => { const s = setOf(l); return s ? `${s.n}：` + setP(l).map(x => { const c = chL(x.m, x.ch); return `＋${x.m.n}${c.length ? `（${c.join('、')}）` : ''}`; }).join('、') : ''; };
const setTxtL = l => { const s = setOf(l), j = LANG === 'en' ? ', ' : '、'; return s ? `${TX(s.n)}${LANG === 'en' ? ': ' : '：'}` + setP(l).map(x => { const c = chL(x.m, x.ch).map(TX); return `＋${TX(x.m.n)}${c.length ? (LANG === 'en' ? ` (${c.join(j)})` : `（${c.join(j)}）`) : ''}`; }).join(j) : ''; };
/* 套餐的每一樣自己一行；份數不只一份時寫 ×2，廚房才不會少做 */
const oH = (s, q = 1, on = true) => {
  s = String(s || ''); const at = on ? s.search(/[：:] ?＋/) : -1; if (at < 0) return esc(s);
  const nt = s.search(/、備註：/), end = nt > at ? nt : s.length, P = []; let d = 0, cur = '';
  for (const c of s.slice(at + 1, end).trim()) { if ('（('.includes(c)) d++; else if ('）)'.includes(c)) d--; if (c === '＋' && d <= 0 && /^$|[、,] ?$/.test(cur)) { if (cur) P.push(cur.replace(/[、,] ?$/, '')); cur = '＋'; } else cur += c; }
  P.push(cur); /* 只有真的是套餐才換行；客人在備註自己寫「＋」、括號裡的選項都不切 */
  return esc(s.slice(0, at + 1)) + P.map(x => `<span class="sc">${esc(x)}${q > 1 ? ` ×${q}` : ''}</span>`).join('') + esc(s.slice(end).replace(/^、/, ''));
};
const optTxt = l => { const m = B(l.id); return m ? [...chL(m, l.ch), setTxt(l)].filter(Boolean).join('、') : ''; };
const count = () => allC().reduce((a, l) => a + l.q, 0);
const total = () => allC().reduce((a, l) => a + unit(l) * l.q, 0);
const defCh = m => Object.fromEntries(gsOf(m).map(g => [g.id, g.m ? [] : (g.d ? (g.o.find(o => !oOut(o)) || {}).n || null : null)]));
const missG = (m, ch) => gsOf(m).filter(g => !g.m && !g.o.some(o => o.n === ch[g.id]));
const missing = l => { const m = B(l.id); if (!m) return []; const s = setOf(l), P = setP(l); return [...missG(m, l.ch), ...(s ? s.sl.flatMap(g => { const L = P.filter(x => x.g === g.id); return [...(L.length < g.k ? [{ n: g.n || '套餐' }] : []), ...L.flatMap(x => missG(x.m, x.ch))]; }) : reqSet(m) ? [{ n: '套餐' }] : [])]; };
const outG = (m, ch) => { for (const g of gsOf(m)) { const v = ch[g.id], vs = g.m ? (Array.isArray(v) ? v : []) : [v]; const o = g.o.find(o => vs.includes(o.n) && oOut(o)); if (o) return o.n; } return ''; };
const outPick = l => { const m = B(l.id); if (!m) return ''; let r = outG(m, l.ch); setP(l).forEach(x => { r = r || (goneC(x.m) ? x.m.n : outG(x.m, x.ch)); }); return r; };
const chOk = l => { const m = B(l.id); return m && l.ch && typeof l.ch === 'object' && gsOf(m).every(g => g.id in l.ch) && Object.keys(l.ch).every(k => GR[k]); };
/* 加購推薦：m.rf 是「點什麼的時候推薦」，c:分類、m:菜；沒設定就是不管點什麼都推薦。指定那道菜的排最前面，再來是整類，最後才是都推薦的 */
const rfOf = m => (Array.isArray(m.rf) ? m.rf : []).filter(k => typeof k === 'string' && (k.startsWith('c:') ? STORE.cats.some(c => c.id === k.slice(2)) : k.startsWith('m:') && k !== 'm:' + m.id && B(k.slice(2))));
const rfRank = (r, ids) => { const f = rfOf(r); if (!f.length) return Array.isArray(r.rf) && r.rf.length ? 0 : 1; /* 選過的對象都刪掉了：先不推薦，等店家重選 */ return ids.some(id => f.includes('m:' + id)) ? 3 : ids.some(id => f.includes('c:' + B(id)?.c)) ? 2 : 0; };
const recFor = (ids, not = ids) => STORE.menu.map((m, i) => ({ m, i, k: m.rec && !isOut(m) && !not.includes(m.id) && (!VGF() || vgOf(m)) && !hitAl(m).length ? rfRank(m, ids) : 0 })).filter(x => x.k).sort((a, b) => b.k - a.k || a.i - b.i).map(x => x.m);
const recs = () => { const ids = [...new Set(S.cart.map(l => l.id))]; return recFor(ids, S.cart.flatMap(cartIds)).slice(0, 4); };

/* ---------- 多人一起點 ----------
   同桌每個人用自己的手機，連到同一份 stores/{店}/tabs/{代碼}；各自的東西放在底下 m/{自己的編號}（n 稱呼、c 內容）。
   S.cart 永遠只有自己點的，別人的放在 OTH（只看不能改）。其中一個人按送出，全部變成一張單，大家的手機換到下一輪 */
let TAB = null, OTH = [], tabT = 0, tabAsk = 0;
const TAB_MAX = 12, TAB_MS = 6 * 36e5, okTab = s => /^[A-Za-z0-9]{16,24}$/.test(String(s || ''));
const allC = () => OTH.length ? [...S.cart, ...OTH] : S.cart;
const rid = n => { const A = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789', b = crypto.getRandomValues(new Uint8Array(n)); return [...b].map(x => A[x % A.length]).join(''); };
const tref = c => db.doc(`stores/${SID}/tabs/${c}`), mref = (c, k) => tref(c).collection('m').doc(k);
const inTab = () => !!(S.tab && TAB && TAB.code === S.tab.code && !TAB.end);
const tabUrl = () => link(SID, (S.mode === 'dine' ? '&t=' + encodeURIComponent(S.table) : '') + '&g=' + S.tab.code);
const tabG = c => { try { const u = new URL(location.href); if (c) u.searchParams.set('g', c); else u.searchParams.delete('g'); history.replaceState(null, '', u); } catch (e) { } };
const tabMine = () => JSON.stringify(S.cart.map(l => ({ i: l.id, q: l.q, c: l.ch, ...(l.nt ? { nt: l.nt } : {}), ...(l.st ? { st: l.st } : {}), ...(l.up ? { up: 1 } : {}) })));
const tabReady = () => !!(S.tab && S.tab.rl && S.cart.length && S.tab.rl === tabMine()); /* 按過「我點好了」之後又改，就不算好了 */
const tabRaw = x => `${x.n}|${x.c}`;
/* 別人手機傳來的內容，照現在的菜單整理過才用 */
const cleanCh = (m, c) => Object.fromEntries(gsOf(m).map(g => { const v = c && c[g.id]; return [g.id, g.m ? g.o.map(o => o.n).filter(n => Array.isArray(v) && v.includes(n)) : g.o.some(o => o.n === v) ? v : null]; }));
function tabParse(c) {
  try {
    const x = JSON.parse(c); return { r: x.r ? 1 : 0, l: (Array.isArray(x.l) ? x.l : []).slice(0, 40).map(y => {
      const m = B(y?.i); if (!m) return null; const l = stFix({ id: m.id, q: Math.min(99, Math.max(1, Math.round(+y.q) || 1)), nt: String(y.nt || '').slice(0, 30), ch: cleanCh(m, y.c), ...(y.up ? { up: 1 } : {}), ...(y.st && typeof y.st === 'object' ? { st: y.st } : {}) });
      if (l.st) Object.values(l.st.s).forEach(L => L.forEach(z => { z.ch = cleanCh(B(z.i), z.ch); })); return l;
    }).filter(Boolean) };
  } catch (e) { return { r: 0, l: [] }; }
}
const tabOthers = () => inTab() ? [...TAB.M.values()].filter(p => p.k !== S.tab.k).sort((a, b) => a.n < b.n ? -1 : a.n > b.n ? 1 : a.k < b.k ? -1 : 1) : [];
/* 同名的後面加號碼，結帳才分得出是誰的：P＝[[編號, 稱呼]…] */
const uniqN = P => { const M = new Map(), U = new Set(); P.forEach(([k, n]) => { if (M.has(k)) return; let v = n, i = 1; const b = n.replace(/ \d+$/, '').slice(0, 9); while (U.has(v)) v = `${b} ${++i}`; U.add(v); M.set(k, v); }); return M; };
function tabCalc() {
  const O = tabOthers(); if (inTab()) { const N = uniqN([...O.map(p => [p.k, p.n]), [S.tab.k, S.tab.n]].sort((a, b) => a[0] < b[0] ? -1 : 1)); O.forEach(p => { p.w = N.get(p.k); }); TAB.me = N.get(S.tab.k); }
  OTH = STORE ? O.flatMap(p => { Object.assign(p, tabParse(p.c)); return p.l.map(l => ({ ...l, w: p.w, wk: p.k.slice(0, 6) })); }) : [];
}
/* 還沒被別人用掉的「第幾位」 */
const freeN = () => { const U = tabOthers().map(p => p.n); let i = 1; while (U.includes(T('第 {n} 位', { n: i }))) i++; return T('第 {n} 位', { n: i }); };
function tabDraw() { tabCalc(); renderTabbar(); partTick(); softCart(); if ($('#grp').classList.contains('open') && document.activeElement?.id !== 'gname') drawGrp(); }
function tabOpen(code) {
  TAB?.un.forEach(f => f()); OTH = []; tabAsk = 0; const me = TAB = { code, doc: null, M: new Map(), un: [], seen: false, sent: '', end: 0, quiet: 0 }, on = f => x => { if (TAB === me) f(x); };
  me.un.push(tref(code).onSnapshot(on(d => { if (!d.exists) { if (!d.metadata.fromCache) tabLeave(T('這個一起點的連結已經結束了')); return; } me.doc = d.data(); tabDoc(); }), () => { }));
  me.un.push(tref(code).collection('m').onSnapshot(on(sn => {
    const old = me.M; me.M = new Map(sn.docs.map(d => { const x = d.data(); return [d.id, { k: d.id, n: String(x.n || '').slice(0, 12), c: String(x.c || '') }]; }));
    const mine = sn.docs.find(d => d.id === S.tab.k), live = !sn.metadata.fromCache;
    if (mine && !mine.metadata.hasPendingWrites) me.seen = true; else if (!mine && me.seen && live && !me.end) return tabLeave(T('你已經不在一起點裡了，自己點的還在購物車'));
    if (!mine && live && !me.seen) {
      if (me.M.size >= TAB_MAX) return tabLeave(T('這一桌已經有 {n} 支手機一起點了，請用其中一支點', { n: TAB_MAX }));
      if (!S.tab.n) { S.tab.n = S.nick || freeN(); if (!S.nick) S.tab.df = 1; }
      me.ok = 1; saveC();
    }
    if (S.tab.df && tabOthers().some(p => p.n === S.tab.n && p.k < S.tab.k)) { S.tab.n = freeN(); saveC(); } /* 同時掃進來撞到同一個號碼：編號大的往後補 */
    if (mine && live && !me.syn) { me.syn = 1; const x = mine.data(); me.sent = `${x.n}|${x.c}`; tabPush(); } /* 加完菜馬上重新整理，來不及傳的補傳 */
    tabCalc(); tabMerge(old); tabDraw();
  }), () => { }));
  renderTabbar();
}
/* 有人加入時說一聲 */
function tabMerge(old) { if (!old.size || Date.now() < TAB.quiet) return; const nw = tabOthers().filter(p => !old.has(p.k)); if (nw.length) toast(T('{n} 加入了', { n: nw.map(p => p.w).join('、') })); }
/* 自己的購物車有變就傳上去（半秒內的連續動作只傳一次） */
function tabPush() {
  if (!inTab() || !(TAB.ok || TAB.seen)) return; const c = JSON.stringify({ l: JSON.parse(tabMine()), r: tabReady() ? 1 : 0 }), sig = S.tab.n + '|' + c, me = TAB; if (sig === me.sent) return clearTimeout(tabT);
  clearTimeout(tabT); tabT = setTimeout(() => { if (TAB !== me || me.end) return; if (c.length > 9000) return toast(T('點太多了，請先送出一次再繼續')); me.sent = sig; mref(me.code, S.tab.k).set({ n: S.tab.n.slice(0, 12), c, t: FV.serverTimestamp() }).catch(e => { console.error(e); me.sent = ''; }); }, me.seen ? 500 : 0);
}
/* 內用外帶、桌號整桌一起換 */
function tabMode() { if (inTab() && TAB.doc && !TAB.doc.oid && (TAB.doc.mode !== S.mode || TAB.doc.table !== S.table)) tref(TAB.code).update({ mode: S.mode, table: String(S.table).slice(0, 6) }).catch(e => console.error(e)); }
function tabDoc() {
  const d = TAB.doc; if (d.oid) { if (!SENDING) tabClosed(d); return; }
  if (d.t && Date.now() - toMs(d.t) > TAB_MS) return tabLeave(T('這個一起點的連結已經結束了'));
  if (d.mode !== S.mode || (d.mode === 'dine' && d.table && d.table !== S.table)) { S.mode = d.mode === 'take' ? 'take' : 'dine'; if (S.mode === 'dine') S.table = d.table; saveC(); renderHeroC(); partTick(); softCart(); if (TAB.dl) toast(S.mode === 'dine' ? T('這張單改成 {t} 號桌了', { t: S.table }) : T('這張單改成外帶了')); }
  TAB.dl = 1;
}
let tabNew = false;
async function tabStart() {
  if (S.tab || tabNew || PAUSED()) return; const code = rid(20); tabNew = true; let ok = false;
  if (navigator.onLine !== false) try { ok = await Promise.race([tref(code).set({ t: FV.serverTimestamp(), mode: S.mode, table: String(S.table).slice(0, 6) }).then(() => true), nap(8000)]); } catch (e) { console.error(e); }
  tabNew = false; if (!ok) return toast(T('沒有成功，請檢查網路再試一次')); if (S.tab) return;
  S.tab = { code, k: rid(16), n: S.nick || '', at: Date.now() }; tabG(code); saveC(); tabOpen(code); drawGrp(); hide(); show('#grp');
}
function tabLeave(msg, del) {
  const c = S.tab, me = TAB; clearTimeout(tabT); me?.un.forEach(f => f()); TAB = null; OTH = []; S.tab = null; tabAsk = 0; tabG(''); if (del && c) S.tx = { code: c.code, k: c.k }; saveC();
  if (del) tabDrop();
  if ($('#grp').classList.contains('open')) hide(); renderTabbar(); renderMenu(); softCart(); if (msg) toast(msg);
}
/* 有人按了送出：自己點的有進那張單的就清掉，沒趕上的留著。
   跟自己傳上去的那份（m）比，它在送出後就不能再改，正好是送出去的內容；店員之後改單也不影響。讀不到就等一下再讀，不先換到下一輪 */
async function tabSent(c, oid) {
  const [x, m] = await Promise.all([db.doc(`stores/${SID}/orders/${oid}`).get({ source: 'server' }), mref(c.code, c.k).get({ source: 'server' })]);
  if (m.metadata.hasPendingWrites) throw new Error('pending');
  const o = x.exists ? x.data() : null, k6 = c.k.slice(0, 6); let L = [];
  if (o && m.exists && (o.lines || []).some(l => l.wk === k6)) try { L = JSON.parse(m.data().c).l || []; } catch (e) { }
  const me = S.pend?.id === oid && S.pend.m; if (me) L = JSON.parse(me); /* 是這支手機送的，只是送完就斷線或關掉了 */
  return { o: m.exists || me ? o : null, L };
}
function tabTake(oid, { o, L }) {
  const fix = l => stFix(chOk(l) ? l : { ...l, ch: defCh(B(l.id)) }), key = l => stab([l.id, l.ch, l.nt || '', l.st || 0]), got = [], left = [];
  const W = L.filter(y => B(y?.i)).map(y => ({ s: key(fix({ id: y.i, q: 1, nt: y.nt, ch: y.c || {}, ...(y.st ? { st: y.st } : {}) })), q: +y.q || 0 }));
  S.cart.forEach(l => { const s = key(l); let q = l.q; W.forEach(x => { if (x.s === s && x.q > 0 && q > 0) { const n = Math.min(q, x.q); x.q -= n; q -= n; } }); if (q < l.q) got.push({ ...l, q: l.q - q }); if (q > 0) left.push({ ...l, q }); });
  S.cart = left; if (got.length) S.last = lastOf(got);
  const k3 = tail3(o), no = k3 || o.no; if (!S.mine.some(m => m.id === oid)) { S.mine = [{ id: oid, no: String(o.no), ...(k3 ? { k3 } : {}), mode: o.mode, pickL: o.pickL, table: o.table, day: o.day }, ...S.mine].slice(0, 5); trk[oid] = o.st; }
  ding(); if (!left.length && !$('#opt').classList.contains('open')) hide(); toast(left.length ? T('{no} 送出去了。你後來加的還在購物車，可以再送一次', { no }) : T('大家的單送出去了，單號 {no}', { no }));
}
const nap = ms => new Promise(r => setTimeout(r, ms));
async function tabClosed(d) {
  const me = TAB; if (me.end) return; me.end = 1; let r = null;
  for (let w = 1000; !r; w = Math.min(15000, w * 2)) { try { r = await tabSent(S.tab, d.oid); } catch (e) { await nap(w); } if (TAB !== me) return; }
  if (r.o) tabTake(d.oid, r);
  tabNext(d.nx); renderMenu(); renderCart(); renderMine();
}
/* 離開或換桌：把自己從那一組拿掉，東西才不會兩邊都算；如果那組其實已經送出，有進那張單的就從購物車清掉 */
let tabDropping = false;
async function tabDrop() {
  const c = S.tx; if (!c || tabDropping) return; tabDropping = true;
  try {
    let gone = false; try { await mref(c.code, c.k).delete(); gone = true; } catch (e) { if (e.code !== 'permission-denied') throw e; }
    const d = gone ? null : (await tref(c.code).get({ source: 'server' })).data();
    if (d?.oid) { const r = await tabSent(c, d.oid); if (r.o) { tabTake(d.oid, r); renderMenu(); renderCart(); renderMine(); } }
    if (S.tx === c) S.tx = null; saveC();
  } catch (e) { console.error(e); setTimeout(tabDrop, 8000); }
  tabDropping = false; if (S.tx && S.tx !== c) tabDrop();
}
function tabNext(nx) { if (!okTab(nx)) return tabLeave(''); S.tab = { ...S.tab, code: nx, rl: '', at: Date.now() }; tabG(nx); saveC(); tabOpen(nx); TAB.quiet = Date.now() + 8000; /* 大家陸續換到下一輪，不要說誰加入了，才看得到「送出去了」 */ }
function renderTabbar() {
  const el = $('#tabbar'); if (!el || !STORE) return; if (POS || (PAUSED() && !inTab())) { el.innerHTML = ''; return; }
  const n = inTab() ? Math.max(1, TAB.M.size) : 0;
  el.innerHTML = n ? `<button class="tabb on" data-grp><span><b>${T('一起點中 · {n} 人', { n })}</b><small>${T('各點各的，最後一個人按送出')}</small></span><i>${T('邀請朋友')}</i></button>` : `<button class="tabb" data-tabnew><span><b>${T('找朋友一起點')}</b><small>${T('每個人用自己的手機，一起送出')}</small></span><i>＋</i></button>`;
}
const whoSumC = L => L.reduce((a, l) => a + unit(l) * l.q, 0);
function drawGrp() {
  if (!S.tab) return; const O = tabOthers();
  $('#grp').innerHTML = `<div class="sh"><h2>${T('和朋友一起點')}</h2><button class="x" data-close aria-label="${T('關閉')}">×</button></div>
    <p class="sample" style="margin:0">${T('朋友用手機相機掃這個，就會跟你點在同一張單。')}</p><div class="gqr">${qrSvg(tabUrl())}</div>
    <button class="btn" data-tabshare>${T('把連結傳給朋友')}</button>
    <label for="gname">${T('你的稱呼（朋友和店員看得到）')}</label><input id="gname" maxlength="12" autocomplete="off" value="${esc(S.tab.n)}" placeholder="${T('例如 小美')}">
    <ul class="gl"><li><b>${esc(TAB?.me || S.tab.n)}${T('（你）')}</b><span>$${whoSumC(S.cart)}</span></li>${O.map(p => `<li><b>${esc(p.w || p.n)}</b><span>$${whoSumC(p.l || [])}</span></li>`).join('')}</ul>
    <p class="sample">${T('每個人各點各的。都點好之後，其中一個人按送出就好，結帳時看得到每個人多少錢。')}</p>
    <div class="row2"><button class="btn ghost" data-tableave>${T('不一起點了')}</button><button class="btn" data-close>${T('繼續點餐')}</button></div>`;
}
/* 購物車裡別人點的 */
function tabCart() {
  if (!inTab()) return ''; const O = tabOthers();
  return `<div class="tabc"><div class="mh"><b>${T('朋友點的')}</b><button class="lnk" data-grp>${T('邀請朋友')}</button></div>${O.map(p => `<div class="tabp"><div class="tph"><b>${esc(p.w || p.n)}</b><small class="${p.r ? 'yes' : ''}">${p.r ? T('✓ 點好了') : T('還在選')}</small><span>$${whoSumC(p.l || [])}</span></div>${(p.l || []).map(l => { const o = optTxtL(l), bad = lineBad(l); return `<div class="oline"><span>${esc(TX(B(l.id).n))} ×${l.q}${o ? `<small>${oH(o, 1, !!l.st)}</small>` : ''}${l.nt ? `<small>${T('備註')}：${esc(l.nt)}</small>` : ''}${bad ? `<small class="need">${T('這樣現在不能點，請他改一下')}</small>` : ''}</span><span>$${unit(l) * l.q}</span></div>`; }).join('')}<button class="lnk red" data-tabkick="${esc(p.k)}">${T('這次不算{n}', { n: esc(p.w || p.n) })}</button></div>`).join('') || `<p class="sample">${T('還沒有朋友加入，按「邀請朋友」給他們掃。')}</p>`}</div>`;
}
/* 這一行現在為什麼不能送（空字串＝可以） */
const lineBad = l => { const m = B(l.id); return goneC(m) ? outNow(m) ? T('剛賣完了，請移除') : T('這個時間沒有供應（{t}）', { t: esc(partTxt(m)) }) : outPick(l) ? T('「{o}」賣完了，請按修改', { o: esc(TX(outPick(l))) }) : overIn(l) ? overIn(l) === l.id ? T('只剩 {n} 份，請減少數量', { n: leftOf(l.id) }) : T('「{n}」只剩 {k} 份，請減少數量', { n: esc(TX(B(overIn(l)).n)), k: leftOf(overIn(l)) }) : missing(l).length ? T('還沒選{g}，請按修改', { g: esc(missing(l).map(g => TX(g.n)).join('、')) }) : ''; };
const lineO = l => [optTxt(l), l.nt ? '備註：' + l.nt : ''].filter(Boolean).join('、').slice(0, 400);
const lastOf = L => ({ at: Date.now(), L: L.map(l => ({ id: l.id, n: B(l.id)?.n || '', o: chL(B(l.id), l.ch).join('、'), q: l.q, ch: clone(l.ch), nt: l.nt || '', ...(setOf(l) ? { st: clone(l.st) } : {}) })) });
/* 店員點餐（?v=pos）：同一套點餐畫面，但不擋營業時間、不用填電話，外帶可以選「現場」 */
const pickList = () => { fixPick(); return POS ? ['現場', ...slots()] : slots(); };
/* 選的取餐時間連日期一起記（S.pickD）：過了午夜「明天 12:00」要變成「12:00」，日期過了就當沒選過 */
function fixPick() {
  if (!S.pick || S.pick === '現場') return; const k = String(S.pick).match(/(\d{1,2}:\d{2})$/), c = tzDay();
  if (!k || !S.pickD || S.pickD < c) { S.pick = ''; S.pickD = ''; return; }
  S.pick = (S.pickD > c ? '明天 ' : '') + k[1];
}
/* 自己選過的時間現在不能選了（店家排休假、時間過了）：不要默默換成別的時間，請他重選 */
const pickGone = s => S.mode === 'take' && !!S.pick && !s.includes(S.pick);
let pkDay = ''; /* 客人在購物車看到的取餐是哪一天 */
const pickLabel = v => v === '現場' ? T('現場') : String(v).startsWith('最快 ') ? T('最快 {t}', { t: String(v).slice(3) }) : String(v).startsWith('明天') ? T('明天') + ' ' + String(v).slice(3) : v;
const optTxtL = l => { const m = B(l.id); return m ? [...chL(m, l.ch).map(TX), setTxtL(l)].filter(Boolean).join(LANG === 'en' ? ', ' : '、') : ''; };
function modeLine() {
  if (S.mode === 'dine') return T('內用 · {n} 號桌', { n: esc(S.table) });
  if (POS) return `外帶 · ${S.pick && pickList().includes(S.pick) ? esc(pickLabel(S.pick)) : '現場'}`;
  const s = slots(); if (!s.length) return T('外帶自取 · 今天和明天都沒有可取餐的時間');
  fixPick(); if (pickGone(s)) return T('外帶自取 · 請重新選取餐時間');
  return S.pick && s.includes(S.pick) ? T('外帶自取 · 預約 {t} 取餐', { t: esc(pickLabel(S.pick)) }) : T('外帶自取 · 最快 {t} 可取餐', { t: esc(pickLabel(s[0])) });
}
function applyStatic() {
  document.documentElement.lang = LANG === 'zh' ? 'zh-Hant' : LANG;
  document.querySelectorAll('[data-i]').forEach(e => { e.textContent = T(e.dataset.i); });
  document.querySelectorAll('[data-ip]').forEach(e => { e.placeholder = T(e.dataset.ip); });
  document.querySelectorAll('[data-lang]').forEach(b => b.setAttribute('aria-pressed', b.dataset.lang === LANG));
  const bb = $('#bigBtn'); if (bb) bb.setAttribute('aria-pressed', document.body.classList.contains('bigt'));
}
function renderHeroC() {
  storeHero();
  const noDine = !POS && (+STORE.tables || 0) === 0; /* 桌數設 0：只做外帶 */
  if (noDine && S.mode === 'dine') { S.mode = 'take'; saveC(); }
  document.querySelectorAll('[data-mode="dine"]').forEach(b => { const g = b.closest('.seg'); if (g) g.hidden = noDine; });
  document.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === S.mode));
  $('#modeinfo').innerHTML = modeLine();
  $('#paused').hidden = !PAUSED(); if ($('#posPause')) $('#posPause').hidden = !(POS && STORE.accepting === false);
  { const b = !PAUSED() && BUSY(); ['#busy', '#busyC'].forEach(k => { const e = $(k); if (e) { e.hidden = !b; e.textContent = b ? busyTxt() : ''; } }); }
  $('#offline').hidden = POS || STORE.accepting === false || !offlineNow();
  const w = POS || BUSY() ? null : waitNow(); $('#wait').hidden = !w; $('#wait').textContent = w ? waitTxt(w) : '';
}
let alOpen = false;
const VGF = () => !!S.vgf && STORE.menu.some(m => vgOf(m)), AVOID = () => Array.isArray(S.alf) ? S.alf.filter(k => ALG.some(a => a[0] === k)) : [], hitAl = m => { const A = AVOID(); return A.length ? alOf(m).filter(k => A.includes(k)) : []; };
/* 店家有標才出現：只看素食、避開過敏原 */
function renderDiet() {
  const el = $('#diet'); if (!el) return; const v = STORE.menu.some(m => vgOf(m)), A = ALG.map(a => a[0]).filter(k => STORE.menu.some(m => alOf(m).includes(k) || gsOf(m).some(g => g.o.some(o => oAl(o).includes(k)))) || AVOID().includes(k)), av = AVOID(), open = alOpen || av.length;
  el.innerHTML = v || A.length ? `<div class="chips">${v ? `<button class="chip" data-vgf aria-pressed="${VGF()}">${T('只看素食')}</button>` : ''}${A.length ? `<button class="chip" data-alo aria-pressed="${!!av.length}" aria-expanded="${!!open}">${T('我有過敏')}</button>` : ''}</div>${A.length && open ? `<div class="alx"><p class="sample">${T('點不能吃的，菜單會用紅字標出來。店家沒標的不代表沒有，過敏請一定要再跟店員確認。')}</p><div class="chips">${A.map(k => `<button class="chip" data-alf="${k}" aria-pressed="${av.includes(k)}">${esc(alT(k, LANG))}</button>`).join('')}</div></div>` : ''}` : '';
}
function hotItems() { return (Array.isArray(STORE.hot) ? STORE.hot : []).map(h => ({ m: STORE.menu.find(m => m.n === h.n && !isOut(m)), q: +h.q || 0 })).filter(x => x.m).slice(0, 3); }
const setTag = m => { const L = isOut(m) ? [] : setsFor(m).filter(s => !setOut(s)); if (!L.length) return ''; const p = Math.min(...L.map(s => s.p)); return `<small class="stg">${L.some(s => s.r) ? T('套餐') + (p ? ` +$${p}` : '') : p ? T('可配套餐 +${p}', { p }) : T('可配套餐')}</small>`; };
const offKey = () => STORE.menu.filter(m => offT(m)).map(m => m.id).join() + '|' + S.cart.filter(l => B(l.id) && cartIds(l).some(i => goneC(B(i)))).length;
let OFFK = '';
/* 時段到了，或客人改了取餐時間：菜單跟著換 */
function partTick(now) { if (!STORE || !STORE.parts.length) return; const k = offKey(); if (k === OFFK) return; renderMenu(); if (now) renderCart(); else softCart(); }
function renderMenu() {
  OFFK = STORE.parts.length ? offKey() : ''; renderAgain();
  const hot = q || POS || VGF() ? [] : hotItems();
  const CS = catsOf(), offs = STORE.menu.filter(m => offT(m)), on = m => !offs.includes(m);
  $('#cats').innerHTML = (hot.length ? `<a href="#c-hot" data-k="hot">${T('熱銷')}</a>` : '') + CS.map((c, i) => STORE.menu.some(m => inCat(m, c) && on(m) && (!VGF() || vgOf(m))) ? `<a href="#c-${i}" data-k="${i}">${esc(TX(c.n))}</a>` : '').join('');
  const inCart = {}; S.cart.forEach(l => inCart[l.id] = (inCart[l.id] || 0) + l.q);
  const ql = q.toLowerCase(), hit = m => (!VGF() || vgOf(m)) && (!q || [m.n, m.d, TX(m.n), TX(m.d)].join(' ').toLowerCase().includes(ql)); renderDiet();
  const card = m => `<button class="item" data-id="${esc(m.id)}"${isOut(m) ? ' disabled' : ''}><span><b>${esc(TX(m.n))}</b>${m.tag ? `<i class="tag">${esc(TX(m.tag))}</i>` : ''}${vgOf(m) ? `<i class="tag vg">${esc(vgT(m.vg, LANG))}</i>` : ''}${LANG !== 'zh' && TX(m.n) !== m.n ? `<small class="zh">${esc(m.n)}</small>` : ''}<small>${esc(TX(m.d))}</small>${hitAl(m).length ? `<small class="need al1">${T('含有{x}', { x: esc(hitAl(m).map(k => alT(k, LANG)).join(LANG === 'en' ? ', ' : '、')) })}</small>` : ''}${orgLines(m, LANG).map(x => `<small class="og">${esc(x)}</small>`).join('')}${setTag(m)}${offT(m) || (POS && offP(m)) ? `<small class="ptg">${esc(partTxt(m))}</small>` : ''}<span class="pr">$${+m.p || 0}${offT(m) ? '' : isOut(m) ? ' · ' + (outNow(m) || reqOut(m, outNow) ? T('今日售完') : T('現在沒有')) : leftOf(m.id) !== null && (POS || leftOf(m.id) <= 5) ? `<i class="left">${T('剩 {n} 份', { n: leftOf(m.id) })}</i>` : ''}</span></span><span>${pic(m)}</span>${inCart[m.id] ? `<span class="badge">${inCart[m.id]}</span>` : ''}</button>`;
  const html = CS.map((c, i) => { const items = STORE.menu.filter(m => inCat(m, c) && on(m) && hit(m)); if (!items.length) return ''; return `<section class="cat" id="c-${i}" data-k="${i}"><h2>${esc(TX(c.n))}</h2><div class="grid">${items.map(card).join('')}</div></section>`; }).join('');
  const hotH = hot.length ? `<section class="cat" id="c-hot" data-k="hot"><h2>${T('本店熱銷')}<span class="hotnote">${T('近 30 天實際銷量')}</span></h2><div class="hotrow">${hot.map((x, i) => `<button class="item hotc" data-id="${esc(x.m.id)}"><span class="rank">${i + 1}</span>${pic(x.m)}<b>${esc(TX(x.m.n))}</b><small>${T('賣出 {q} 份', { q: x.q })}</small><span class="pr">$${+x.m.p || 0}${leftOf(x.m.id) !== null && leftOf(x.m.id) <= 5 ? `<i class="left">${T('剩 {n} 份', { n: leftOf(x.m.id) })}</i>` : ''}</span></button>`).join('')}</div></section>` : '';
  const offL = offs.filter(hit), offH = offL.length ? `<section class="cat offcat" id="c-off" data-k="off"><h2>${T('其他時段才有')}</h2>${S.mode === 'take' && slots().some(v => { const k = v.match(/(\d{1,2}):(\d{2})/), x = +k[1] * 60 + +k[2]; return offL.some(m => partsOf(m).some(p => inPart(p, x, 0, true))); }) ? `<p class="sample">${T('想點的話，在購物車把取餐時間改到供應時間就可以。')}</p>` : ''}<div class="grid">${offL.map(card).join('')}</div></section>` : '';
  const org = q ? [] : orgAll(LANG);
  $('#menu').innerHTML = (hotH + html + offH && (org.length ? `<p class="orgl">${org.map(x => `<span>${esc(x)}</span>`).join('')}</p>` : '') + hotH + html + offH) || (q ? `<p class="none">${T('找不到「{q}」，換個關鍵字試試。', { q: esc(q) })}</p>` : `<p class="none">${T('店家還沒有放菜單。')}</p>`);
  spy();
}
let io = null;
function spy() {
  io?.disconnect();
  io = new IntersectionObserver(es => { es.forEach(e => { if (e.isIntersecting) document.querySelectorAll('#cats a').forEach(a => a.classList.toggle('on', a.dataset.k === e.target.dataset.k)); }); }, { rootMargin: '-70px 0px -60% 0px' });
  document.querySelectorAll('.cat').forEach(s => io.observe(s));
}
/* 店家改菜單、標售完、換桌時：客人正在購物車裡打字就先等一下，打完離開格子再重畫，字才不會不見。
   送出時會用最新資料再檢查一次，所以晚一點重畫不會送錯 */
let cartLate = false, cartShown = 0; /* cartShown：送出鈕上現在寫的金額 */
function cartTyping() { const e = document.activeElement, c = $('#cart'); return !!(e && c && c.contains(e) && (e.tagName === 'TEXTAREA' || e.tagName === 'SELECT' || (e.tagName === 'INPUT' && e.type !== 'checkbox')) && (wide() || c.classList.contains('open'))) && e; }
function softCart() {
  const e = cartTyping(); if (!e) { cartLate = false; return renderCart(); }
  const tb = $('#table'); if (tb && tb !== e) tb.value = S.table;
  if ($('#cart').querySelectorAll('.line').length === S.cart.length) { cartLate = true; return; }
  /* 購物車裡的菜被店家刪掉了：一定要重畫，把游標放回原本的格子 */
  const id = e.id, a = e.selectionStart, b = e.selectionEnd; cartLate = false; renderCart(); const n = id && document.getElementById(id); if (n) { n.focus(); try { n.setSelectionRange(a, b); } catch (x) { } }
}
document.addEventListener('focusout', () => { if (cartLate) setTimeout(() => { if (cartLate) softCart(); }, 350); }); /* 等一下再畫：剛按下的按鈕才不會被換掉 */
function renderCart() {
  S.cart = S.cart.filter(l => B(l.id));
  const n = count(), t = total(), s = pickList(), paused = PAUSED(), prevErr = n && !paused ? SERR : ''; /* 店家資料更新時保留錯誤訊息 */
  cartShown = t; $('#bar').hidden = !n;
  $('#barbtn').innerHTML = `<span class="n">${n}</span><span>${T('查看購物車')}</span><span>$${t}</span>`;
  if (!n || S.mode !== 'take') pkDay = ''; else if (!pkDay && s.length) pkDay = slotDay(s.includes(S.pick) ? S.pick : s[0]);
  const who = S.mode === 'dine'
    ? `<label for="table">${T('桌號')}</label><select id="table">${Array.from({ length: Math.max(1, STORE.tables || 1) }, (_, i) => `<option${String(i + 1) === S.table ? ' selected' : ''}>${i + 1}</option>`).join('')}</select>`
    : `<label for="pick">${T('取餐時間')}</label><select id="pick">${pickGone(s) ? `<option value="" selected disabled>${T('請重新選取餐時間')}</option>` : ''}${s.map((x, i) => `<option value="${esc(x)}"${x === S.pick ? ' selected' : ''}>${i || POS ? esc(pickLabel(x)) : T('最快 {t}', { t: esc(pickLabel(x)) })}</option>`).join('')}</select>
      <label for="cname">${T('取餐人')}</label><input id="cname" autocomplete="name" maxlength="30" placeholder="${POS ? '可不填' : T('例如 王先生')}" value="${esc(S.name)}">
      <label for="cphone">${T('手機')}</label><input id="cphone" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" placeholder="${POS ? '可不填' : '0912-345-678'}" value="${esc(S.phone)}">
      <p class="sample privacy">${T('手機只用來通知你取餐，不會拿來發廣告，90 天後自動刪除。')}</p>`;
  const rc = n && !POS ? recs() : [], ly = LOY(), w = POS ? null : waitNow();
  const loyH = ly ? `<div class="loy"><label class="sw"><input type="checkbox" id="lon"${S.lon ? ' checked' : ''}>${POS ? `客人要集點（集滿 ${ly.need} 點送${esc(ly.gift)}，要先問過客人同意）` : T('我要集點（每次消費 1 點，集滿 {n} 點送{g}）', { n: ly.need, g: esc(TX(ly.gift)) })}</label>
    ${S.lon ? `${S.mode === 'take' ? `<p class="sample" style="margin:4px 0 0">${T('會用上面填的手機號碼集點。')}</p>` : `<label for="lphone">${T('集點用的手機')}</label><input id="lphone" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" placeholder="0912-345-678" value="${esc(S.lphone)}">`}
    <p class="sample privacy">${T('勾選代表你同意本店用手機號碼幫你記點數。號碼會先轉成一串代碼才存，只用來集點，不會拿來發廣告；想刪除點數可以跟店員說。')}</p>` : ''}</div>` : '';
  $('#cart').innerHTML = `<div class="sh"><h2>${POS ? '店員點餐' : T('購物車')}</h2><button class="x" data-close aria-label="${T('關閉')}">×</button></div>
    <div class="seg" style="margin:6px 0 4px" role="group" aria-label="${T('用餐方式')}"><button data-mode="dine" aria-pressed="${S.mode === 'dine'}">${T('內用')}</button><button data-mode="take" aria-pressed="${S.mode === 'take'}">${POS ? '外帶' : T('外帶自取')}</button></div>
    <p class="gatec" id="busyC"${!paused && BUSY() ? '' : ' hidden'}>${!paused && BUSY() ? busyTxt() : ''}</p>
    ${inTab() && n ? `<div class="mine1">${T('我點的')}${S.cart.length ? '' : `<small>${T('你還沒點，從菜單挑一樣吧。')}</small>`}</div>` : ''}${n ? S.cart.map((l, i) => { const m = B(l.id), o = optTxtL(l); return `<div class="line"><div><b>${esc(TX(m.n))}</b>${o ? `<small>${oH(o, 1, !!l.st)}</small>` : ''}${l.nt ? `<small>${T('備註')}：${esc(l.nt)}</small>` : ''}${l.sx ? `<small class="need">${T('套餐剛收起來，已改成單點')}</small>` : ''}${lineBad(l) ? `<small style="color:var(--red)">${lineBad(l)}</small>` : ''}<button class="edit" data-edit="${i}">${T('修改')}</button></div>
      <div class="r">$${unit(l) * l.q}<div class="step"><button data-dec="${i}" aria-label="${T('減少')}">−</button><b>${l.q}</b><button data-inc="${i}" aria-label="${T('增加')}">+</button></div></div></div>`; }).join('')
      : `<div class="empty">${pic(STORE.menu[0] || DEFMENU[0])}<p>${POS ? '還沒點，從左邊菜單點客人要的餐。' : T('還沒點餐，從菜單挑一樣吧。')}</p></div>`}
    ${tabCart()}
    ${rc.length ? `<div class="upstrip"><div class="cap" style="margin:0 0 8px">${T('再加一點？')}</div><div class="chips">${rc.map(m => `<button class="chip" data-up="${esc(m.id)}">＋ ${esc(TX(m.n))}<small>$${+m.p || 0}</small></button>`).join('')}</div></div>` : ''}
    ${who}
    ${loyH}
    <label for="onote">${T('給店家的備註')}</label><textarea id="onote" maxlength="60" placeholder="${T('例如 不要香菜、餐具兩副')}">${esc(S.note)}</textarea><p class="sample nthint">${T('加料、加量請用上面的選項；備註店家會盡量，不一定做得到。過敏請直接跟店員說。')}</p>
    <div class="tot"><span>${T('合計')}</span><span>$${t}</span></div>
    ${w && n ? `<div class="waitc">${waitTxt(w)}</div>` : ''}
    ${POS ? `<label class="sw paidsw"><input type="checkbox" id="posPaid"${S.paid ? ' checked' : ''}>已經收款（先付錢的客人勾這個）</label>` : `<div class="pay">${T('付款方式')}：${FLOW() === 'pay' ? T('先到櫃台付款，付款後才開始做') : (S.mode === 'dine' ? T('用餐後櫃檯結帳') : T('取餐時付款')) + (FLOW() === 'confirm' ? '，' + T('店員確認後才會開始做') : '')}</div>`}
    <div class="err" id="err">${paused ? (POS ? '目前是「暫停接單」，請先回後台按恢復接單。' : T('店家目前暫停接單，請稍後再試。')) : esc(prevErr)}</div>
    ${inTab() && S.cart.length && tabOthers().length ? `<button class="btn ghost tabok" data-tabok${tabReady() ? ' disabled' : ''}>${tabReady() ? T('✓ 已經跟大家說你點好了') : T('我點好了，讓朋友送出')}</button>` : ''}
    <button class="btn" id="send"${n && !paused && !SENDING ? '' : ' disabled'}>${SENDING ? T('送出中…') : `${tabAsk && Date.now() - tabAsk < 20000 ? T('確定，現在就送出') : OTH.length ? T('大家一起送出') : T('送出訂單')} $${t}`}</button>`;
}
function openItem(id, at = -1, up = 0) {
  const m = B(id); if (!m || (at >= 0 ? goneC(m) : isOut(m))) return; editAt = at;
  D = at >= 0 ? clone(S.cart[at]) : { id, q: 1, nt: '', ch: defCh(m), ...(up ? { up: 1 } : {}) };
  if (at < 0) { const L = setsFor(m); if (L.length === 1 && L[0].r && !setOut(L[0])) D.st = newSt(L[0]); } /* 一定要配套餐、又只有一種：直接選好 */
  drawItem(); show('#opt');
  if (!OWNV && !POS && (leftOf(id) !== null || (LIM() && setsFor(m).length)) && Date.now() - hbPolled > 30000) pollHb(); /* 有限量的菜：打開時順便更新剩幾份 */
}
/* 套餐：先選要不要配，選了就在下面挑 */
function setHTML(m) {
  const L = setsFor(m); if (!L.length) return ''; const cur = setOf(D), req = L.some(s => s.r), P = setP(D);
  const chips = (g, ch, tag, x0) => `<div class="chips">${g.o.map((o, oi) => { const v = ch[g.id], on = g.m ? (Array.isArray(v) && v.includes(o.n)) : v === o.n; return `<button class="chip" data-so="${esc(tag)}|${oi}" aria-pressed="${on}"${oOut(o) && !on ? ' disabled' : ''}>${esc(TX(o.n))}${oOut(o) ? `<small>${T('售完')}</small>` : o.p ? `<small>+$${o.p}</small>` : ''}${oTag(x0, o)}</button>`; }).join('')}</div>`;
  return `<div class="grp setg"><h3>${T('要配套餐嗎？')}<small${req && D.tried && !cur ? ' class="need"' : ''}>${req ? T('必選一項') : ''}</small></h3><div class="chips">${req ? '' : `<button class="chip" data-st="" aria-pressed="${!cur}">${T('單點')}</button>`}${L.map(s => `<button class="chip" data-st="${esc(s.id)}" aria-pressed="${cur === s}"${setOut(s) && cur !== s ? ' disabled' : ''}>${esc(TX(s.n))}${setOut(s) ? `<small>${T('售完')}</small>` : `<small>+$${s.p}</small>`}</button>`).join('')}</div>
    ${cur ? cur.sl.map(g => { const mine = P.filter(x => x.g === g.id), need = mine.length < g.k; return `<div class="slot"><h4>${esc(TX(g.n))}<small${need && D.tried ? ' class="need"' : ''}>${need || g.k > 1 ? T('選 {n} 樣', { n: g.k }) + (g.k > 1 && mine.length ? `（${mine.length}/${g.k}）` : '') : ''}</small></h4><div class="chips">${slotO(g).map(o => { const d = B(o.i), on = mine.some(x => x.i === o.i), out = isOut0(d); return `<button class="chip" data-sk="${esc(g.id)}|${esc(o.i)}" aria-pressed="${on}"${out && !on ? ' disabled' : ''}>${esc(TX(d.n))}${out ? `<small>${offT(d) ? T('現在沒有') : T('售完')}</small>` : o.p ? `<small>+$${o.p}</small>` : ''}${hitAl(d).length ? `<small class="need">${T('含有{x}', { x: esc(hitAl(d).map(k => alT(k, LANG)).join('、')) })}</small>` : VGF() && !vgOf(d) ? `<small class="need">${T('不是素的')}</small>` : ''}</button>`; }).join('')}</div>
      ${mine.map(x => gsOf(x.m).map(q => { const nd = !q.m && D.tried && !q.o.some(o => o.n === x.ch[q.id]); return `<div class="subo"><b>${esc(TX(x.m.n))} · ${esc(TX(q.n))}<small${nd ? ' class="need"' : ''}>${q.m ? T('可多選') : nd ? T('請選一項') : ''}</small></b>${chips(q, x.ch, `${g.id}|${x.i}|${q.id}`, x.m)}</div>`; }).join('')).join('')}</div>`; }).join('') : ''}</div>`;
}
function pickSet(ds) {
  if (ds.st != null) { const s = setsFor(B(D.id)).find(s => s.id === ds.st); if (s) D.st = newSt(s); else delete D.st; }
  if (ds.sk) {
    const [gid, i] = ds.sk.split('|'), s = setOf(D), g = s?.sl.find(x => x.id === gid); if (!g || !B(i)) return;
    D = stFix(D); const L = D.st.s[gid], at = L.findIndex(x => x.i === i), one = { i, ch: defCh(B(i)) };
    if (at >= 0) { if (g.k > 1 || L.length > 1) L.splice(at, 1); } else if (g.k === 1) D.st.s[gid] = [one]; else if (L.length >= g.k) return toast(T('最多選 {n} 樣，先取消一樣再換', { n: g.k })); else L.push(one);
  }
  if (ds.so) {
    const [gid, i, qid, oi] = ds.so.split('|'); if (!setOf(D)) return; D = stFix(D); const x = (D.st.s[gid] || []).find(x => x.i === i), q = GR[qid], v = q?.o[+oi]?.n; if (!x || v == null) return;
    if (q.m) { const a = Array.isArray(x.ch[qid]) ? x.ch[qid] : []; x.ch[qid] = a.includes(v) ? a.filter(y => y !== v) : [...a, v]; } else x.ch[qid] = v;
  }
  const n = maxQ(D, editAt); if (n >= 1 && D.q > n) { D.q = n; toast(T('只剩 {n} 份', { n })); }
  D.nt = $('#inote').value; drawItem();
}
function drawItem() {
  const m = B(D.id), gs = gsOf(m);
  $('#opt').innerHTML = `<div class="sh" style="justify-content:flex-end"><button class="x" data-close aria-label="${T('關閉')}">×</button></div>
    <div class="ohead"><div><h2 style="font-size:26px;font-weight:900">${esc(TX(m.n))}</h2>${LANG !== 'zh' && TX(m.n) !== m.n ? `<p>${esc(m.n)}</p>` : ''}<p>${esc(TX(m.d))}</p>${vgOf(m) ? `<p><i class="tag vg" style="margin:0">${esc(vgT(m.vg, LANG))}</i></p>` : ''}${alOf(m).length ? `<p class="og${hitAl(m).length ? ' need' : ''}">${T('含有{x}', { x: esc(alOf(m).map(k => alT(k, LANG)).join(LANG === 'en' ? ', ' : '、')) })}</p>` : ''}${(vgOf(m) || alOf(m).length || AVOID().length) && gsOf(m).length ? `<p class="og">${T('加料和選項沒有標的不代表沒有，吃素或過敏請先問店員')}</p>` : ''}${orgLines(m, LANG, 1).map(x => `<p class="og">${esc(x)}</p>`).join('')}<p style="color:var(--ink);font-weight:700">$${+m.p || 0}</p></div>${pic(m)}</div>
    ${setHTML(m)}
    ${gs.map((g, gi) => { const need = !g.m && D.tried && !g.o.some(o => o.n === D.ch[g.id]); return `<div class="grp"><h3>${esc(TX(g.n))}<small${need ? ' class="need"' : ''}>${g.m ? T('可多選') : need ? T('請選一項') : T('必選一項')}</small></h3><div class="chips">${g.o.map((o, oi) => { const v = D.ch[g.id], on = g.m ? (Array.isArray(v) && v.includes(o.n)) : v === o.n; return `<button class="chip" data-g="${gi}" data-v="${oi}" aria-pressed="${on}"${oOut(o) && !on ? ' disabled' : ''}>${esc(TX(o.n))}${oOut(o) ? `<small>${T('售完')}</small>` : o.p ? `<small>+$${o.p}</small>` : ''}${oTag(m, o)}</button>`; }).join('')}</div></div>`; }).join('')}
    <div class="grp"><label for="inote">${T('單品備註')}</label><input id="inote" maxlength="30" placeholder="${T('例如 湯分開裝')}" value="${esc(D.nt)}"></div>
    <div class="foot"><div class="step"><button data-dq="-1" aria-label="${T('減少')}">−</button><b>${D.q}</b><button data-dq="1" aria-label="${T('增加')}">+</button></div>
    <button class="btn" id="add">${editAt >= 0 ? T('更新') : T('加入購物車')} $${unit(D) * D.q}</button></div>`;
}
function addQuick(id) { const m = B(id); if (!m || isOut(m)) return; if (leftOf(id) !== null && inCartQ(id) >= leftOf(id)) { toast(T('只剩 {n} 份', { n: leftOf(id) })); return false; } if (reqSet(m) || gsOf(m).some(g => !g.m && !defCh(m)[g.id])) { hide(); openItem(id, -1, 1); return false; } const ch = defCh(m), k = JSON.stringify([id, ch, '']); const f = S.cart.find(l => !l.st && JSON.stringify([l.id, l.ch, l.nt]) === k); if (f) f.q++; else S.cart.push({ id, ch, q: 1, nt: '', up: 1 }); saveC(); renderMenu(); renderCart(); }
function drawUp() {
  const c = recFor([upId]).slice(0, 4);
  $('#up').innerHTML = `<div class="sh"><h2>${T('要不要加點？')}</h2><button class="x" data-close aria-label="${T('關閉')}">×</button></div>
    <p class="sample" style="margin:0">${T('{n} 已經放進購物車。要不要順便加點這些？', { n: esc(TX(upFor)) })}</p>
    <div class="ups">${c.map(m => { const inC = S.cart.some(l => l.id === m.id); return `<div class="upc">${pic(m)}<span><b>${esc(TX(m.n))}</b><span class="pr">$${+m.p || 0}</span></span><button class="btn${inC ? ' ghost' : ''} sm" data-up="${esc(m.id)}"${inC ? ' disabled' : ''}>${inC ? T('已加入') : T('＋ 加入')}</button></div>`; }).join('')}</div>
    <div class="row2" style="margin-top:8px"><button class="btn ghost" data-close>${T('繼續看菜單')}</button><button class="btn" id="upGo">${T('去結帳')} $${total()}</button></div>`;
}
const tail3 = o => { if (!o || o.mode !== 'take') return ''; const d = String(o.phone || '').replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 65248)).replace(/\D/g, ''); return d.length >= 8 ? d.slice(-3) : ''; };
function trackHTML(m) {
  const st = trk[m.id] ?? 0, lab = LAB[m.mode] || LAB.dine;
  if (st === 4) return `<p class="tmsg go">${T('這張訂單已取消，有問題請找店員。')}</p>`;
  const msg = [FLOW() === 'pay' ? T('請到櫃台付款，付款後開始做') : FLOW() === 'confirm' ? T('等店員確認') : T('店家已收到，正在確認'), T('廚房正在做你的餐點'), m.k3 ? T('可以來拿了，報電話後三碼 {no} 就可以', { no: esc(m.k3) }) : m.mode === 'take' ? T('可以來拿了，報單號 {no} 就可以', { no: esc(m.no) }) : T('餐點正在送到你的桌上'), T('謝謝光臨，歡迎再來')][st];
  return `<ol class="trk">${lab.map((x, i) => `<li class="${i < st ? 'done' : i === st ? 'now' : ''}">${T(x)}</li>`).join('')}</ol><p class="tmsg${st === 2 ? ' go' : ''}">${msg}</p>`;
}
/* 店員換桌後，客人手機跟著換桌號，加點才不會送錯桌。2 小時前就做好的單不跟（同一天再來可能坐別桌） */
function followTable(id, x) {
  const m = S.mine.find(k => k.id === id), to = String(x.table || ''); if (!m || m.mode !== 'dine' || !to || to === m.table) return;
  const from = m.table; m.table = to;
  if (S.table === from && (x.st < 2 || (x.st < 4 && nowS() - toMs(x.t) < 2 * 36e5))) {
    S.table = to; tabMode();
    try { const u = new URL(location.href); if (u.searchParams.get('t')) { u.searchParams.set('t', to); history.replaceState(null, '', u); } } catch (e) { }
    if (STORE) { renderHeroC(); softCart(); }
    toast(T('店員幫你換到 {n} 號桌了，加點會送到新的桌子', { n: to }));
  }
  saveC();
}
/* 熟客：購物車是空的、也沒有正在做的單，就可以把上次點的一次放回來 */
function renderAgain() {
  const el = $('#again'); if (!el) return; const l = S.last, ok = !POS && !q && l && Array.isArray(l.L) && l.L.length && !S.cart.length && !S.mine.length && Date.now() - l.at < 180 * 864e5 && l.L.some(x => { const m = B(x.id); return m && !isOut(m); });
  el.innerHTML = ok ? `<div class="mine again"><div class="mh"><b>${T('上次點的')}</b><button class="x" data-noagain aria-label="${T('不再顯示')}">×</button></div><p>${l.L.map(x => { const m = B(x.id), o = m && [x.o ? x.o.split('、').map(TX).join(LANG === 'en' ? ', ' : '、') : '', setTxtL(x)].filter(Boolean).join(LANG === 'en' ? ', ' : '、'); return m && !isOut(m) ? `${esc(TX(m.n))}${o ? `（${esc(o)}）` : ''} ×${+x.q || 1}` : `<s>${esc(TX(m ? m.n : x.n))}</s>`; }).join('、')}</p><button class="btn sm" data-again>${T('再點一次')}</button></div>` : '';
}
function orderAgain() {
  const miss = [], late = [], want = {}, got = {};
  (S.last?.L || []).forEach(x => {
    const m = B(x.id); if (m && !outNow(m) && offT(m)) return late.push(TX(m.n)); if (!m || isOut(m)) return miss.push(TX(m ? m.n : x.n));
    /* 照現在的菜單放：選項沒了或賣完的不帶，必選的讓客人重選 */
    const ch = Object.fromEntries(gsOf(m).map(g => { const v = x.ch?.[g.id], good = n => g.o.some(o => o.n === n && !oOut(o)); return [g.id, g.m ? (Array.isArray(v) ? v : []).filter(n => good(n) || (miss.push(TX(n)), false)) : good(v) ? v : (v && miss.push(TX(v)), null)]; }));
    const k = leftOf(m.id), w = Math.min(99, Math.max(1, Math.round(+x.q) || 1)), n = Math.min(w, k === null ? 99 : k - inCartQ(m.id)); want[m.id] = (want[m.id] || 0) + w; if (n < 1) return; got[m.id] = (got[m.id] || 0) + n;
    let st = stFix({ id: m.id, ch, st: x.st }).st; if (x.st && !st) miss.push(T('套餐'));
    if (st) Object.keys(st.s).forEach(g => { st.s[g] = st.s[g].filter(y => !isOut0(B(y.i)) || (miss.push(TX(B(y.i).n)), false)); });
    S.cart.push({ id: m.id, ch, q: n, nt: String(x.nt || '').slice(0, 30), ...(st ? { st } : {}) });
  });
  saveC(); renderMenu(); renderCart(); if (S.cart.length && !wide()) show('#cart');
  const less = Object.keys(want).filter(i => (got[i] || 0) < want[i]).map(i => T('{n} 只剩 {k} 份，已經幫你減少', { n: TX(B(i).n), k: got[i] || 0 }));
  toast([...(miss.length ? [T('{n} 今天沒有，沒有放進來', { n: [...new Set(miss)].join('、') })] : []), ...(late.length ? [T('{n} 現在不是供應時間，沒有放進來', { n: [...new Set(late)].join('、') })] : []), ...less].join(LANG === 'en' ? '. ' : '。') || T('已加入購物車'));
}
function renderMine() {
  if (POS) { $('#mine').innerHTML = ''; return; }
  S.mine = (S.mine || []).filter(m => m.day >= tzDay());
  S.mine.forEach(m => {
    if (!subs[m.id]) subs[m.id] = db.doc(`stores/${SID}/orders/${m.id}`).onSnapshot(d => { if (d.exists) { trk[m.id] = d.data().st; trkO[m.id] = { t: toMs(d.data().t) || nowS(), paid: d.data().paid === true }; const k = tail3(d.data()), me = S.mine.find(x => x.id === m.id); if (k && me && me.k3 !== k) { me.k3 = k; saveC(); } followTable(m.id, d.data()); renderMine(); } }, () => { });
    const st = trk[m.id];
    if (st != null) { if (lastSt[m.id] != null && lastSt[m.id] < 2 && st === 2) { ding(); toast(m.mode === 'take' ? T('{no} 可以取餐了！', { no: m.k3 || m.no }) : T('{no} 的餐點來了', { no: m.no })); } lastSt[m.id] = st; }
  });
  const cm = callMine();
  $('#mine').innerHTML = S.mine.map(m => `<div class="mine"><div class="mh"><b>${T('我的訂單 {no}', { no: esc(m.k3 || m.no) })}${m.k3 ? `<small class="ono">${esc(m.no)}</small>` : ''}${m.mode === 'dine' && m.table ? ` · ${T('{t} 號桌', { t: esc(m.table) })}` : ''}</b><button class="x" data-unmine="${esc(m.id)}" aria-label="${T('不再顯示這張訂單')}">×</button></div>${trackHTML(m)}${m === cm ? callHTML(m) : ''}</div>`).join('');
  renderAgain();
  document.querySelectorAll('[data-track]').forEach(e => { const m = S.mine.find(x => x.id === e.dataset.track); if (m) e.innerHTML = trackHTML(m); });
}
/* 叫店員：有內用單、4 小時內才看得到；按過的 1 分鐘內顯示「已通知」 */
const callMine = () => BELL() ? S.mine.find(m => m.mode === 'dine' && m.table && trk[m.id] != null && trk[m.id] !== 4 && trkO[m.id] && nowS() - trkO[m.id].t < 4 * 36e5) : null;
function callHTML(m) {
  const un = S.mine.some(x => x.mode === 'dine' && x.table === m.table && trk[x.id] !== 4 && trkO[x.id] && !trkO[x.id].paid), K = ['water', 'help', ...(BELL() === 2 && un ? ['pay'] : [])];
  return `<div class="callr">${K.map(k => { const on = Date.now() - (CALLT[m.table + k] || 0) < 60000; return `<button class="chip" data-call="${k}"${on ? ' disabled' : ''}>${on ? T('已通知店員') + '：' : ''}${T(CALLW[k])}</button>`; }).join('')}</div>`;
}
async function callStaff(k) {
  const m = callMine(); if (!m || !CALLW[k]) return renderMine(); if (navigator.onLine === false) return toast(T('沒有成功，請檢查網路再試一次'));
  if (offlineNow()) return toast(T('店家的畫面現在沒有開，請直接跟店員說'));
  const key = m.table + k; CALLT[key] = Date.now(); renderMine(); setTimeout(renderMine, 61000);
  try {
    await Promise.race([db.doc(`stores/${SID}/calls/${m.table}-${k}`).set({ t: FV.serverTimestamp(), k, tb: m.table, oid: m.id }), nap(8000).then(() => { throw new Error('timeout'); })]);
    toast(T('已經通知店員了，請稍等一下'));
  } catch (e) { console.error(e); if (e.code === 'permission-denied') return toast(T('剛剛已經叫過了，店員看到就會過來')); if (e.message === 'timeout') return toast(T('網路有點慢，連上後會自動通知店員；急的話請直接跟店員說')); delete CALLT[key]; renderMine(); toast(T('沒有成功，請檢查網路再試一次')); }
}
/* 店家這邊：後台、店員點餐、廚房都看得到；廚房只顯示、不響 */
let CALLS = [], callUn = null, callTm = 0;
function watchCalls() {
  if (callUn) return; let first = true;
  callUn = db.collection(`stores/${SID}/calls`).onSnapshot(sn => {
    const L = sn.docs.map(d => { const x = d.data({ serverTimestamps: 'estimate' }); return { id: d.id, k: CALLW[x.k] ? x.k : 'help', tb: String(x.tb || '').slice(0, 6), oid: String(x.oid || ''), t: toMs(x.t) }; }), old = L.filter(c => nowS() - c.t > 2 * 36e5);
    if (first) old.forEach(c => db.doc(`stores/${SID}/calls/${c.id}`).delete().catch(() => { })); /* 忘了按掉的，2 小時後不再顯示 */
    CALLS = L.filter(c => !old.includes(c)).sort((a, b) => a.t - b.t);
    if (sn.docChanges().some(c => c.type !== 'removed' && nowS() - toMs(c.doc.data({ serverTimestamps: 'estimate' }).t) < 10 * 60000) && VIEW !== 'kitchen') ding(POS || sound);
    first = false; watchCallO(); renderCalls();
  }, e => { console.error(e); callUn = null; setTimeout(watchCalls, 30000); });
  if (!callTm) { callTm = setInterval(renderCalls, 15000); setInterval(verCheck, 10 * 60000); setTimeout(verCheck, 60000); }
}
function renderCalls() {
  const el = $('#callbar'); if (!el) return; el.hidden = !CALLS.length;
  const mx = innerWidth < 700 ? 2 : 6, h = CALLS.slice(0, mx).map(c => { const n = Math.max(0, Math.floor((nowS() - c.t) / 60000)); return `<span class="cl1"><b>${esc(callTb(c))} 號桌</b>${CALLW[c.k]}<small>${n ? `${n} 分鐘前` : '剛剛'}</small><button class="btn sm" data-calldone="${esc(c.id)}">好了</button></span>`; }).join('') + (CALLS.length > mx ? `<span class="cl1"><small>還有 ${CALLS.length - mx} 件，先叫的排前面</small></span>` : '');
  if (el.innerHTML !== h) el.innerHTML = h;
  stackTop();
}
/* 最上面可能同時有「開提醒聲」「網路斷了」「叫店員」三條，依序往下排，分頁列再接在下面 */
/* 店家的平板常常整天不關：有新版本時提醒重新整理，免得舊畫面看不懂新的訂單 */
let newVer = false;
async function verCheck() {
  if (newVer) return; const me = document.querySelector('script[src*="app.js?v="]')?.src.split('v=')[1]; if (!me) return;
  try { const r = await fetch(location.pathname + '?nv=' + Date.now(), { cache: 'no-store' }); if (!r.ok) return; const v = (await r.text()).match(/app\.js\?v=([a-z0-9]+)/); if (v && v[1] !== me) { newVer = true; const b = $('#newver'); if (b) { b.hidden = false; stackTop(); } } } catch (e) { }
}
function stackTop() {
  const h = q => { const e = $(q); return e && !e.hidden ? e.offsetHeight : 0; }, a = Math.max(h('#sndtip'), h('#netbar'), h('#newver')), st = document.documentElement.style;
  const hr = document.body.classList.contains('boss') && document.querySelector('.hero'); if (hr) st.setProperty('--hh', hr.offsetHeight + 'px'); /* 跳到某一區時，標題不要被上面固定的分頁列蓋住 */
  st.setProperty('--tp', a + 'px'); st.setProperty('--cb', a + h('#callbar') + 'px');
}
addEventListener('resize', () => { renderCalls(); stackTop(); });
if (window.ResizeObserver) { const ro = new ResizeObserver(stackTop); ['#sndtip', '#netbar', '#newver', '#callbar', '.hero'].forEach(q => $(q) && ro.observe($(q))); }
/* 店員點餐頁沒有讀訂單：有人叫店員時，只看那幾張單現在在幾號桌 */
const callO = {};
function watchCallO() {
  if (!POS) return; const L = CALLS.map(c => c.oid).filter(x => /^[A-Za-z0-9]{10,40}$/.test(x));
  Object.keys(callO).forEach(k => { if (!L.includes(k)) { callO[k].un(); delete callO[k]; } });
  L.forEach(k => { if (!callO[k]) { const x = callO[k] = { un: () => { } }; x.un = db.doc(`stores/${SID}/orders/${k}`).onSnapshot(d => { x.o = d.exists ? norm(k, d.data()) : null; renderCalls(); }, () => { }); } });
}
const callTb = c => { const o = O(c.oid) || callO[c.oid]?.o; return o?.mode === 'dine' && o.table ? o.table : c.tb; }; /* 叫完才換桌：寫現在坐的那一桌 */
const callDone = id => { CALLS = CALLS.filter(c => c.id !== id); renderCalls(); return db.doc(`stores/${SID}/calls/${id}`).delete().catch(e => { console.error(e); toast('沒存到，請檢查網路'); }); };
document.addEventListener('click', e => { const b = e.target.closest?.('[data-calldone]'); if (b) callDone(b.dataset.calldone); });
let LP = null, lunsub = null, lsubK = '';
function watchLoy() {
  if (POS || !S.lk || !LOY()) { lunsub?.(); lunsub = null; lsubK = ''; LP = null; return renderLoy(); }
  if (lsubK === S.lk) return renderLoy();
  lunsub?.(); lsubK = S.lk; LP = null;
  lunsub = db.doc(`stores/${SID}/pts/${S.lk}`).onSnapshot(d => { const np = d.exists ? Math.max(0, Math.round(+d.data().p || 0)) : 0; if (LP != null && np > LP) { ding(); toast(T('集點 +{n}！', { n: np - LP })); } LP = np; renderLoy(); }, () => { LP = 0; renderLoy(); });
}
function renderLoy() {
  const ly = LOY(), el = $('#loyc'); if (!el) return;
  if (!ly || !S.lk || LP == null) { el.innerHTML = ''; return; }
  const full = LP >= ly.need, g = esc(TX(ly.gift));
  el.innerHTML = `<div class="loyc"><div class="mh"><b>${T('我的集點卡')}</b><button class="x" data-unloy aria-label="${T('這支手機不再顯示集點卡')}">×</button></div>${dots(Math.min(LP, ly.need), ly.need)}<p class="tmsg${full ? ' go' : ''}">${full ? T('集滿了！結帳時跟店員說要兌換{g}', { g }) : T('目前 {p} 點，再 {r} 點就送{g}', { p: LP, r: ly.need - LP, g })}</p></div>`;
}
let SENDING = false, SERR = '';
async function send() {
  if (SENDING) return;
  const err = { set textContent(v) { SERR = v; const e = $('#err'); if (e) e.textContent = v; } }; SERR = '';
  if (!allC().length || PAUSED()) return; if (S.tab && TAB && (TAB.end || !TAB.doc || !(TAB.ok || TAB.seen))) { err.textContent = T('正在跟朋友的手機同步，請等一下再按'); return; } const who = l => l.w ? l.w + '：' : '', AL = allC();
  /* 店家剛改價、畫面還沒重畫：先讓客人看到新的金額，再按一次才送 */
  const repriced = () => { if (total() === cartShown) return false; err.textContent = inTab() ? T('朋友剛剛改了點的東西，請看一下再送出') : T('價格剛剛改了，請看一下新的金額，沒問題再按送出'); cartLate = false; renderCart(); return true; };
  if (repriced()) return;
  if (BUSY() && Date.now() - hbPolled > 15000) { await pollHb(); if (SENDING) return; } /* 可能已經忙完了，先問一次最新的 */
  if (BUSY()) { err.textContent = busyTxt(); renderHeroC(); return; }
  unlock();
  const wait = Math.ceil((20000 - (Date.now() - (+S.lastSent || 0))) / 1000);
  if (!POS && wait > 0) { err.textContent = T('剛剛已經送出一張訂單，{s} 秒後才能再送（避免重複下單）', { s: wait }); return; }
  const goneL = AL.find(l => goneC(B(l.id))), gone = goneL && B(goneL.id);
  if (gone && !outNow(gone)) { err.textContent = T(S.mode === 'take' ? '{n} 只在 {t} 供應，請改取餐時間或移除' : '{n} 只在 {t} 供應，請先移除', { n: who(goneL) + TX(gone.n), t: partTxt(gone) }); return; }
  if (gone) { err.textContent = T('{n} 剛賣完了，請先移除', { n: who(goneL) + TX(gone.n) }); return; }
  const op = AL.find(l => outPick(l));
  if (op) { err.textContent = who(op) + T('「{n}」的「{o}」今天賣完了，請按「修改」改選', { n: TX(B(op.id).n), o: TX(outPick(op)) }); return; }
  const ov = overLim(); if (ov) { err.textContent = T('「{n}」只剩 {k} 份，請減少數量', { n: TX(ov.m.n), k: ov.k }); return; }
  const miss = AL.find(l => missing(l).length);
  if (AL.length > 60) { err.textContent = T('一次最多送 60 樣，請分兩次送'); return; }
  if (miss) { err.textContent = who(miss) + T('「{n}」還沒選{g}，請按「修改」選好', { n: TX(B(miss.id).n), g: missing(miss).map(g => TX(g.n)).join('、') }); return; }
  if (!POS) {
    if (!POS && (Date.now() - hbPolled > 60000 || offlineNow())) { await pollHb(); if (SENDING) return; if (BUSY()) { err.textContent = busyTxt(); renderHeroC(); return; } }
    if (offlineNow()) { err.textContent = T('店家的接單畫面現在沒有開，線上點餐送不到。請直接到櫃台點餐。'); return; }
    if (S.mode === 'dine' && !isOpen()) { const h = holOn(tzDay()); err.textContent = h ? holT(h) : T('店家現在沒有營業，內用要在營業時間才能點。'); return; }
    if (S.mode === 'take' && !slots().length) { err.textContent = T('今天和明天都沒有可以取餐的時間。'); return; }
    if (S.mode === 'take') {
      if (!S.name.trim()) { err.textContent = T('請填取餐人的稱呼'); $('#cname')?.focus(); return; }
      if (!/^[0-9\-\s+]{8,20}$/.test(S.phone.trim())) { err.textContent = T('請填正確的手機號碼'); $('#cphone')?.focus(); return; }
    }
  }
  /* 還有朋友沒按「點好了」：先問一次，免得送太快 */
  { const slow = tabOthers().filter(p => !p.r); if (slow.length && !(tabAsk && Date.now() - tabAsk < 20000)) { tabAsk = Date.now(); err.textContent = T('{n} 還在選，現在就一起送出嗎？確定的話再按一次', { n: slow.map(p => p.w || p.n).join('、') }); return renderCart(); } }
  let lp = '';
  if (LOY() && S.lon) {
    const ph = S.mode === 'take' ? S.phone : S.lphone;
    if (!okPhone(ph)) { err.textContent = T('集點要填正確的手機號碼，或取消勾選集點'); (S.mode === 'take' ? $('#cphone') : $('#lphone'))?.focus(); return; }
    try { lp = await lkey(ph); } catch (e) { console.error(e); lp = ''; }
  }
  if (repriced()) return;
  if (S.mode === 'take') {
    const s = pickList(), ask = m => { err.textContent = m; renderCart(); renderHeroC(); $('#pick')?.focus(); };
    if (pickGone(s)) return ask(T('你選的取餐時間（{t}）現在不能選了，請重新選取餐時間。', { t: pickLabel(S.pick) }));
    const d = s.length ? slotDay(S.pick || s[0]) : ''; if (!POS && d && pkDay && d !== pkDay) { pkDay = d; return ask(T('最快的取餐時間變成 {t} 了，可以的話請再按一次送出。', { t: pickLabel(S.pick || s[0]) })); }
  }
  const s = pickList(), pk = S.mode === 'take' ? (S.pick && s.includes(S.pick) ? S.pick : s[0]) : '', asap = !POS && S.mode === 'take' && pk === s[0] && !String(pk).startsWith('明天') && isOpen(new Date(nowS())), /* 營業中選「最快」才算現做；開門前選的照預約時間 */ day = S.mode === 'take' ? slotDay(pk) : tzDay(), w = POS ? null : waitNow();
  const base = {
    mode: S.mode, table: S.mode === 'dine' ? String(S.table).slice(0, 6) : '', pickL: asap ? '最快 ' + pk : pk,
    name: S.mode === 'take' ? S.name.trim().slice(0, 30) : '', phone: S.mode === 'take' ? S.phone.trim().slice(0, 20) : '', note: S.note.trim().slice(0, 60), st: 0, day,
    lines: allC().map(l => ({ i: l.id, c: l.ch, n: B(l.id).n, o: lineO(l), ...(OTH.length ? { w: (l.w ?? (TAB?.me || S.tab.n)).slice(0, 12), wk: l.wk || S.tab.k.slice(0, 6) } : {}), q: l.q, s: unit(l) * l.q, up: l.up ? 1 : 0, ...(setOf(l) ? { st: l.st.id, sub: setP(l).map(x => ({ g: x.g, i: x.i, n: x.m.n, c: x.ch })) } : {}) })),
    total: total()
  };
  if (lp) base.lp = lp;
  if (POS) { base.src = 'pos'; if (S.paid) { base.paid = true; base.pa = base.total; base.pm = 'cash'; } }
  if (navigator.onLine === false) { err.textContent = T('網路好像斷了，請確認連線後再按一次'); return; }
  /* 防重複下單：同一份購物車重送時用同一個訂單編號，已經送到就不會再多一張 */
  const sig = JSON.stringify([base.mode, base.table, asap ? '最快' : base.pickL, base.note, base.lines.map(l => [l.i, l.c, l.q, l.o, l.wk || 0]), inTab() ? S.tab.code : 0]);
  if (!S.pend || S.pend.sig !== sig || Date.now() - S.pend.at > 15 * 60000) { S.pend = { id: db.collection(`stores/${SID}/orders`).doc().id, sig, at: Date.now(), ...(inTab() ? { m: tabMine() } : {}) }; saveC(); }
  SENDING = true; { const b = $('#send'); if (b) { b.disabled = true; b.textContent = T('送出中…'); } }
  const cref = db.doc(`stores/${SID}/counters/${day}`), oref = db.doc(`stores/${SID}/orders/${S.pend.id}`);
  let no = '', short = null, tabBad = ''; const tb = inTab() ? { code: TAB.code, nx: base.mode === 'dine' ? rid(20) : '', O: tabOthers().map(p => ({ k: p.k, raw: tabRaw(p) })) } : null;
  /* 很多人同時送出時，搶不到單號的人會被擋下來：等一下下再試，最多 8 次，都用同一個訂單編號，不會變兩張 */
  const t0 = Date.now(); let netTries = 0, exPick = null;
  const limit = (pr, ms) => Promise.race([pr, new Promise((_, rj) => setTimeout(() => rj(Object.assign(new Error('timeout'), { code: 'deadline-exceeded' })), ms))]);
  for (let k = 0; k < 8 && !no && Date.now() - t0 < 14000; k++) {
    try {
      await limit(db.runTransaction(async tx => {
        const ex = await tx.get(oref); if (ex.exists) { no = ex.data().no; exPick = ex.data().pickL; return; }
        if (tb) { /* 一起點：別人已經送出、或有人剛改了，就不送 */
          const td = await tx.get(tref(tb.code)); if (!td.exists || td.data().oid) { tabBad = 'sent'; throw new Error('tab'); }
          for (const p of tb.O) { const x = await tx.get(mref(tb.code, p.k)); if (!x.exists || tabRaw(x.data()) !== p.raw) { tabBad = 'moved'; throw new Error('tab'); } }
        }
        const c = await tx.get(cref); const n = c.exists ? (c.data().n || 0) + 1 : 1;
        /* 有限量的菜：跟拿單號同一步檢查並扣掉，兩個人搶最後一份也只會賣一份 */
        const L = LIM(), need = {}; let sm = null; short = null;
        if (L && L.c === day) base.lines.forEach(l => useOf(l).forEach(i => { if (i in L.q) need[i] = (need[i] || 0) + l.q; }));
        if (Object.keys(need).length) {
          sm = { ...(c.exists && c.data().s || {}) };
          for (const id in need) { const k = L.q[id] < 0 ? 0 : Math.max(0, L.q[id] - (+sm[id] || 0)); if (need[id] > k) { short = { id, k }; throw Object.assign(new Error('stock'), { stock: 1 }); } sm[id] = (+sm[id] || 0) + need[id]; }
        }
        no = 'A' + String(n).padStart(3, '0');
        if (c.exists) tx.update(cref, sm ? { n, s: sm } : { n }); else tx.set(cref, sm ? { n, s: sm } : { n });
        tx.set(oref, { ...base, no, t: FV.serverTimestamp() });
        if (tb) { if (tb.nx) tx.set(tref(tb.nx), { t: FV.serverTimestamp(), mode: base.mode, table: base.table }); tx.update(tref(tb.code), { oid: oref.id, no, ...(tb.nx ? { nx: tb.nx } : {}) }); }
      }), Math.max(1000, 15000 - (Date.now() - t0)));
    } catch (e) {
      if (short || tabBad) { no = ''; break; }
      console.error(e);
      no = ''; /* 交易可能沒成功，單號要以資料庫裡真的有的為準 */
      try { const ex = await limit(oref.get(), 3000); if (ex.exists) { no = ex.data().no; exPick = ex.data().pickL; } } catch (e2) { }
      if (!no && (PAUSED() || navigator.onLine === false)) break;
      if (!no && !['permission-denied', 'aborted', 'failed-precondition'].includes(e.code) && ++netTries > 1) break; /* 網路問題：最多再試一次 */
      if (!no) await new Promise(r => setTimeout(r, 100 + Math.random() * (300 + k * 150)));
    }
  }
  SENDING = false; tabAsk = 0;
  if (tabBad) { S.pend = null; err.textContent = tabBad === 'sent' ? T('朋友已經送出了') : T('朋友剛剛改了點的東西，請看一下再送出'); renderCart(); if (inTab() && TAB.doc?.oid) tabDoc(); return; }
  if (short) { /* 剛好被別人買走：把剩餘數更新到畫面上，請客人改數量 */
    const m = B(short.id), l = LIM(); if (l) { LO = { k: '', d: l.d, at: Date.now() + 1e9, m: { ...(LO && LO.d === l.d ? LO.m : {}), [short.id]: short.k } }; hbPolled = Date.now(); }
    err.textContent = short.k ? T('「{n}」只剩 {k} 份，請減少數量', { n: TX(m ? m.n : ''), k: short.k }) : T('{n} 剛賣完了，請先移除', { n: TX(m ? m.n : '') });
    renderMenu(); renderCart(); return;
  }
  if (!no) {
    err.textContent = PAUSED() ? T('店家剛剛暫停接單了。') : T('送出失敗，請再按一次，或直接跟店員點餐');
    renderCart(); return;
  }
  S.pend = null; err.textContent = '';
  const o = { ...base, ...(exPick != null ? { pickL: exPick } : {}), no, id: oref.id }; /* 之前那次其實有存到：照資料庫裡的取餐時間顯示 */
  const k3 = tail3(o);
  if (!POS && S.cart.length) S.last = lastOf(S.cart); /* 只存在客人自己的手機 */
  S.cart = []; S.note = ''; S.pick = ''; S.pickD = ''; /* 下一張單從「最快」開始，不沿用上一張選的時間 */
  if (tb && S.tab) { let nx = tb.nx; if (exPick != null) try { nx = (await tref(tb.code).get()).data()?.nx || ''; } catch (e) { } tabNext(nx); }
  if (POS) {
    S.name = ''; S.phone = ''; S.lphone = ''; S.lon = false; S.paid = false; saveC();
    renderMenu(); renderCart();
    $('#done').innerHTML = `<div class="sh" style="justify-content:flex-end"><button class="x" data-close aria-label="關閉">×</button></div>
      <div class="center"><div class="ok">✓</div><div>已送到廚房</div><div class="no" data-no="${esc(no)}">${k3 || esc(no)}</div>${k3 ? `<p class="sample" style="margin:0">電話後三碼 · 單號 ${esc(no)}</p>` : ''}
      <p style="margin:6px 0 0">${o.mode === 'dine' ? `${esc(o.table)} 號桌` : `外帶 · ${esc(pickLabel(o.pickL))}${o.name ? ' · ' + esc(o.name) : ''}`}，合計 <b>$${o.total}</b>${o.paid ? '（已收款）' : '（還沒收款）'}</p>
      <p class="sample" style="margin:6px 0 0">${k3 ? `請跟客人說，取餐報電話後三碼 ${k3}。` : `請跟客人說單號 ${esc(no)}。`}</p></div>
      <div class="row2"><button class="btn" data-close>點下一位</button></div>`;
    hide(); show('#done'); return;
  }
  S.lastSent = Date.now();
  if (lp) S.lk = lp;
  S.mine = [{ id: o.id, no, ...(k3 ? { k3 } : {}), mode: o.mode, pickL: o.pickL, table: o.table, day }, ...(S.mine || []).filter(m => m.id !== o.id)].slice(0, 5);
  trk[o.id] = 0; saveC();
  renderMenu(); renderCart();
  $('#done').innerHTML = `<div class="sh" style="justify-content:flex-end"><button class="x" data-close aria-label="${T('關閉')}">×</button></div>
    <div class="center"><div class="ok">✓</div><div>${T('訂單已送出')}</div><div class="no" data-no="${esc(no)}">${k3 || esc(no)}</div>${k3 ? `<p class="sample" style="margin:0">${T('電話後三碼 · 單號 {no}', { no: esc(no) })}</p>` : ''}
    <p style="margin:6px 0 0">${o.mode === 'dine' ? T('{t} 號桌，餐點做好會直接送到桌邊', { t: esc(o.table) }) : k3 ? T('請在 {t} 到店取餐，報電話後三碼 {no} 就可以', { t: esc(pickLabel(o.pickL)), no: k3 }) : T('請在 {t} 到店取餐，報單號 {no} 就可以', { t: esc(pickLabel(o.pickL)), no: esc(no) })}</p>
    <p style="margin:2px 0 0;font-weight:900;font-size:20px">${T('合計')} $${o.total}</p>${FLOW() === 'pay' ? `<p class="gatec">${k3 ? T('請到櫃台付款並報電話後三碼 {no}，付款後廚房才會開始做。', { no: k3 }) : T('請到櫃台付款並報單號 {no}，付款後廚房才會開始做。', { no: esc(no) })}</p>` : FLOW() === 'confirm' ? `<p class="gatec">${T('店員確認後，廚房才會開始做。')}</p>` : ''}${w ? `<p class="waitc" style="margin-top:8px">${T('大約 {m} 分鐘可以好', { m: w.m })}</p>` : ''}${lp ? `<p class="loyd">${T('集點：這張單出餐後會自動 +1 點')}</p>` : ''}</div>
    <div data-track="${esc(o.id)}"></div><p class="sample center" style="margin:0">${T('進度會自動更新，關掉後也可以在菜單上方看到。')}</p>
    <div class="row2"><button class="btn ghost" data-close>${T('繼續點餐')}</button></div>`;
  hide(); renderMine(); watchLoy(); show('#done');
}
function bindCustomer() {
  document.addEventListener('click', e => {
    const t = e.target.closest('button,a'); if (!t) return; const ds = t.dataset;
    if (ds.lang) { LANG = LANGS.includes(ds.lang) ? ds.lang : 'zh'; try { localStorage.setItem('dd-lang', LANG); } catch (e) { } applyStatic(); renderHeroC(); renderTabbar(); renderMenu(); renderCart(); renderMine(); renderLoy(); if (D && $('#opt').classList.contains('open')) drawItem(); return; }
    if (t.id === 'bigBtn') { const on = document.body.classList.toggle('bigt'); try { localStorage.setItem('dd-big', on ? '1' : '0'); } catch (e) { } return applyStatic(); }
    if (t.matches('.item')) return openItem(ds.id);
    if (t.hasAttribute('data-tabnew')) return tabStart();
    if (t.hasAttribute('data-grp')) { if (!inTab()) return; drawGrp(); hide(); return show('#grp'); }
    if (t.hasAttribute('data-tableave')) return tabLeave(T('已經改成自己點，你點的還在購物車'), true);
    if (t.hasAttribute('data-tabok')) { S.tab.rl = tabMine(); saveC(); toast(T('已經跟大家說了')); return renderCart(); }
    if (ds.tabkick) { const p = TAB?.M.get(ds.tabkick); if (p) mref(TAB.code, p.k).delete().then(() => toast(T('{n} 的先不算了，他點的還在他的手機裡', { n: p.w || p.n }))).catch(() => toast(T('沒有成功，請檢查網路再試一次'))); return; }
    if (t.hasAttribute('data-tabshare')) { const url = tabUrl(), title = `${STORE.name}｜${T('和朋友一起點')}`; if (navigator.share) return navigator.share({ title, url }).catch(() => { }); return (navigator.clipboard?.writeText(url) || Promise.reject()).then(() => toast(T('連結已複製，貼給朋友就可以'))).catch(() => prompt(T('複製這個連結給朋友'), url)); }
    if (ds.call) return callStaff(ds.call);
    if (t.hasAttribute('data-vgf')) { S.vgf = S.vgf ? 0 : 1; saveC(); return renderMenu(); }
    if (t.hasAttribute('data-alo')) { alOpen = !alOpen; return renderDiet(); }
    if (ds.alf) { S.alf = AVOID().includes(ds.alf) ? S.alf.filter(x => x !== ds.alf) : [...AVOID(), ds.alf]; saveC(); return renderMenu(); }
    if (ds.mode) { S.mode = ds.mode; saveC(); tabMode(); renderHeroC(); partTick(); renderCart(); if (!POS && S.mode === 'take' && +STORE.cap > 0 && Date.now() - hbPolled > 30000) pollHb(); return; }
    if (t.hasAttribute('data-close')) return hide();
    if (t.id === 'barbtn') return show('#cart');
    if (t.hasAttribute('data-again')) return orderAgain();
    if (t.hasAttribute('data-noagain')) { delete S.last; saveC(); return renderAgain(); }
    if (ds.g != null) { const g = gsOf(B(D.id))[+ds.g], v = g?.o[+ds.v]?.n; if (v == null) return; if (g.m) { const a = Array.isArray(D.ch[g.id]) ? D.ch[g.id] : []; D.ch[g.id] = a.includes(v) ? a.filter(x => x !== v) : [...a, v]; } else D.ch[g.id] = v; D.nt = $('#inote').value; return drawItem(); }
    if (ds.st != null || ds.sk || ds.so) return pickSet(ds);
    if (ds.dq) { const mx = Math.max(1, maxQ(D, editAt)); if (+ds.dq > 0 && D.q >= mx && mx < 99) toast(T('只剩 {n} 份', { n: mx })); D.q = Math.max(1, Math.min(mx, D.q + +ds.dq)); D.nt = $('#inote').value; return drawItem(); }
    if (t.id === 'add') {
      D.nt = $('#inote').value.trim();
      if (missing(D).length) { D.tried = 1; drawItem(); return toast(T('請先選{g}', { g: missing(D).map(g => TX(g.n)).join('、') })); }
      if (outPick(D)) return toast(T('「{o}」今天賣完了，請改選', { o: TX(outPick(D)) }));
      { const id = cartIds(D).find(id => { const k = leftOf(id); return k !== null && D.q * cartIds(D).filter(x => x === id).length + inCartQ(id, editAt) > k; }); if (id) { const k = leftOf(id); return toast(!k ? T('{n} 剛賣完了，請先移除', { n: TX(B(id).n) }) : id === D.id ? T('只剩 {n} 份', { n: k }) : T('「{n}」只剩 {k} 份，請減少數量', { n: TX(B(id).n), k })); } }
      delete D.tried; delete D.sx;
      if (editAt >= 0) S.cart[editAt] = D; else { const k = JSON.stringify([D.id, D.ch, D.nt, D.st || 0]), f = S.cart.find(l => JSON.stringify([l.id, l.ch, l.nt, l.st || 0]) === k); if (f) f.q += D.q; else S.cart.push(D); }
      const was = editAt >= 0, m = B(D.id); hide(); saveC(); renderMenu(); renderCart();
      if (!POS && !was && !setOf(D) && !m.rec && recFor([m.id]).length && !S.cart.some(l => setOf(l) || B(l.id)?.rec)) { upFor = m.n; upId = m.id; drawUp(); return show('#up'); }
      toast(was ? T('已更新') : T('已加入購物車')); if (was && !wide()) show('#cart'); return;
    }
    if (ds.up) { if (addQuick(ds.up) === false) return; if ($('#up').classList.contains('open')) drawUp(); return toast(T('已加入 {n}', { n: TX(B(ds.up)?.n || '') })); }
    if (t.id === 'upGo') { hide(); if (!wide()) show('#cart'); return; }
    if (t.hasAttribute('data-unloy')) { S.lk = ''; S.lon = false; saveC(); watchLoy(); return renderCart(); }
    if (ds.unmine) { S.mine = S.mine.filter(m => m.id !== ds.unmine); saveC(); return renderMine(); }
    if (ds.edit) { hide(); return openItem(S.cart[+ds.edit].id, +ds.edit); }
    if (ds.inc) { const l = S.cart[+ds.inc], id = l && cartIds(l).find(id => { const k = leftOf(id); return k !== null && inCartQ(id) >= k; }); if (id) return toast(id === l.id ? T('只剩 {n} 份', { n: leftOf(id) }) : T('「{n}」只剩 {k} 份，請減少數量', { n: TX(B(id).n), k: leftOf(id) })); }
    if (ds.inc) { S.cart[+ds.inc].q = Math.min(99, S.cart[+ds.inc].q + 1); saveC(); renderMenu(); return renderCart(); }
    if (ds.dec) { const i = +ds.dec; if (--S.cart[i].q < 1) S.cart.splice(i, 1); saveC(); renderMenu(); renderCart(); if (!allC().length && !wide()) hide(); return; }
    if (t.id === 'send') return send();
    if (t.closest('#cats')) { e.preventDefault(); document.getElementById(t.getAttribute('href').slice(1))?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); }
  });
  document.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'q') { q = t.value.trim(); renderMenu(); }
    if (t.id === 'cname') S.name = t.value; if (t.id === 'cphone') S.phone = t.value; if (t.id === 'onote') S.note = t.value; if (t.id === 'lphone') S.lphone = t.value;
    if (['cname', 'cphone', 'onote', 'lphone'].includes(t.id)) { $('#err').textContent = ''; saveC(); }
  });
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'table') { S.table = t.value; saveC(); tabMode(); renderHeroC(); }
    if (t.id === 'gname' && S.tab) { const v = t.value.trim().slice(0, 12); if (v) { if (v !== S.tab.n) delete S.tab.df; if (!S.tab.df) S.nick = v; S.tab.n = v; saveC(); } t.value = S.tab.n; }
    if (t.id === 'pick') { S.pick = !POS && t.value === slots()[0] && !t.value.startsWith('明天') ? '' : t.value; S.pickD = S.pick ? slotDay(t.value) : ''; pkDay = slotDay(t.value); $('#err').textContent = ''; $('#pick option[value=""]')?.remove(); saveC(); renderHeroC(); partTick(true); }
    if (t.id === 'posPaid') { S.paid = t.checked; saveC(); }
    if (t.id === 'lon') { S.lon = t.checked; saveC(); renderCart(); if (S.lon && S.mode === 'dine') $('#lphone')?.focus(); }
  });
  $('#bd').addEventListener('click', hide);
  addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
}
function bootCustomer() {
  try { const l = JSON.parse(localStorage.getItem(CK)); if (l && Array.isArray(l.cart)) S = { ...S, ...l }; } catch (e) { }
  const g0 = Q.get('g'), t0 = Q.get('t');
  const tab0 = S.tab;
  if (!POS && okTab(g0)) S.tab = { code: g0, k: S.tab?.k || rid(16), n: S.nick || (S.tab?.code === g0 ? S.tab.n : ''), ...(S.tab?.code === g0 && S.tab.df ? { df: 1 } : {}), at: Date.now() };
  else if (S.tab && (POS || !(Date.now() - S.tab.at < TAB_MS) || (t0 && t0 !== S.table))) S.tab = null; /* 換桌掃新的 QR，就是新的一桌 */
  if (tab0?.code && tab0.code !== S.tab?.code) S.tx = { code: tab0.code, k: tab0.k }; /* 舊的那組不要再算他的 */
  const tq = Q.get('t'); if (tq && !POS) { S.table = String(tq).replace(/[^\w-]/g, '').slice(0, 6) || '1'; S.mode = 'dine'; saveC(); }
  else if (!POS) { S.mode = 'take'; saveC(); } /* 沒有桌號的連結（社群、外帶 QR）一律先當外帶 */
  document.body.classList.add('cust');
  try { if (!POS && localStorage.getItem('dd-big') === '1') document.body.classList.add('bigt'); } catch (e) { }
  applyStatic();
  let first = true, lastKey = '';
  db.doc('stores/' + SID).onSnapshot(d => {
    if (!d.exists) { only('#missing'); return; }
    const raw = d.data(), key = JSON.stringify({ ...raw, wait: null, updatedAt: null });
    if (!first && key === lastKey) { STORE.wait = raw.wait; renderHeroC(); return; } /* 只有等候時間變了：只更新上面那一行 */
    lastKey = key;
    STORE = normStore(raw);
    if (S.cart.some(l => l.st && B(l.id) && !setOf(l))) toast(T('套餐剛收起來，已改成單點'));
    S.cart = S.cart.filter(l => B(l.id)).map(l => stFix(chOk(l) ? l : { ...l, ch: defCh(B(l.id)) }));
    if (D && D.st && B(D.id) && !setOf(D) && $('#opt').classList.contains('open')) { D.nt = $('#inote')?.value || ''; D = stFix(D); drawItem(); toast(T('套餐剛收起來，已改成單點')); }
    if (first && S.tab) tabOpen(S.tab.code); else tabCalc();
    if (first && S.tx) setTimeout(tabDrop, 0);
    only('#shop'); renderHeroC(); renderTabbar(); renderMenu(); softCart(); renderMine(); watchLoy();
    loadPics(() => { renderMenu(); softCart(); });
    if (first) { first = false; bindCustomer(); let pz = null; setInterval(() => { renderHeroC(); partTick(); if (pz !== null && pz !== PAUSED()) softCart(); pz = PAUSED(); }, 15000); pollHb().then(() => CLK).then(renderHeroC); setInterval(() => { if (document.visibilityState !== 'hidden' && Date.now() - hbPolled > (offlineNow() || BUSY() ? 20000 : 120000)) pollHb(); }, 10000); /* 顯示「店家沒開」時 20 秒讀一次，平常 2 分鐘 */ document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - hbPolled > 60000) pollHb(); }); }
  }, e => { console.error(e); only('#missing'); });
}

/* =====================================================================
   店家後台與廚房畫面
   ===================================================================== */
let picFor = null;
/* 店員帳號：可以接單、收款、暫停、設定剩幾份；不能改菜單、店家資料，也看不到報表（資料庫規則也會擋） */
let STAFF = false, ACL = null;
async function loadAcl() { try { const d = await db.doc('acl/' + SID).get(); if (!d.exists) return false; const x = d.data(), me = (USER?.email || '').toLowerCase(); ACL = { owners: x.owners || [], staff: x.staff || [] }; STAFF = !ACL.owners.includes(me) && ACL.staff.includes(me); document.body.classList.toggle('staff', STAFF); return true; } catch (e) { return false; } }
let ORD = [], NEW = new Set(), sound = true, editNo = null, editPrev = null, askNo = null, undo = null, ut = 0, tf = 0, baseT = '', ordUnsub = null, curDay = '', USER = null, IS_ADMIN = false;
try { sound = localStorage.getItem('dd-sound') !== '0'; } catch (e) { }
const O = id => ORD.find(o => o.id === id);
function alertNew(L) { L.forEach(o => NEW.add(o.id)); ding(sound); clearInterval(tf); let k = 0; tf = setInterval(() => { document.title = (k++ % 2) ? baseT : `（${NEW.size}）新訂單`; }, 1000); showAlert(); }
function showAlert() { const a = $('#alert'); if (!NEW.size) { a.hidden = true; return; } $('#alertT').textContent = `新訂單 ${ORD.filter(o => NEW.has(o.id)).map(noT).join('、')} 進來了`; a.hidden = false; }
function ack() { NEW.clear(); clearInterval(tf); document.title = baseT; $('#alert').hidden = true; }
function setUndo(msg, fn) { undo = fn; $('#undoT').textContent = msg; $('#undo').classList.add('on'); clearTimeout(ut); ut = setTimeout(() => $('#undo').classList.remove('on'), 6000); }
const ORDER_FIELDS = o => ({ st: o.st, lines: o.lines, total: o.total, edited: o.edited ? 1 : FV.delete(), prevSt: o.prevSt != null ? o.prevSt : FV.delete(), ...(o.paid != null ? { paid: !!o.paid } : {}) });
const AWD = new Set(), RTD = new Set();
/* 出餐（狀態到「可取餐／送餐中」）時：記下出餐時間（算等候用），有勾集點的單自動 +1 點，每張單只加一次 */
function extras(o) {
  const x = {}; let pts = '';
  if (o.st >= 2 && o.st < 4) {
    if (!o.rt && !RTD.has(o.id)) { RTD.add(o.id); x.rt = FV.serverTimestamp(); o.rt = Date.now(); }
    if (o.lp && !o.lpd && !AWD.has(o.id) && LOY()) { AWD.add(o.id); x.lpd = 1; o.lpd = 1; pts = o.lp; }
  }
  return { x, pts };
}
/* 改訂單：只寫這次改到的欄位，而且先確認資料庫裡還是畫面上看到的樣子。
   別台（廚房、櫃台）剛改過就不寫，避免已取消的單復活、改過的單被蓋回去。 */
const OF = ['st', 'lines', 'total', 'edited', 'prevSt', 'paid', 'pa', 'table', 'pm', 'dc'];
const stab = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.keys(x).sort().reduce((a, k2) => (a[k2] = x[k2], a), {}) : x);
const nv = (k, v) => k === 'paid' || k === 'edited' ? !!v : k === 'prevSt' || k === 'pa' || k === 'pm' || k === 'dc' ? (v ?? null) : k === 'table' ? String(v ?? '') : k === 'lines' ? (v || []).map(({ u, ...l }) => l) : v;
const sameF = (k, a, b) => stab(nv(k, a)) === stab(nv(k, b));
let PENDING = 0;
const FAILM = {}, PENDF = {}, SAVING = new Set();
/* 還在存的欄位：伺服器的舊資料進來時先套回去，存完且伺服器也更新了（或 5 秒後）才拿掉，畫面才不會跳回去 */
function applyPend(o) {
  const p = PENDF[o.id]; if (!p) return o;
  if (p.done && (Object.keys(p.f).every(k => sameF(k, o[k], p.f[k])) || Date.now() - p.doneAt > 5000)) { delete PENDF[o.id]; return o; }
  return { ...o, ...clone(p.f) };
}
const QUE = {}, CURK = {};
/* 同一張單還在存：同一個動作連按就擋；不同動作排隊，上一個存完自動接著做 */
const busy = (ids, key, fn) => {
  const b = ids.filter(id => SAVING.has(id)); if (!b.length) { ids.forEach(id => { CURK[id] = key; }); return false; }
  if (b.some(id => CURK[id] === key || (QUE[id] || []).some(q => q.key === key))) { toast('這個動作已經在存了'); return true; }
  if (fn) { (QUE[b[0]] = QUE[b[0]] || []).push({ key, fn }); toast('上一個動作存完就會接著做'); } else toast('上一個動作還在存，請等一下再按');
  return true;
};
/* 店員被老闆移除後，頁面可能還開著：說清楚是沒有權限，不是網路問題 */
const noPerm = e => e && e.code === 'permission-denied' ? '沒存到：這個帳號沒有權限做這個動作。請跟老闆確認店員名單，再重新整理頁面' : '';
const nextQ = id => { const q = QUE[id]; if (q && q.length) { const { fn } = q.shift(); setTimeout(fn, 60); } };
async function saveOrder(id, from, to) {
  if (to.dc && !sameF('dc', from.dc, to.dc)) to.dc = { ...to.dc, by: (USER?.email || '').toLowerCase() }; /* 誰打的折 */
  const ks = OF.filter(k => !sameF(k, from[k], to[k])); if (!ks.length) return true;
  if (ks.includes('dc') && !ks.includes('lines')) ks.push('lines'); /* 客人可能在品項裡偷塞「招待」，一打折就會生效：打折時品項整份重寫，只留店家選的 */
  if (netOff()) { toast('現在沒有連線，這個動作沒有存到。網路恢復後請再按一次'); const i = ORD.findIndex(o => o.id === id); if (i >= 0) ORD[i] = { ...ORD[i], ...Object.fromEntries(OF.map(k => [k, from[k]])) }; renderOwner(); return false; }
  const ref = db.doc(`stores/${SID}/orders/${id}`), { x, pts } = extras(to), me = (USER?.email || '').toLowerCase();
  if (me && to.st === 4 && from.st !== 4) { x.cby = me; x.cat = FV.serverTimestamp(); to.cby = me; to.cat = Date.now(); } /* 誰取消的 */
  if (me && from.paid && !to.paid && to.st === 4 && from.pa) { x.rby = me; x.rat = FV.serverTimestamp(); } /* 誰退款的 */
  let saved = false; PENDING++; renderNet(); SAVING.add(id); PENDF[id] = { f: Object.fromEntries(ks.map(k => [k, to[k] === undefined ? null : clone(to[k])])), done: false };
  try {
    await Promise.race([new Promise((_, rj) => setTimeout(() => rj(new Error('timeout')), 12000)), db.runTransaction(async tx => {
      const sn = await tx.get(ref); if (!sn.exists) throw Object.assign(new Error('gone'), { stale: 1 });
      const cur = sn.data(); cur.lines = norm(id, cur).lines; /* 跟畫面用同一種整理過的格式比，客人多塞欄位才不會害店家改不動 */
      const cancel = to.st === 4 && from.st !== 4 && [0, 1, 2].includes(cur.st);
      if (ks.some(k => k !== 'edited' && k !== 'prevSt' && !(cancel && k === 'st') && !sameF(k, cur[k], from[k]))) throw Object.assign(new Error('stale'), { stale: 1 });
      const u = {}; ks.forEach(k => { const v = nv(k, to[k]); u[k] = k === 'edited' ? (v ? 1 : FV.delete()) : k === 'prevSt' || k === 'pa' || k === 'pm' || k === 'dc' ? (v != null ? v : FV.delete()) : v; });
      if (cancel) { u.prevSt = cur.st; delete x.rt; }
      tx.update(ref, { ...u, ...x });
      if (pts) tx.set(db.doc(`stores/${SID}/pts/${pts}`), { p: FV.increment(1), t: FV.serverTimestamp() }, { merge: true });
    })]);
    if (PENDF[id]) { PENDF[id].done = true; PENDF[id].doneAt = Date.now(); } saved = true;
    if (FAILM[id]) { delete FAILM[id]; renderOwner(); }
    if (LIM() && ks.some(k => k === 'st' || k === 'lines')) syncSold();
    return true;
  } catch (e) {
    console.error(e); delete PENDF[id]; if (pts) AWD.delete(id); if (x.rt) RTD.delete(id);
    const msg = e.stale ? '這張單剛剛被別台改過，畫面已更新成最新的，請再確認一次' : noPerm(e) || '沒存到：網路好像斷了，請確認連線後再按一次';
    toast(msg); FAILM[id] = (to.st === 4 && from.st !== 4 ? '取消沒有成功。' : '') + msg;
    try { const sn = await Promise.race([ref.get({ source: 'server' }), new Promise((_, rj) => setTimeout(() => rj(new Error('timeout')), 4000))]); const i = ORD.findIndex(o => o.id === id); if (i >= 0 && sn.exists) ORD[i] = norm(id, sn.data()); }
    catch (e2) { const i = ORD.findIndex(o => o.id === id); if (i >= 0) ORD[i] = clone(from); }
    renderOwner(); return false;
  } finally {
    PENDING--; SAVING.delete(id); delete CURK[id];
    if (saved) nextQ(id); else if (QUE[id]?.length) { QUE[id] = []; FAILM[id] = (FAILM[id] || '') + ' 後面排著的動作（例如收款）也沒有做，請確認後再按一次。'; renderOwner(); } /* 前一個沒存到（包括重讀那段時間按的），後面排隊的就不要自動做 */
    renderNet();
  }
}
/* 客人看到的等候時間：今天最近 10 張單的出餐時間取中位數（不到 3 張用店家設定），再加上前面還在做的單 */
let wt = 0, lastWaitW = 0;
/* 預約外帶：取餐時間（台灣時間）；沒有指定時間的回傳 0 */
const dueMs = o => { const p = String(o.pickL || ''), m = o.mode === 'take' && !p.startsWith('最快') && p.match(/(\d{1,2}):(\d{2})/); if (!m) return 0; const d = Date.parse(`${o.day}T${m[1].padStart(2, '0')}:${m[2]}:00+08:00`); return d - o.t > 35 * 60000 ? d : 0; }; /* 「最快」或下單 35 分鐘內就要取的，照一般單排 */
const prepM = () => Math.round(+STORE.prep) || 8;
const isLater = o => { const d = o.st === 0 && dueMs(o); return d && d - nowS() > (prepM() + 10) * 60000; }; /* 太早的預約單：先放「稍後」 */
const startAt = o => { const d = dueMs(o); return d ? Math.max(o.t, d - prepM() * 60000) : o.t; };
function calcWait() {
  /* 只看現點現做的單（排除預約）：做一張的時間取下四分位，出餐間隔取中位數，前面每多一張就多一個間隔 */
  const R = ORD.filter(o => o.rt && o.st !== 4 && !(dueMs(o) && dueMs(o) - o.t > 30 * 60000)).sort((a, b) => b.rt - a.rt).slice(0, 12);
  const dur = R.map(o => (o.rt - o.t) / 60000).filter(x => x > 0.5 && x < 120).sort((a, b) => a - b);
  const gaps = R.slice(0, -1).map((o, i) => (o.rt - R[i + 1].rt) / 60000).filter(x => x >= 0 && x < 30).sort((a, b) => a - b);
  const auto = dur.length >= 3, base = auto ? dur[dur.length >> 2] : prepM(), gap = auto && gaps.length >= 2 ? Math.min(base, Math.max(0.5, gaps[gaps.length >> 1])) : base / 3;
  const n = ORD.filter(o => o.st <= 1 && o.day <= curDay && !isLater(o)).length;
  let m = Math.max(3, Math.min(90, base + n * gap));
  m = m < 10 ? Math.round(m) : Math.round(m / 5) * 5;
  return { m, n, auto };
}
let WV = null, lastHbW = 0, hbT = 0, ORDREADY = false, POSL = null, LOW = '';
const lnW = (l, N) => l.w ? `<i class="who">${esc(N?.get(l.wk || l.w) || l.w)}</i>` : '';
const lnO = l => l.o ? ` <small>${oH(l.o, l.q, !!l.sub?.length)}</small>` : '';
const loStr = () => { const l = LIM(); return l && (OWNV ? ORDREADY : POSL) ? Object.keys(l.q).filter(i => B(i)).map(i => i + ':' + leftOf(i)).join(',') : ''; };
/* 把計數器裡「賣掉幾份」對齊真正的訂單（取消、改數量、恢復之後，每 2 分鐘也順便對一次）。
   單號跟畫面上的單對得起來才寫，避免漏掉正在送進來的單。 */
const loZero = () => loStr().split(',').filter(x => x.endsWith(':0')).join(); let LOZ = '';
let SYT = 0, SYN = null, SYB = false;
function syncSold(ms = 1500) { clearTimeout(SYT); SYT = setTimeout(syncSoldNow, ms); }
async function syncSoldNow() {
  const l = LIM(); if (!l || !OWNV || VIEW === 'board' || !ORDREADY || SYB || netOff()) return; const ids = Object.keys(l.q).filter(i => l.q[i] >= 0), roll = l.c !== tzDay(new Date(nowS())); if (!ids.length && !roll) return; /* 只標過售完也要換日 */
  SYB = true; const ref = db.doc(`stores/${SID}/counters/${l.c}`);
  try {
    if (roll) return await rollLim(l);
    await db.runTransaction(async tx => {
      const c = await tx.get(ref); if (!c.exists) return; const n = c.data().n || 0, mx = ORD.filter(o => o.day === l.c).reduce((a, o) => Math.max(a, +o.no.slice(1) || 0), 0);
      if (mx < n && !(SYN && SYN.n === n && Date.now() - SYN.t > 5000)) { if (!SYN || SYN.n !== n) SYN = { n, t: Date.now() }; syncSold(6000); return; }
      const cur = c.data().s || {}, want = Object.fromEntries(ids.map(i => [i, soldQ(i, l.c)]));
      if (ids.some(i => (+cur[i] || 0) !== want[i])) tx.update(ref, { s: want });
    });
  } catch (e) { console.error(e); } finally { SYB = false; }
}
/* 跨夜營業過了午夜：單號換新的一天，把剩下的份數帶過去 */
async function rollLim(l) {
  const c = await db.doc(`stores/${SID}/counters/${l.c}`).get(), s = c.exists && c.data().s || {}, q = {}, today = tzDay(new Date(nowS()));
  Object.keys(l.q).forEach(i => { q[i] = l.q[i] < 0 ? -1 : Math.max(0, l.q[i] - (+s[i] || 0)); });
  await db.doc('stores/' + SID).update({ lim: { d: l.d, c: today, q, l: Object.fromEntries(Object.entries(q).map(([k, v]) => [k, Math.max(0, v)])), t: TS.fromMillis(nowS()) } });
}
/* 設定剩幾份：v 是「從現在起還能賣幾份」，0 以上；-1 今天售完；null 不限量 */
let LSQ = Promise.resolve(); /* 份數一個一個存：打完份數馬上按售完，才不會先後顛倒 */
async function setLeft(id, v, quiet) {
  const m = limItem(id); if (!m) return; if (!ORDREADY) return toast('訂單還在讀取，請等一下再按');
  const day = sday(), c = tzDay(new Date(nowS())), old = LIM(), was = old && id in old.q ? (old.q[id] < 0 ? -1 : leftOf(id)) : null;
  const L = old ? clone({ q: old.q, l: old.l }) : { q: {}, l: {} };
  if (old && old.c !== c) return syncSoldNow().then(() => LIM()?.c === c ? setLeft(id, v, quiet) : toast('剛過午夜，正在把份數帶到新的一天，請再按一次')); /* 換好日就接著做，不用再按 */
  Object.keys(L.q).forEach(k => { if (!limItem(k)) { delete L.q[k]; delete L.l[k]; } });
  if (v === null) { delete L.q[id]; delete L.l[id]; } else { v = Math.max(-1, Math.min(999, Math.round(v))); L.q[id] = v < 0 ? -1 : v + soldQ(id, c); L.l[id] = Math.max(0, v); }
  /* 其他限量的菜也把「設定當下剩幾份」更新成現在的數字，客人才不會看到舊的 */
  Object.keys(L.q).forEach(k => { if (k !== id && L.q[k] >= 0) L.l[k] = leftOf(k) ?? 0; });
  const lim = { d: day, c, q: L.q, l: L.l, t: TS.fromMillis(nowS()) };
  STORE.lim = { ...lim, t: nowS() }; renderStock(); renderMenuOut();
  try {
    /* 先讀資料庫裡最新的：今天已經有設定就只寫這一道，兩支手機同時設不同的菜才不會互相蓋掉 */
    await (LSQ = LSQ.catch(() => { }).then(() => db.runTransaction(async tx => {
      const ref = db.doc('stores/' + SID), sv = (await tx.get(ref)).data().lim;
      if (!sv || sv.d !== day || sv.c !== c || !sv.q || !sv.l) return tx.update(ref, { lim });
      const FPT = firebase.firestore.FieldPath, a = [new FPT('lim', 't'), lim.t];
      ['q', 'l'].forEach(k => Object.keys({ ...sv[k], [id]: 0 }).forEach(i => { const v = i === id ? lim[k][i] : !limItem(i) ? undefined : k === 'l' && i in lim.l && old && sv.q[i] === old.q[i] ? lim.l[i] : sv[k][i]; if (v !== sv[k][i]) a.push(new FPT('lim', k, i), v ?? FV.delete()); }));
      tx.update(ref, ...a);
    })));
    syncSold(300); clearTimeout(hbT); hbT = setTimeout(hbBeat, 1500);
    if (!quiet) setUndo(v === null ? `${m.n} 恢復供應${m.o ? '' : '，不限份數'}` : v < 0 ? `${m.n} 今天售完，明天會自動恢復` : `${m.n} 今天還可以賣 ${v} 份`, () => setLeft(id, was, true));
  } catch (e) { console.error(e); toast(noPerm(e) || '沒存到，請檢查網路'); STORE.lim = old; renderStock(); renderMenuOut(); }
}
function renderMenuOut() { document.querySelectorAll('[data-mf="out"]').forEach(c => { const m = B(c.dataset.id); if (m) c.checked = outNow(m); }); document.querySelectorAll('[data-of="x"]').forEach(c => { const o = optAt(GR[c.dataset.gid], c.dataset.oi, c.dataset.on); if (o) c.checked = oOut(o); }); }
function optSet(gid, o, on) {
  const k = optKey(gid, o.n), l = LIM();
  if (!on && oX(o)) { if (STAFF) return toast('這個選項是老闆在菜單裡關掉的，請老闆恢復'); editMenu(() => { delete o.x; }, `「${o.n}」恢復供應`); if (!l || (!(k in l.q) && Object.keys(l.q).every(limItem))) return; /* 改名前的舊代碼也在這時清掉 */ }
  return setLeft(k, on ? -1 : null);
}
let stq = '';
/* iPhone 點按鈕不會離開正在打的格子：先收尾（字會存起來），再做按鈕的事 */
document.addEventListener('click', e => { const a = document.activeElement; if (a && a !== document.body && e.target.closest?.('button') && a.matches('input,textarea,select') && a.closest('#stocklist,#sec-menu')) a.blur(); }, true);
let stockLate = false, sTyped = false;
const stockLater = () => { if (stockLate) renderStock(); };
document.addEventListener('change', e => { if (e.target.dataset?.stk) { sTyped = true; setTimeout(() => { sTyped = false; }, 0); } }, true);
document.addEventListener('focusout', () => { if (stockLate) setTimeout(stockLater, 350); });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing && e.target.dataset?.stk) e.target.blur(); }); /* 按 Enter 就算填完 */
function renderStock() {
  const el = $('#stocklist'); if (!el || !STORE) return; const a = document.activeElement;
  const st = m => { const k = leftOf(m.id), l = LIM(), hard = flagOut(m) || !!(l && l.q[m.id] < 0); return { out: outNow(m), t: hard ? '今天售完' : k === null ? '不限' : k === 0 ? '賣完了' : `剩 ${k} 份`, v: hard || k === null ? '' : String(k) }; };
  if (sTyped || PDOWN || (a && a.dataset && a.dataset.stk && el.contains(a))) { /* 正在打字或手指還按著：只改旁邊的字，格子先不換掉 */
    stockLate = true; el.querySelectorAll('[data-stk]').forEach(i => { const m = B(i.dataset.stk), r = i.closest('.stk'); if (!m || !r) return; const x = st(m); r.classList.toggle('out', x.out); r.querySelector('.stt').textContent = x.t; if (i !== a) i.value = x.v; });
    if (sTyped) setTimeout(stockLater, 350); return;
  }
  stockLate = false;
  const row = m => { const { out, t, v } = st(m), id = esc(m.id);
    return `<div class="stk${out ? ' out' : ''}"><b>${esc(m.n)}</b><span class="stt">${t}</span><span class="acts"><label class="stn">還能賣 <input type="number" min="0" max="999" inputmode="numeric" data-stk="${id}" value="${v}" placeholder="不限" aria-label="${esc(m.n)} 還能賣幾份"> 份</label>${out ? `<button class="btn sm" data-stkon="${id}">恢復供應</button>` : `<button class="btn ghost sm" data-stkoff="${id}">售完</button>`}</span></div>`; };
  el.innerHTML = catsOf().map(c => { const L = STORE.menu.filter(m => inCat(m, c) && (!stq || m.n.toLowerCase().includes(stq))); return L.length ? `<h3>${esc(c.n)}</h3>${L.map(row).join('')}` : ''; }).join('') + optStk() || '<p class="none">找不到這道菜。</p>';
}
/* 選項（加蛋、香菜…）只分有和沒有，按一下切換 */
function optStk() {
  const h = STORE.groups.map(g => { const L = g.o.filter(o => !stq || o.n.toLowerCase().includes(stq) || g.n.toLowerCase().includes(stq)); return L.length ? `<div class="ostk"><b>${esc(g.n)}</b><span class="chips">${L.map(o => { const x = oOut(o); return `<button class="chip${x ? ' ox' : ''}" data-optk="${optKey(g.id, o.n)}" aria-pressed="${x}">${esc(o.n)}${x ? '<small>今天售完</small>' : ''}</button>`; }).join('')}</span></div>` : ''; }).join('');
  return h && `<h3>選項</h3><p class="sample">例如加蛋沒了：按一下標成今天售完，再按一下恢復。</p>${h}`;
}
function hbBeat() {
  const d = { at: FV.serverTimestamp() }; { const x = loStr(); if (x || LOW) { d.lo = x; d.ld = sday(); LOW = x; LOZ = loZero(); } } if (LIM()) syncSold(200);
  if (STORE && ORDREADY && (VIEW === 'admin' || VIEW === 'kitchen')) { const c = calcWait(); d.m = c.m; d.n = c.n; WV = c; }
  else if (POS && POSL) { const n = POSL.filter(o => o.st <= 1).length, pr = Math.round(+STORE.prep) || 8; d.n = n; d.m = Math.max(3, Math.min(90, Math.round(pr + n * pr / 3))); }
  lastHbW = Date.now(); clearTimeout(hbT);
  return db.doc(`stores/${SID}/hb/live`).set(d, { merge: true }).then(() => { lastBeatOk = Date.now(); if (OWNV) renderNet(); }).catch(e => console.error(e));
}
function pushWait() {
  if (!STORE || !USER || !lastHbW) return;
  const c = calcWait(), lo = loStr() !== LOW; if (!lo && WV && WV.m === c.m && WV.n === c.n) return;
  clearTimeout(hbT); hbT = setTimeout(hbBeat, Math.max(1500, (WV && +STORE.cap > 0 && (WV.n >= +STORE.cap) !== (c.n >= +STORE.cap) ? 5000 /* 待做張數剛超過或剛低於上限：客人那邊要馬上知道 */ : lo ? (loZero() !== LOZ ? 0 : 15000) : 60000) - (Date.now() - lastHbW))); /* 剩幾份變了：15 秒內更新，剛賣完或又有貨就馬上更新 */ /* 等候時間變了：最多一分鐘寫一次 */
}
function change(id, f, msg) {
  const o = O(id); if (!o || busy([id], msg, () => change(id, f, msg))) return; const prev = clone(o); f(o); const after = clone(o); NEW.delete(id); if (!NEW.size) ack(); else showAlert(); renderOwner();
  saveOrder(id, prev, after).then(ok => { if (ok) setUndo(msg, () => undoOrder(id, after, prev)); });
}
function undoOrder(id, after, prev) { const i = ORD.findIndex(x => x.id === id); if (i < 0 || busy([id], 'undo', () => undoOrder(id, after, prev))) return; ORD[i] = { ...ORD[i], ...Object.fromEntries(OF.map(k => [k, prev[k]])) }; renderOwner(); saveOrder(id, after, prev); }
function rowCells(o) { return [hm(o.t), o.no, o.mode === 'dine' ? `內用 ${o.table}桌` : `外帶 ${o.pickL}`, o.mode === 'take' ? `${o.name} ${o.phone}` : '—', o.lines.map(l => `${l.n}×${l.q}`).join('、'), '$' + o.total, ST[o.st]]; }
function sheetHTML(list) {
  const h = ['時間', '單號', '方式', '顧客', '品項', '金額', '狀態'];
  return `<table class="sheetT"><thead><tr>${h.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${list.map(o => `<tr class="r${o.st}">${rowCells(o).map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('') || '<tr><td colspan="7" class="sample">今天還沒有訂單</td></tr>'}</tbody></table>`;
}
/* 金額核對：價格是客人手機算的，有心人可能改；後台用目前的菜單再算一次，不一樣就提醒老闆 */
function expectLine(l, at) { /* at：用那個時間點的價格（改價前的舊價） */
  const m = l.i && STORE.menu.find(x => x.id === l.i); if (!m) return null;
  const hp = (h, at) => (Array.isArray(h) ? h : []).filter(x => +x.t > at).sort((a, b) => a.t - b.t)[0]; /* 那個時間點之後第一次改價前的價格 */
  const mp = m => { const mh = at && (hp(m.ph, at) || (+m.pt > at && m.pp != null ? { p: m.pp } : null)); return (mh ? +mh.p : +m.p) || 0; };
  let p = mp(m); const add = (m, c) => (m.gs || []).forEach(gid => { const g = GR[gid]; if (!g) return; const v = c[gid]; const gh = at && (hp(g.ph, at) || (+g.pt > at && Array.isArray(g.pp) ? { o: g.pp } : null)); (gh ? gh.o : g.o).forEach(op => { if (g.m ? (Array.isArray(v) && v.includes(op.n)) : v === op.n) p += op.p; }); });
  add(m, l.c || {});
  if (l.st) { /* 套餐：加價＋每一樣的加價；不在套餐裡、或選超過的，照單點的價錢算 */
    const s0 = STORE.sets.find(s => s.id === l.st), s = s0 && at && hp(s0.ph, at)?.v || s0, n = {};
    (l.sub || []).forEach(x => { const d = STORE.menu.find(y => y.id === x.i); if (d) add(d, x.c || {}); const g = s?.sl.find(g => g.id === x.g), o = g?.o.find(o => o.i === x.i); if (o && (n[g.id] = (n[g.id] || 0) + 1) <= g.k) p += o.p; else if (s && d) p += mp(d); });
    if (!s) return Math.max(p * l.q, l.s); /* 套餐已經刪掉，沒得比 */
    p += s.p;
  }
  return p * l.q;
}
/* 折扣和招待：o.dc＝{ k: 'p' 打折（v＝少收百分之幾）或 'a' 折多少元, v, by 誰按的 }；招待的那幾行有 z。
   客人送單時不能帶 dc（規則擋），沒有 dc 的單 z 一律不算（norm 會拿掉）。g 原價、z 招待、d 折扣、n 應收 */
function dcOf(o, f = l => l.s) {
  let g = 0, z = 0; o.lines.forEach(l => { const v = f(l); g += v; if (o.dc && l.z) z += v; });
  const b = g - z, d = !o.dc ? 0 : o.dc.k === 'p' ? Math.round(b * o.dc.v / 100) : Math.min(o.dc.v, Math.max(0, b));
  return { g: Math.round(g), z: Math.round(z), d, n: Math.round(b - d) };
}
const dcName = v => { const x = 100 - v; return x % 10 ? `${x} 折` : `${x / 10} 折`; };
const dcRows = o => { if (!o.dc) return ''; const x = dcOf(o); return (x.z ? `<li class="dcr"><span>招待</span><span>−$${x.z}</span></li>` : '') + (x.d ? `<li class="dcr"><span>折扣${o.dc.k === 'p' ? `（${dcName(o.dc.v)}）` : ''}</span><span>−$${x.d}</span></li>` : ''); };
const canDc = () => !STAFF || +STORE.cfg?.sdc === 1;
/* 正在調整哪一張：先在畫面上試算，按「就這樣收」才存 */
let DCD = null;
const dcSig = o => stab([o.lines.map(l => [l.n, l.o, l.q, l.s, l.z || 0]), o.dc || 0]);
const dcTry = () => { const o = O(DCD.id), L = o.lines.map((l, i) => { const { z, ...r } = l; return DCD.z.includes(i) ? { ...r, z: 1 } : r; }), on = DCD.v > 0 || DCD.z.length; return { ...o, lines: L, dc: on ? { k: DCD.k, v: DCD.v } : undefined }; };
const dcSum = () => { const x = dcOf(dcTry()); return `原價 $${x.g}${x.z ? `，招待 −$${x.z}` : ''}${x.d ? `，折扣 −$${x.d}` : ''}，<b>收 $${x.n}</b>`; };
function dcPanel(o, at) {
  if (!DCD || DCD.id !== o.id || DCD.at !== at) return ''; const p = DCD.k === 'p' ? DCD.v : 0;
  return `<div class="ask dcp"><h4>打幾折</h4><div class="chips">${[0, 5, 10, 15, 20, 30].map(v => `<button class="chip" data-dcp="${v}" aria-pressed="${DCD.k === 'p' && p === v}">${v ? dcName(v) : '不打折'}</button>`).join('')}<label class="sw">或折 <input class="nump" id="dcAmt" type="number" min="0" inputmode="numeric" value="${DCD.k === 'a' && DCD.v ? DCD.v : ''}" aria-label="折多少元"> 元</label></div>
    <h4>哪一樣招待</h4><div class="chips">${o.lines.map((l, i) => `<button class="chip" data-dcz="${i}" aria-pressed="${DCD.z.includes(i)}">${esc(l.n)} ×${l.q}<small>$${l.s}</small></button>`).join('')}</div>
    <p id="dcSum">${dcSum()}</p><div class="acts" style="justify-content:flex-start"><button class="btn sm" data-dcok>就這樣收</button><button class="btn ghost sm" data-dcno>不改了</button></div></div>`;
}
const dcLoad = o => Object.assign(DCD, { sig: dcSig(o), k: o.dc?.k || 'p', v: o.dc?.v || 0, z: o.dc ? o.lines.map((l, i) => l.z ? i : -1).filter(i => i >= 0) : [] });
function dcOpen(id, at) { const o = O(id); if (!o) return; DCD = { id, at }; dcLoad(o); askNo = null; mvNo = null; renderOwner(); }
function dcSave() {
  const o = O(DCD.id); if (!o) { DCD = null; return renderOwner(); }
  if (dcSig(o) !== DCD.sig) { const { id, at } = DCD; dcOpen(id, at); return toast('這張單剛剛被改過，請再看一次'); }
  const t = dcTry(), x = dcOf(t), id = DCD.id; DCD = null; if (!t.dc && !o.dc) return renderOwner();
  change(id, y => { y.lines = t.lines; if (t.dc) y.dc = t.dc; else delete y.dc; y.total = dcOf(y).n; }, `${noT(o)} ${t.dc ? `改收 $${x.n}` : '取消折扣和招待'}`);
}
function checkOrder(o) {
  if (o.st === 4) return null;
  const sum = dcOf(o).n, exp = dcOf(o, l => expectLine(l) ?? Math.max(0, l.s)).n;
  return Math.round(sum) !== Math.round(o.total) || o.lines.some(l => l.s < 0) || exp !== Math.round(o.total) ? { exp } : null;
}
const KLOPEN = new Set();
document.addEventListener('toggle', e => { const id = e.target.dataset?.kl; if (id) e.target.open ? KLOPEN.add(id) : KLOPEN.delete(id); }, true);
function fixPause() { if (STORE && STORE.accepting === false && pauseOver() && OWNV && VIEW !== 'board' && !window.__puFix) { window.__puFix = 1; db.doc('stores/' + SID).update({ accepting: true, pu: FV.delete() }).catch(() => { }).finally(() => { window.__puFix = 0; }); } }
setInterval(() => { if (OWNV) { fixPause(); const l = LIM(); if (l && l.c !== tzDay(new Date(nowS()))) syncSoldNow(); } }, 20000);
let sdAsk = '', accAsk = false, mvNo = null, mvTo = '', finOpen = false, PDOWN = false, RDEF = false;
document.addEventListener('toggle', e => { if (e.target.classList?.contains('fin')) finOpen = e.target.open; }, true);
let PDT = 0;
const pUp = () => { PDOWN = false; clearTimeout(PDT); setTimeout(() => { if (menuLate) softMenu(); stockLater(); }, 0); if (RDEF) { RDEF = false; setTimeout(renderOwner, 0); } };
addEventListener('pointerdown', () => { PDOWN = true; clearTimeout(PDT); PDT = setTimeout(pUp, 3000); }, true);
addEventListener('pointerup', pUp, true);
addEventListener('pointercancel', pUp, true);
function renderOwner() {
  if (PDOWN && OWNV) { RDEF = true; return; } /* 手指按著的時候先不重畫，免得按到別張單 */
  if (DCD) { const o = O(DCD.id); if (!o || o.st === 4) DCD = null; else if (dcSig(o) !== DCD.sig && !SAVING.has(o.id)) { dcLoad(o); toast('這張單剛剛被改過，請再看一次'); } }
  if (document.activeElement?.id === 'dcAmt' && DCD) setTimeout(() => { const e = $('#dcAmt'); if (e && document.activeElement !== e) { e.focus({ preventScroll: true }); const v = e.value; e.value = ''; e.value = v; } }, 0); /* 正在打折多少元時有新單進來，游標留著 */
  pushWait();
  if (VIEW === 'kitchen') return renderKds();
  if (VIEW === 'board') return renderBoard();
  renderOb(); renderFeat(); renderHol();
  const L = ORD, A = L.filter(o => o.st !== 4 && o.day === curDay);
  $('#snd').textContent = `提醒聲音：${sound ? '開' : '關'}`;
  const paused = STORE.accepting === false && !pauseOver();
  $('#acc').textContent = paused ? `目前暫停線上接單${STORE.pu ? `，${hm(toMs(STORE.pu))} 自動恢復` : ''}（按這裡恢復）` : '接單中（按這裡暫停）';
  $('#acc').className = 'btn sm' + (paused ? '' : ' ghost');
  $('#accOpts').hidden = !accAsk;
  const unpaid = ORD.filter(o => o.st !== 4 && !o.paid && o.day <= curDay).reduce((a, o) => a + payAmt(o), 0), got = A.filter(o => o.st !== 4 && o.paid).reduce((a, o) => a + (o.pa ?? payAmt(o)), 0);
  $('#stats').innerHTML = `<div><b>${A.length}</b><span>今日訂單</span></div>${STAFF ? '' : `<div><b>${money(A.reduce((a, o) => a + o.total, 0))}</b><span>今日營業額<small>已收 ${money(got)}</small></span></div>`}<div><b>${L.filter(o => o.st < 2 && o.day <= curDay).length}</b><span>待處理</span></div>${STAFF ? '' : `<div><b>${money(A.reduce((a, o) => a + o.lines.reduce((b, l) => b + (l.up ? l.s : 0), 0), 0))}</b><span>加購推薦帶來</span></div>`}<div><b>${calcWait().m} 分</b><span>等候時間<small>${calcWait().auto ? '依今天出餐速度' : '依你設定的時間'}</small></span></div><div><b>${money(unpaid)}</b><span>還沒收款</span></div>`;
  const pend = L.filter(o => o.st < 2 && o.day <= curDay).length, upT = new Set(ORD.filter(o => o.st !== 4 && !o.paid && o.day <= curDay).map(o => o.mode === 'dine' ? 't' + o.table : o.id)).size;
  [['#bdgO', pend], ['#bdgP', upT + ORD.filter(o => owe(o) && o.day <= curDay && o.day >= dayAdd(curDay, -1)).length]].forEach(([q, n]) => { const e = $(q); if (e) { e.hidden = !n; e.textContent = n; } });
  const card = o => {
    const ed = editNo === o.id, id = esc(o.id), ck0 = checkOrder(o), oldP = !!ck0 && priceOld(o), ck = oldP ? null : ck0;
    return `<article class="oc s${o.st}${NEW.has(o.id) ? ' new' : ''}">${FAILM[o.id] ? `<p class="ofail">${esc(FAILM[o.id])} <button class="lnk" data-fok="${esc(o.id)}">知道了</button></p>` : ''}<div class="och"><b>${noH(o)}</b><span class="pill">${o.mode === 'dine' ? `內用 ${esc(o.table)} 號桌` : `外帶 ${esc(o.pickL)} 取`}</span>${o.day > curDay ? '<span class="pill fut">明天的預約</span>' : o.day < curDay ? '<span class="pill">昨天的單</span>' : ''}${o.edited ? '<span class="pill">已修改</span>' : ''}${o.src === 'pos' ? '<span class="pill">店員點的</span>' : ''}${o.paid ? `<span class="pill paid">已收款${o.pm === 'cash' ? '・現金' : o.pm === 'other' ? '・其他' : ''}</span>` : ''}${o.cby && o.st === 4 ? `<span class="pill">${hm(o.cat)} ${esc(o.cby.split('@')[0])} 取消</span>` : ''}${o.lp ? `<span class="pill">${o.lpd ? '已集點' : '要集點'}</span>` : ''}${ck ? '<span class="pill bad">金額不符</span>' : ''}<span class="pill s${o.st}">${ST[o.st]}</span></div>
    ${twinH(o)}${o.mode === 'take' && (o.name || o.phone) ? `<div class="who">${[o.name, o.phone].filter(Boolean).map(esc).join(' · ')}</div>` : ''}
    <ul>${o.lines.map((l, j) => `<li><span>${lnW(l)}${esc(l.n)} ×${l.q}${lnO(l)}</span>${ed ? `<span class="step"><button data-lq="${id}|${j}|-1" aria-label="減少">−</button><b>${l.q}</b><button data-lq="${id}|${j}|1" aria-label="增加">+</button></span>` : `<span${l.z ? ' class="cut"' : ''}>$${l.s}</span>`}</li>`).join('')}${dcRows(o)}</ul>${dcPanel(o, 'o')}
    ${o.note ? `<div class="nt">備註：${esc(o.note)}</div>` : ''}
    ${owe(o) ? `<div class="warn owe">${oweTxt(o)} <button class="btn sm" data-settle="${id}">${owe(o) > 0 ? '已補收' : '已退款'}</button></div>` : ''}
    ${mvNo === o.id ? `<div class="ask"><p>${esc(o.no)} 換到幾號桌？</p><div class="acts" style="justify-content:flex-start"><select id="mvSel" aria-label="新桌號"><option value="">選新桌號</option>${Array.from({ length: Math.max(1, +STORE.tables || 0) }, (_, i) => String(i + 1)).filter(t => t !== o.table).map(t => `<option value="${t}"${t === mvTo ? ' selected' : ''}>${t} 號桌</option>`).join('')}</select><button class="btn sm" data-mv-ok="${id}">換過去</button><button class="btn ghost sm" data-mv-no>不換</button></div></div>` : ''}
    ${o.st === 0 && !kOk(o) ? `<div class="warn gate">${susWhy(o) && FLOW() !== 'pay' ? `這張單還沒送進廚房：${esc(susWhy(o))}。` : FLOW() === 'pay' ? '這張單還沒送進廚房：客人付款後按「收款並接單」。' : '這張單還沒送進廚房：確認客人真的在店裡（例如看一下那桌有沒有人）再按「接單」。'}</div>` : ''}
    ${ck ? `<div class="warn">這張單的金額跟菜單算出來的不一樣：客人送出 $${o.total}，照目前菜單應收 <b>$${ck.exp}</b>。收款按鈕會照應收金額算。</div>` : oldP && !o.paid && o.st !== 4 ? `<p class="sample">下單後才改價，照客人看到的 $${o.total} 收。</p>` : ''}
    ${askNo === o.id ? `<div class="ask"><p>確定要取消 ${esc(noT(o))} 嗎？記得另外通知客人。${o.paid && o.pa ? `<b>這張已收 $${o.pa}，取消後要退給客人。</b>` : ''}</p><div class="acts" style="justify-content:flex-start"><button class="btn sm" data-cancel-ok="${id}">確定取消</button><button class="btn ghost sm" data-cancel-no>不要取消</button></div></div>` : ''}
    <div class="ocf"><span><b>$${o.total}</b> <span class="sample">${hm(o.t)} 下單</span></span><span class="acts">${ed ? `<button class="btn" data-edit-done="${id}">完成修改</button>` : o.st === 4 ? `<button class="btn ghost" data-restore="${id}">恢復訂單</button>` : `${o.st > 0 ? `<button class="btn ghost" data-back="${id}">退回上一步</button>` : ''}${o.st < 3 ? (o.st === 0 && !kOk(o) && FLOW() === 'pay' ? `<button class="btn" data-advpay="${id}">收款並接單 $${payAmt(o)}</button>` : `<button class="btn${o.st ? ' ghost' : ''}" data-adv="${id}">${NEXT[o.st]}</button>`) : ''}`}</span></div>
    ${!ed && o.st !== 4 && askNo !== o.id ? `<div class="more">${o.st < 3 ? `<button class="lnk" data-edit-o="${id}">修改品項</button>` : ''}${o.mode === 'dine' && o.st < 3 && +STORE.tables > 1 ? `<button class="lnk" data-mv="${id}">換桌</button>` : ''}${canDc() ? `<button class="lnk" data-dco="${id}">折扣、招待</button>` : ''}<button class="lnk" data-paid="${id}">${o.paid ? '改回還沒收款' : '標記已收款'}</button>${o.st < 3 ? `<button class="lnk red" data-cancel="${id}">取消訂單</button>` : ''}</div>` : ''}</article>`;
  };
  const act = L.filter(o => o.st < 3).sort((a, b) => (a.day > curDay) - (b.day > curDay) || (a.st === 2) - (b.st === 2) || startAt(a) - startAt(b)), fin = L.filter(o => o.st >= 3);
  $('#ocards').innerHTML = act.map(card).join('') + (fin.length ? `<details class="fin"${finOpen ? ' open' : ''}><summary>已完成和已取消 ${fin.length} 張</summary>${fin.map(card).join('')}</details>` : '') || '<p class="none">今天還沒有訂單。</p>';
  renderPay(); renderStock();
  $('#flowNote').textContent = { auto: '目前設定：客人下單後直接送進廚房。', confirm: '目前設定：店員按「接單」後才送進廚房。', pay: '目前設定：收款後才送進廚房。' }[FLOW()] + (STAFF ? '' : '（可以在「店家資料」改）');
  $('#gsheet').innerHTML = sheetHTML(L);
  renderReport(false);
  showAlert();
}
let openOpt = null, openRf = null; const openG = new Set();
document.addEventListener('toggle', e => { const id = e.target.dataset?.gopen; if (id) e.target.open ? openG.add(id) : openG.delete(id); }, true);
/* 從一格打完直接點下一格時，如果馬上整塊重畫，游標會不見、字會漏掉。所以改文字和價格先不重畫，等手離開格子再畫 */
let menuLate = false, mTyped = false;
/* 用選項的名字認，別台刪掉一個選項時才不會改到隔壁那個 */
const optAt = (g, i, n) => { const o = g && g.o[+i]; return o && o.n === n ? o : g && g.o.filter(x => x.n === n).length === 1 ? g.o.find(x => x.n === n) : null; };
const isTyping = e => !!e && (e.tagName === 'TEXTAREA' || e.tagName === 'SELECT' || (e.tagName === 'INPUT' && !['checkbox', 'radio', 'button'].includes(e.type)));
const menuTyping = () => { const e = document.activeElement, c = $('#sec-menu'); return !!c && c.contains(e) && isTyping(e); };
function softMenu() { if (menuTyping() || PDOWN) { menuLate = true; return; } menuLate = false; renderMenuAdmin(); }
const menuLater = () => { menuLate = true; setTimeout(() => { if (menuLate) softMenu(); }, 350); };
document.addEventListener('change', e => { if ($('#sec-menu')?.contains(e.target) && isTyping(e.target) && e.target.tagName !== 'SELECT') { mTyped = true; setTimeout(() => { mTyped = false; }, 0); } }, true);
document.addEventListener('focusout', () => { if (menuLate) menuLater(); });
function renderMenuAdmin() {
  const a = document.activeElement, box = $('#sec-menu'); let key = '';
  if (a && a !== document.body && box && box.contains(a)) key = [...a.attributes].filter(x => x.name.startsWith('data-') && x.name !== 'data-on').map(x => `[${x.name}="${CSS.escape(x.value)}"]`).join('');
  drawMenuAdmin();
  if (key && !box.contains(document.activeElement)) { const n = box.querySelector(a.tagName + key); if (n) n.focus({ preventScroll: true }); }
}
const rfTxt = m => { const L = rfOf(m).map(k => k.startsWith('c:') ? STORE.cats.find(c => c.id === k.slice(2)).n : B(k.slice(2)).n); return L.length ? '點' + L.slice(0, 2).join('、') + (L.length > 2 ? `等 ${L.length} 項` : '') : m.rf?.length ? '原本的對象已刪除，請重選' : '全部客人'; };
function rfPanel(m) {
  const f = rfOf(m), box = (k, n, on, dis) => `<label class="sw"><input type="checkbox" data-rf="${esc(m.id)}|${esc(k)}"${on ? ' checked' : ''}${dis ? ' disabled' : ''}>${n}</label>`;
  return `<div class="mopts rfp"><p class="sample">客人點了哪些，才推薦「${esc(m.n)}」？都不勾，就是不管點什麼都推薦。例如貢丸湯勾乾麵和飯類，點湯麵的客人就不會看到。</p>${STORE.cats.map(c => { const L = STORE.menu.filter(x => x.c === c.id && x.id !== m.id), all = f.includes('c:' + c.id); return L.length ? `<div class="rfc">${box('c:' + c.id, `<b>${esc(c.n)}（整類）</b>`, all)}${L.map(x => box('m:' + x.id, esc(x.n), all || f.includes('m:' + x.id), all)).join('')}</div>` : ''; }).join('')}</div>`;
}
function drawMenuAdmin() {
  const used = id => STORE.menu.filter(m => m.c === id).length;
  $('#catlist').innerHTML = STORE.cats.map((c, i) => `<div class="crow"><input data-cf="n" data-cid="${c.id}" maxlength="20" value="${esc(c.n)}" aria-label="分類名稱"><span class="sample">${used(c.id)} 道</span><button class="ib" data-cmove="${c.id}|-1" aria-label="往前移"${i ? '' : ' disabled'}>↑</button><button class="ib" data-cmove="${c.id}|1" aria-label="往後移"${i < STORE.cats.length - 1 ? '' : ' disabled'}>↓</button><button class="lnk red" data-cdel="${c.id}">刪除</button></div>`).join('');
  const usedG = id => STORE.menu.filter(m => (m.gs || []).includes(id)).length;
  $('#glist').innerHTML = STORE.groups.map(g => `<details class="gcard" data-gopen="${g.id}"${openG.has(g.id) ? ' open' : ''}><summary><b>${esc(g.n)}</b><span class="sample">${esc(g.o.map(o => o.n + (o.p ? `+${o.p}` : '')).join(' / '))}${g.m ? '（可多選）' : ''}</span><span class="sample gu">用在 ${usedG(g.id)} 道菜</span></summary><div class="gh"><input data-gf="n" data-gid="${g.id}" maxlength="20" value="${esc(g.n)}" aria-label="選項名稱"><label class="sw"><input type="checkbox" data-gf="m" data-gid="${g.id}"${g.m ? ' checked' : ''}>可多選</label>${g.m ? '' : `<label class="sw"><input type="checkbox" data-gf="d" data-gid="${g.id}"${g.d ? ' checked' : ''}>預設選第一個</label>`}<button class="lnk red" data-gdel="${g.id}">刪除這組</button></div>
    <div class="gos">${g.o.map((o, i) => `<div class="gorow"><input data-of="n" data-gid="${g.id}" data-oi="${i}" data-on="${esc(o.n)}" maxlength="20" value="${esc(o.n)}" aria-label="選項"><span class="sample">加</span><input data-of="p" data-gid="${g.id}" data-oi="${i}" data-on="${esc(o.n)}" type="number" min="0" inputmode="numeric" value="${o.p}" aria-label="${esc(o.n)} 加價"><span class="sample">元</span><label class="sw"><input type="checkbox" data-of="x" data-gid="${g.id}" data-oi="${i}" data-on="${esc(o.n)}"${oOut(o) ? ' checked' : ''}>今日售完</label><button class="lnk red" data-odel="${g.id}|${i}" data-on="${esc(o.n)}"${g.o.length > 1 ? '' : ' disabled'}>移除</button></div>`).join('')}</div>
    <div class="gf"><button class="lnk" data-oadd="${g.id}">＋ 加一個選項</button>${g.m ? '' : `<span class="sample">${g.d ? '客人沒選時，自動選第一個' : '客人一定要自己選一個才能送出'}</span>`}</div></details>`).join('') || '<p class="sample">還沒有選項。像辣度、甜度、冰塊、加料都可以在這裡建立。</p>';
  $('#nc').innerHTML = STORE.cats.map(c => `<option value="${c.id}">${esc(c.n)}</option>`).join('');
  $('#mlist').innerHTML = catsOf().map(c => {
    const L = STORE.menu.filter(m => inCat(m, c)); if (!L.length) return '';
    return `<div class="mcat"><h3>${esc(c.n)}</h3>${L.map(m => { const id = esc(m.id), gs = gsOf(m), ph = okPic(PICS[m.id]); return `<div class="mrow"><input data-mf="n" data-id="${id}" maxlength="40" value="${esc(m.n)}" aria-label="品名"><input data-mf="p" data-id="${id}" type="number" min="0" inputmode="numeric" value="${+m.p || 0}" aria-label="${esc(m.n)} 價格"><label class="sw"><input type="checkbox" data-mf="out" data-id="${id}"${outNow(m) ? ' checked' : ''}>今日售完</label><label class="sw"><input type="checkbox" data-mf="rec" data-id="${id}"${m.rec ? ' checked' : ''}>推薦加購</label><button class="lnk red" data-mdel="${id}">刪除</button><input class="d" data-mf="d" data-id="${id}" maxlength="80" value="${esc(m.d)}" placeholder="一句話介紹（可不填）" aria-label="${esc(m.n)} 介紹">
      <div class="mx"><span class="thumb">${pic(m)}</span><button class="ib" data-mmove="${id}|-1" aria-label="${esc(m.n)} 往前移"${L[0] === m ? ' disabled' : ''}>↑</button><button class="ib" data-mmove="${id}|1" aria-label="${esc(m.n)} 往後移"${L[L.length - 1] === m ? ' disabled' : ''}>↓</button><button class="btn ghost sm" data-mpic="${id}">${ph ? '換照片' : '加照片'}</button>${ph ? `<button class="lnk red" data-mpicdel="${id}">移除照片</button>` : ''}<select data-mf="c" data-id="${id}" aria-label="${esc(m.n)} 分類">${STORE.cats.map(x => `<option value="${x.id}"${x.id === m.c ? ' selected' : ''}>${esc(x.n)}</option>`).join('')}</select><button class="btn ghost sm" data-mopt="${id}" aria-expanded="${openOpt === m.id}">選項：${gs.length ? esc(gs.map(g => g.n).join('、')) : '無'}</button>${m.rec ? `<button class="btn ghost sm" data-mrf="${id}" aria-expanded="${openRf === m.id}">推薦給：${esc(rfTxt(m))}</button>` : ''}</div>
      ${m.rec && openRf === m.id ? rfPanel(m) : ''}
      ${openOpt === m.id ? `<div class="mopts">${STORE.groups.map(g => `<label class="sw"><input type="checkbox" data-mg="${id}|${g.id}"${(m.gs || []).includes(g.id) ? ' checked' : ''}>${esc(g.n)} <span class="sample">${esc(g.o.map(o => o.n).join('/'))}</span></label>`).join('') || '<span class="sample">先在上面「客人要選的項目」建立選項</span>'}</div>` : ''}</div>`; }).join('')}</div>`;
  }).join('') || '<p class="none">還沒有菜色，從上面新增第一道。</p>';
  renderFeat(); renderI18n(); renderOrg(); renderDietBox(); renderSets(); renderParts();
}
/* 不同時段的菜單 */
const partOpen = p => { const a = toMin(p.f); let b = toMin(p.t); if (b <= a) b += 1440; for (let wd = 0; wd < 7; wd++) if (daySegs(wd).some(([x, y]) => (a < y && b > x) || (a + 1440 < y && b + 1440 > x))) return true; return false; };
function renderParts() {
  const el = $('#partlist'); if (!el) return; const P = STORE.parts, min = tpParts(new Date(nowS())).min, off = STORE.menu.filter(m => { const L = partsOf(m); return L.length && !L.some(p => inPart(p, min)); }).length;
  $('#partSum').textContent = P.length ? `${P.length} 個時段` : ''; const now = $('#partNow'); now.hidden = !P.length; now.textContent = `現在 ${pad(Math.floor(min / 60))}:${pad(min % 60)}，客人可以點 ${STORE.menu.length - off} 道${off ? `，另外 ${off} 道不是供應時間，排在菜單最下面` : ''}。`;
  el.innerHTML = P.map(p => { const id = esc(p.id), cat = p.c.filter(c => STORE.cats.some(x => x.id === c)), one = p.m.filter(i => B(i) && !p.c.includes(B(i).c)), none = !cat.length && !one.length;
    return `<div class="slotc"><div class="gh"><input data-pf="n" data-part="${id}" maxlength="12" value="${esc(p.n)}" placeholder="例如 早餐" aria-label="時段名稱"><label class="sw">從 <input type="time" data-pf="f" data-part="${id}" value="${esc(p.f)}" aria-label="${esc(p.n)} 開始"></label><label class="sw">到 <input type="time" data-pf="t" data-part="${id}" value="${esc(p.t)}" aria-label="${esc(p.n)} 結束"></label><button class="lnk red" data-partdel="${id}">刪除</button></div>
      <div class="chips setw">${STORE.cats.filter(c => STORE.menu.some(m => m.c === c.id)).map(c => `<button class="chip" data-pw="${id}|c|${esc(c.id)}" aria-pressed="${cat.includes(c.id)}">${esc(c.n)}（整類）</button>`).join('')}${one.map(i => `<button class="chip" data-pw="${id}|m|${esc(i)}" aria-pressed="true" aria-label="拿掉 ${esc(B(i).n)}">${esc(B(i).n)} ×</button>`).join('')}</div>
      <select data-padd="${id}" aria-label="只加某一道菜"><option value="">＋ 只加某一道菜</option>${catsOf().map(c => { const M = STORE.menu.filter(m => inCat(m, c) && !p.c.includes(m.c) && !p.m.includes(m.id)); return M.length ? `<optgroup label="${esc(c.n)}">${M.map(m => `<option value="${esc(m.id)}">${esc(m.n)}</option>`).join('')}</optgroup>` : ''; }).join('')}</select>
      ${none ? '<p class="warnt">還沒選哪些菜只在這個時段賣，現在沒有作用。</p>' : partOpen(p) ? '' : '<p class="warnt">這個時段都不在營業時間裡，客人會點不到這些菜。</p>'}</div>`; }).join('');
}
const partBy = id => STORE.parts.find(p => p.id === id);
function partClick(t, ds) {
  if (t.id === 'partB') { if (STORE.parts.length >= 8) return toast('時段最多 8 個'), true; const D = [['早餐', '06:00', '10:30'], ['午餐', '10:30', '14:00'], ['晚餐', '17:00', '21:00'], ['宵夜', '21:00', '01:00']].find(x => !STORE.parts.some(p => p.n === x[0])) || ['新時段', '11:00', '14:00']; editMenu(() => { STORE.parts.push({ id: 'p' + uid36(), n: D[0], f: D[1], t: D[2], c: [], m: [] }); }, `已新增「${D[0]}」，再選哪些菜只在這時賣`); return true; }
  if (ds.partdel) { const p = partBy(ds.partdel); if (p) editMenu(() => { STORE.parts = STORE.parts.filter(x => x !== p); }, `已刪除「${p.n}」，裡面的菜改成整天都有`); return true; }
  if (ds.pw) { const [a, k, i] = ds.pw.split('|'), p = partBy(a); if (p) editMenu(() => { p[k] = p[k].includes(i) ? p[k].filter(x => x !== i) : [...p[k], i]; if (k === 'c' && p.c.includes(i)) p.m = p.m.filter(x => B(x)?.c !== i); }, null); return true; }
  return false;
}
function partChange(t, ds) {
  if (ds.pf) { const p = partBy(ds.part), v = t.value.trim(); if (!p) return true; if (ds.pf === 'n') { if (!v) { t.value = p.n; return true; } editMenu(() => { p.n = v.slice(0, 12); }, null); return true; } if (!okHM(v)) { t.value = p[ds.pf]; return true; } editMenu(() => { p[ds.pf] = v; }, `「${p.n}」改成 ${ds.pf === 'f' ? v : p.f}–${ds.pf === 't' ? v : p.t}`); return true; }
  if (ds.padd) { const p = partBy(ds.padd); if (p && t.value && !p.m.includes(t.value)) editMenu(() => { p.m.push(t.value); }, null); return true; }
  return false;
}
/* 套餐設定 */
const setTell = s => { /* 用一句話講客人會看到什麼，順便比單點便宜多少 */
  const who = s.w.map(k => k.startsWith('c:') ? STORE.cats.find(c => c.id === k.slice(2))?.n : B(k.slice(2))?.n).filter(Boolean), pr = g => slotO(g).map(o => (+B(o.i).p || 0) - o.p).sort((a, b) => a - b), sum = a => a.reduce((x, y) => x + y, 0);
  const lo = sum(s.sl.map(g => sum(pr(g).slice(0, g.k)))) - s.p, hi = sum(s.sl.map(g => sum(pr(g).slice(-g.k)))) - s.p;
  return { t: `客人點${who.slice(0, 3).join('、')}${who.length > 3 ? `等 ${who.length} 項` : ''}，${s.r ? '一定要配' : '可以加配'}「${s.n}」（${s.p ? `加 $${s.p}` : '不加錢'}），再選${s.sl.map(g => `${g.n} ${g.k} 樣`).join('、')}。`, save: lo > 0 ? `比分開點便宜 $${lo}${hi > lo ? `～$${hi}` : ''}。` : '', bad: lo < 0 ? `注意：挑最便宜的組合，分開點反而比套餐便宜 $${-lo}。可以把加價調低，或把便宜的拿掉。` : '' };
};
function renderSets() {
  const el = $('#setlist'); if (!el) return; const on = STORE.sets.filter(s => s.on && !setWhy(s)).length; $('#setSum').textContent = STORE.sets.length ? on ? `${on} 個開放中` : '還沒開放' : '';
  const pickM = (attr, L, ph) => `<select ${attr} aria-label="${ph}"><option value="">${ph}</option>${catsOf().map(c => { const M = STORE.menu.filter(m => inCat(m, c) && !L.includes(m.id)); return M.length ? `<optgroup label="${esc(c.n)}">${attr.startsWith('data-sadd') && M.length > 1 ? `<option value="c:${esc(c.id)}">整類加入：${esc(c.n)}</option>` : ''}${M.map(m => `<option value="m:${esc(m.id)}">${esc(m.n)}　$${+m.p || 0}</option>`).join('')}</optgroup>` : ''; }).join('')}</select>`;
  el.innerHTML = STORE.sets.map(s => { const id = esc(s.id), why = setWhy(s), tell = why ? null : setTell(s), lack = !why && s.on && s.sl.find(g => slotO(g).filter(o => !outNow(B(o.i))).length < g.k);
    return `<details class="gcard" data-gopen="set-${id}"${openG.has('set-' + s.id) ? ' open' : ''}><summary><b>${esc(s.n)}</b><span class="sample">+$${s.p}</span><span class="gu ${s.on && !why ? 'son' : 'sample'}">${s.on ? why ? '東西不齊，客人看不到' : '開放中' : '還沒開放'}</span></summary>
    <div class="gh"><input data-sf="n" data-set="${id}" maxlength="20" value="${esc(s.n)}" aria-label="套餐名稱"><label class="sw">加 <input class="nump" data-sf="p" data-set="${id}" type="number" min="0" inputmode="numeric" value="${s.p}" aria-label="${esc(s.n)} 加多少錢"> 元</label><button class="lnk red" data-setdel="${id}">刪除這個套餐</button></div>
    <h4>哪些菜可以配？</h4><div class="chips setw">${STORE.cats.filter(c => STORE.menu.some(m => m.c === c.id)).map(c => { const x = s.w.includes('c:' + c.id); return `<button class="chip" data-sw="${id}|c:${esc(c.id)}" aria-pressed="${x}">${esc(c.n)}（整類）</button>`; }).join('')}${s.w.filter(k => k.startsWith('m:') && B(k.slice(2)) && !s.w.includes('c:' + B(k.slice(2)).c)).map(k => `<button class="chip" data-sw="${id}|${esc(k)}" aria-pressed="true" aria-label="拿掉 ${esc(B(k.slice(2)).n)}">${esc(B(k.slice(2)).n)} ×</button>`).join('')}</div>${pickM(`data-swadd="${id}"`, STORE.menu.filter(m => s.w.includes('m:' + m.id) || s.w.includes('c:' + m.c)).map(m => m.id), '＋ 只加某一道菜')}
    <label class="sw setr"><input type="checkbox" data-sf="r" data-set="${id}"${s.r ? ' checked' : ''}>這些菜一定要配（例如「1 號餐」本來就含湯和飲料），不能單點</label>
    ${s.sl.map(g => { const gid = esc(g.id), L = slotO(g); return `<div class="slotc"><div class="gh"><input data-gsf="n" data-set="${id}" data-sl="${gid}" maxlength="20" value="${esc(g.n)}" placeholder="例如 湯" aria-label="這組叫什麼"><label class="sw">客人選 <select data-gsf="k" data-set="${id}" data-sl="${gid}" aria-label="${esc(g.n)} 選幾樣">${[1, 2, 3, 4, 5].concat(g.k > 5 ? [g.k] : []).map(n => `<option${n === g.k ? ' selected' : ''}>${n}</option>`).join('')}</select> 樣</label><button class="lnk red" data-sldel="${id}|${gid}">刪除這組</button></div>
      ${L.map(o => `<div class="gorow"><span class="sn">${esc(B(o.i).n)}<span class="sample">單點 $${+B(o.i).p || 0}</span></span><label class="sw">再加 <input class="nump" type="number" min="0" inputmode="numeric" data-sop="${id}|${gid}|${esc(o.i)}" value="${o.p}" aria-label="${esc(B(o.i).n)} 再加多少"> 元</label><button class="lnk red" data-sodel="${id}|${gid}|${esc(o.i)}">拿掉</button></div>`).join('')}
      ${pickM(`data-sadd="${id}|${gid}"`, L.map(o => o.i), '＋ 放一道進來')}</div>`; }).join('')}
    <button class="lnk" data-sladd="${id}"${s.sl.length >= 6 ? ' disabled' : ''}>＋ 再加一組（例如 飲料）</button>
    <div class="settell">${why ? `<p class="warnt">還不能開放：${esc(why)}。</p>` : `<p>${esc(tell.t)}${esc(tell.save)}</p>${tell.bad ? `<p class="warnt">${esc(tell.bad)}</p>` : ''}${lack ? `<p class="warnt">「${esc(lack.n)}」今天賣到湊不滿一份，${s.r ? '客人現在點不了要配這個套餐的菜' : '客人現在選不到這個套餐'}。</p>` : ''}`}<button class="btn${s.on ? ' ghost' : ''} sm" data-seton="${id}"${why && !s.on ? ' disabled' : ''}>${s.on ? '先收起來' : '開放給客人'}</button></div></details>`; }).join('') || '<p class="sample">還沒有套餐。按下面新增，會先照你的分類幫你填一份，改好再開放。</p>';
}
/* 新增套餐：先猜一份（主餐類可以配，湯、小菜、飲料各選一樣），店家再改 */
function newSet() {
  const KIND = [['湯', /湯(?!麵|包|餃|圓|種)/], ['小菜', /小菜|菜|點心|炸物|滷味/], ['飲料', /飲|茶|咖啡|果汁/]], kind = c => KIND.findIndex(([, r]) => r.test(c.n)), cs = STORE.cats.filter(c => STORE.menu.some(m => m.c === c.id));
  const sl = KIND.map(([n], i) => ({ id: 'a' + i + uid36(), n, k: 1, o: STORE.menu.filter(m => cs.some(c => c.id === m.c && kind(c) === i)).slice(0, 6).map(m => ({ i: m.id, p: 0 })) })).filter(g => g.o.length);
  const mid = g => { const p = g.o.map(o => +B(o.i).p || 0).sort((a, b) => a - b); return p[p.length >> 1]; };
  return { id: 's' + uid36(), n: '套餐' + (STORE.sets.length ? STORE.sets.length + 1 : ''), p: Math.max(0, Math.min(Math.round(sl.reduce((a, g) => a + mid(g), 0) * .8 / 5) * 5, Math.ceil(sl.reduce((a, g) => a + Math.min(...g.o.map(o => +B(o.i).p || 0)), 0) / 5) * 5 - 5)), /* 先估比分開點便宜的，才不會一打開就是紅字 */ on: 0, w: cs.filter(c => kind(c) < 0 && !/甜|酒|冰|加點|單點|其他/.test(c.n)).map(c => 'c:' + c.id), sl };
}
const setBy = id => STORE.sets.find(s => s.id === id), slBy = k => { const [a, b] = String(k).split('|'), s = setBy(a); return [s, s?.sl.find(g => g.id === b), String(k).split('|')[2]]; };
/* 按鈕類的動作；有處理到就回傳 true */
function setClick(t, ds) {
  if (t.id === 'setB') { if (STORE.sets.length >= 20) return toast('套餐最多 20 個'), true; if (!STORE.menu.length) return toast('先加幾道菜，再來做套餐'), true; const s = newSet(); openG.add('set-' + s.id); editMenu(() => { STORE.sets.push(s); }, '已新增一個套餐，檢查一下再開放'); return true; }
  if (ds.setdel) { const s = setBy(ds.setdel); if (s) editMenu(() => { STORE.sets = STORE.sets.filter(x => x !== s); }, `已刪除套餐「${s.n}」`); return true; }
  if (ds.seton) { const s = setBy(ds.seton); if (s) editMenu(() => { s.on = s.on ? 0 : 1; }, s.on ? `「${s.n}」已收起來，客人看不到` : `「${s.n}」開放了，客人現在就看得到`); return true; }
  if (ds.sw) { const i = ds.sw.indexOf('|'), s = setBy(ds.sw.slice(0, i)), k = ds.sw.slice(i + 1); if (s) editMenu(() => { s.w = s.w.includes(k) ? s.w.filter(x => x !== k) : [...s.w.filter(x => !(k.startsWith('c:') && x.startsWith('m:') && B(x.slice(2))?.c === k.slice(2))), k]; }, null); return true; }
  if (ds.sladd) { const s = setBy(ds.sladd); if (s && s.sl.length < 6) editMenu(() => { s.sl.push({ id: 'a' + uid36(), n: '', k: 1, o: [] }); }, null); return true; }
  if (ds.sldel) { const [s, g] = slBy(ds.sldel); if (g) editMenu(() => { s.sl = s.sl.filter(x => x !== g); }, `已刪除「${g.n || '這一組'}」`); return true; }
  if (ds.sodel) { const [, g, i] = slBy(ds.sodel); if (g) editMenu(() => { g.o = g.o.filter(o => o.i !== i); }, null); return true; }
  return false;
}
function setChange(t, ds) {
  if (ds.sf) { const s = setBy(ds.set); if (!s) return true; if (ds.sf === 'r') { editMenu(() => { if (t.checked) s.r = 1; else delete s.r; }, null); return true; } if (ds.sf === 'p') { const v = Math.round(+t.value); if (!(v >= 0) || t.value === '') { t.value = s.p; return true; } editMenu(() => { s.p = Math.min(9999, v); }, `「${s.n}」改成加 $${v}`); return true; } const v = t.value.trim().slice(0, 20); if (!v) { t.value = s.n; return true; } t.value = v; editMenu(() => { s.n = v; }, `套餐改名為 ${v}`); return true; }
  if (ds.gsf) { const s = setBy(ds.set), g = s?.sl.find(x => x.id === ds.sl); if (!g) return true; editMenu(() => { if (ds.gsf === 'k') g.k = +t.value || 1; else g.n = t.value.trim().slice(0, 20); }, null); return true; }
  if (ds.sop) { const [, g, i] = slBy(ds.sop), o = g?.o.find(o => o.i === i), v = Math.round(+t.value); if (!o) return true; if (!(v >= 0)) { t.value = o.p; return true; } editMenu(() => { o.p = Math.min(9999, v); }, `${B(i)?.n || ''} 改成再加 $${v}`); return true; }
  if (ds.swadd) { const s = setBy(ds.swadd), k = t.value; if (s && k && !s.w.includes(k)) editMenu(() => { s.w.push(k); }, null); return true; }
  if (ds.sadd) { const [, g] = slBy(ds.sadd), k = t.value; if (g && k) editMenu(() => { const L = k.startsWith('c:') ? STORE.menu.filter(m => m.c === k.slice(2)) : [B(k.slice(2))]; L.filter(m => m && !g.o.some(o => o.i === m.id)).slice(0, 30 - g.o.length).forEach(m => g.o.push({ i: m.id, p: 0 })); if (!g.n && k.startsWith('c:')) g.n = STORE.cats.find(c => c.id === k.slice(2))?.n || ''; }, null); return true; }
  return false;
}
/* 素食、過敏原：先選一個標示，再點哪些菜有 */
let dietK = 'v';
function renderDietBox() {
  const el = $('#dietlist'); if (!el) return; const n = STORE.menu.filter(m => vgOf(m) || alOf(m).length).length; $('#dietSum').textContent = n ? `已標 ${n} 道` : '';
  const vg = VEG.some(v => v[0] === dietK), has = m => vg ? vgOf(m) === dietK : alOf(m).includes(dietK), nv = dietK === 'nv', cnt = k => k === 'nv' ? 0 : STORE.menu.filter(m => VEG.some(v => v[0] === k) ? vgOf(m) === k : alOf(m).includes(k)).length, on = k => STORE.groups.reduce((a, g) => a + g.o.filter(o => k === 'nv' ? o.nv : oAl(o).includes(k)).length, 0), w = nv ? '葷的' : vgT(dietK, 'zh') || '含' + alT(dietK, 'zh');
  const tg = ([k, t], p) => `<button class="chip" data-dietk="${k}" aria-pressed="${k === dietK}">${p}${t}${cnt(k) || on(k) ? `<small>${[cnt(k) ? cnt(k) + ' 道' : '', on(k) ? on(k) + ' 個選項' : ''].filter(Boolean).join('、')}</small>` : ''}</button>`;
  const opts = vg || !STORE.groups.length ? '' : `<h4>${nv ? '2. 哪些加料或選項是葷的？' : `還有哪些加料或選項是「${w}」？`}</h4>${STORE.groups.map(g => `<p class="dcat">${esc(g.n)}</p><div class="chips">${g.o.map((o, i) => `<button class="chip" data-dieto="${esc(g.id)}|${i}" data-on="${esc(o.n)}" aria-pressed="${nv ? !!o.nv : oAl(o).includes(dietK)}">${esc(o.n)}</button>`).join('')}</div>`).join('')}`;
  el.innerHTML = STORE.menu.length ? `<h4>1. 選一個標示</h4><div class="chips">${VEG.map(x => tg(x, '')).join('')}${STORE.groups.length ? tg(['nv', '加料是葷的'], '') : ''}</div><div class="chips" style="margin-top:8px">${ALG.map(x => tg(x, '含')).join('')}</div>${nv ? '' : `<h4>2. 哪些菜是「${w}」？點一下標上，再點一下拿掉</h4>`}${nv ? [] : catsOf().map(c => { const L = STORE.menu.filter(m => inCat(m, c)); return L.length ? `<p class="dcat">${esc(c.n)}</p><div class="chips">${L.map(m => `<button class="chip" data-dietm="${esc(m.id)}" aria-pressed="${has(m)}">${esc(m.n)}${vg && vgOf(m) && !has(m) ? `<small>${vgT(m.vg, 'zh')}</small>` : ''}</button>`).join('')}</div>` : ''; }).join('')}${opts}` : '<p class="sample">還沒有菜色。</p>';
}
function dietOpt(k, n) {
  const [gid, i] = k.split('|'), g = GR[gid], o = optAt(g, i, n); if (!o) { toast('這個選項剛剛被別台改過，畫面已更新，請再按一次'); return renderMenuAdmin(); }
  const nv = dietK === 'nv', on = nv ? !o.nv : !oAl(o).includes(dietK), w = nv ? '葷的' : '含' + alT(dietK, 'zh');
  editMenu(() => { if (nv) { if (on) o.nv = 1; else delete o.nv; } else { const L = on ? [...oAl(o), dietK] : oAl(o).filter(x => x !== dietK); if (L.length) o.al = L; else delete o.al; } }, `「${g.n}：${o.n}」${on ? '標上' : '拿掉'}${w}`);
}
function dietTap(id) {
  const m = B(id); if (!m) return; const vg = VEG.some(v => v[0] === dietK), on = vg ? vgOf(m) !== dietK : !alOf(m).includes(dietK), w = vgT(dietK, 'zh') || '含' + alT(dietK, 'zh');
  editMenu(() => { if (vg) { if (on) m.vg = dietK; else delete m.vg; } else { const L = on ? [...alOf(m), dietK] : alOf(m).filter(k => k !== dietK); if (L.length) m.al = ALG.map(a => a[0]).filter(k => L.includes(k)); else delete m.al; } }, `「${m.n}」${on ? '標上' : '拿掉'}${w}`);
}
const cfgSave = (o, msg) => db.doc('stores/' + SID).update({ ...Object.fromEntries(Object.entries(o).map(([k, v]) => ['cfg.' + k, v])), updatedAt: FV.serverTimestamp() }).then(() => toast(msg)).catch(e => { console.error(e); toast(noPerm(e) || '沒存到，請檢查網路'); renderSettings(); });
function renderOrg() {
  const el = $('#orglist'); if (!el) return;
  const n = new Set(MEAT.flatMap(([k]) => orgMiss(k).map(m => m.id))).size, done = STORE.menu.filter(m => MEAT.some(([k]) => orgOf(m, k))).length, s = $('#orgSum');
  const oth = orgOther(), q = $('#orgAsk'); q.hidden = !oth.length; if (oth.length) q.innerHTML = `<span>有 ${oth.length} 道的${orgAsk.w}填的是別的產地（${esc([...new Set(oth.map(m => orgOf(m, orgAsk.k)))].slice(0, 3).join('、'))}），沒有動。</span><button class="btn ghost sm" data-orgall="1">這 ${oth.length} 道也改成 ${esc(orgAsk.v)}</button><button class="btn ghost sm" data-orgall="">不用改</button>`;
  s.textContent = n ? `還有 ${n} 道沒填` : done ? `已填 ${done} 道` : ''; s.classList.toggle('warn', !!n);
  el.innerHTML = STORE.menu.length ? `<div class="orow th"><span>菜名</span><span>牛肉產地</span><span>豬肉產地</span></div>` + catsOf().flatMap(c => STORE.menu.filter(m => inCat(m, c))).map(m => `<div class="orow"><span>${esc(m.n)}</span>${MEAT.map(([k, w]) => { const v = String(m[k] || ''), g = !v.trim() && orgGuess(m, k); return `<input data-mf="${k}" data-id="${esc(m.id)}" maxlength="30" value="${esc(v)}"${g ? ' class="need" placeholder="看起來有"' : ''} aria-label="${esc(m.n)} ${w}產地">`; }).join('')}</div>`).join('') : '<p class="sample">還沒有菜色。</p>';
}
/* 一次填好：只填空著、看起來有的；已經填別的產地的先不動，另外問 */
let orgAsk = null;
const orgOther = () => orgAsk ? STORE.menu.filter(m => orgAsk.was.get(m.id) && orgOf(m, orgAsk.k) === orgAsk.was.get(m.id)) : []; /* 按「填進」當下就不一樣的才問，之後店家自己改的不算 */
function orgFill(k) {
  const w = MEAT.find(x => x[0] === k)[1], inp = $('#org-' + k), v = orgClean(inp.value); if (!v || NOMEAT.test(v)) { toast(`請先填${w}是哪個國家的，例如 台灣`); return inp.focus(); }
  const L = orgMiss(k).filter(m => orgSure(m, k)); orgAsk = { k, v, w, was: new Map(STORE.menu.filter(m => orgOf(m, k) && orgOf(m, k) !== v).map(m => [m.id, orgOf(m, k)])) }; inp.value = '';
  if (L.length) { orgPut(L); return toast('已填好，請往下檢查一遍'); }
  renderOrg(); toast(orgOther().length ? '空著的都填過了' : STORE.menu.some(m => orgOf(m, k)) ? `${w}都已經是「${v}」` : `沒有看到有${w}的菜，請在下面自己填`);
}
function orgPut(L) { const { k, v, w } = orgAsk, names = L.map(m => m.n); editMenu(() => { L.forEach(m => { m[k] = v; }); }, `${w}產地填了 ${L.length} 道：${names.slice(0, 3).join('、')}${names.length > 3 ? '…' : ''}`); }
const orgClean = s => String(s || '').trim().replace(/^[牛豬]肉(產地)?[：:]\s*/, '').slice(0, 30);
/* 改過還沒按儲存的格子先記著：別台設份數、暫停接單時，不要把剛打的字蓋回舊的 */
const SETD = new Map(); let setN = 0;
const SETMSG = '有改過的地方還沒儲存';
const setKey = e => e && (/^(set|loy)-/.test(e.id || '') ? e.id : e.dataset && e.dataset.off !== undefined ? 'off' : '');
const setHint = () => [['#setHint', k => !k.startsWith('loy-')], ['#loyHint', k => k.startsWith('loy-')]].forEach(([q, f]) => { const e = $(q); if (e) e.hidden = ![...SETD.keys()].some(f); });
const setMark = e => { const k = setKey(e.target); if (!k || k === 'loy-q' || e.target.type === 'radio') return; SETD.set(k, ++setN); $(k.startsWith('loy-') ? '#loyHint' : '#setHint').textContent = SETMSG; setHint(); };
document.addEventListener('input', setMark); document.addEventListener('change', setMark);
const setSaving = loy => { const was = [...SETD].filter(([k]) => k.startsWith('loy-') === loy); if (netOff()) { const m = '現在沒有連線，恢復後會自動儲存，先不要關掉這一頁', h = $(loy ? '#loyHint' : '#setHint'); h.textContent = m; h.hidden = false; toast(m); }
  return () => { $(loy ? '#loyHint' : '#setHint').textContent = SETMSG; was.forEach(([k, n]) => { if (SETD.get(k) === n) SETD.delete(k); }); setHint(); renderSettings(); }; }; /* 存的時候又改的，還是算沒存 */
function renderSettings() {
  renderFeat(); renderHol();
  const put = (id, v) => { const e = $('#' + id); if (e && document.activeElement !== e && !SETD.has(id)) e.value = v; };
  ['name', 'open', 'close', 'addr', 'tel', 'tables'].forEach(k => put('set-' + k, STORE[k] ?? ''));
  put('set-prep', Math.round(+STORE.prep) || 8); put('set-cap', +STORE.cap || 0);
  ['open2', 'close2'].forEach(k => put('set-' + k, STORE[k] || ''));
  if (!SETD.has('off')) document.querySelectorAll('[data-off]').forEach(c => { c.checked = (STORE.off || []).includes(+c.dataset.off); });
  document.querySelectorAll('input[name=flow]').forEach(r => { r.checked = r.value === FLOW(); });
  document.querySelectorAll('input[name=bell]').forEach(r => { r.checked = +r.value === BELL(); }); $('#sdc').checked = +STORE.cfg?.sdc === 1;
  const l = STORE.loy || {}; if (!SETD.has('loy-on')) $('#loy-on').checked = !!l.on;
  put('loy-need', Math.round(+l.need) || 10); put('loy-gift', l.gift || '小菜一份');
  $('#featC').href = link(SID, +STORE.tables > 0 ? '&t=1' : '');
  $('#links').innerHTML = [['客人點餐（外帶、社群貼文用）', link(SID)], ['店家後台', link(SID, '&v=admin&openExternalBrowser=1')], ['廚房出餐畫面', link(SID, '&v=kitchen&openExternalBrowser=1')], ['取餐叫號螢幕（放在櫃台或電視）', link(SID, '&v=board&openExternalBrowser=1')], ['店員點餐', link(SID, '&v=pos&openExternalBrowser=1')]].map(([n, u]) => `<div class="lk"><span>${n}</span><a href="${esc(u)}" target="_blank" rel="noopener">${esc(u)}</a></div>`).join('');
}
function qrSvg(text) { const qr = qrcode(0, 'M'); qr.addData(text); qr.make(); return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); }
function renderQr() {
  const n = Math.min(STORE.tables || 0, 60);
  const cards = [{ t: '外帶點餐', u: link(SID) }, ...Array.from({ length: n }, (_, i) => ({ t: `${i + 1} 號桌`, u: link(SID, `&t=${i + 1}`) }))];
  $('#qrs').innerHTML = cards.map(c => `<div class="qcard"><b class="qn">${esc(STORE.name)}</b><div class="qimg">${qrSvg(c.u)}</div><b class="qt">${esc(c.t)}</b><span>手機掃碼點餐・免下載</span><span class="qhelp">不會用手機？請直接跟店員點餐</span></div>`).join('');
}
/* 紙本菜單：給不方便用手機的客人，也當網路斷掉時的備用。kind：list 看的菜單、slip 劃單（客人自己寫份數） */
const PMW = { en: { t: 'Table', note: 'Notes', pick: 'choose one', any: 'optional', dine: 'Dine in', take: 'Takeout' }, ja: { t: 'テーブル', note: '備考', pick: '1つ選択', any: '自由選択', dine: '店内', take: '持ち帰り' } };
const pmPrices = () => { const o = {}; STORE.menu.forEach(m => { o['m' + m.id] = [m.n, +m.p || 0, gsOf(m).map(g => g.id).sort().join(), MEAT.map(([k]) => orgOf(m, k)).join('|') + (vgOf(m) || alOf(m).length ? '|' + vgOf(m) + alOf(m) : ''), partsOf(m).map(partT).join()]; }); STORE.groups.forEach(g => { if (STORE.menu.some(m => m.gs.includes(g.id))) g.o.forEach(x => { o['o' + g.id + '|' + x.n] = [x.n, +x.p || 0, oPm(x, 'zh')]; }); }); STORE.sets.filter(s => s.on && !setWhy(s)).forEach(s => { o['s' + s.id] = [s.n, s.p, JSON.stringify([s.r || 0, s.w, s.sl.map(g => [g.n, g.k, slotO(g).map(x => [B(x.i).n, x.p])])])]; }); return o; };
function menuPaper(kind, lang) {
  const slip = kind === 'slip', W = PMW[lang], st = STORE.i18n?.[lang] || {}, tr = s => { const v = !W || !s ? '' : (st[s] || '').trim() || MD[lang][s] || ''; return v && v !== s ? v : ''; };
  const two = (s, x) => `${esc(s)}${x ? ` <i>${esc(x)}</i>` : ''}`, w = (s, k) => two(s, W && W[k]);
  const opts = g => `<div class="pmo"><b>${two(g.n, tr(g.n))}</b><span class="pmh">（${g.m ? w('可多選', 'any') : w('選一項', 'pick')}）</span>${g.o.map(o => `<span class="pmc">${slip ? '□ ' : ''}${two(o.n, tr(o.n))}${+o.p ? ` +${+o.p}` : ''}${oPm(o, 'zh') ? `（${oPm(o, 'zh')}${W ? ' ' + esc(oPm(o, lang)) : ''}）` : ''}</span>`).join('')}</div>`;
  const cats = catsOf().map(c => {
    const L = STORE.menu.filter(m => inCat(m, c)); if (!L.length) return '';
    const key = m => gsOf(m).map(g => g.id).join(), pt = m => partsOf(m).map(p => `${p.n} ${partT(p)}`).join('、'), samePt = pt(L[0]) && L.every(m => pt(m) === pt(L[0])), same = !slip && L.length > 1 && key(L[0]) && L.every(m => key(m) === key(L[0])); /* 整區的選項都一樣時，只在最上面印一次 */
    return `<section class="pmcat"><div class="pmt"><h2>${two(c.n, tr(c.n))}</h2>${samePt ? `<div class="pmg">只在 ${esc(pt(L[0]))} 供應</div>` : ''}${same ? gsOf(L[0]).map(opts).join('') : ''}</div>${L.map(m => `<div class="pmi"><div class="pmr"><span class="pmn">${esc(m.n)}</span><em></em><b>$${+m.p || 0}</b>${slip ? '<u></u>' : ''}</div>${tr(m.n) ? `<div class="pmx">${esc(tr(m.n))}</div>` : ''}${pt(m) && !samePt ? `<div class="pmg">只在 ${esc(pt(m))} 供應</div>` : ''}${vgOf(m) || alOf(m).length ? `<div class="pmg">${[vgT(vgOf(m), 'zh'), alOf(m).length ? '含有' + alOf(m).map(k => alT(k, 'zh')).join('、') : ''].filter(Boolean).join('・')}</div>${W ? `<div class="pmx">${esc([vgT(vgOf(m), lang), alOf(m).length ? (lang === 'en' ? 'Contains ' : '含む：') + alOf(m).map(k => alT(k, lang)).join(lang === 'en' ? ', ' : '、') : ''].filter(Boolean).join(' · '))}</div>` : ''}` : ''}${orgLines(m, 'zh').map(x => `<div class="pmg">${esc(x)}</div>`).join('')}${W ? orgLines(m, lang).map(x => `<div class="pmx">${esc(x)}</div>`).join('') : ''}${!slip && m.d ? `<p>${two(m.d, tr(m.d))}</p>` : ''}${same ? '' : gsOf(m).map(opts).join('')}</div>`).join('')}</section>`;
  }).join('');
  const setsH = STORE.sets.filter(s => s.on && !setWhy(s)).map(s => { const who = s.w.map(k => k.startsWith('c:') ? STORE.cats.find(c => c.id === k.slice(2))?.n : B(k.slice(2))?.n).filter(Boolean);
    return `<div class="pmi"><div class="pmr"><span class="pmn">${esc(s.n)}</span><em></em><b>${s.p ? '+' : ''}$${s.p}</b>${slip ? '<u></u>' : ''}</div>${tr(s.n) ? `<div class="pmx">${esc(tr(s.n))}</div>` : ''}<p>點${esc(who.join('、'))}${s.r ? '都會配' : '可以加配'}</p>${s.sl.map(g => `<div class="pmo"><b>${two(g.n, tr(g.n))}</b><span class="pmh">（選 ${g.k} 樣）</span>${slotO(g).map(o => `<span class="pmc">${slip ? '□ ' : ''}${two(B(o.i).n, tr(B(o.i).n))}${o.p ? ` +${o.p}` : ''}</span>`).join('')}</div>`).join('')}</div>`; }).join('');
  const how = W ? esc({ en: 'Write the quantity in the box, tick your options, then hand this to our staff.', ja: '枠に数量を書き、オプションに印を付けて店員にお渡しください。' }[lang]) + '<br>' : '';
  const head = slip ? `<div class="pmf"><span>${w('桌號', 't')}<u></u></span><span>□ ${w('內用', 'dine')}</span><span>□ ${w('外帶', 'take')}</span></div><p>${how}在格子裡寫份數、勾選口味，再交給店員。同一道菜要不同口味，請寫在備註。</p>` : `<p>${[hoursTxt(), STORE.tel, STORE.addr].filter(Boolean).map(esc).join('・')}</p>`;
  const org = l => orgAll(l).map(esc).join('　'), orgH = orgAll('zh').length ? `<div class="pmg">${org('zh')}</div>${W ? `<div class="pmx">${org(lang)}</div>` : ''}` : '';
  return `<div class="pmhd"><h1>${esc(STORE.name)}</h1>${head}${orgH}</div><div class="pmb">${cats}${setsH ? `<section class="pmcat"><div class="pmt"><h2>${two('套餐', tr('套餐'))}</h2></div>${setsH}</section>` : ''}</div>${slip ? `<div class="pmz"><span>${w('備註', 'note')}</span><span class="pmf"><span>${w('桌號', 't')}<u></u></span></span></div>` : ''}<div class="pmft">${slip ? '' : '不用手機也可以點，直接跟店員說就好。'}價格為新台幣，${tzDay().replace(/-/g, '/')} 印。</div>`;
}
const pmSaved = () => { try { return JSON.parse(localStorage.getItem('dd-pm-' + SID)); } catch (e) { return null; } };
/* 印完之後又改菜單，紙上的價錢就跟系統不一樣了：在同一台裝置上提醒重印 */
function renderPaper() {
  const el = $('#pmHint'); if (!el) return; const om = new Set(MEAT.flatMap(([k]) => orgMiss(k).map(m => m.id))).size; $('#pmOrg').hidden = !om; $('#pmOrg').textContent = `有 ${om} 道菜看起來有牛肉或豬肉，還沒填產地。請先到「菜單」分頁的「牛肉、豬肉產地」填好再印。`; const s = pmSaved(); if (!s || !s.p) { el.hidden = true; return; }
  const a = s.p, b = pmPrices(), L = [], day = String(s.d).replace(/-/g, '/');
  Object.keys(b).forEach(k => { if (!a[k]) L.push(`新增 ${b[k][0]}`); else if (a[k][1] !== b[k][1]) L.push(`${b[k][0]} $${a[k][1]} → $${b[k][1]}`); else if (a[k][0] !== b[k][0]) L.push(`${a[k][0]} 改名 ${b[k][0]}`); else if ((a[k][2] || '') !== (b[k][2] || '')) L.push(k[0] === 'o' ? `${b[k][0]} 的標示` : `${b[k][0]} 的選項`); else if (a[k][3] !== undefined && a[k][3] !== b[k][3]) L.push(`${b[k][0]} 的產地`); else if (k[0] === 'm' && (a[k][4] || '') !== (b[k][4] || '')) L.push(`${b[k][0]} 的供應時間`); });
  Object.keys(a).forEach(k => { if (!b[k]) L.push(`拿掉 ${a[k][0]}`); });
  el.hidden = false; el.classList.toggle('warn', !!L.length);
  el.textContent = L.length ? `紙本菜單要重印：${day} 在這台印過之後，菜單有改（${L.slice(0, 4).join('、')}${L.length > 4 ? `，共 ${L.length} 處` : ''}）。舊的記得收起來，免得客人看到舊價錢。` : `上次在這台印：${day}，之後菜單沒有改過。`;
}
function printPaper(kind) {
  if (!STORE.menu.length) return toast('菜單還是空的，先到「菜單管理」加菜');
  const p = $('#qrprint'); p.className = 'pm ' + kind; p.innerHTML = menuPaper(kind, $('#pmLang').value);
  try { localStorage.setItem('dd-pm-' + SID, JSON.stringify({ d: tzDay(), p: pmPrices() })); } catch (e) { } renderPaper(); window.print();
}
const MENU_PUSH = () => db.doc('stores/' + SID).update({ ...mParts(STORE), updatedAt: FV.serverTimestamp() });
const uid36 = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6); /* 兩台同時新增也不會撞編號 */
let mt = 0;
/* 兩台後台同時改菜單：只送出自己改的地方，別台改的留著。base＝兩邊都看過的版本、mine＝我現在的、theirs＝資料庫最新的 */
const eqv = (a, b) => stab(a ?? null) === stab(b ?? null);
function mergeObj(b, m, t) {
  const o = {}; new Set([...Object.keys(t), ...Object.keys(m)]).forEach(k => {
    let v = eqv(m[k], b[k]) ? t[k] : m[k];
    if (k === 'al') { const g = x => Array.isArray(x?.al) ? x.al : [], g0 = g(b), A = g(m), C = g(t), L = [...C.filter(x => A.includes(x) || !g0.includes(x)), ...A.filter(x => !g0.includes(x) && !C.includes(x))]; if (L.length) o.al = L; return; } /* 過敏原：沒有這一欄就當成一樣都沒標，兩台一拿掉一標上也不會漏 */
    if (['gs', 'w', 'c', 'm', 'rf'].includes(k) && Array.isArray(m[k]) && Array.isArray(t[k])) { const g0 = b[k] || []; v = eqv(t[k], g0) ? m[k] : [...t[k].filter(x => m[k].includes(x) || !g0.includes(x)), ...m[k].filter(x => !g0.includes(x) && !t[k].includes(x))]; }
    if (k === 'sl' && [b.sl, m.sl, t.sl].every(Array.isArray)) v = mergeList(b.sl, m.sl, t.sl);
    if (k === 'o' && [b.o, m.o, t.o].every(Array.isArray)) { const by = L => L.map(x => ({ ...x, id: x.i })); v = [...b.o, ...m.o, ...t.o].some(x => x.i) ? mergeList(by(b.o), by(m.o), by(t.o)).map(({ id, ...x }) => x) : mergeOpts(b.o, m.o, t.o); } /* 套餐裡的菜用菜的編號比 */
    if (v !== undefined) o[k] = v;
  });
  return o;
}
/* 選項沒有編號：只有改名或改價時一個一個比；有增減就用名字認 */
function mergeOpts(b, m, t) {
  if (eqv(m, b)) return t; if (eqv(t, b)) return m;
  const nb = b.map(x => x.n), same = L => L.length === b.length && L.every((x, i) => x.n === nb[i] || !nb.includes(x.n)), uniq = L => new Set(L.map(x => x.n)).size === L.length;
  if (same(m) && same(t)) return m.map((x, i) => mergeObj(b[i], x, t[i]));
  if (![b, m, t].every(uniq)) return m;
  const id = L => L.map(x => ({ ...x, id: x.n })), r = mergeList(id(b), id(m), id(t)).map(({ id, ...x }) => x); return r.length ? r : m;
}
function mergeList(b, m, t) {
  const by = L => new Map(L.map(x => [x.id, x])), B0 = by(b), M = by(m), T0 = by(t), out = new Map();
  T0.forEach((x, id) => { if (M.has(id)) out.set(id, B0.has(id) ? mergeObj(B0.get(id), M.get(id), x) : M.get(id)); else if (!B0.has(id)) out.set(id, x); }); /* 我刪掉的就刪掉；別台新增的留著 */
  M.forEach((x, id) => { if (!T0.has(id) && !B0.has(id)) out.set(id, x); }); /* 我新增的 */
  const both = L => L.map(x => x.id).filter(id => B0.has(id) && M.has(id)).join('|'), mineFirst = both(b) !== both(m); /* 我有調順序就照我的，沒有就照別台的 */
  const lead = (mineFirst ? m : t).map(x => x.id).filter(id => out.has(id)), rest = mineFirst ? t : m;
  rest.forEach((x, i) => { if (!out.has(x.id) || lead.includes(x.id)) return; let j = i - 1; while (j >= 0 && !lead.includes(rest[j].id)) j--; lead.splice(j < 0 ? (rest.length > 1 ? 0 : lead.length) : lead.indexOf(rest[j].id) + 1, 0, x.id); });
  return lead.map(id => out.get(id));
}
const mParts = x => clone({ menu: x.menu, cats: x.cats, groups: x.groups, sets: x.sets || [], parts: x.parts || [] });
const merge3 = (b, m, t) => ({ menu: mergeList(b.menu, m.menu, t.menu), cats: mergeList(b.cats, m.cats, t.cats), groups: mergeList(b.groups, m.groups, t.groups), sets: mergeList(b.sets || [], m.sets || [], t.sets || []), parts: mergeList(b.parts || [], m.parts || [], t.parts || []) });
function useMenu(p) { Object.assign(STORE, clone(p)); GR = Object.fromEntries(STORE.groups.map(g => [g.id, g])); }
let MBASE = null, MQ = Promise.resolve(), mFail = 0;
async function menuSave() {
  if (!dirty) return;
  if (MBASE) stampPrices(MBASE);
  const at = dirty, base = MBASE, sent = mParts(STORE), ref = db.doc('stores/' + SID); let done = null;
  try {
    await db.runTransaction(async tx => {
      const keep = GR, sv = normStore((await tx.get(ref)).data()); GR = keep;
      done = sv._legacy || !base ? sent : merge3(base, sent, mParts(sv));
      tx.update(ref, { ...clone(done), updatedAt: FV.serverTimestamp() });
    });
    const more = dirty !== at; useMenu(more ? merge3(sent, mParts(STORE), done) : done); MBASE = clone(done); if (!more) dirty = 0; /* 存的時候又改了：下一輪再存 */
    mFail = 0; toast('菜單已更新');
  } catch (e) {
    console.error(e);
    if (['permission-denied', 'invalid-argument', 'resource-exhausted', 'not-found'].includes(e.code)) { dirty = 0; if (MBASE) { useMenu(MBASE); renderMenuAdmin(); } return toast(noPerm(e) || '菜單沒存到，已回到上一次存好的樣子'); }
    if (!mFail++) toast('菜單還沒存到，網路恢復後會自動再存一次，先不要關掉這一頁'); clearTimeout(mt); mt = setTimeout(menuPush, 5000);
  }
}
const menuPush = () => { MQ = MQ.then(menuSave); };
/* 改價時把時間記在那道菜或選項組上，判斷可疑單只看有點到的 */
function notePrices(prev) {
  const t = Math.round(nowS());
  STORE.menu.forEach(m => { const q = prev.menu.find(x => x.id === m.id); if (q && +q.p !== +m.p) { m.pt = t; m.pp = +q.p; m.ph = [...(Array.isArray(m.ph) ? m.ph : []), { p: +q.p, t }].slice(-5); } });
  STORE.groups.forEach(g => { const q = prev.groups.find(x => x.id === g.id); if (q && JSON.stringify(q.o.map(o => [o.n, +o.p])) !== JSON.stringify(g.o.map(o => [o.n, +o.p]))) { g.pt = t; g.pp = q.o.map(o => ({ n: o.n, p: +o.p })); g.ph = [...(Array.isArray(g.ph) ? g.ph : []), { o: g.pp, t }].slice(-5); } });
  const core = s => ({ p: s.p, sl: s.sl.map(({ id, k, o }) => ({ id, k, o })) });
  STORE.sets.forEach(s => { const q = (prev.sets || []).find(x => x.id === s.id); if (!q || !q.on || (s.on && eqv(core(q), core(s)))) return; /* 收起來那一刻也記，之後改了價再開放，之前的單才對得起來；收著的時候改的客人看不到，不用記 */
    const H = s.ph || [], z = H[H.length - 1], v = clone(core(q)); s.pt = t; s.ph = [...(z && eqv(z.v, v) ? H.slice(0, -1) : H), { t, v }].slice(-5); });
}
/* 真正存進資料庫時才算改價時間（斷網時改的，客人要等存成功才看得到新價） */
function stampPrices(base) {
  const t = Math.round(nowS());
  ['menu', 'groups', 'sets'].forEach(k => STORE[k].forEach(x => {
    const q = (base[k] || []).find(y => y.id === x.id); if (!q || eqv(q.ph, x.ph)) return;
    const had = new Set((q.ph || []).map(h => +h.t)); x.ph = (x.ph || []).map(h => had.has(+h.t) ? h : { ...h, t }); x.pt = t;
  }));
}
/* 改菜單、分類、選項都走這裡：先存一份改之前的樣子，才能復原 */
function editMenu(fn, msg) {
  const prev = mParts(STORE);
  if (fn() === false) return;
  notePrices(prev);
  menuChanged();
  const after = mParts(STORE); if (msg) setUndo(msg, () => { 
    const cur = mParts(STORE); useMenu(merge3(after, prev, cur));
    ['menu', 'groups', 'sets'].forEach(k => STORE[k].forEach(x => { const c = cur[k].find(y => y.id === x.id); if (c) ['pt', 'pp', 'ph'].forEach(f => { if (c[f] !== undefined) x[f] = clone(c[f]); }); })); /* 改價紀錄留著，剛剛用新價下的單才認得 */
    STORE.menu.forEach(x => { const c = cur.menu.find(y => y.id === x.id), a = after.menu.find(y => y.id === x.id); if (c && a) MEAT.forEach(([f]) => { if ((c[f] || '') !== (a[f] || '')) x[f] = c[f] || ''; }); });
    notePrices(cur); menuChanged();
  }); /* 復原只退自己這一步，別台剛改的不動 */
}
async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
    for (const [max, q] of [[560, .78], [480, .7], [400, .62], [320, .55]]) {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const u = c.toDataURL('image/jpeg', q); if (u.length < 95000) return u;
    }
    throw new Error('too big');
  } finally { URL.revokeObjectURL(url); }
}
async function savePic(id, u) {
  const size = k => JSON.stringify(PICDOCS[k] || {}).length, LIM = 850000;
  let at = Object.keys(PICDOCS).find(k => id in PICDOCS[k]);
  if (at && size(at) - PICDOCS[at][id].length + u.length > LIM) { await db.doc(`stores/${SID}/pics/${at}`).update({ [id]: FV.delete() }); at = null; }
  if (!at) at = Object.keys(PICDOCS).find(k => size(k) + u.length < LIM);
  if (!at) { let n = 0; while (PICDOCS['p' + n]) n++; at = 'p' + n; }
  await db.doc(`stores/${SID}/pics/${at}`).set({ [id]: u }, { merge: true });
  await db.doc('stores/' + SID).update({ picV: FV.increment(1) }).catch(e => console.error(e));
}
function dropPic(id) { const at = Object.keys(PICDOCS).find(k => id in PICDOCS[k]); return at ? db.doc(`stores/${SID}/pics/${at}`).update({ [id]: FV.delete() }).then(() => db.doc('stores/' + SID).update({ picV: FV.increment(1) }).catch(e => console.error(e))) : Promise.resolve(); }
let dirty = 0;
function menuChanged() { obMark('menu'); GR = Object.fromEntries(STORE.groups.map(g => [g.id, g])); if (mTyped) menuLater(); else { menuLate = false; renderMenuAdmin(); } setTimeout(() => { renderStock(); renderPaper(); }, 0); /* 份數清單的名字也要跟著 */ clearTimeout(mt); dirty++; mt = setTimeout(menuPush, 500); }

/* 報表：每天結算成一份「日結」(stores/{店}/days/{日期})，報表只讀日結，不再每次讀 30 天全部訂單 */
let DAYS = null, CLOSES = {};
const tpHour = t => (new Date(t).getUTCHours() + 8) % 24;
/* dayAdd 移到檔案前面了 */
const FP = () => firebase.firestore.FieldPath.documentId();
function summarize(list) {
  const s = { total: 0, n: 0, up: 0, items: {}, hours: Array(24).fill(0) };
  list.filter(o => o.st !== 4).forEach(o => { s.total += o.total; s.n++; if (o.paid) s.paid = (s.paid || 0) + (o.pa ?? o.total); else s.unpaid = (s.unpaid || 0) + o.total; s.hours[tpHour(o.t)]++; o.lines.forEach(l => { if (!l.n) return; [l, ...(l.sub || [])].forEach(x => { if (x.n) s.items[x.n] = (s.items[x.n] || 0) + l.q; }); if (l.up && !l.z) s.up += l.s; }); });
  s.items = Object.entries(s.items).sort((a, b) => b[1] - a[1]).slice(0, 100).map(([n, q]) => ({ n, q }));
  return s;
}
const dayOrders = async d => (await db.collection(`stores/${SID}/orders`).where('day', '==', d).get()).docs.map(x => norm(x.id, x.data()));
async function loadReport() {
  const today = tzDay(), from = dayAdd(today, -29), col = db.collection(`stores/${SID}/days`);
  try {
    const got = {}, cl = {}; (await col.where(FP(), '>=', from).where(FP(), '<=', today).get()).docs.forEach(d => { const x = d.data(); if (x.close) cl[d.id] = x.close; if (x.final && d.id < today) got[d.id] = x; });
    const miss = []; for (let k = -29; k < 0; k++) { const d = dayAdd(today, k); if (!got[d]) miss.push(d); }
    await Promise.all(miss.map(async d => { const sm = { ...summarize(await dayOrders(d)), final: 1 }; got[d] = sm; await col.doc(d).set(sm, { merge: true }).catch(e => console.error(e)); }));
    DAYS = got; CLOSES = cl; if ($('#closebox')?.open) renderClose();
  } catch (e) { console.error(e); $('#rep').innerHTML = '<p class="none">報表讀取失敗。</p>'; return; }
  renderReport(true);
  purgeOld();
}
/* 本週經營建議：只用日結數字，規則簡單、說得出理由 */
const WD = '日一二三四五六';
function advice(all, today) {
  const get = k => all[dayAdd(today, k)] || null, tips = [];
  const sumR = (a, b) => { let t = 0, n = 0; for (let k = a; k <= b; k++) { const s = get(k); if (s) { t += +s.total || 0; n += +s.n || 0; } } return { t, n }; };
  const m30 = sumR(-29, 0), recN = STORE.menu.filter(m => m.rec && !isOut(m)).length;
  const setup = () => {
    const out = [];
    if (STORE.menu.length && !STORE.menu.some(m => okPic(PICS[m.id]))) out.push(['📷', '菜單還沒有照片', '先幫最好賣的 3 道菜拍照放上去，客人比較快決定。']);
    if (!recN) out.push(['➕', '還沒設定加購推薦', '到「菜單管理」勾 2～3 樣小菜或飲料當「推薦加購」，再選「推薦給」誰，例如點乾麵推湯。']);
    if (!LOY()) out.push(['🎟', '還沒開集點卡', '到「集點卡」打開，例如集 10 點送小菜，讓客人有理由再回來。']);
    return out;
  };
  if (m30.n < 10) { const st = setup(); return `<p class="sample">資料還不夠：累積 10 張訂單以後，這裡會開始根據你的數字給建議（目前 ${m30.n} 張）。${st.length ? '在那之前，可以先做這幾件事：' : ''}</p>${list(st)}`; }
  const w1 = sumR(-7, -1), w0 = sumR(-14, -8);
  if (w0.t > 0 && w1.n > 0) { const pct = Math.round((w1.t - w0.t) / w0.t * 100); tips.push([pct >= 0 ? '📈' : '📉', `上週營業額 ${money(w1.t)}，比前一週${pct >= 0 ? '多' : '少'} ${Math.abs(pct)}%`, pct >= 0 ? '繼續保持，看看下面還有哪一招沒試過。' : '先想想是不是有哪天沒開、下雨或附近有活動；如果都不是，可以試試下面的建議。']); }
  const wd = Array.from({ length: 7 }, () => ({ t: 0, c: 0 }));
  for (let k = -28; k <= -1; k++) { const d = dayAdd(today, k), sm = all[d]; if (sm && +sm.n > 0) { const i = new Date(d + 'T12:00:00+08:00').getUTCDay(); wd[i].t += +sm.total || 0; wd[i].c++; } }
  const od = wd.map((x, i) => ({ i, a: x.c ? x.t / x.c : 0, c: x.c })).filter(x => x.c >= 2);
  if (od.length >= 3) { const lo = od.reduce((a, b) => b.a < a.a ? b : a), hi = od.reduce((a, b) => b.a > a.a ? b : a); if (hi.a > lo.a * 1.3) tips.push(['📅', `週${WD[lo.i]}平均最少（每天約 ${money(lo.a)}），週${WD[hi.i]}最多（約 ${money(hi.a)}）`, `可以試試「週${WD[lo.i]}限定」：例如加 $20 送小菜，在店門口和 IG 各放一次，下週回來看這個數字有沒有變。`]); }
  const hours = Array(24).fill(0); Object.values(all).forEach(sm => (Array.isArray(sm.hours) ? sm.hours : []).forEach((c, h) => { if (h < 24) hours[h] += +c || 0; }));
  const oh = Math.floor(toMin(STORE.open) / 60), chh = Math.ceil(toMin(STORE.close) / 60), hs = [];
  const pkc = Math.max(...hours), nz = hours.map((c, h) => c && c >= pkc * 0.05 ? h : -1).filter(h => h >= 0);
  if (nz.length) for (let h = Math.max(oh, nz[0]); h < Math.min(chh, nz[nz.length - 1] + 1, 24); h++) hs.push([h, hours[h]]);
  if (hs.length >= 4) { const pk = hs.reduce((a, b) => b[1] > a[1] ? b : a), qq = hs.slice(1, -1).reduce((a, b) => b[1] < a[1] ? b : a); if (pk[1] >= 3 * Math.max(1, qq[1])) tips.push(['⏰', `${qq[0]}:00–${qq[0] + 1}:00 最空（30 天 ${qq[1]} 張），${pk[0]}:00 最忙（${pk[1]} 張）`, `最空的時段可以推「${qq[0] >= 14 && qq[0] <= 17 ? '下午茶組合' : '離峰優惠'}」，或是拿來備料，讓尖峰出餐更快。`]); }
  let up = 0; Object.values(all).forEach(sm => { up += +sm.up || 0; });
  const avg = m30.t / m30.n;
  if (!recN) tips.push(['➕', `平均每張單 ${money(avg)}，但還沒設定加購推薦`, '到「菜單管理」勾 2～3 樣小菜或飲料當「推薦加購」，客人點完主餐時會看到。']);
  else { const r = m30.t ? up / m30.t * 100 : 0; tips.push(['➕', `加購推薦近 30 天帶來 ${money(up)}（佔營業額 ${r.toFixed(1)}%）`, r < 5 ? '比例偏低，可以把推薦換成便宜一點（$30 以內）、跟主餐很搭的東西，例如燙青菜、滷蛋、飲料。' : '效果不錯。可以換一樣新品放進推薦，看看哪個帶得動。']); }
  const sold = {}; Object.values(all).forEach(sm => (Array.isArray(sm.items) ? sm.items : []).forEach(x => { sold[x.n] = (sold[x.n] || 0) + (+x.q || 0); }));
  if (m30.n >= 30) { const slow = STORE.menu.filter(m => !isOut(m) && (sold[m.n] || 0) <= 1).slice(0, 3); if (slow.length) tips.push(['🍜', `${slow.map(m => `「${m.n}」`).join('')}近 30 天幾乎沒人點`, '可以換張照片、改個更好懂的名字、寫一句介紹，或乾脆從菜單拿掉，讓客人更快做決定。']); }
  const top = Object.entries(sold).sort((a, b) => b[1] - a[1])[0], tm = top && STORE.menu.find(m => m.n === top[0]);
  if (tm && !okPic(PICS[tm.id])) tips.push(['📷', `最熱銷的「${tm.n}」還沒有照片`, '拍一張放上去，熱銷品排在客人菜單最上面，有照片更吸引人。']);
  if (!LOY()) tips.push(['🎟', '還沒開集點卡', '到「集點卡」打開，例如集 10 點送小菜。客人知道「再 2 點就有」會更想回來。']);
  return list(tips.slice(0, 5));
  function list(a) { return a.length ? `<ul class="adv">${a.map(([i, h, p]) => `<li><span class="ai" aria-hidden="true">${i}</span><div><b>${esc(h)}</b><p>${esc(p)}</p></div></li>`).join('')}</ul>` : ''; }
}
/* 關帳紀錄：近 30 天每天存下的現金、其他、差額和誰關的 */
const clDiff = c => c.diff == null ? '' : +c.diff === 0 ? '<b class="cld clok">現金剛好</b>' : `<b class="cld clno">現金${+c.diff > 0 ? '多' : '少'} ${money(Math.abs(+c.diff))}</b>`;
const clWhen = (c, d) => { const t = toMs(c.at); if (!t) return ''; const k = tzDay(new Date(t)); return `${k === d ? '' : `${+k.slice(5, 7)}/${+k.slice(8)} `}${hm(t)}`; };
function closeLog() {
  const L = Object.entries(CLOSES).filter(([, c]) => c && typeof c === 'object').sort((a, b) => a[0] < b[0] ? 1 : -1);
  return `<h3>關帳紀錄（近 30 天）</h3>${L.length ? `<div class="cllist">${L.map(([d, c]) => `<div class="clr"><div class="clh"><b>${+d.slice(5, 7)}/${+d.slice(8, 10)}（${WD[new Date(d + 'T12:00:00+08:00').getUTCDay()]}）</b>${clDiff(c)}</div><div class="cln"><span>現金 <b>${money(+c.cash || 0)}</b><small>${+c.cashN || 0} 張</small></span><span>其他 <b>${money(+c.other || 0)}</b><small>${+c.otherN || 0} 張</small></span>${+c.unpaidN ? `<span class="bad">還沒收 <b>${money(+c.unpaid || 0)}</b><small>${+c.unpaidN} 張</small></span>` : ''}${+c.discN ? `<span>折扣招待 <b>${money(+c.disc || 0)}</b><small>${+c.discN} 張</small></span>` : ''}</div><small class="clw">抽屜 ${money(+c.drawer || 0)}，開店零錢 ${money(+c.float || 0)}・${esc(clWhen(c, d))} ${esc(c.by || '')}</small></div>`).join('')}</div>` : '<p class="sample">還沒有紀錄。打烊時到「結帳」最下面按「今天關帳」，存好的會列在這裡。</p>'}`;
}
function renderReport(pushHot) {
  if (STAFF || !DAYS || VIEW === 'kitchen') return;
  const today = tzDay(), all = { ...DAYS, [today]: summarize(ORD.filter(o => o.day === today)) };
  const days = Array.from({ length: 7 }, (_, i) => dayAdd(today, i - 6));
  const amt = d => (all[d] && +all[d].total) || 0, mx = Math.max(1, ...days.map(amt));
  const items = {}, hours = Array(24).fill(0);
  Object.values(all).forEach(sm => { (Array.isArray(sm.items) ? sm.items : []).forEach(x => { items[x.n] = (items[x.n] || 0) + (+x.q || 0); }); (Array.isArray(sm.hours) ? sm.hours : []).forEach((c, h) => { if (h < 24) hours[h] += +c || 0; }); });
  const top = Object.entries(items).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const peak = hours.map((c, h) => [h, c]).filter(x => x[1]).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const wk = days.reduce((a, d) => a + amt(d), 0);
  $('#rep').innerHTML = `<div class="advbox"><h3>本週經營建議</h3><p class="sample" style="margin:0 0 8px">根據近 30 天的數字自動產生，每次打開後台都會更新。</p>${advice(all, today)}</div><div class="rgrid"><div><h3>近 7 天營業額 <b class="rv">${money(wk)}</b></h3>${days.map(d => `<div class="bar"><span>${d.slice(5).replace('-', '/')}</span><i style="width:${(amt(d) / mx * 100).toFixed(1)}%"></i><em>${money(amt(d))}</em></div>`).join('')}</div>
    <div><h3>近 30 天熱銷</h3>${top.length ? `<ol class="toplist">${top.map(([n, c]) => `<li><span>${esc(n)}</span><b>${c} 份</b></li>`).join('')}</ol>` : '<p class="none">還沒有資料</p>'}
    <h3 style="margin-top:18px">最忙的時段</h3>${peak.length ? `<p class="peak">${peak.map(([h, c]) => `${h}:00–${h + 1}:00（${c} 張）`).join('、')}</p>` : '<p class="none">還沒有資料</p>'}</div></div><div id="closelog">${closeLog()}</div>`;
  if (pushHot && STORE.hotDay !== today) db.doc('stores/' + SID).update({ hot: top.map(([n, c]) => ({ n: String(n).slice(0, 40), q: c })), hotDay: today }).catch(() => { });
}
/* 個資：外帶客人的稱呼和電話，90 天後自動清掉（店家打開後台時順便做，一天一次） */
async function purgeOld() {
  const today = tzDay(), key = 'dd-purge-' + SID;
  try { if (localStorage.getItem(key) === today) return; } catch (e) { }
  /* 一天前的「一起點」暫存也清掉 */
  try { const old = await db.collection(`stores/${SID}/tabs`).where('t', '<', TS.fromMillis(Date.now() - 864e5)).limit(100).get(); for (const d of old.docs) { const m = await d.ref.collection('m').get(), b = db.batch(); m.docs.forEach(x => b.delete(x.ref)); b.delete(d.ref); await b.commit(); } } catch (e) { console.error(e); }
  const col = db.collection(`stores/${SID}/days`), lo = dayAdd(today, -120), hi = dayAdd(today, -90);
  try {
    const done = new Set((await col.where(FP(), '>=', lo).where(FP(), '<=', hi).get()).docs.filter(d => d.data().wiped).map(d => d.id));
    for (let k = -120; k <= -90; k++) {
      const d = dayAdd(today, k); if (done.has(d)) continue;
      const os = await db.collection(`stores/${SID}/orders`).where('day', '==', d).get();
      const b = db.batch(); let c = 0;
      os.docs.forEach(x => { const v = x.data(); const L = Array.isArray(v.lines) ? v.lines : [], w = L.some(l => l.w); if (v.phone || v.name || w) { b.update(x.ref, { phone: '', name: '', ...(w ? { lines: L.map(({ w, wk, ...l }) => l) } : {}) }); c++; } /* 一起點的稱呼也清掉 */ });
      if (c) await b.commit();
      await col.doc(d).set({ wiped: 1 }, { merge: true });
    }
    try { localStorage.setItem(key, today); } catch (e) { }
  } catch (e) { console.error(e); }
}
/* 訂單資料可能被人亂塞，讀進來時先整理成安全的格式 */
function norm(id, x) {
  const n = v => Number.isFinite(+v) ? +v : 0, cid = s => String(s ?? '').replace(/[^\w-]/g, '').slice(0, 30);
  const cleanC = c => { if (!c || typeof c !== 'object' || Array.isArray(c)) return null; const out = {}; Object.entries(c).slice(0, 40).forEach(([k, v]) => { k = String(k).replace(/[^\w-]/g, '').slice(0, 30); if (!k || v == null) return; out[k] = Array.isArray(v) ? v.slice(0, 20).map(y => String(y).slice(0, 20)) : String(v).slice(0, 20); }); return out; };
  const dc = x.dc && typeof x.dc === 'object' && ['p', 'a'].includes(x.dc.k) ? { k: x.dc.k, v: Math.max(0, Math.min(x.dc.k === 'p' ? 100 : 200000, Math.round(n(x.dc.v)))), by: String(x.dc.by || '').slice(0, 80) } : null;
  const lines = (Array.isArray(x.lines) ? x.lines : []).slice(0, 60).map(l => ({ ...(l?.i ? { i: String(l.i).replace(/[^\w-]/g, '').slice(0, 30) } : {}), ...(cleanC(l?.c) ? { c: cleanC(l.c) } : {}), n: String(l?.n ?? '').slice(0, 40), ...(dc && l?.z === 1 ? { z: 1 } : {}), o: String(l?.o ?? '').slice(0, 400), q: Math.max(0, Math.round(n(l?.q))), s: n(l?.s), up: l?.up ? 1 : 0, ...(l?.w ? { w: String(l.w).slice(0, 12), wk: cid(l.wk).slice(0, 6) } : {}), ...(l?.st && Array.isArray(l.sub) ? { st: cid(l.st), sub: l.sub.slice(0, 54).map(y => ({ g: cid(y?.g), i: cid(y?.i), n: String(y?.n ?? '').slice(0, 40), c: cleanC(y?.c) || {} })) } : {}) }));
  const o = { id, no: String(x.no ?? '').slice(0, 8), day: String(x.day ?? ''), t: toMs(x.t), st: [0, 1, 2, 3, 4].includes(x.st) ? x.st : 0, mode: x.mode === 'take' ? 'take' : 'dine', table: String(x.table ?? ''), pickL: String(x.pickL ?? ''), name: String(x.name ?? ''), phone: String(x.phone ?? ''), note: String(x.note ?? ''), lines, total: n(x.total) };
  if (x.edited) o.edited = 1; if (x.prevSt != null) o.prevSt = x.prevSt; if (Number.isInteger(x.pa)) o.pa = x.pa; if (x.pm === 'cash' || x.pm === 'other') o.pm = x.pm; if (x.cby) { o.cby = String(x.cby).slice(0, 80); o.cat = toMs(x.cat); } if (x.rby) { o.rby = String(x.rby).slice(0, 80); o.rat = toMs(x.rat); }
  if (/^[0-9a-f]{40}$/.test(String(x.lp || ''))) o.lp = x.lp; if (x.lpd) o.lpd = 1; if (x.rt && x.rt.toMillis) o.rt = x.rt.toMillis();
  if (dc) o.dc = dc; if (x.paid === true) o.paid = true; if (x.src === 'pos') o.src = 'pos';
  return o;
}
function csv(list) { const rows = [['日期', '時間', '單號', '方式', '桌號/取餐', '顧客', '電話', '品項', '金額', '狀態', '收款', '實收', '折扣招待', '備註'], ...list.map(o => [o.day, hm(o.t), o.no, o.mode === 'dine' ? '內用' : '外帶', o.mode === 'dine' ? o.table : o.pickL, o.name, o.phone, o.lines.map(l => `${l.n}×${l.q}`).join('、'), o.total, ST[o.st], o.paid ? (o.pm === 'cash' ? '已收（現金）' : o.pm === 'other' ? '已收（其他）' : '已收') : o.st === 4 ? '' : '還沒收', o.paid ? (o.pa ?? '') : '', o.dc ? dcOf(o).z + dcOf(o).d : '', o.note])]; return '\ufeff' + rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n'); }

/* 連線狀態：瀏覽器說斷網、資料只剩手機裡的舊資料、或心跳超過 2 分半沒存到，就顯示紅條並響一聲 */
let lastBeatOk = Date.now(), cacheMode = false, netWarned = false, lastSnapAt = 0;
let lastPingOk = Date.now();
/* 每 15 秒向網站本身問一下（不花資料庫額度），Wi-Fi 連著但沒網路也抓得到 */
async function ping() { try { const c = new AbortController(), t = setTimeout(() => c.abort(), 6000); const r = await fetch('config.js?ping=' + Date.now(), { method: 'HEAD', cache: 'no-store', signal: c.signal }); clearTimeout(t); if (r.ok || r.status < 500) { lastPingOk = Date.now(); } } catch (e) { } renderNet(); }
function netOff() { return navigator.onLine === false || cacheMode || Date.now() - lastPingOk > 35000 || (VIEW !== 'board' && Date.now() - lastBeatOk > 300000); }
function renderNet() {
  const off = netOff(), bar = $('#netbar'); if (!bar) return;
  bar.hidden = !off;
  if (off && !netWarned) { netWarned = true; ding(sound); } if (!off) netWarned = false;
  const lv = $('#live'); if (lv) lv.textContent = off ? '沒有連線：新訂單進不來，按的動作也存不了' : `即時連線中 · ${hm((lastSnapAt || Date.now()) + SKEW)} 更新${PENDING ? ' · 儲存中…' : ''}${wlock ? ' · 螢幕不會自動變暗' : ''}`;
  document.body.classList.toggle('netoff', off);
}
addEventListener('online', () => renderNet()); addEventListener('offline', () => renderNet());
setInterval(() => { if (OWNV) renderNet(); }, 5000);
if (OWNV || POS) setInterval(ping, 15000);
let VIS = new Set();
const klKey = o => stab(nv('lines', o.lines).map(({ z, s, ...l }) => l)) + '|' + o.table; /* 廚房只在意東西和桌號，打折、招待不用提醒 */
function subscribeOrders() {
  ordUnsub?.(); curDay = tzDay(); let first = true;
  ordUnsub = db.collection(`stores/${SID}/orders`).where('day', '>=', dayAdd(curDay, -1)).onSnapshot({ includeMetadataChanges: true }, snap => {
    cacheMode = snap.metadata.fromCache; if (!cacheMode) lastSnapAt = Date.now();
    const wasFirst = first;
    let nw = first ? [] : snap.docChanges().filter(c => c.type === 'added' && c.doc.data().st === 0).map(c => ({ id: c.doc.id }));
    /* 今天的單＋明天的預約＋昨天還沒做完、8 小時內的單（跨夜營業） */
    ORD = snap.docs.map(d => applyPend(norm(d.id, d.data()))).filter(o => o.day >= curDay || (o.st < 3 && Date.now() - o.t < 8 * 36e5)).sort((a, b) => b.t - a.t).map(o => o.id === editNo ? (O(editNo) || o) : o);
    /* 廚房：單子「真的進廚房」那一刻才響（店員接單、收款後）；第一次打開時，還沒做的單也提醒 */
    const vis = new Set(ORD.filter(o => o.st <= 1 && o.day <= curDay && (kOk(o) || (VIEW === 'kitchen' && FLOW() === 'auto' && o.st === 0 && susWhy(o)))).map(o => o.id));
    if (VIEW === 'kitchen') nw = wasFirst ? [...vis].map(id => ({ id })) : [...vis].filter(id => !VIS.has(id)).map(id => ({ id }));
    else if (VIEW === 'board') nw = [];
    else if (wasFirst) nw = ORD.filter(o => o.st === 0 && o.day <= curDay && Date.now() - o.t < 6 * 36e5).map(o => ({ id: o.id }));
    if (VIEW === 'kitchen' && !wasFirst) {
      let bell = false;
      VIS.forEach(id => { const o = O(id); if (o && o.st === 4 && !KGONE[id]) { KGONE[id] = o; bell = true; } });
      vis.forEach(id => { delete KGONE[id]; });
      vis.forEach(id => { const o = O(id), k = klKey(o); if (KL[id] && KL[id] !== k) { KCHG.add(id); bell = true; } });
      if (bell) ding(sound);
    }
    KL = Object.fromEntries([...vis].map(id => [id, klKey(O(id))]));
    VIS = vis; first = false; if (!ORDREADY && !cacheMode) { ORDREADY = true; setTimeout(hbBeat, 500); } if (nw.length) alertNew(nw);
    /* 還沒按「知道了」就被取消的單，不要再寫「進來了」 */
    if (NEW.size) { [...NEW].forEach(id => { if (O(id)?.st === 4) NEW.delete(id); }); if (NEW.size) showAlert(); else ack(); }
    renderNet(); renderOwner();
  }, e => { console.error(e); cacheMode = true; renderNet(); });
  setInterval(() => { if (tzDay() !== curDay) { ack(); subscribeOrders(); if (!STAFF) loadReport(); } }, 60000);
}
const KGONE = {}, KCHG = new Set(); let KL = {}, KLATER = new Set();
setInterval(() => { if (VIEW === 'kitchen' && STORE) renderKds(); }, 20000);
function renderKds() {
  const all = ORD.filter(o => o.st <= 1 && o.day <= curDay && kOk(o)), later = all.filter(isLater).sort((a, b) => startAt(a) - startAt(b));
  const L = all.filter(o => !isLater(o)).sort((a, b) => startAt(a) - startAt(b)), held = ORD.filter(o => o.st === 0 && o.day <= curDay && !kOk(o)).length;
  const due = L.filter(o => KLATER.has(o.id) && o.st === 0); KLATER = new Set(later.map(o => o.id)); if (due.length) alertNew(due);
  const hold = FLOW() === 'auto' ? ORD.filter(o => o.st === 0 && o.day <= curDay && !kOk(o) && susWhy(o)) : [];
  const gone = Object.values(KGONE), recent = ORD.filter(o => o.st === 2 && kOk(o) && o.rt && Date.now() - o.rt < 15 * 60000).sort((a, b) => b.rt - a.rt).slice(0, 6);
  $('#kgrid').innerHTML = hold.map(o => `<article class="kc khold"><div class="kh"><b>${noH(o)}</b><span>${o.mode === 'dine' ? `內用 ${esc(o.table)} 桌` : `外帶 ${esc(pickLabel(o.pickL))}`}</span></div><p class="kwhy">先確認：${esc(susWhy(o))}</p><ul>${o.lines.map(l => `<li><b>${l.q}</b><span>${esc(l.n)}</span></li>`).join('')}</ul><button class="btn" data-adv="${esc(o.id)}">確認了，開始做</button></article>`).join('') + gone.map(o => `<article class="kc kgone"><div class="kh"><b>${noH(o)}</b><span>${o.mode === 'dine' ? `內用 ${esc(o.table)} 桌` : `外帶 ${esc(o.pickL)}`}</span></div><p class="kwhy">已取消，不用做了</p><ul>${o.lines.map(l => `<li><b>${l.q}</b><span>${esc(l.n)}</span></li>`).join('')}</ul><button class="btn" data-kack="${esc(o.id)}">知道了</button></article>`).join('') + L.map(o => {
    const mins = Math.max(0, Math.floor((nowS() - startAt(o)) / 60000));
    return `<article class="kc${o.st === 0 ? ' k0' : ''}${mins >= 15 ? ' late' : ''}${NEW.has(o.id) ? ' new' : ''}${KCHG.has(o.id) ? ' kchg' : ''}">${KCHG.has(o.id) ? '<p class="kwhy">這張單剛改過，請看清楚數量 <button class="lnk" data-kack="' + esc(o.id) + '">知道了</button></p>' : ''}<div class="kh"><b>${noH(o)}</b><span>${o.mode === 'dine' ? `內用 ${esc(o.table)} 桌` : `外帶 ${esc(o.pickL)}`}</span><em>${mins} 分鐘</em></div>${twinH(o)}
      <ul>${(o.lines.some(l => l.w) ? mergeLines([o], true) : o.lines).map(l => `<li><b>${l.q}</b><span>${esc(l.n)}${lnO(l)}</span></li>`).join('')}</ul>${o.note ? `<div class="nt">${esc(o.note)}</div>` : ''}
      <button class="btn" data-adv="${esc(o.id)}">${o.st === 0 ? '開始做' : '出餐'}</button></article>`;
  }).join('') + (recent.length ? `<div class="klater krecent"><b>剛做好（按錯可以叫回）</b>${recent.map(o => `<button class="btn ghost sm" data-krec="${esc(o.id)}">${esc(noT(o))} 叫回</button>`).join('')}</div>` : '') + (later.length ? `<div class="klater"><b>稍後要做的預約單（時間到會響）</b>${later.map(o => `<details class="kl" data-kl="${esc(o.id)}"${KLOPEN.has(o.id) ? ' open' : ''}><summary>${esc(noT(o))} · ${esc(o.pickL)} 取 · ${o.lines.reduce((a, l) => a + l.q, 0)} 份</summary><ul>${o.lines.map(l => `<li><b>${l.q}</b> ${esc(l.n)}${l.o ? ` <small>${esc(l.o)}</small>` : ''}</li>`).join('')}</ul><button class="btn sm" data-adv="${esc(o.id)}">提早開始做</button></details>`).join('')}</div>` : '') || '<p class="kempty">目前沒有要做的單</p>';
  $('#kcount').textContent = `待做 ${L.length} 張${later.length ? `・預約 ${later.length} 張` : ''}${held ? `・另有 ${held} 張${FLOW() === 'pay' ? '等客人付款' : '等店員接單'}` : ''}`;
  showAlert();
}
/* 結帳：同一桌還沒收錢的單合在一起，一次收款；外帶一張一張收 */
/* 取餐號碼：外帶有留電話的單，用電話後三碼叫號，原單號放旁邊小字；內用、沒留電話的照舊用單號 */
const digs = o => String(o.phone || '').replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 65248)).replace(/\D/g, '').slice(-9); /* 0912… 和 +886 912… 算同一支 */
const twins = o => { const k = tail3(o); return k && o.st < 3 ? ORD.filter(x => x.id !== o.id && x.st < 3 && (x.day === o.day || (x.day <= curDay && o.day <= curDay)) && tail3(x) === k) : []; }; /* 還沒取的單，後三碼剛好一樣（跨過半夜的也算） */
const TWIN = o => twins(o).length > 0;
const noT = o => { const k = tail3(o); return k ? `${k}（${o.no}）` : o.no; };
const noH = o => { const k = tail3(o); return k ? `${k}<small class="ono">${esc(o.no)}</small>` : esc(o.no); };
const twinH = o => { const L = twins(o), me = L.filter(x => digs(x) === digs(o)), ot = L.length > me.length;
  return (ot ? `<p class="twin">有別的客人電話後三碼也是 ${tail3(o)}，請再對單號 ${esc(o.no)}</p>` : '') + (me.length ? `<p class="twin same">同一支電話還有 ${me.map(x => esc(x.no)).join('、')}，可以一起交給客人</p>` : ''); };
/* 結帳頁：先取餐、後付款的單也要比，免得收錯張 */
const twinP = (o, U) => { const k = tail3(o); if (!k) return ''; const un = U.filter(x => x.id !== o.id && tail3(x) === k), me = un.filter(x => digs(x) === digs(o)), ot = [...un, ...twins(o)].some(x => digs(x) !== digs(o));
  return (ot ? `<p class="twin">有別的客人電話後三碼也是 ${k}，請再對單號 ${esc(o.no)}</p>` : '') + (me.length ? `<p class="twin same">同一支電話還有 ${me.map(x => esc(x.no)).join('、')} 還沒收款，可以一起收</p>` : ''); };
const PGRACE = 60000; /* 改價後 1 分鐘內，客人的畫面可能還是舊價 */
/* 算這一行的價錢會用到的東西（菜、選項、套餐），看它們什麼時候改過價 */
const priceBy = l => { const m = l.i && STORE.menu.find(x => x.id === l.i); if (!m) return []; const L = [m, ...(l.sub || []).map(x => STORE.menu.find(y => y.id === x.i))].filter(Boolean); return [...L, ...L.flatMap(d => (d.gs || []).map(g => GR[g])), l.st && STORE.sets.find(s => s.id === l.st)].filter(Boolean); };
const priceOld = o => { /* 單子裡有點到的菜是在下單後才改價的，而且金額等於改價前的價格 */
  if (!o.lines.some(l => priceBy(l).some(x => +x.pt > o.t - PGRACE))) return false;
  const sum = dcOf(o).n, at = t => dcOf(o, l => expectLine(l, t) ?? Math.max(0, l.s)).n;
  /* 1 分鐘內連改好幾次（或改了又復原）：那段時間出現過的價格都算對 */
  const ts = new Set([o.t, o.t - PGRACE]); o.lines.forEach(l => priceBy(l).forEach(x => (Array.isArray(x.ph) ? x.ph : []).forEach(h => { if (+h.t > o.t - PGRACE && +h.t < o.t) ts.add(+h.t); })));
  return [...ts].some(t => at(t) === Math.round(o.total)) && Math.round(sum) === Math.round(o.total) && !o.lines.some(l => l.s < 0);
};
const payAmt = o => { const c = checkOrder(o); return c && !priceOld(o) ? c.exp : o.total; }; /* 下單後才改價：照單上的金額收 */
/* 已收款的單：記下實收 pa。之後改單或取消，算出要補收（正）或要退（負）多少；舊單沒有 pa 就不算 */
const owe = o => !o.paid || o.pa == null ? 0 : o.st === 4 ? -o.pa : o.total - o.pa; /* pa＝收款時這張單的金額；之後改單才會有差額，改菜單價格不影響 */
const oweTxt = o => { const d = owe(o); return d > 0 ? `已收 $${o.pa}，改單後要補收 $${d}` : d < 0 ? (o.st === 4 ? `已收 $${o.pa}，訂單取消了，要退 $${-d}` : `已收 $${o.pa}，改單後要退 $${-d}`) : ''; };
/* 一起點的單：每個人各多少錢，讓客人分開付 */
const whoN = L => uniqN(L.flatMap(o => o.lines.filter(l => l.w).map(l => [l.wk || l.w, l.w])));
const whoSum = (L, N) => { const m = new Map();
  L.forEach(o => { /* 招待的不算錢；整張單的折扣照每個人點的金額分，零頭算在點最多的人 */
    const p = new Map(), x = dcOf(o); o.lines.forEach(l => { const w = l.w ? N.get(l.wk || l.w) : ''; p.set(w, (p.get(w) || 0) + (o.dc && l.z ? 0 : l.s)); });
    if (x.d) { let left = x.n, top = ''; const r = x.n / (x.n + x.d); p.forEach((v, k) => { if (!p.has(top) || v > p.get(top)) top = k; }); const q = new Map([...p].map(([k, v]) => { const y = Math.floor(v * r); left -= y; return [k, y]; })); q.forEach((v, k) => p.set(k, v + (k === top ? left : 0))); }
    p.forEach((v, k) => m.set(k, (m.get(k) || 0) + v));
  }); return m.size > 1 || (m.size && !m.has('')) ? `<p class="whos">分開付：${[...m].map(([k, v]) => `<span>${k ? esc(k) : '沒寫名字'} <b>$${v}</b></span>`).join('')}</p>` : ''; };
function mergeLines(L, all) { const m = {}; L.forEach(o => o.lines.forEach(l => { const w = all ? '' : l.w || '', k = l.n + '|' + (l.o || '') + '|' + (w && (l.wk || w)) + (!all && l.z ? '|z' : ''); if (!m[k]) m[k] = { n: l.n, o: l.o, q: 0, s: 0, ...(l.sub ? { sub: l.sub } : {}), ...(!all && l.z ? { z: 1 } : {}), ...(w ? { w, wk: l.wk } : {}) }; m[k].q += l.q; m[k].s += l.s; })); return Object.values(m); }
function renderPay() {
  const el = $('#paylist'); if (!el) return; setTimeout(renderClose, 0);
  const U = ORD.filter(o => o.st !== 4 && !o.paid && o.day <= curDay);
  const tb = {}; U.filter(o => o.mode === 'dine').forEach(o => { (tb[o.table] = tb[o.table] || []).push(o); });
  const keys = Object.keys(tb).sort((a, b) => (+a || 0) - (+b || 0) || a.localeCompare(b));
  const lis = (L, N) => L.map(l => `<li><span>${lnW(l, N)}${esc(l.n)} ×${l.q}${lnO(l)}</span><span${l.z ? ' class="cut"' : ''}>$${l.s}</span></li>`).join(''), dcb = o => canDc() ? `<button class="lnk" data-dco="${esc(o.id)}|p">折扣、招待</button>` : '';
  const card = (title, L, act) => { const sum = L.reduce((a, o) => a + payAmt(o), 0), bad = L.some(o => checkOrder(o) && !priceOld(o)), N = whoN(L); return `<article class="pc"><div class="pch"><b>${title}</b><span class="sample">${L.length > 1 ? `${L.length} 張單：${L.map(o => esc(o.no)).join('、')}。併桌的客人可以一張一張收` : esc(L[0].no)}</span></div>${L.length === 1 ? twinP(L[0], U) : ''}
    ${L.length > 1 ? L.slice().sort((a, b) => a.t - b.t).map(o => `<div class="pso"><div class="psh"><b>${esc(o.no)}</b><span class="sample">${hm(o.t)} 下單</span><button class="btn ghost sm" data-payo="${esc(o.id)}">只收這張 $${payAmt(o)}</button></div><ul>${lis(o.lines, N)}${dcRows(o)}</ul>${dcb(o)}${dcPanel(o, 'p')}</div>`).join('') : `<ul>${lis(mergeLines(L), N)}${dcRows(L[0])}</ul>${dcb(L[0])}${dcPanel(L[0], 'p')}`}
    ${bad ? '' : whoSum(L, N)}
    ${bad ? '<div class="warn">裡面有金額不符的單，下面的金額已經照目前菜單重算。</div>' : ''}
    <div class="pcf"><b>$${sum}</b><button class="btn sm" ${act}>${L.length > 1 ? '整桌一起收' : '收款'} $${sum}</button></div></article>`; };
  const D = ORD.filter(o => owe(o) && o.day <= curDay && o.day >= dayAdd(curDay, -1));
  el.innerHTML = D.map(o => `<article class="pc owe"><div class="pch"><b>${esc(noT(o))} · ${o.mode === 'dine' ? `${esc(o.table)} 號桌` : '外帶'}</b></div><p class="owet">${oweTxt(o)}</p><div class="pcf"><b>${owe(o) > 0 ? '補收' : '退'} $${Math.abs(owe(o))}</b><button class="btn sm" data-settle="${esc(o.id)}">${owe(o) > 0 ? '已補收' : '已退款'}</button></div></article>`).join('') + [...keys.map(k => card(`${esc(k)} 號桌`, tb[k], `data-paytab="${esc(k)}"`)), ...U.filter(o => o.mode === 'take').map(o => card(`外帶 ${tail3(o) || esc(o.no)}${o.name ? ' · ' + esc(o.name) : ''}`, [o], `data-payo="${esc(o.id)}"`))].join('') || '<p class="sample">目前沒有還沒收款的單。</p>';
}
document.addEventListener('change', e => { if (e.target.id === 'mvSel') mvTo = e.target.value; });
document.addEventListener('input', e => { if (e.target.id !== 'dcAmt' || !DCD) return; const v = Math.max(0, Math.min(200000, Math.round(+e.target.value) || 0)); DCD.k = 'a'; DCD.v = v; document.querySelectorAll('[data-dcp]').forEach(b => b.setAttribute('aria-pressed', 'false')); $('#dcSum').innerHTML = dcSum(); });
document.addEventListener('input', e => { if (e.target.id === 'clFloat' || e.target.id === 'clDrawer') renderClose(); });
let PM = localStorage.getItem('dd_pm') === 'other' ? 'other' : 'cash';
let CLX = [], clxAt = 0;
/* 關帳的「營業日」：每天從開門前 1 小時算到隔天開門前 1 小時（跨夜營業、過午夜才關帳都算前一天；公休日也用平常的開門時間） */
function bizStart(d) { const sg = [[STORE.open, STORE.close], [STORE.open2, STORE.close2]].filter(([a, b]) => okHM(a) && okHM(b)).map(([a]) => [toMin(a)]), mid = Date.parse(`${d}T00:00:00+08:00`); return sg.length ? mid + Math.max(0, Math.min(...sg.map(([a]) => a)) - 60) * 60000 : mid; }
function closeDay() { const today = tzDay(); return nowS() >= bizStart(today) ? today : dayAdd(today, -1); }
function closeStart() { return bizStart(closeDay()); }
function closeEnd() { return bizStart(dayAdd(closeDay(), 1)); }
/* 後台平常只留昨天沒做完的單，關帳另外查一次昨天和今天的全部訂單 */
let CLXS = 'idle';
async function loadCloseOrders() { if (STAFF) return; clxAt = Date.now(); CLXS = 'loading'; renderClose(); try { CLX = (await db.collection(`stores/${SID}/orders`).where('day', '>=', dayAdd(closeDay(), -1)).get({ source: 'server' })).docs.map(x => norm(x.id, x.data())); CLXS = 'ok'; } catch (e) { console.error(e); CLXS = 'err'; } renderClose(); }
document.addEventListener('toggle', e => { if (e.target.id === 'closebox' && e.target.open) loadCloseOrders(); }, true);
function renderClose() {
  const el = $('#closebox'); if (!el) return; el.hidden = STAFF;
  $('#pmSeg').innerHTML = [['cash', '現金'], ['other', '其他（轉帳、行動支付、刷卡）']].map(([k, n]) => `<button class="chip" data-pm="${k}" aria-pressed="${PM === k}">${n}</button>`).join('');
  const sv = $('#clSave'); if (sv) sv.disabled = CLXS !== 'ok';
  if (CLXS !== 'ok') { $('#closeSum').innerHTML = `<p class="cday">${CLXS === 'err' ? '讀不到今天的訂單，請確認網路後把「今天關帳」收起來再打開一次。' : '正在算今天的帳…'}</p>`; $('#closeDiff').innerHTML = ''; return null; }
  const mp = new Map(CLX.map(o => [o.id, o])); ORD.forEach(o => mp.set(o.id, o)); const cs = closeStart(), ce = closeEnd(), cd = closeDay();
  const eff = o => { if (!(o.day > tzDay(new Date(o.t)))) return o.t; const m = String(o.pickL || '').match(/(\d{1,2}):(\d{2})/); return m ? Date.parse(`${o.day}T${m[1].padStart(2, '0')}:${m[2]}:00+08:00`) : Math.max(o.t, bizStart(o.day)); }; /* 預約單照真正的取餐時間算 */
  const T0 = [...mp.values()].filter(o => eff(o) >= cs && eff(o) < ce), ok = T0.filter(o => o.st !== 4);
  const sum = L => L.reduce((a, o) => a + (o.pa ?? payAmt(o)), 0), cash = ok.filter(o => o.paid && o.pm === 'cash'), other = ok.filter(o => o.paid && o.pm !== 'cash'), un = ok.filter(o => !o.paid), cx = T0.filter(o => o.st === 4), ed = T0.filter(o => o.edited), od = T0.filter(o => owe(o));
  const dcL = ok.filter(o => o.dc), dcA = dcL.reduce((a, o) => { const x = dcOf(o); return a + x.z + x.d; }, 0), dcBy = [...new Set(dcL.map(o => o.dc.by.split('@')[0]).filter(Boolean))];
  const fl = +$('#clFloat').value || 0, dr = $('#clDrawer').value === '' ? null : +$('#clDrawer').value, diff = dr == null ? null : dr - fl - sum(cash);
  $('#closeSum').innerHTML = `<p class="cday">關 ${+cd.slice(5, 7)}/${+cd.slice(8)} 的帳（${hm(cs)} 起）</p>${CLOSES[cd] ? `<p class="cday">${esc(clWhen(CLOSES[cd], cd))} 已經存過一次，再存會換成新的數字。</p>` : ''}<div class="crow"><span>已收現金</span><b>$${sum(cash)}</b><small>${cash.length} 張</small></div><div class="crow"><span>已收其他</span><b>$${sum(other)}</b><small>${other.length} 張</small></div><div class="crow${un.length ? ' bad' : ''}"><span>還沒收款</span><b>$${sum(un)}</b><small>${un.length} 張</small></div><div class="crow"><span>取消</span><b>${cx.length} 張</b><small>$${cx.reduce((a, o) => a + o.total, 0)}</small></div>${dcL.length ? `<div class="crow"><span>折扣和招待</span><b>−$${dcA}</b><small>${dcL.length} 張${dcBy.length ? `（${dcBy.map(esc).join('、')}）` : ''}</small></div>` : ''}<div class="crow"><span>改過的單</span><b>${ed.length} 張</b><small></small></div>${od.length ? `<div class="crow bad"><span>補收／退款還沒處理</span><b>${od.length} 張</b><small></small></div>` : ''}`;
  $('#closeDiff').innerHTML = diff == null ? '<span class="sample">填抽屜裡實際的現金，就會算出差多少。</span>' : diff === 0 ? '<b class="okc">現金剛好對上 ✓</b>' : `<b class="badc">現金${diff > 0 ? '多' : '少'} $${Math.abs(diff)}</b><span class="sample">（應有 $${fl + sum(cash)}＝開店零錢 $${fl}＋已收現金 $${sum(cash)}）</span>`;
  return { day: cd, cash: sum(cash), cashN: cash.length, other: sum(other), otherN: other.length, unpaid: sum(un), unpaidN: un.length, cancelN: cx.length, editedN: ed.length, disc: dcA, discN: dcL.length, float: fl, drawer: dr, diff };
}
function setPaid(ids, v, msg) {
  if (busy(ids, 'paid:' + v + ':' + ids.join(','), () => setPaid(ids, v, msg))) return;
  const pairs = ids.map(id => O(id)).filter(Boolean).map(o => { const prev = clone(o); o.paid = v; if (v) { const a = payAmt(o); o.total = a; o.pa = a; o.pm = PM; } /* 金額被改過的單：照應收金額收，單上的金額也改成一樣 */ else { delete o.pa; delete o.pm; } if (v && o.st === 0 && FLOW() !== 'auto') o.st = 1; return [o.id, prev, clone(o)]; });
  renderOwner();
  Promise.all(pairs.map(([id, a, b]) => saveOrder(id, a, b))).then(r => { if (v && r.every(Boolean)) [...new Set(pairs.map(p => O(p[0])).filter(o => o?.mode === 'dine').map(o => o.table))].filter(tb => !ORD.some(o => o.mode === 'dine' && o.table === tb && o.st !== 4 && !o.paid)).forEach(tb => CALLS.filter(c => c.k === 'pay' && callTb(c) === tb).forEach(c => callDone(c.id))); /* 收完錢，那桌的「我要結帳」就不用再按掉 */
    if (r.every(Boolean)) setUndo(msg, () => pairs.forEach(([id, a, b]) => undoOrder(id, b, a))); });
}
/* 外文菜單：列出所有要翻的字，店家可以改；灰字是沒填時會用的內建翻譯 */
function i18nTerms() {
  const s = new Set(); const add = v => { v = String(v || '').trim(); if (v) s.add(v); };
  STORE.cats.forEach(c => add(c.n)); STORE.menu.forEach(m => { add(m.n); add(m.d); add(m.tag); });
  STORE.groups.forEach(g => { add(g.n); g.o.forEach(o => add(o.n)); }); STORE.sets.forEach(s => { add(s.n); s.sl.forEach(g => add(g.n)); }); STORE.parts.forEach(p => add(p.n)); if (LOY()) add(LOY().gift);
  return [...s].slice(0, 400);
}
function renderI18n() {
  const el = $('#i18nlist'); if (!el) return;
  const I = { en: { ...STORE.i18n?.en }, ja: { ...STORE.i18n?.ja } }, terms = i18nTerms(); TRD.forEach(o => { I[o.l][o.k] = o.v; }); /* 還沒存到的字也要顯示 */
  const missN = terms.filter(k => !(I.en && I.en[k]) && !MD.en[k]).length;
  el.innerHTML = `<p class="sample">${missN ? `還有 ${missN} 個詞沒有英文翻譯，外國客人會看到中文。` : '每個詞都有英文了。'}</p><div class="trow th"><span>中文</span><span>English</span><span>日本語</span></div>` + terms.map(k => `<div class="trow"><span>${esc(k)}</span>${['en', 'ja'].map(l => `<input data-tr="${l}" data-k="${esc(k)}" maxlength="80" value="${esc((I[l] || {})[k] || '')}" placeholder="${esc(MD[l][k] || '（沒填就顯示中文）')}" aria-label="${esc(k)} ${l === 'en' ? '英文' : '日文'}">`).join('')}</div>`).join('');
}
/* 改過的翻譯另外記著，只存改過的那幾個字：別台同時翻別的字也不會互相蓋掉 */
const TRD = new Map(); let i18nT = 0;
function saveI18n() {
  clearTimeout(i18nT); const L = [...TRD].filter(([, o]) => !o.busy); if (!L.length) return;
  const FP = (...a) => new firebase.firestore.FieldPath('i18n', ...a), args = [], keep = new Set(i18nTerms());
  L.forEach(([, o]) => { const v = o.v.trim().slice(0, 80); o.busy = true; args.push(FP(o.l, o.k), v || FV.delete()); });
  ['en', 'ja'].forEach(l => { const K = Object.keys(STORE.i18n?.[l] || {}); if (K.length > 300) K.forEach(k => { if (!keep.has(k) && !TRD.has(l + k)) args.push(FP(l, k), FV.delete()); }); }); /* 太多時才清掉已經沒有的菜 */
  db.doc('stores/' + SID).update(...args).then(() => { L.forEach(([k, o]) => { if (TRD.get(k) === o) TRD.delete(k); }); toast('翻譯已更新'); })
    .catch(e => { console.error(e); L.forEach(([, o]) => { o.busy = false; }); toast('翻譯沒存到，請檢查網路'); });
}
/* 店員點餐：要用店家帳號登入 */
const POSN = [];
function bootPos() {
  let started = false;
  document.body.classList.add('pos');
  auth.onAuthStateChanged(async u => {
    USER = u;
    if (!u) return gate('店員點餐登入', '請用店家的 Google 帳號登入，才能幫客人點餐。');
    const ok = await loadAcl();
    if (!ok) return gate('這個帳號沒有權限', `你登入的是 ${u.email}，它還沒有加進這家店。店員請把這個信箱給老闆，老闆在後台「店家資料」的「店員帳號」加進去就可以用；老闆請換成開店時登記的帳號。`);
    if (started) return; started = true;
    $('#posbar').hidden = false; $('#posBack').href = link(SID, '&v=admin');
    bootCustomer();
    /* 只開店員點餐頁也算「有人在接單」，線上來的新單會響並提示 */
    hbBeat(); setInterval(hbBeat, 120000); watchCalls();
    let pf = true; db.collection(`stores/${SID}/orders`).where('day', '==', tzDay()).onSnapshot(sn => { const lw = loStr(); POSL = sn.docs.map(d => norm(d.id, d.data())); if (LIM() && loStr() !== lw && STORE) { renderMenu(); softCart(); } if (pf) { pf = false; hbBeat(); return; } sn.docChanges().filter(c => c.type === 'added' && c.doc.data().src !== 'pos' && !c.doc.metadata.hasPendingWrites).forEach(c => { ding(true); POSN.push(noT(norm(c.doc.id, c.doc.data()))); $('#alertT').textContent = `新的線上訂單 ${POSN.join('、')}，請到後台看`; $('#alert').hidden = false; }); }, e => console.error(e));
    $('#alertB').addEventListener('click', () => { POSN.length = 0; $('#alert').hidden = true; });
  });
}
/* 開店範本：店家只要改店名、價格、營業時間就能開始用 */
const TPL = {
  noodle: () => { const b = normStore({ menu: clone(DEFMENU) }); return { menu: b.menu.map(({ g, ...m }) => m), cats: b.cats, groups: b.groups, sets: [{ id: 's1', n: '套餐', p: 40, on: 0, w: ['c:noodle', 'c:rice'], sl: [{ id: 'a', n: '小菜', k: 1, o: [{ i: 's1', p: 0 }, { i: 's3', p: 0 }, { i: 's2', p: 0 }] }, { id: 'b', n: '飲料', k: 1, o: [{ i: 'd1', p: 0 }, { i: 'd2', p: 0 }] }] }] }; },
  snack: () => ({
    sets: [{ id: 's1', n: '套餐', p: 40, on: 0, w: ['c:bento', 'c:rice'], sl: [{ id: 'a', n: '湯', k: 1, o: [{ i: 't1', p: 0 }, { i: 't2', p: 0 }] }, { id: 'b', n: '飲料', k: 1, o: [{ i: 'd1', p: 0 }, { i: 'd2', p: 0 }] }] }],
    cats: [{ id: 'bento', n: '便當' }, { id: 'rice', n: '飯類' }, { id: 'side', n: '小菜' }, { id: 'soup', n: '湯品' }, { id: 'drink', n: '飲料' }],
    groups: [{ id: 'g1', n: '飯量', m: 0, d: 1, o: [{ n: '正常', p: 0 }, { n: '少飯', p: 0 }, { n: '加飯', p: 10 }] }, { id: 'g2', n: '辣度', m: 0, o: [{ n: '不辣', p: 0 }, { n: '小辣', p: 0 }, { n: '大辣', p: 0 }] }, { id: 'g3', n: '加料', m: 1, o: [{ n: '加滷蛋', p: 15 }, { n: '加荷包蛋', p: 15 }] }, { id: 'g4', n: '份量', m: 0, d: 1, o: [{ n: '小碗', p: 0 }, { n: '大碗', p: 15 }] }, { id: 'g5', n: '冰塊', m: 0, d: 1, o: [{ n: '正常冰', p: 0 }, { n: '少冰', p: 0 }, { n: '去冰', p: 0 }] }],
    menu: [
      { id: 'b1', c: 'bento', n: '雞腿便當', d: '炸雞腿配三樣小菜', p: 120, tag: '招牌', gs: ['g1', 'g3'], a: { t: 'plate', a: '#c9782d', c: '#5aa04a' } },
      { id: 'b2', c: 'bento', n: '排骨便當', d: '醃一晚的炸排骨', p: 100, gs: ['g1', 'g3'], a: { t: 'plate', a: '#a5612b', c: '#5aa04a' } },
      { id: 'r1', c: 'rice', n: '滷肉飯', d: '肥瘦三比七，滷汁淋滿整碗', p: 35, tag: '人氣', gs: ['g4', 'g3'], a: { t: 'rice', a: '#7a3a17', c: '#f5c542' } },
      { id: 'r2', c: 'rice', n: '雞肉飯', d: '手撕雞絲配雞油', p: 40, gs: ['g4'], a: { t: 'rice', a: '#e9c27a', c: '#f5c542' } },
      { id: 's1', c: 'side', n: '燙青菜', d: '當日時蔬，淋肉燥', p: 35, rec: 1, gs: [], a: { t: 'small', a: '#4f9a3c', c: '#7a3a17', k: 'veg' } },
      { id: 's2', c: 'side', n: '滷蛋', d: '滷汁浸一整晚', p: 15, rec: 1, rf: ['c:bento', 'c:rice'], gs: [], a: { t: 'small', a: '#8a4a1e', c: '#f5c542', k: 'egg' } },
      { id: 's3', c: 'side', n: '海帶豆干', d: '冷盤，蒜香微辣', p: 30, gs: ['g2'], a: { t: 'small', a: '#34502a', c: '#a8763e', k: 'kelp' } },
      { id: 't1', c: 'soup', n: '貢丸湯', d: '撒芹菜末', p: 30, rec: 1, rf: ['c:bento', 'c:rice'], gs: [], a: { t: 'bowl', a: '#e9dcc0', c: '#bfa57a', ball: 1 } },
      { id: 't2', c: 'soup', n: '味噌湯', d: '豆腐海帶', p: 25, gs: [], a: { t: 'bowl', a: '#c9a46a', c: '#f4efe0' } },
      { id: 'd1', c: 'drink', n: '紅茶', d: '古早味，大杯', p: 25, rec: 1, gs: ['g5'], a: { t: 'cup', a: '#8a3d12' } },
      { id: 'd2', c: 'drink', n: '冬瓜茶', d: '自家熬煮', p: 25, gs: ['g5'], a: { t: 'cup', a: '#b8742c' } }
    ]
  }),
  blank: () => ({ menu: [], cats: [{ id: 'c1', n: '主餐' }, { id: 'c2', n: '小菜' }, { id: 'c3', n: '飲料' }], groups: [] })
};
/* 功能一覽：開了沒、客人會看到什麼、去哪裡設定（很多功能要店家先設好，客人那邊才會出現） */
const FEAT = [
  ['推薦加購', '客人點完會問「要不要加點」。在每道菜勾「推薦加購」。', 'menu', 'mlist', () => { const n = STORE.menu.filter(m => m.rec).length; return n ? `推薦 ${n} 道` : ''; }],
  ['套餐', '點主餐時可以加價配湯、小菜或飲料。', 'menu', 'setbox', () => { const n = STORE.sets.filter(s => s.on && !setWhy(s)).length; return n ? `開放 ${n} 組` : ''; }],
  ['不同時段的菜單', '早餐、午餐、宵夜賣的不一樣，時間到自動換。', 'menu', 'partbox', () => { const n = STORE.parts.filter(p => STORE.menu.some(m => partsOf(m).includes(p))).length; return n ? `設好 ${n} 個時段` : ''; }],
  ['素食、過敏原標示', '客人可以按「只看素食」「我有過敏」。標了才會出現按鈕。', 'menu', 'dietbox', () => { const n = STORE.menu.filter(m => vgOf(m) || alOf(m).length).length, k = STORE.groups.reduce((a, g) => a + (STORE.menu.some(m => (m.gs || []).includes(g.id)) ? g.o.filter(o => oAl(o).length || (n && o.nv)).length : 0), 0); return n || k ? `標了 ${[n ? n + ' 道' : '', k ? k + ' 個加料' : ''].filter(Boolean).join('、')}` : ''; }],
  ['牛肉、豬肉產地', '寫在菜的下面，紙本菜單也會印。', 'menu', 'orgbox', () => { const n = STORE.menu.filter(m => MEAT.some(([k]) => orgOf(m, k))).length; return n ? `填了 ${n} 道` : ''; }],
  ['今天剩幾份、售完', '賣完自動不能點，客人看得到剩幾份。', 'menu', 'stockbox', () => { const n = Object.keys(LIM()?.q || {}).length; return n ? `今天設了 ${n} 樣` : '今天沒有設'; }],
  ['集點卡', '客人留手機就能集點，不用下載 App。', 'loy', 'sec-loy', () => LOY() ? `集 ${LOY().need} 點送${LOY().gift}` : ''],
  ['叫店員', '內用的客人送出訂單後，可以按「加水、餐具」「請店員過來」。', 'set', 'bellbox', () => +STORE.tables > 0 ? ['', '開著', '開著，也可以叫結帳'][BELL()] : '只做外帶，用不到'],
  ['特別休假', '過年、臨時休息，先填哪幾天，客人那幾天不能點，會看到哪天開始營業。', 'set', 'holbox', () => { const n = holL().filter(h => h.t >= tzDay()).length; return n ? `排了 ${n} 段` : '沒有排'; }],
  ['店員帳號', '店員用自己的 Google 帳號接單、收款，看不到報表。', 'set', 'staffbox', () => ACL?.staff?.length ? `${ACL.staff.length} 位店員` : ''],
  ['外帶太忙自動停', '待做的單太多時，先停外帶線上單，做完會自己恢復。', 'set', 'set-cap', () => +STORE.cap > 0 ? `超過 ${+STORE.cap} 張就停` : ''],
  ['同桌一起點', '每個人用自己的手機點，一起送出，結帳可以分開付。內用和外帶都有。', '', '', () => '不用設定'],
  ['打折、招待', '在訂單或結帳按「折扣、招待」。', '', '', () => +STORE.cfg?.sdc === 1 ? '店員也可以用' : '老闆可以用']
];
let FEATH = '';
function renderFeat() {
  const el = $('#featlist'); if (!el || STAFF || !STORE) return; const L = FEAT.map(f => [...f, f[4]()]), off = L.filter(f => !f[5]).length;
  $('#featSum').textContent = off ? `還有 ${off} 個沒開` : '都開了'; const h = [...L.filter(f => !f[5]), ...L.filter(f => f[5])].map(([t, d, tab, id, , s]) => `<li><div><b>${t}</b><span class="sample">${d}</span></div><span class="fst${s && !/沒有設|沒有排|用不到/.test(s) ? ' on' : ''}">${s ? esc(s) : '還沒設定'}</span>${tab ? `<button class="btn ghost sm" data-feat="${tab}|${id}">${s && !/沒有設|沒有排/.test(s) ? '去改' : '去設定'}</button>` : ''}</li>`).join('');
  if (h !== FEATH || !el.firstChild) { FEATH = h; el.innerHTML = h; }
}
/* 特別休假：加一段、刪一段，兩台同時改也不會互蓋 */
const holRef = () => db.doc('stores/' + SID), holSave = (op, msg) => holRef().update({ 'cfg.hol': op, updatedAt: FV.serverTimestamp() }).then(() => toast(msg)).catch(e => { console.error(e); toast(noPerm(e) || '沒存到，請檢查網路'); });
function holAdd() {
  const f = $('#holF').value, t = $('#holT').value || f, td = tzDay(); if (!okDay(f) || !okDay(t)) return toast('請選休假的日期'); if (t < f) return toast('結束的日期要在開始之後'); if (t < td) return toast('這幾天已經過了'); if (t > dayAdd(td, 400)) return toast('最多先排一年'); if (t > dayAdd(f, 60)) return toast('一次最多休 60 天');
  const L = holL(); if (L.some(h => h.f <= t && f <= h.t)) return toast('跟已經排好的休假重疊了，請先刪掉原本那一段'); if (L.filter(h => h.t >= td).length >= 12) return toast('最多先排 12 段');
  return holSave(FV.arrayUnion({ f, t }), `排好了：${holT({ f, t })}`).then(() => { $('#holF').value = ''; $('#holT').value = ''; });
}
/* 這張外帶單的取餐時間落在休假裡嗎；跨夜店休假第一天的凌晨還是前一天的生意，不算 */
const holHit = o => { if (o.mode !== 'take' || o.st > 2 || !holOn(o.day)) return false; const k = String(o.pickL).match(/(\d{1,2}:\d{2})$/), m = k ? toMin(k[1]) : 1439; return !daySegs(wdOf(o.day) - 1, dayAdd(o.day, -1)).some(([, y]) => y > 1440 && m <= y - 1440); };
function renderHol() {
  const el = $('#hollist'); if (!el) return; const td = tzDay(), L = holL().filter(h => h.t >= td), now = !isOpen() && L.find(h => h.f <= td), nx = holNext();
  ['#holF', '#holT'].forEach(q => { $(q).min = td; });
  const h = L.map(h => `<div class="lk"><span>${esc(holT(h))}${now === h ? '（現在休假中）' : ''}</span><button class="lnk red" data-holdel="${h.f}|${h.t}">刪除</button></div>`).join('') || '<p class="sample">還沒有排休假。</p>'; if (el.innerHTML !== h) el.innerHTML = h;
  const n = ORD.filter(holHit).length, w = $('#holWarn'); w.hidden = !n; w.textContent = n ? `休假的日子裡有 ${n} 張外帶單還沒交給客人，記得打電話跟客人說。` : '';
  const e = $('#holNote'); e.hidden = !nx; if (nx) e.innerHTML = `<span>${now ? '今天休假，客人現在不能點餐。' : '快到休假了：'}${esc(holT(nx))}${n ? `。休假的日子裡有 ${n} 張外帶單還沒交給客人，記得打電話跟客人說` : ''}</span>${STAFF ? '' : '<button class="lnk" data-feat="set|holbox">去改</button>'}`;
}
function featGo(tab, id) {
  setTab(tab); const e = document.getElementById(id); if (!e) return; if (e.tagName === 'DETAILS') e.open = true;
  let mv = false; ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach(k => addEventListener(k, () => { mv = true; }, { once: true, passive: true })); /* 自己開始捲或打字，就不再拉回去 */
  const to = () => e.scrollIntoView({ block: id === 'set-cap' ? 'center' : 'start' }); [250, 600, 1200].forEach(ms => setTimeout(() => { if (mv) return; const y = e.getBoundingClientRect().top, b = document.querySelector('.hero').getBoundingClientRect().bottom; if (y < b && y > b - 150) to(); }, ms)); /* 上面剛好多出一條提醒、標題被蓋住時，再對齊一次 */
  requestAnimationFrame(() => { to(); e.classList.add('flash'); setTimeout(() => e.classList.remove('flash'), 1800); if (id === 'set-cap') e.focus({ preventScroll: true }); });
}
/* 後台的「開店準備」清單：做完的項目記在 stores.ob（只是提醒，不影響接單） */
const OB = [
  { k: 'info', t: '填地址和電話', d: '客人看得到，也方便外帶客人找到店。', go: '#sec-set', done: () => !!(STORE.addr && STORE.tel) },
  { k: 'hours', t: '確認營業時間、午休和公休日', d: '打烊時客人就不能點內用，外帶只能預約營業時間。', go: '#sec-set' },
  { k: 'menu', t: '把菜單和價格改成你家的', d: '可以拍菜單照片一次匯入（在「菜單」最上面），或一道一道改。價格都對的話按「價格都對」。', go: '#sec-menu', btn: '價格都對' },
  { k: 'flow', t: '選接單方式', d: '直接進廚房、店員接單才進廚房，或先付款才進廚房。', go: '#sec-set' },
  { k: 'qr', t: '印桌上的 QR 立牌', d: '每桌一張，掃了會自動帶入桌號。', go: '#sec-qr', btn: '印好了' },
  { k: 'test', t: '試點一張', d: '用手機掃 1 號桌的 QR 點一樣東西，看後台有沒有響、廚房有沒有出現。打烊時客人不能點內用，可以改用「店員點餐」試。', go: '#sec-qr', gl: '看 QR' , btn2: ['用店員點餐試', () => link(SID, '&v=pos')] }
];
const obHas = k => Array.isArray(STORE.ob) && STORE.ob.includes(k);
const obDone = x => (x.done ? x.done() : false) || obHas(x.k);
const obMark = k => { if (!STORE || STAFF || obHas(k)) return; STORE.ob = [...(STORE.ob || []), k]; db.doc('stores/' + SID).update({ ob: FV.arrayUnion(k) }).catch(e => console.error(e)); };
function renderOb() {
  const el = $('#obox'); if (!el) return;
  if (!obHas('test') && ORD.length) obMark('test');
  const left = OB.filter(x => !obDone(x));
  el.hidden = !left.length;
  if (!left.length) return;
  $('#obsum').innerHTML = `<span class="obbar" aria-hidden="true"><i style="width:${Math.round((OB.length - left.length) / OB.length * 100)}%"></i></span>還差 ${left.length} 項就準備好了。範本已經幫你放好菜單、選項和桌號，只要改成你家的。`;
  $('#oblist').innerHTML = OB.map((x, i) => { const ok = obDone(x); return `<li class="${ok ? 'done' : ''}"><span class="ck">${ok ? '✓' : i + 1}</span><div><b>${x.t}</b><span class="sample">${x.d}</span></div>${ok ? '' : `<span class="acts"><a class="btn ghost sm" href="${x.go}">${x.gl || '去設定'}</a>${x.btn ? `<button class="btn ghost sm" data-ob="${x.k}">${x.btn}</button>` : ''}${x.btn2 ? `<a class="btn ghost sm" href="${esc(x.btn2[1]())}">${x.btn2[0]}</a>` : ''}</span>`}</li>`; }).join('');
}
/* 取餐叫號螢幕（?v=board）：放在櫃台或電視，做好的單號放大顯示，還會念出來 */
const BSEEN = {}, BHOT = {}; let bVoice = false, bFirst = true;
function say(t) { try { if (!bVoice || !window.speechSynthesis) return; const u = new SpeechSynthesisUtterance(t); u.lang = 'zh-TW'; u.rate = 0.9; speechSynthesis.speak(u); } catch (e) { } }
function renderBoard() {
  const today = ORD.filter(o => o.day <= curDay && o.st !== 4);
  const cook = today.filter(o => o.st <= 1 && kOk(o)).sort((a, b) => a.t - b.t), ready = today.filter(o => o.st === 2).sort((a, b) => (b.rt || b.t) - (a.rt || a.t));
  const fresh = ready.filter(o => !bFirst && BSEEN[o.id] !== 2);
  today.forEach(o => { BSEEN[o.id] = o.st; }); bFirst = false;
  if (fresh.length) { ding(true); fresh.forEach(o => { BHOT[o.id] = Date.now(); const k = tail3(o).replace(/\d/g, d => '零一二三四五六七八九'[d]), a = o.no.replace('A', 'A '); say(k ? `電話後三碼 ${k}${TWIN(o) ? `，單號 ${a}` : ''}，可以取餐了` : `${a} 號，可以取餐了`); }); }
  const num = (o, hot) => `<span class="bn${hot ? ' hot' : ''}${TWIN(o) ? ' tw' : ''}" data-no="${esc(o.no)}">${noH(o)}</span>`;
  $('#bcook').innerHTML = cook.map(o => num(o)).join('') || '<p class="bempty">目前沒有</p>';
  $('#bready').innerHTML = ready.slice(0, 12).map(o => num(o, Date.now() - (BHOT[o.id] || 0) < 15000)).join('') || '<p class="bempty">做好的號碼會顯示在這裡</p>';
  const w = calcWait(); $('#bwait').textContent = cook.length ? `現在點餐大約 ${w.m} 分鐘` : '現在點餐很快就好';
}
/* 拍菜單匯入：店家把菜單照片交給免費的 AI（ChatGPT、Gemini、Claude），
   照指令整理成文字，貼回來就能一次建好整份菜單。照片不會傳到我們這裡。 */
const IMP_PROMPT = `請把這張菜單照片整理成文字，照下面的格式，只輸出整理好的結果，不要加任何說明：
# 分類名稱
品名 價格

規則：
1. 每道菜一行，品名和價格中間空一格，價格只寫數字。
2. 同一道菜有大小份量、不同價格，寫成：品名 小 40 大 60
3. 有說明文字的話寫在最後，用 | 隔開，例如：紅燒牛肉麵 180 | 燉 6 小時的牛腱
4. 照片上的分類（例如 麵類、飯類、小菜、飲料）用 # 開頭，自己一行。
5. 看不清楚的字用 ? 代替，不要自己猜價格。`;
const IMP_ART = [[/湯麵|牛肉麵|拉麵|麵線|烏龍|米粉湯|粄條|河粉|麵$/, { t: 'bowl', a: '#c2702f', c: '#7a3a17' }], [/湯/, { t: 'bowl', a: '#e9dcc0', c: '#bfa57a' }], [/便當|套餐|定食|排骨|雞腿|飯糰/, { t: 'plate', a: '#c9782d', c: '#5aa04a' }], [/飯|粥|丼/, { t: 'rice', a: '#7a3a17', c: '#f5c542' }], [/茶|咖啡|奶|豆漿|汁|飲|可樂|汽水|冰沙|拿鐵|養樂多/, { t: 'cup', a: '#b8742c' }], [/蛋/, { t: 'small', a: '#8a4a1e', c: '#f5c542', k: 'egg' }], [/海帶|豆干|豆腐|小菜|皮蛋|黃瓜|泡菜/, { t: 'small', a: '#34502a', c: '#a8763e', k: 'kelp' }], [/青菜|菜|筍|地瓜葉|高麗/, { t: 'small', a: '#4f9a3c', c: '#7a3a17', k: 'veg' }], [/乾麵|麵/, { t: 'bowl', a: '#e0b25a', c: '#7a3a17' }]];
const impArt = n => { for (const [re, a] of IMP_ART) if (re.test(n)) return { ...a }; return null; };
const SIZE_L = { 2: ['小', '大'], 3: ['小', '中', '大'] };
function parseMenuText(text) {
  const norm = s => s.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 65248)).replace(/[＄]/g, '$').replace(/[｜]/g, '|').replace(/\u3000/g, ' ').replace(/\*\*/g, '').trim();
  const cats = [], items = [], bad = []; let cur = null;
  const priceTok = /^([^\d$|]{0,4}?)[:：]?\$?(\d{1,5})(?:元|塊)?$/;
  for (let raw of String(text || '').split(/\r?\n/)) {
    let s = norm(raw); if (!s || /^\|?\s*:?-{2,}/.test(s) || /^(品名|名稱|菜名)\s/.test(s)) continue;
    s = s.replace(/^([-*•・]\s+|\d{1,3}[.、)]\s+)/, '');
    let cells = null;
    if (s.includes('\t')) cells = s.split('\t').map(x => x.trim()).filter(Boolean);
    else if (/^\|.*\|$/.test(s)) cells = s.slice(1, -1).split('|').map(x => x.trim()).filter(Boolean);
    if (cells && cells.some(c => /^(品名|名稱|菜名|價格|售價|分類)$/.test(c))) continue;
    let cat = (s.match(/^#+\s*(.+)$/) || s.match(/^[【\[](.+?)[】\]]$/) || [])[1];
    if (!cat && !cells && !/\d/.test(s) && !s.includes('|') && s.length <= 20 && !s.includes('?')) cat = s.replace(/[:：]$/, '');
    if (cat) { cur = cat.replace(/[:：]$/, '').trim().slice(0, 20); if (cur && !cats.includes(cur)) cats.push(cur); continue; }
    let main = s, d = '', icat = cur;
    if (cells) {
      const pi = cells.findIndex((c, i) => i > 0 && /^\$?\d{1,5}(元)?([\/、]\$?\d{1,5}(元)?)*$/.test(c));
      if (pi < 1) { bad.push(raw.trim()); continue; }
      if (pi >= 2) { icat = cells[pi - 2].slice(0, 20); if (!cats.includes(icat)) cats.push(icat); }
      main = cells[pi - 1] + ' ' + cells[pi]; d = cells.slice(pi + 1).join(' ');
    } else { const k = s.indexOf('|'); if (k >= 0) { main = s.slice(0, k).trim(); d = s.slice(k + 1).replace(/\|/g, ' ').trim(); } }
    const parts = main.split(/\s+/).flatMap(p => /^\$?\d{1,5}(元)?(\/\$?\d{1,5}(元)?)+$/.test(p) ? p.split('/') : [p]);
    const pr = []; let lab = null;
    while (parts.length > 1) {
      const p = parts[parts.length - 1], m = p.match(priceTok);
      if (m) { pr.unshift({ l: (m[1] || '').trim(), p: +m[2] }); parts.pop(); const q = parts[parts.length - 1]; if (parts.length > 1 && q && q.length <= 3 && !/\d/.test(q) && !m[1] && /^(小|中|大|特大|超大|M|L|XL|S|單|雙|一般|加大|大碗|小碗|半份|全份|冷|熱|冰)$/i.test(q)) { pr[0].l = q; parts.pop(); } continue; }
      break;
    }
    let name = parts.join(' ').replace(/[.…·\-_:：$]+$/, '').trim();
    if (!pr.length) { const m = main.match(/^(.*?[^\d\s])[\s.…·\-_:：]*\$?(\d{1,5})(?:元)?$/); if (m) { name = m[1].replace(/[.…·\-_:：$]+$/, '').trim(); pr.push({ l: '', p: +m[2] }); } }
    if (!name || !pr.length || name.includes('?') || pr.some(x => !(x.p > 0))) { bad.push(raw.trim()); continue; }
    if (pr.length > 1 && pr.some(x => !x.l)) { const L = SIZE_L[pr.length] || pr.map((_, i) => `${i + 1} 號`); pr.forEach((x, i) => { if (!x.l) x.l = L[i]; }); }
    if (!icat) { icat = '其他'; if (!cats.includes(icat)) cats.push(icat); }
    items.push({ c: icat, n: name.slice(0, 40), d: d.slice(0, 80), pr });
  }
  return { cats, items, bad };
}
function applyImport(res, replace) {
  const st = { menu: replace ? [] : clone(STORE.menu), cats: replace ? [] : clone(STORE.cats), groups: clone(STORE.groups) }; /* 整份取代也保留原本的選項組（辣度、加料…），只要到每道菜勾選 */
  let add = 0, upd = 0, skip = 0; const ts = uid36();
  const catId = n => { let c = st.cats.find(x => x.n === n); if (!c) { if (st.cats.length >= 30) return st.cats[st.cats.length - 1].id; c = { id: 'c' + ts + st.cats.length, n }; st.cats.push(c); } return c.id; };
  const sizeG = pr => { const base = Math.min(...pr.map(x => x.p)), o = pr.map(x => ({ n: x.l.slice(0, 20), p: x.p - base })), key = JSON.stringify(o); let g = st.groups.find(x => !x.m && JSON.stringify(x.o.map(y => ({ n: y.n, p: y.p }))) === key); if (!g) { if (st.groups.length >= 40) return null; g = { id: 'g' + ts + st.groups.length, n: '份量', m: false, d: true, o }; st.groups.push(g); } return g.id; };
  res.cats.forEach(catId);
  res.items.forEach((it, i) => {
    const c = catId(it.c), p = Math.min(...it.pr.map(x => x.p)), gid = it.pr.length > 1 ? sizeG(it.pr) : null;
    const ex = st.menu.find(m => m.c === c && m.n === it.n);
    if (ex) { ex.p = p; if (it.d) ex.d = it.d; if (gid && !(ex.gs || []).includes(gid)) ex.gs = [gid, ...(ex.gs || [])]; upd++; return; }
    if (st.menu.length >= 150) { skip++; return; }
    const m = { id: 'i' + ts + i.toString(36), c, n: it.n, d: it.d, p, gs: gid ? [gid] : [] }, a = impArt(it.n); if (a) m.a = a; const old = replace && STORE.menu.find(x => x.n === it.n); if (old) MEAT.forEach(([k]) => { if (old[k]) m[k] = old[k]; });
    st.menu.push(m); add++;
  });
  if (replace) st.cats = st.cats.filter(c => st.menu.some(m => m.c === c.id));
  editMenu(() => { STORE.menu = st.menu; STORE.cats = st.cats.length ? st.cats : STORE.cats; STORE.groups = st.groups; }, `已匯入：新增 ${add} 道${upd ? `、更新 ${upd} 道價格` : ''}${skip ? `（超過 150 道，${skip} 道沒加）` : ''}`);
  return { add, upd, skip };
}
let impRes = null, impT = 0, impSure = false;
function renderImp() {
  const el = $('#impPrev'); if (!el) return;
  impRes = parseMenuText($('#impText').value); impSure = false;
  const { cats, items, bad } = impRes, ok = items.length > 0;
  $('#impAdd').disabled = $('#impRep').disabled = !ok; $('#impRep').textContent = '整份取代';
  if (!$('#impText').value.trim()) { el.innerHTML = ''; return; }
  const by = cats.map(c => [c, items.filter(i => i.c === c)]).filter(x => x[1].length);
  el.innerHTML = `<p class="impsum">${ok ? `看懂了 <b>${items.length}</b> 道菜、<b>${by.length}</b> 個分類。請對一下品名和價格，沒問題再按下面的按鈕。` : '還沒看到可以匯入的菜。每行要有品名和價格，例如「滷肉飯 40」。'}</p>
    ${bad.length ? `<div class="warn">這 ${bad.length} 行看不懂，不會匯入（常見原因：沒有價格、價格看不清楚寫成 ?）：<ul>${bad.slice(0, 12).map(b => `<li>${esc(b)}</li>`).join('')}</ul>改好再貼一次，或匯入後到下面自己加。</div>` : ''}
    ${by.map(([c, L]) => `<div class="impcat"><h4>${esc(c)} <span class="sample">${L.length} 道</span></h4><table class="sheetT"><tbody>${L.map(i => `<tr><td>${esc(i.n)}${i.d ? `<br><small class="sample">${esc(i.d)}</small>` : ''}</td><td class="r">${i.pr.length > 1 ? i.pr.map(x => `${esc(x.l)} $${x.p}`).join('　') : '$' + i.pr[0].p}</td></tr>`).join('')}</tbody></table></div>`).join('')}`;
}
document.addEventListener('input', e => { if (e.target.id === 'impText') { clearTimeout(impT); impT = setTimeout(() => { impT = 0; renderImp(); }, 250); } });
document.addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.id === 'impCopy') { try { await navigator.clipboard.writeText(IMP_PROMPT); toast('指令已複製，貼到 AI 的對話框，再附上菜單照片'); } catch (er) { const ta = $('#impPrompt'); ta.hidden = false; ta.select(); toast('請長按上面的文字，全選後複製'); } return; }
  if (t.id === 'impAdd' || t.id === 'impRep') {
    if (impT) { clearTimeout(impT); impT = 0; renderImp(); } /* 剛改完就按：先重讀一次文字 */
    if (!impRes || !impRes.items.length) return;
    if (t.id === 'impRep' && !impSure) { impSure = true; t.textContent = '會刪掉現在的整份菜單，確定就再按一次'; return; }
    const r = applyImport(impRes, t.id === 'impRep');
    $('#impText').value = ''; renderImp(); $('#impbox').open = false;
    $('#mlist').scrollIntoView({ behavior: 'smooth' });
    toast(`匯入完成：新增 ${r.add} 道${r.upd ? `、更新 ${r.upd} 道` : ''}。照片和選項可以在下面每道菜補上`);
  }
});
let lastAdv = 0, lastAdvId = '', advXY = [-99, -99];
function bindOwner() {
  document.addEventListener('click', e => {
    const t = e.target.closest('button,a'); if (!t) return; const ds = t.dataset;
    if (ds.stkoff) return outSet(B(ds.stkoff), true);
    if (ds.stkon) return outSet(B(ds.stkon), false);
    if (ds.optk) { const r = optRow(ds.optk); if (!r) return renderStock(); return optSet(r.g.id, r.o, t.getAttribute('aria-pressed') !== 'true'); /* 照他看到的畫面做：別台剛標過也不會反過來 */ }
    if (ds.fok) { delete FAILM[ds.fok]; return renderOwner(); }
    if (ds.krec) { const o = O(ds.krec); if (!o || o.st !== 2) return; return change(ds.krec, x => x.st = 1, `${noT(o)} 叫回「${ST[1]}」`); }
    if (ds.kack) { delete KGONE[ds.kack]; KCHG.delete(ds.kack); return renderKds(); }
    if (ds.adv || ds.advpay) { const id = ds.adv || ds.advpay, near = Math.abs(e.clientX - advXY[0]) < 40 && Math.abs(e.clientY - advXY[1]) < 40; if (Date.now() - lastAdv < 800 && (id === lastAdvId || near)) return; lastAdv = Date.now(); lastAdvId = id; advXY = [e.clientX, e.clientY]; }
    if (ds.adv) { const o = O(ds.adv); if (!o) return; const n = Math.min(3, o.st + 1); return change(ds.adv, x => x.st = n, `${noT(o)} 改成「${ST[n]}」`); }
    if (ds.back) { const o = O(ds.back); if (!o) return; const n = Math.max(0, o.st - 1); return change(ds.back, x => x.st = n, `${noT(o)} 退回「${ST[n]}」`); }
    if (ds.paytab != null) { const ids = ORD.filter(o => o.mode === 'dine' && o.table === ds.paytab && o.st !== 4 && !o.paid && o.day <= curDay).map(o => o.id); if (!ids.length) return; return setPaid(ids, true, `${ds.paytab} 號桌已收款（${ids.length} 張單）`); }
    if (ds.payo) { const o = O(ds.payo); if (!o) return; return setPaid([o.id], true, `${noT(o)} 已收款`); }
    if (ds.advpay) { const o = O(ds.advpay); if (!o) return; return setPaid([o.id], true, `${noT(o)} 已收款，送進廚房`); } /* 也要記實收和收款方式，關帳才對 */
    if (ds.pm) { PM = ds.pm; localStorage.setItem('dd_pm', PM); return renderClose(); }
    if (t.id === 'clSave') { const r = renderClose(); if (!r) return toast('還在算今天的帳，請等一下'); if (r.drawer == null) return toast('請先填抽屜裡的現金'); const cref = db.doc(`stores/${SID}/days/${r.day}`), ck = c => c ? ['by', 'cash', 'cashN', 'other', 'otherN', 'unpaid', 'float', 'drawer'].map(k => c[k]).join() : '';
      return cref.get({ source: 'server' }).then(d => { /* 別台剛剛存過：先給他看，再按一次才換掉 */
        const c = d.exists && d.data().close; if (c && ck(c) !== ck(CLOSES[r.day])) { CLOSES[r.day] = c; renderClose(); renderReport(); toast(`${clWhen(c, r.day)} 已經有人存過（${c.by || ''}）。要換成你的數字，請再按一次`); return; }
        return cref.set({ close: { ...r, by: (USER?.email || '').toLowerCase(), at: FV.serverTimestamp() } }, { merge: true }).then(() => { CLOSES[r.day] = { ...r, by: (USER?.email || '').toLowerCase(), at: TS.fromMillis(nowS()) }; renderClose(); renderReport(); toast(`已關帳，${r.diff === 0 ? '現金剛好' : `現金${r.diff > 0 ? '多' : '少'} $${Math.abs(r.diff)}`}。紀錄在「報表」最下面`); }); }).catch(() => toast('沒存到，請檢查網路')); }
    if (ds.dco) { const [id, at] = ds.dco.split('|'); return DCD?.id === id && DCD.at === (at || 'o') ? (DCD = null, renderOwner()) : dcOpen(id, at || 'o'); }
    if (ds.dcp != null && DCD) { DCD.k = 'p'; DCD.v = +ds.dcp; return renderOwner(); }
    if (ds.dcz != null && DCD) { const i = +ds.dcz; DCD.z = DCD.z.includes(i) ? DCD.z.filter(x => x !== i) : [...DCD.z, i]; return renderOwner(); }
    if (t.hasAttribute('data-dcok') && DCD) return dcSave();
    if (t.hasAttribute('data-dcno')) { DCD = null; return renderOwner(); }
    if (ds.settle) { const o = O(ds.settle); if (!o || !owe(o)) return; const d = owe(o); return change(ds.settle, x => { if (x.st === 4) { x.paid = false; delete x.pa; } else x.pa = x.total; }, `${noT(o)} ${d > 0 ? `已補收 $${d}` : `已退 $${-d}`}`); }
    if (ds.mv) { mvNo = ds.mv; mvTo = ''; askNo = null; editNo = null; return renderOwner(); }
    if (t.hasAttribute('data-mv-no')) { mvNo = null; return renderOwner(); }
    if (ds.mvOk) { const o = O(ds.mvOk), v = String($('#mvSel')?.value || ''); if (o && !v) return toast('請先選要換到幾號桌'); mvNo = null; if (!o || v === o.table) return renderOwner(); const from = o.table; return change(ds.mvOk, x => { x.table = v; }, `${noT(o)} 從 ${from} 號桌換到 ${v} 號桌`); }
    if (ds.paid) { const o = O(ds.paid); if (!o) return; return setPaid([o.id], !o.paid, `${noT(o)} ${o.paid ? '改回還沒收款' : '已收款'}`); }
    if (ds.cancel) { askNo = ds.cancel; editNo = null; return renderOwner(); }
    if (t.hasAttribute('data-cancel-no')) { askNo = null; return renderOwner(); }
    if (ds.cancelOk) { askNo = null; const o = O(ds.cancelOk); return change(ds.cancelOk, x => { x.prevSt = x.st; x.st = 4; }, `${o ? noT(o) : ''} 已取消`); }
    if (ds.restore) { const o = O(ds.restore); return change(ds.restore, x => { x.st = x.prevSt ?? 0; delete x.prevSt; }, `${o ? noT(o) : ''} 已恢復`); }
    if (ds.editO) { editNo = ds.editO; editPrev = clone(O(editNo)); askNo = null; $('#undo').classList.remove('on'); return renderOwner(); }
    if (ds.lq) { const [id, j, d] = ds.lq.split('|'), o = O(id), l = o?.lines[+j]; if (!l) return; const no = +d > 0 && l.i && useOf(l).find(i => leftOf(i) === 0); if (no) toast(`${B(no)?.n || l.n} 今天的份數已經賣完，再加會超過，請先跟廚房確認`); const u = l.u ?? l.s / l.q; l.u = u; l.q = Math.max(0, l.q + +d); l.s = Math.round(u * l.q); o.total = dcOf(o).n; return renderOwner(); }
    if (ds.editDone) {
      const id = ds.editDone, o = O(id), prev = editPrev; editNo = null; if (!o) return renderOwner();
      if (JSON.stringify(o.lines.map(l => l.q)) === JSON.stringify(prev.lines.map(l => l.q))) { const i = ORD.findIndex(x => x.id === id); ORD[i] = prev; return renderOwner(); }
      o.lines = o.lines.filter(l => l.q > 0).map(({ u, ...l }) => l); o.edited = 1; if (!o.lines.length) { o.prevSt = o.st; o.st = 4; }
      const after = clone(o); renderOwner();
      return saveOrder(id, prev, after).then(ok => { if (ok) setUndo(`${noT(o)} 已修改，合計 $${o.total}`, () => undoOrder(id, after, prev)); });
    }
    if (t.id === 'undoB') { if (undo) { undo(); undo = null; } $('#undo').classList.remove('on'); return toast('已復原'); }
    if (t.id === 'sndtip') { unlock(); keepAwake(); setTimeout(() => ding(true), 120); $('#sndtip').hidden = true; return toast('提醒聲已開啟，有新訂單會響'); }
    if (t.id === 'alertB') { ack(); return renderOwner(); }
    if (t.id === 'snd') { sound = !sound; try { localStorage.setItem('dd-sound', sound ? '1' : '0'); } catch (e) { } unlock(); ding(sound); return renderOwner(); }
    if (t.id === 'acc' && !(STORE.accepting === false && !pauseOver())) { accAsk = !accAsk; return renderOwner(); }
    if (ds.pause != null) { accAsk = false; const m = +ds.pause; return db.doc('stores/' + SID).update({ accepting: false, pu: m ? TS.fromMillis(nowS() + m * 60000) : FV.delete() }).then(() => toast(m ? `已暫停線上接單，${m} 分鐘後自動恢復；店員點餐照常可以用` : '已暫停線上接單，記得自己按恢復；店員點餐照常可以用')).catch(() => toast('沒存到，請檢查網路')); }
    if (t.id === 'acc') { const v = true; return db.doc('stores/' + SID).update({ accepting: v, pu: FV.delete() }).then(() => toast(v ? '已恢復接單' : '已暫停線上接單，客人那邊會看到提示；店員點餐照常可以用')).catch(() => toast('沒存到，請檢查網路')); }
    if (t.id === 'signout') return auth.signOut().then(() => location.reload());
    if (t.id === 'fs') { document.documentElement.requestFullscreen?.().catch(() => { }); return; }
    if (ds.org) return orgFill(ds.org);
    if (ds.dietk) { dietK = ds.dietk; return renderDietBox(); }
    if (ds.dietm) return dietTap(ds.dietm);
    if (ds.dieto) return dietOpt(ds.dieto, ds.on);
    if (ds.orgall != null) { const L = orgOther(); if (ds.orgall && L.length) orgPut(L); orgAsk = null; return renderOrg(); }
    if (ds.paper) return printPaper(ds.paper);
    if (t.id === 'printQr') { $('#qrprint').className = ''; $('#qrprint').innerHTML = $('#qrs').innerHTML; obMark('qr'); renderOb(); return window.print(); }
    if (t.id === 'holadd') return holAdd();
    if (ds.holdel) { const [f, e] = ds.holdel.split('|'); return holSave(FV.arrayRemove(...STORE.cfg.hol.filter(h => h && h.f === f && h.t === e)), '已刪掉這段休假'); }
    if (ds.feat) return featGo(...ds.feat.split('|'));
    if (ds.ob) { obMark(ds.ob); renderOb(); return toast('好，這項完成了'); }
    if (t.id === 'copyAll') { const txt = [['時間', '單號', '方式', '顧客', '品項', '金額', '狀態'], ...ORD.map(rowCells)].map(r => r.join('\t')).join('\n'); navigator.clipboard?.writeText(txt).then(() => toast('已複製，可直接貼到試算表'), () => toast('這裡不能複製')); return; }
    if (t.id === 'csvAll') {
      t.disabled = true; t.textContent = '準備中…';
      db.collection(`stores/${SID}/orders`).where('t', '>=', TS.fromDate(new Date(dayStart(tzDay()).getTime() - 29 * 864e5))).get().then(sn => {
        const list = sn.docs.map(d => norm(d.id, d.data())).sort((a, b) => a.t - b.t);
        const u = URL.createObjectURL(new Blob([csv(list)], { type: 'text/csv' })); const a = document.createElement('a'); a.href = u; a.download = `${SID}-近30天訂單-${tzDay()}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
      }).catch(() => toast('下載失敗，請再試一次')).finally(() => { t.disabled = false; t.textContent = '下載近 30 天訂單（Excel 可開）'; });
      return;
    }
    if (t.id === 'staffadd') return saveStaff($('#staffin').value);
    if (ds.staffdel) { if (sdAsk !== ds.staffdel) { sdAsk = ds.staffdel; t.textContent = '再按一次確定移除'; setTimeout(() => { sdAsk = ''; renderStaff(); }, 4000); return; } sdAsk = ''; return saveStaff(null, ds.staffdel); }
    if (t.id === 'saveSet') {
      const v = k => $('#set-' + k).value.trim(), tb = Math.round(+v('tables'));
      if (!v('name')) return toast('請填店名'); if (!/^\d{1,2}:\d{2}$/.test(v('open')) || !/^\d{1,2}:\d{2}$/.test(v('close'))) return toast('營業時間請用 11:00 這種格式'); if (!(tb >= 0 && tb <= 200)) return toast('桌數請填 0～200');
      const pr = Math.round(+v('prep')); if (!(pr >= 1 && pr <= 60)) return toast('出餐時間請填 1～60 分鐘');
      const o2 = v('open2'), c2 = v('close2'); if ((o2 || c2) && !(okHM(o2) && okHM(c2))) return toast('第二段營業時間要兩格都填，例如 17:00 和 20:30；不需要就兩格都空白');
      const off = [...document.querySelectorAll('[data-off]')].filter(c => c.checked).map(c => +c.dataset.off); if (off.length >= 7) return toast('不能每天都公休');
      const saved = setSaving(false); return db.doc('stores/' + SID).update({ name: v('name').slice(0, 40), open: v('open'), close: v('close'), addr: v('addr').slice(0, 80), tel: v('tel').slice(0, 30), tables: tb, prep: pr, cap: Math.max(0, Math.min(99, Math.round(+v('cap')) || 0)), open2: o2, close2: c2, off, updatedAt: FV.serverTimestamp() }).then(() => { saved(); toast('店家資料已更新'); obMark('hours'); renderOb(); }).catch(e => { console.error(e); toast('沒存到，請檢查格式或網路'); });
    }
    if (t.id === 'saveLoy') {
      const need = Math.round(+$('#loy-need').value), gift = $('#loy-gift').value.trim().slice(0, 30);
      if (!(need >= 3 && need <= 30)) return toast('集滿點數請填 3～30'); if (!gift) return toast('請填集滿要送什麼');
      const on = $('#loy-on').checked, saved = setSaving(true);
      return db.doc('stores/' + SID).update({ loy: { on: on ? 1 : 0, need, gift }, updatedAt: FV.serverTimestamp() }).then(() => { saved(); toast(on ? '集點卡已開啟，客人結帳時會看到' : '集點設定已儲存（目前關閉）'); }).catch(e => { console.error(e); toast('沒存到，請檢查網路'); });
    }
    if (t.id === 'loyFind') return loyFind();
    if (ds.loy) return loyAct(ds.loy);
    if (setClick(t, ds) || partClick(t, ds)) return;
    if (ds.mdel) { const m = STORE.menu.find(x => x.id === ds.mdel); if (!m) return; return editMenu(() => { STORE.menu = STORE.menu.filter(x => x !== m); }, `已刪除 ${m.n}`); }
    if (ds.mrf) { openRf = openRf === ds.mrf ? null : ds.mrf; return renderMenuAdmin(); }
    if (ds.mopt) { openOpt = openOpt === ds.mopt ? null : ds.mopt; return renderMenuAdmin(); }
    if (ds.mpic) { picFor = ds.mpic; $('#picIn').value = ''; return $('#picIn').click(); }
    if (ds.mpicdel) { return dropPic(ds.mpicdel).then(() => toast('照片已移除')).catch(() => toast('沒刪到，請檢查網路')); }
    if (ds.mmove) { /* 同一個分類裡，跟前一道或後一道對調 */
      const [id, d] = ds.mmove.split('|'), m = STORE.menu.find(x => x.id === id), c = m && catsOf().find(c => inCat(m, c)); if (!c) return;
      const L = STORE.menu.filter(x => inCat(x, c)), o = L[L.indexOf(m) + +d]; if (!o) return;
      return editMenu(() => { const i = STORE.menu.indexOf(m), j = STORE.menu.indexOf(o); STORE.menu[i] = o; STORE.menu[j] = m; }, `${m.n} 已往${+d < 0 ? '前' : '後'}移`);
    }
    if (ds.cmove) { const [id, d] = ds.cmove.split('|'); return editMenu(() => { const i = STORE.cats.findIndex(c => c.id === id), j = i + +d; if (i < 0 || j < 0 || j >= STORE.cats.length) return false; const [c] = STORE.cats.splice(i, 1); STORE.cats.splice(j, 0, c); }, '已調整分類順序'); }
    if (ds.cdel) { const c = STORE.cats.find(x => x.id === ds.cdel); if (!c) return; if (STORE.menu.some(m => m.c === c.id)) return toast(`「${c.n}」裡還有菜，先把它們改到別的分類`); if (STORE.cats.length <= 1) return toast('至少要留一個分類'); return editMenu(() => { STORE.cats = STORE.cats.filter(x => x !== c); }, `已刪除分類 ${c.n}`); }
    if (t.id === 'ncatB') { const n = $('#ncat').value.trim(); if (!n) { toast('請填分類名稱'); return $('#ncat').focus(); } if (STORE.cats.length >= 30) return toast('分類最多 30 個'); $('#ncat').value = ''; return editMenu(() => { STORE.cats.push({ id: 'c' + uid36(), n: n.slice(0, 20) }); }, `已新增分類 ${n}`); }
    if (t.id === 'ngB') { if (STORE.groups.length >= 40) return toast('選項最多 40 組'); const nid = 'g' + uid36(); openG.add(nid); return editMenu(() => { STORE.groups.push({ id: nid, n: '新的選項', m: 0, o: [{ n: '選項一', p: 0 }, { n: '選項二', p: 0 }] }); }, '已新增一組選項，記得改名字'); }
    if (ds.gdel) { const g = GR[ds.gdel]; if (!g) return; return editMenu(() => { STORE.groups = STORE.groups.filter(x => x.id !== g.id); STORE.menu.forEach(m => { m.gs = (m.gs || []).filter(x => x !== g.id); }); }, `已刪除選項「${g.n}」`); }
    if (ds.oadd) { const g = GR[ds.oadd]; if (!g) return; if (g.o.length >= 20) return toast('一組最多 20 個選項'); return editMenu(() => { g.o.push({ n: '新選項', p: 0 }); }, null); }
    if (ds.odel) { const [gid, i] = ds.odel.split('|'), g = GR[gid], o = optAt(g, i, ds.on); if (!g || g.o.length <= 1) return; if (!o) { toast('這個選項剛剛被別台改過，畫面已更新，請再按一次'); return renderMenuAdmin(); } return editMenu(() => { g.o.splice(g.o.indexOf(o), 1); }, `已移除「${g.n}」的一個選項`); }
    if (t.id === 'nadd') {
      const n = $('#nn').value.trim(), p = Math.round(+$('#np').value);
      if (!n) { toast('請填品名'); return $('#nn').focus(); } if (!(p > 0)) { toast('請填價格'); return $('#np').focus(); }
      if (STORE.menu.length >= 150) return toast('菜單最多 150 道');
      const c = $('#nc').value, m = { id: 'u' + uid36(), c, n: n.slice(0, 40), d: $('#nd').value.trim().slice(0, 80), p, gs: [] };
      const same = STORE.menu.filter(x => x.c === c && x.gs && x.gs.length); if (same.length) m.gs = [...same[same.length - 1].gs];
      ['#nn', '#np', '#nd'].forEach(s => $(s).value = '');
      openOpt = m.id;
      return editMenu(() => { STORE.menu.push(m); }, `已新增 ${n}${m.gs.length ? '（選項沿用同分類的菜）' : ''}`);
    }
  });
  document.addEventListener('input', e => { if (e.target.id === 'stq') { stq = e.target.value.trim().toLowerCase(); renderStock(); } });
  document.addEventListener('input', e => { const t = e.target; if (!t.dataset || !t.dataset.tr) return; const l = t.dataset.tr, k = t.dataset.k; TRD.set(l + k, { l, k, v: t.value }); clearTimeout(i18nT); i18nT = setTimeout(saveI18n, 600); });
  document.addEventListener('change', e => { if (e.target.dataset?.tr) saveI18n(); });
  document.addEventListener('change', async e => {
    const t = e.target, ds = t.dataset;
    if (ds.stk) { const m = B(ds.stk), v = t.value.trim(); if (!m) return; if (v !== '' && !(+v >= 0)) return renderStock(); if (flagOut(m) && v !== '') { if (STAFF) return outSet(m, false); m.out = 0; delete m.outD; menuChanged(); } return setLeft(m.id, v === '' ? null : +v); }
    if (t.name === 'bell') { const v = +t.value; return cfgSave({ bell: v }, ['客人不能按叫店員了', '客人可以按「加水、餐具」「請店員過來」', '客人也可以按「我要結帳」'][v]); }
    if (t.id === 'sdc') return cfgSave({ sdc: t.checked ? 1 : 0 }, t.checked ? '店員可以打折和招待了' : '只有老闆可以打折和招待');
    if (t.name === 'flow') { const v = ['auto', 'confirm', 'pay'].includes(t.value) ? t.value : 'auto'; return db.doc('stores/' + SID).update({ flow: v, updatedAt: FV.serverTimestamp() }).then(() => { toast({ auto: '已改成：下單直接進廚房', confirm: '已改成：店員接單才進廚房', pay: '已改成：收款後才進廚房' }[v]); obMark('flow'); renderOb(); }).catch(e => { console.error(e); toast('沒存到，請檢查網路'); renderSettings(); }); }
    if (t.id === 'picIn') {
      const f = t.files && t.files[0], id = picFor; if (!f || !id) return;
      if (!/^image\//.test(f.type)) return toast('請選一張照片');
      toast('照片處理中…');
      try { await savePic(id, await shrink(f)); toast('照片已更新'); } catch (err) { console.error(err); toast('照片沒傳上去，換一張試試'); }
      return;
    }
    if (ds.cf) { const c = STORE.cats.find(x => x.id === ds.cid); const v = t.value.trim().slice(0, 20); if (!c) return; if (!v) { t.value = c.n; return; } t.value = v; return editMenu(() => { c.n = v; }, `分類改名為 ${v}`); }
    if (ds.gf) { const g = GR[ds.gid]; if (!g) return; if (ds.gf === 'm') return editMenu(() => { g.m = t.checked ? 1 : 0; }, `「${g.n}」改成${t.checked ? '可多選' : '單選'}`); if (ds.gf === 'd') return editMenu(() => { if (t.checked) g.d = 1; else delete g.d; }, `「${g.n}」${t.checked ? '會預設選第一個' : '改成客人一定要自己選'}`); const v = t.value.trim().slice(0, 20); if (!v) { t.value = g.n; return; } t.value = v; return editMenu(() => { g.n = v; }, `選項改名為 ${v}`); }
    if (ds.of) { const g = GR[ds.gid], o = optAt(g, ds.oi, ds.on); if (!o) { toast('這個選項剛剛被別台改過，畫面已更新，請再改一次'); return renderMenuAdmin(); } if (ds.of === 'x') { const on = t.checked; t.checked = oOut(o); return optSet(ds.gid, o, on); } if (ds.of === 'p') { const v = Math.round(+t.value); if (!(v >= 0)) { t.value = o.p; return; } t.value = v; return editMenu(() => { o.p = v; }, `${o.n} 加價改成 $${v}`); } const v = t.value.trim().slice(0, 20); if (!v) { t.value = o.n; return; } t.value = v; t.closest('.gorow').querySelectorAll('[data-on]').forEach(x => { x.dataset.on = v; }); return editMenu(() => { if (oOut(o)) o.x = sday(); /* 售完是用名字記的，改名時一起帶過去 */ o.n = v; }, `選項改成 ${v}`); }
    if (setChange(t, ds) || partChange(t, ds)) return;
    if (ds.rf) { const i = ds.rf.indexOf('|'), m = B(ds.rf.slice(0, i)), k = ds.rf.slice(i + 1); if (!m) return; return editMenu(() => { let L = rfOf(m).filter(x => x !== k); if (t.checked) { if (k.startsWith('c:')) L = L.filter(x => !(x.startsWith('m:') && B(x.slice(2))?.c === k.slice(2))); L.push(k); } m.rf = L; }, `${m.n} 推薦給：${t.checked ? '已加入' : '已拿掉'}`); }
    if (ds.mg) { const [id, gid] = ds.mg.split('|'), m = STORE.menu.find(x => x.id === id); if (!m) return; return editMenu(() => { m.gs = t.checked ? [...new Set([...(m.gs || []), gid])].filter(x => GR[x]) : (m.gs || []).filter(x => x !== gid); m.gs.sort((a, b) => STORE.groups.findIndex(g => g.id === a) - STORE.groups.findIndex(g => g.id === b)); }, null); }
    if (!ds.mf) return;
    const m = STORE.menu.find(x => x.id === ds.id); if (!m) return;
    const f = ds.mf;
    if (f === 'p') { const v = Math.round(+t.value); if (!(v >= 0)) { t.value = m.p; return; } t.value = v; return editMenu(() => { m.p = v; }, `${m.n} 改成 $${v}`); }
    if (f === 'beef' || f === 'pork') { const v = orgClean(t.value); t.value = v; if (v === (m[f] || '')) return; return editMenu(() => { m[f] = v; }, `${m.n} 的${f === 'beef' ? '牛肉' : '豬肉'}產地${v ? '改成 ' + v : '清掉了'}`); }
    if (f === 'out') return outSet(m, t.checked);
    if (f === 'rec') { if (t.checked) openRf = m.id; return editMenu(() => { m.rec = t.checked ? 1 : 0; }, `${m.n} ${t.checked ? '加入' : '移出'}加購推薦`); }
    if (f === 'c') return editMenu(() => { m.c = t.value; }, `${m.n} 移到「${STORE.cats.find(c => c.id === t.value)?.n || ''}」`);
    const v = t.value.trim(); if (f === 'n' && !v) { t.value = m.n; return; }
    t.value = v; return editMenu(() => { m[f] = v.slice(0, f === 'n' ? 40 : 80); }, `已修改 ${m.n}`);
  });
}
function outSet(m, on) { if (!on && flagOut(m)) { if (STAFF) return toast('這道是老闆在菜單裡關掉的，請老闆恢復'); m.out = 0; delete m.outD; menuChanged(); } return setLeft(m.id, on ? -1 : null); }
/* 店家查客人點數、兌換、補點、刪除 */
let LQ = null;
async function loyFind() {
  const ph = $('#loy-q').value; if (!okPhone(ph)) { toast('請輸入正確的手機號碼'); return $('#loy-q').focus(); }
  const k = await lkey(ph);
  try { const d = await db.doc(`stores/${SID}/pts/${k}`).get(); LQ = { k, p: d.exists ? Math.max(0, Math.round(+d.data().p || 0)) : 0, has: d.exists, tail: digits(ph).slice(-3), ask: false }; }
  catch (e) { console.error(e); return toast('查詢失敗，請檢查網路'); }
  renderLoyAdmin();
}
function renderLoyAdmin() {
  const ly = LOY() || { need: Math.round(+(STORE.loy || {}).need) || 10, gift: '' }, el = $('#loyres'); if (!LQ) { el.innerHTML = ''; return; }
  el.innerHTML = `<div class="loyc"><div class="mh"><b>尾號 ${esc(LQ.tail)} 的客人：${LQ.p} 點</b></div>${dots(Math.min(LQ.p, ly.need), ly.need)}
    <p class="sample">${LQ.has ? (LQ.p >= ly.need ? `已集滿，可以兌換${esc(ly.gift)}` : `再 ${ly.need - LQ.p} 點可以兌換`) : '這支手機還沒有集點紀錄'}</p>
    <div class="acts" style="justify-content:flex-start;flex-wrap:wrap"><button class="btn sm" data-loy="redeem"${LQ.p >= ly.need ? '' : ' disabled'}>兌換（扣 ${ly.need} 點）</button><button class="btn ghost sm" data-loy="add">補 1 點</button>${LQ.has ? (LQ.ask ? '<button class="btn sm" data-loy="delok">確定刪除</button><button class="btn ghost sm" data-loy="delno">不要刪</button>' : '<button class="lnk red" data-loy="del">刪除這位客人的點數</button>') : ''}</div></div>`;
}
async function loyAct(a) {
  if (!LQ) return; const ly = LOY() || { need: Math.round(+(STORE.loy || {}).need) || 10 }, ref = db.doc(`stores/${SID}/pts/${LQ.k}`);
  if (a === 'del') { LQ.ask = true; return renderLoyAdmin(); }
  if (a === 'delno') { LQ.ask = false; return renderLoyAdmin(); }
  try {
    if (a === 'redeem') { if (LQ.p < ly.need) return; await ref.set({ p: FV.increment(-ly.need), t: FV.serverTimestamp(), r: FV.increment(1) }, { merge: true }); LQ.p -= ly.need; toast('已兌換，記得把贈品給客人'); }
    if (a === 'add') { await ref.set({ p: FV.increment(1), t: FV.serverTimestamp() }, { merge: true }); LQ.p++; LQ.has = true; toast('已補 1 點'); }
    if (a === 'delok') { await ref.delete(); LQ = { ...LQ, p: 0, has: false, ask: false }; toast('已刪除這位客人的點數'); }
  } catch (e) { console.error(e); toast('沒存到，請檢查網路'); }
  renderLoyAdmin();
}
/* 老闆在「店家資料」管理店員名單 */
function renderStaff() { const el = $('#stafflist'); if (!el || !ACL) return; renderFeat(); el.innerHTML = ACL.staff.map(m => `<div class="lk"><span>${esc(m)}</span><button class="lnk red" data-staffdel="${esc(m)}">移除</button></div>`).join('') || '<p class="sample">還沒有店員帳號。</p>'; }
async function saveStaff(add, del) {
  const v = String(add || del || '').trim().toLowerCase();
  if (add != null) { if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return toast('請填店員的 Gmail，例如 name@gmail.com'); if (ACL.owners.includes(v)) return toast('這個信箱已經是店主了'); if (ACL.staff.includes(v)) return toast('這個信箱已經加過了'); if (ACL.staff.length >= 20) return toast('店員最多 20 位'); }
  try { await db.doc('acl/' + SID).update({ staff: add != null ? FV.arrayUnion(v) : FV.arrayRemove(v) }); ACL.staff = add != null ? [...ACL.staff, v] : ACL.staff.filter(x => x !== v); if (add != null) $('#staffin').value = ''; renderStaff(); toast(add != null ? `已加入 ${v}` : `已移除 ${v}`); } catch (e) { console.error(e); toast('沒存到，請檢查網路'); }
}
function gate(title, text, err = '') {
  if (/\bLine\//i.test(navigator.userAgent) || /FBAN|FBAV|Instagram/i.test(navigator.userAgent)) text += '\n\n你現在是在 LINE／FB／IG 裡面打開的，Google 不允許在這裡登入。請按右上角的「⋯」，選「用預設瀏覽器開啟」（或 Chrome、Safari），再登入一次。';
  only('#gate'); $('#gateT').textContent = title; $('#gateP').textContent = text; $('#gateErr').textContent = err;
  $('#gateOut').hidden = !USER; $('#gateIn').hidden = !!USER;
}
$('#bstart').addEventListener('click', () => { unlock(); bVoice = true; $('#bstart').hidden = true; say('叫號聲音已開啟'); });
$('#gateIn').addEventListener('click', () => { unlock(); auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()).catch(e => { $('#gateErr').textContent = e.code === 'auth/popup-closed-by-user' ? '' : '登入沒有成功，請再試一次'; }); });
$('#gateOut').addEventListener('click', () => auth.signOut());

/* 後台分頁：一次只看一個區塊，不用一直往下滑 */
const SEC2TAB = { obox: 'orders', 'sec-orders': 'orders', 'sec-sheet': 'orders', 'sec-pay': 'pay', 'sec-report': 'report', 'sec-menu': 'menu', 'sec-loy': 'loy', 'sec-qr': 'qr', 'sec-set': 'set' };
function setTab(t, target) {
  if (STAFF && (t === 'report' || t === 'qr' || t === 'set')) { t = 'orders'; target = null; }
  if (document.body.dataset.tab !== 'all') document.body.dataset.tab = t;
  document.querySelectorAll('.views a').forEach(a => { if (SEC2TAB[a.getAttribute('href').slice(1)] === t) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  try { history.replaceState(null, '', location.pathname + location.search + '#' + (target || 'sec-' + t)); } catch (e) { }
  const el = target && target !== 'sec-' + t && document.getElementById(target);
  if (el) el.scrollIntoView(); else scrollTo(0, 0);
}
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#sec-"]'); if (!a || !document.body.classList.contains('boss')) return;
  const id = a.getAttribute('href').slice(1); if (!SEC2TAB[id]) return;
  e.preventDefault(); setTab(SEC2TAB[id], id);
});
function bootOwner() {
  document.body.classList.add(VIEW === 'kitchen' ? 'kitchen' : VIEW === 'board' ? 'board' : 'boss');
  if ($('#impPrompt')) $('#impPrompt').value = IMP_PROMPT;
  if (VIEW === 'admin') { const h = location.hash.slice(1); setTab(SEC2TAB[h] || 'orders', SEC2TAB[h] ? h : null); }
  let started = false, migrated = false;
  auth.onAuthStateChanged(async u => {
    USER = u;
    if (!u) return gate('店家登入', '請用店家的 Google 帳號登入，才能看到訂單。');
    const ok = await loadAcl();
    if (!ok) return gate('這個帳號沒有權限', `你登入的是 ${u.email}，它還沒有加進這家店。店員請把這個信箱給老闆，老闆在後台「店家資料」的「店員帳號」加進去就可以用；老闆請換成開店時登記的帳號。`);
    if (started) return; started = true;
    db.doc('stores/' + SID).onSnapshot(d => {
      if (!d.exists) { only('#missing'); return; }
      const fresh = !STORE, keep = dirty && STORE ? mParts(STORE) : null;
      STORE = normStore(d.data()); fixPause();
      { const sv = mParts(STORE); if (keep) useMenu(MBASE ? merge3(MBASE, keep, sv) : keep); MBASE = sv; }
      if (STORE._legacy && !STAFF && VIEW !== 'kitchen' && !migrated) { migrated = true; MENU_PUSH().catch(e => console.error(e)); }
      baseT = STORE.name + (VIEW === 'kitchen' ? ' 廚房' : ' 後台'); if (!NEW.size) document.title = baseT;
      storeHero();
      if (VIEW === 'kitchen') { only('#kds'); $('#kname').textContent = STORE.name; }
      else if (VIEW === 'board') { only('#board'); $('#bname').textContent = STORE.name; if (!$('#bqr').innerHTML) $('#bqr').innerHTML = qrSvg(link(SID)); }
      else { only('#store'); $('#posLink').href = link(SID, '&v=pos'); softMenu(); renderSettings(); renderQr(); renderPaper(); }
      renderOwner();
      if (fresh) { if (VIEW !== 'board') { hbBeat(); setInterval(hbBeat, 120000); watchCalls(); } keepAwake(); setInterval(() => { $('#sndtip').hidden = !sound || !!(ac && ac.state === 'running'); }, 1500); bindOwner(); subscribeOrders(); if (VIEW === 'admin') { if (!STAFF) loadReport(); else { $('#tabMenu').textContent = '今天供應'; setTab(document.body.dataset.tab || 'orders'); } renderStaff(); watchPics(() => renderMenuAdmin()); } setInterval(() => { if (VIEW === 'kitchen') renderKds(); if (VIEW === 'board') renderBoard(); pushWait(); }, 30000); }
    });
  });
}

/* =====================================================================
   平台管理（給你自己用：開新店家、設定店主）
   ===================================================================== */
function bootPlatform() {
  document.body.classList.add('plat');
  hero(CFG.brand || '點餐平台', '平台管理', '');
  auth.onAuthStateChanged(async u => {
    USER = u;
    if (!u) return gate('平台管理登入', '請用平台管理員的 Google 帳號登入。');
    let ok = false;
    try { ok = (await db.doc('admins/' + u.email.toLowerCase()).get()).exists; } catch (e) { ok = false; }
    if (!ok) return gate('這個帳號不是平台管理員', `你登入的是 ${u.email}。第一次使用時，請在 Firebase 主控台的 admins 集合新增一份以這個信箱為名稱的文件。`);
    IS_ADMIN = true; only('#plat'); loadStores();
  });
  $('#plat').addEventListener('click', async e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.id === 'signout2') return auth.signOut().then(() => location.reload());
    if (t.id === 'pAdd') {
      const id = $('#p-id').value.trim().toLowerCase(), name = $('#p-name').value.trim(), owners = $('#p-owners').value.split(/[\s,，]+/).map(s => s.trim().toLowerCase()).filter(Boolean);
      if (!/^[a-z0-9-]{3,30}$/.test(id)) return toast('店家代號請用 3～30 個小寫英文、數字或 -');
      if (!name) return toast('請填店名'); if (!owners.length || owners.some(x => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x))) return toast('請填正確的店主 Gmail');
      const ref = db.doc('stores/' + id);
      try {
        if ((await ref.get()).exists) return toast('這個代號已經有人用了');
        const b = db.batch();
        const base = (TPL[$('#p-tpl').value] || TPL.noodle)();
        b.set(ref, { name: name.slice(0, 40), open: '11:00', close: '20:30', addr: '', tel: '', tables: 10, accepting: true, menu: base.menu.map(({ g, ...m }) => m), cats: base.cats, groups: base.groups, ...(base.sets ? { sets: base.sets } : {}), hot: [], hotDay: '', updatedAt: FV.serverTimestamp() });
        b.set(db.doc('acl/' + id), { owners });
        await b.commit(); ['#p-id', '#p-name', '#p-owners'].forEach(s => $(s).value = ''); toast(`已開好 ${name}`); loadStores();
      } catch (err) { console.error(err); toast('建立失敗：' + (err.code || '')); }
    }
    if (t.dataset.own) {
      const id = t.dataset.own, inp = document.querySelector(`[data-owners="${CSS.escape(id)}"]`);
      const owners = inp.value.split(/[\s,，]+/).map(s => s.trim().toLowerCase()).filter(Boolean);
      if (!owners.length) return toast('至少要有一位店主');
      db.doc('acl/' + id).set({ owners }, { merge: true }).then(() => toast('店主名單已更新')).catch(() => toast('更新失敗'));
    }
  });
}
async function loadStores() {
  const snap = await db.collection('stores').get();
  const rows = await Promise.all(snap.docs.map(async d => { let owners = []; try { owners = (await db.doc('acl/' + d.id).get()).data()?.owners || []; } catch (e) { } return { id: d.id, ...d.data(), owners }; }));
  $('#plist').innerHTML = rows.map(s => `<div class="ps"><div class="psh"><b>${esc(s.name)}</b><code>${esc(s.id)}</code><span class="pill">${s.accepting === false ? '暫停接單' : '接單中'}</span><span class="sample">${(s.menu || []).length} 道菜</span></div>
    <div class="lk"><span>客人</span><a href="${esc(link(s.id))}" target="_blank" rel="noopener">${esc(link(s.id))}</a></div>
    <div class="lk"><span>店家後台</span><a href="${esc(link(s.id, '&v=admin'))}" target="_blank" rel="noopener">${esc(link(s.id, '&v=admin'))}</a></div>
    <div class="pown"><input data-owners="${esc(s.id)}" value="${esc(s.owners.join(', '))}" aria-label="${esc(s.name)} 店主信箱"><button class="btn ghost sm" data-own="${esc(s.id)}">更新店主</button></div></div>`).join('') || '<p class="none">還沒有店家，從上面開第一家。</p>';
}

/* =====================================================================
   首頁
   ===================================================================== */
/* 介紹頁功能卡片的小圖示（自己畫的線條圖） */
const LICONS = ['M6 16V11a6 6 0 0 1 12 0v5l2 2H4z M10 20a2 2 0 0 0 4 0','M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z M8.5 12l2.5 2.5 4.5-5','M4 7h9 M17 7h3 M4 17h3 M11 17h9 M17 7a2 2 0 1 1-4 0a2 2 0 1 1 4 0 M11 17a2 2 0 1 1-4 0a2 2 0 1 1 4 0','M4 11h16v2a7 7 0 0 1-7 7h-2a7 7 0 0 1-7-7z M2 11h20 M9 8c0-2 2-2 2-4 M14 8c0-2 2-2 2-4','M9 11a4 4 0 1 0 0-8a4 4 0 0 0 0 8z M2 21a7 7 0 0 1 14 0 M19 8v6 M16 11h6','M9 14L4 9l5-5 M4 9h10a6 6 0 0 1 0 12h-3','M3 5h18v12H3z M8 21h8 M12 17v4','M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18z M12 7v5l3 2','M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18z M3 12h18 M12 3c3 3 3 15 0 18 M12 3c-3 3-3 15 0 18','M3 19L8 5l5 14 M5 14h6 M14 19l3.5-9 3.5 9 M15.5 16h4','M3 6h18v12H3z M7.5 12h.01 M12 12h.01 M16.5 12h.01','M4 5h16v11H9l-5 4z M8 10h8','M9 11a3 3 0 1 0 0-6a3 3 0 0 0 0 6 M3 19c0-3 2.5-5 6-5s6 2 6 5 M16 5.5a3 3 0 0 1 0 5.5 M17.5 14.2c2 .6 3.5 2.300 3.500 4.800','M6 16V11a6 6 0 0 1 12 0v5l1.500 2h-15z M10 21h4 M12 5V3','M5 19c0-9 5-14 14-14 0 9-5 14-14 14z M5 19l7-7','M9 6h11 M9 12h11 M9 18h11 M3.5 6l1.2 1.2 2-2.2 M3.5 12l1.2 1.2 2-2.2 M3.5 18l1.2 1.2 2-2.2','M3 8h18v11H3z M3 8l3-4h12l3 4 M15 13.5h3','M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18z M12 8v8 M8 12h8','M5 20v-8 M12 20V5 M19 20v-5 M3 20h18','M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h2v2h-2z M18 18h2v2h-2z M14 19h2 M19 14v2','M6 11h12v9H6z M8 11V8a4 4 0 0 1 8 0v3','M3 11h11a5.500 5.500 0 0 1-11 0z M5 19h7 M17 9h4l-.6 10h-2.800z M18 9V5h2','M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18 M12 7v5l3.500 2','M4 12V4h8l8 8-8 8z M8 8h.01'];
function bootLanding() {
  document.body.classList.add('land');
  hero(CFG.brand || '點餐平台', '', '小吃店、麵店的手機點餐系統・不抽成・不綁約');
  $('#shopN2').innerHTML = '尖峰不用喊單，<br>客人點完還想再來';
  const lh = $('#landing .lhero'); if (lh) { const btn = lh.querySelector('.lbtns'), desc = lh.querySelector('p:not(.kick):not(.lbtns)'); desc.className = 'ldesc'; $('#addr').after(desc, btn); lh.remove(); }
  $('#big').innerHTML = '<figure class="phone hphone"><img src="img/shot-menu.webp" width="540" height="1169" alt="客人手機上的點餐畫面"></figure>'; $('#big').classList.add('ph');
  document.querySelectorAll('#landing .feat > div').forEach((d, i) => { if (LICONS[i] && !d.querySelector('.fi')) d.insertAdjacentHTML('afterbegin', `<i class="fi" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="${LICONS[i]}"/></svg></i>`); });
  only('#landing');
  document.querySelectorAll('.demoLink').forEach(a => a.href = link(CFG.demoStore || 'demo'));
}
function bootLegal(v) {
  document.body.classList.add('land');
  hero(CFG.brand || '點餐平台', v === 'privacy' ? '隱私權政策' : '服務條款', '');
  only('#legal');
  document.querySelectorAll('#legal article').forEach(a => { a.hidden = a.id !== 'lg-' + v; });
  document.title = (v === 'privacy' ? '隱私權政策' : '服務條款') + '｜' + (CFG.brand || '點餐平台');
}

document.querySelectorAll('.brand').forEach(e => { e.textContent = CFG.brand || e.textContent; });
if (VIEW === 'platform') bootPlatform();
else if (VIEW === 'privacy' || VIEW === 'terms') bootLegal(VIEW);
else if (!SID) bootLanding();
else if (VIEW === 'admin' || VIEW === 'kitchen' || VIEW === 'board') bootOwner();
else if (VIEW === 'pos') bootPos();
else bootCustomer();
})();
