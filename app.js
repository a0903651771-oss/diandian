/* 線上點餐平台：客人點餐、店家後台、廚房畫面、平台管理 */
(() => {
'use strict';
const CFG = window.APP_CONFIG || {};
const Q = new URLSearchParams(location.search);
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
const toMs = t => t && t.toMillis ? t.toMillis() : (typeof t === 'number' ? t : Date.now());
const toMin = s => { const [a, b] = String(s || '0:0').split(':').map(Number); return (a || 0) * 60 + (b || 0); };
const money = n => '$' + Math.round(n || 0).toLocaleString();
const base = location.origin + location.pathname;
const link = (sid, extra = '') => `${base}?s=${encodeURIComponent(sid)}${extra}${EMU ? '&emu=1' : ''}`;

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
 {id:'n2',c:'noodle',n:'番茄牛肉麵',d:'整顆牛番茄熬湯，酸甜順口',p:190,g:'noodle',out:1,a:{t:'bowl',a:'#d8502e',b:'#f1d08a',c:'#7a2e14'}},
 {id:'n3',c:'noodle',n:'麻醬乾麵',d:'芝麻醬加烏醋，拌開就香',p:70,tag:'人氣',g:'dry',a:{t:'bowl',a:'#b8773a',b:'#f1d08a',c:'#8a5a2b',dry:1}},
 {id:'n4',c:'noodle',n:'榨菜肉絲麵',d:'清湯底，榨菜脆、肉絲嫩',p:90,g:'noodle',a:{t:'bowl',a:'#e2bd72',b:'#f8e6b0',c:'#b98f45'}},
 {id:'r1',c:'rice',n:'滷肉飯',d:'肥瘦三比七，滷汁淋滿整碗',p:40,tag:'人氣',g:'rice',a:{t:'rice',a:'#7a3a17',c:'#f5c542'}},
 {id:'r2',c:'rice',n:'炸雞腿飯',d:'現炸雞腿配三樣季節小菜',p:130,g:'plate',a:{t:'plate',a:'#c9782d',c:'#5aa04a'}},
 {id:'r3',c:'rice',n:'蝦仁蛋炒飯',d:'粒粒分明，蝦仁給好給滿',p:110,g:'plate',a:{t:'plate',a:'#f0c75a',c:'#f08a6a',fr:1}},
 {id:'s1',rec:1,c:'side',n:'燙青菜',d:'當日時蔬，淋肉燥',p:40,g:'side',a:{t:'small',a:'#4f9a3c',c:'#7a3a17',k:'veg'}},
 {id:'s2',rec:1,c:'side',n:'滷蛋',d:'滷汁浸一整晚',p:15,a:{t:'small',a:'#8a4a1e',c:'#f5c542',k:'egg'}},
 {id:'s3',c:'side',n:'海帶豆干',d:'冷盤，蒜香微辣',p:35,g:'side',a:{t:'small',a:'#34502a',c:'#a8763e',k:'kelp'}},
 {id:'s4',c:'side',n:'皮蛋豆腐',d:'嫩豆腐配醬油膏、柴魚片',p:45,a:{t:'small',a:'#f4efe0',c:'#3a2a1a',k:'tofu'}},
 {id:'t1',rec:1,c:'soup',n:'貢丸湯',d:'新竹貢丸，撒芹菜末',p:35,a:{t:'bowl',a:'#e9dcc0',c:'#bfa57a',ball:1}},
 {id:'t2',c:'soup',n:'酸辣湯',d:'豆腐、筍絲、蛋花，白胡椒夠味',p:45,a:{t:'bowl',a:'#a5612b',c:'#f3d36b',egg:1}},
 {id:'d1',rec:1,c:'drink',n:'冬瓜茶',d:'自家熬煮冬瓜磚',p:30,g:'drink',a:{t:'cup',a:'#b8742c'}},
 {id:'d2',rec:1,c:'drink',n:'古早味紅茶',d:'焦糖香，大杯',p:30,g:'drink',a:{t:'cup',a:'#8a3d12'}},
 {id:'d3',c:'drink',n:'無糖豆漿',d:'每天早上現磨',p:30,g:'ice',a:{t:'cup',a:'#efe3c8'}}
];
const ST=['新訂單','製作中','可取餐','已完成','已取消'];
const NEXT=['接單','做好了','已取餐',''];


const DART = { noodle: { t: 'bowl', a: '#c2702f', b: '#f1d08a', c: '#7a3a17' }, rice: { t: 'rice', a: '#7a3a17', c: '#f5c542' }, side: { t: 'small', a: '#4f9a3c', c: '#7a3a17', k: 'veg' }, soup: { t: 'bowl', a: '#e9dcc0', c: '#bfa57a', ball: 1 }, drink: { t: 'cup', a: '#b8742c' } };
const GN = [['noodle', '湯麵：麵條、份量、辣度、加料'], ['dry', '乾麵：份量、辣度、加料'], ['rice', '飯：大小碗、加蛋'], ['plate', '便當：飯量、加蛋'], ['side', '辣度'], ['drink', '甜度和冰塊'], ['ice', '冰的或溫的'], ['', '不用選']];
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
const pic = m => { const d = DART[m.c] || DART.noodle, s = safeArt(m.a); return art(s ? { ...d, ...s } : d); };

/* ---------- 共用 ---------- */
let STORE = null;
let tt = 0;
function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('on'), 1900); }
function show(s) { $(s).classList.add('open'); $('#bd').classList.add('on'); $(s).scrollTop = 0; }
function hide() { ['#opt', '#done', '#cart', '#up'].forEach(s => $(s).classList.remove('open')); $('#bd').classList.remove('on'); }
const wide = () => matchMedia('(min-width:960px)').matches;
function only(...ids) { ['#landing', '#shop', '#store', '#kds', '#plat', '#gate', '#missing'].forEach(s => { $(s).hidden = !ids.includes(s); }); }
let ac = null;
function unlock() { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state !== 'running') ac.resume(); } catch (e) { } }
function ding(on = true) { if (!on || !ac) return; try { const t = ac.currentTime + .05;[[880, 0], [1320, .16], [880, .55], [1320, .71]].forEach(([f, d]) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime(.35, t + d + .02); g.gain.exponentialRampToValueAtTime(.001, t + d + .4); o.connect(g); g.connect(ac.destination); o.start(t + d); o.stop(t + d + .45); }); } catch (e) { } }
addEventListener('pointerdown', unlock, true);

function hero(name, sub1, sub2) {
  $('#logoC').textContent = (name || '點')[0]; $('#shopN1').textContent = name; $('#shopN2').textContent = name;
  $('#hours').textContent = sub1 || ''; $('#addr').textContent = sub2 || '';
  document.title = name;
  if (!$('#big').innerHTML) $('#big').innerHTML = svg(`<g class="steam"><path d="M44 30q-6-8 0-14t0-14"/><path d="M62 28q-6-8 0-14t0-14"/><path d="M80 30q-6-8 0-14t0-14"/></g><g transform="translate(0 30)">${art(DEFMENU[0].a).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g>`, '0 0 120 120');
}
function isOpen(d = new Date()) { const m = d.getHours() * 60 + d.getMinutes(); return m >= toMin(STORE.open) && m < toMin(STORE.close); }
function slots() {
  const O = toMin(STORE.open), CL = toMin(STORE.close);
  const d = new Date(); let m = d.getHours() * 60 + d.getMinutes() + 20; m = Math.ceil(m / 15) * 15; let day = '';
  if (m < O + 15) m = O + 15; if (m > CL) { day = '明天 '; m = O + 15; }
  const out = []; for (; m <= CL && out.length < 24; m += 15) out.push(day + pad(Math.floor(m / 60)) + ':' + pad(m % 60));
  return out.length ? out : [day + STORE.open];
}
function storeHero() {
  hero(STORE.name, `${STORE.open}–${STORE.close}`, [STORE.addr, STORE.tel].filter(Boolean).join(' · '));
  const o = isOpen(); $('#open').className = 'stat' + (o ? '' : ' off'); $('#open span').textContent = o ? '營業中' : '休息中，可先預約';
}

/* =====================================================================
   客人點餐
   ===================================================================== */
const CK = 'dd-' + SID;
let S = { mode: 'dine', table: '1', pick: '', name: '', phone: '', note: '', cart: [], mine: [] };
let D = null, editAt = -1, q = '', upFor = '';
const trk = {}, subs = {}, lastSt = {};
const B = id => STORE && STORE.menu.find(m => m.id === id);
const saveC = () => { try { localStorage.setItem(CK, JSON.stringify(S)); } catch (e) { } };
const unit = l => { const m = B(l.id); if (!m) return 0; let p = +m.p || 0; (G[m.g] || []).forEach(g => { const v = l.ch[g.n]; g.o.forEach(([n, pr]) => { if (g.m ? (v || []).includes(n) : v === n) p += pr; }); }); return p; };
const HIDE = ['一般', '正常', '正常冰'];
const optTxt = l => { const m = B(l.id); if (!m) return ''; return (G[m.g] || []).flatMap(g => { const v = l.ch[g.n]; return g.m ? (v || []) : [v]; }).filter(v => v && !HIDE.includes(v)).join('、'); };
const count = () => S.cart.reduce((a, l) => a + l.q, 0);
const total = () => S.cart.reduce((a, l) => a + unit(l) * l.q, 0);
const defCh = m => Object.fromEntries((G[m.g] || []).map(g => [g.n, g.m ? [] : g.o[0][0]]));
const recs = () => STORE.menu.filter(m => m.rec && !m.out && !S.cart.some(l => l.id === m.id)).slice(0, 4);

function modeLine() {
  if (S.mode === 'dine') return `內用 · ${esc(S.table)} 號桌`;
  const s = slots(); return `外帶自取 · ${S.pick && s.includes(S.pick) ? '預約 ' + esc(S.pick) : '最快 ' + s[0]}可取餐`;
}
function renderHeroC() {
  storeHero();
  document.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === S.mode));
  $('#modeinfo').innerHTML = modeLine();
  $('#paused').hidden = STORE.accepting !== false;
}
function hotItems() { return (Array.isArray(STORE.hot) ? STORE.hot : []).map(h => ({ m: STORE.menu.find(m => m.n === h.n && !m.out), q: +h.q || 0 })).filter(x => x.m).slice(0, 3); }
function renderMenu() {
  const hot = q ? [] : hotItems();
  $('#cats').innerHTML = (hot.length ? '<a href="#c-hot" data-k="hot">熱銷</a>' : '') + C.map(([k, n]) => STORE.menu.some(m => m.c === k) ? `<a href="#c-${k}" data-k="${k}">${n}</a>` : '').join('');
  const inCart = {}; S.cart.forEach(l => inCart[l.id] = (inCart[l.id] || 0) + l.q);
  const hit = m => !q || (m.n + (m.d || '')).includes(q);
  const card = m => `<button class="item" data-id="${esc(m.id)}"${m.out ? ' disabled' : ''}><span><b>${esc(m.n)}</b>${m.tag ? `<i class="tag">${esc(m.tag)}</i>` : ''}<small>${esc(m.d)}</small><span class="pr">$${+m.p || 0}${m.out ? ' · 今日售完' : ''}</span></span><span>${pic(m)}</span>${inCart[m.id] ? `<span class="badge">${inCart[m.id]}</span>` : ''}</button>`;
  const html = C.map(([k, n]) => { const items = STORE.menu.filter(m => m.c === k && hit(m)); if (!items.length) return ''; return `<section class="cat" id="c-${k}" data-k="${k}"><h2>${n}</h2><div class="grid">${items.map(card).join('')}</div></section>`; }).join('');
  const hotH = hot.length ? `<section class="cat" id="c-hot" data-k="hot"><h2>本店熱銷<span class="hotnote">近 30 天實際銷量</span></h2><div class="hotrow">${hot.map((x, i) => `<button class="item hotc" data-id="${esc(x.m.id)}"><span class="rank">${i + 1}</span>${pic(x.m)}<b>${esc(x.m.n)}</b><small>賣出 ${x.q} 份</small><span class="pr">$${+x.m.p || 0}</span></button>`).join('')}</div></section>` : '';
  $('#menu').innerHTML = (hotH + html) || (q ? `<p class="none">找不到「${esc(q)}」，換個關鍵字試試。</p>` : '<p class="none">店家還沒有放菜單。</p>');
  spy();
}
let io = null;
function spy() {
  io?.disconnect();
  io = new IntersectionObserver(es => { es.forEach(e => { if (e.isIntersecting) document.querySelectorAll('#cats a').forEach(a => a.classList.toggle('on', a.dataset.k === e.target.dataset.k)); }); }, { rootMargin: '-70px 0px -60% 0px' });
  document.querySelectorAll('.cat').forEach(s => io.observe(s));
}
function renderCart() {
  S.cart = S.cart.filter(l => B(l.id));
  const n = count(), t = total(), s = slots(), paused = STORE.accepting === false;
  $('#bar').hidden = !n;
  $('#barbtn').innerHTML = `<span class="n">${n}</span><span>查看購物車</span><span>$${t}</span>`;
  const who = S.mode === 'dine'
    ? `<label for="table">桌號</label><select id="table">${Array.from({ length: Math.max(1, STORE.tables || 1) }, (_, i) => `<option${String(i + 1) === S.table ? ' selected' : ''}>${i + 1}</option>`).join('')}</select>`
    : `<label for="pick">取餐時間</label><select id="pick">${s.map((x, i) => `<option value="${x}"${x === S.pick ? ' selected' : ''}>${i ? x : '最快 ' + x}</option>`).join('')}</select>
      <label for="cname">取餐人</label><input id="cname" autocomplete="name" maxlength="30" placeholder="例如 王先生" value="${esc(S.name)}">
      <label for="cphone">手機</label><input id="cphone" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" placeholder="0912-345-678" value="${esc(S.phone)}">`;
  const rc = n ? recs() : [];
  $('#cart').innerHTML = `<div class="sh"><h2>購物車</h2><button class="x" data-close aria-label="關閉">×</button></div>
    <div class="seg" style="margin:6px 0 4px" role="group" aria-label="用餐方式"><button data-mode="dine" aria-pressed="${S.mode === 'dine'}">內用</button><button data-mode="take" aria-pressed="${S.mode === 'take'}">外帶自取</button></div>
    ${n ? S.cart.map((l, i) => { const m = B(l.id), o = optTxt(l); return `<div class="line"><div><b>${esc(m.n)}</b>${o ? `<small>${esc(o)}</small>` : ''}${l.nt ? `<small>備註：${esc(l.nt)}</small>` : ''}${m.out ? '<small style="color:var(--red)">剛賣完了，請移除</small>' : ''}<button class="edit" data-edit="${i}">修改</button></div>
      <div class="r">$${unit(l) * l.q}<div class="step"><button data-dec="${i}" aria-label="減少">−</button><b>${l.q}</b><button data-inc="${i}" aria-label="增加">+</button></div></div></div>`; }).join('')
      : `<div class="empty">${pic(STORE.menu[0] || DEFMENU[0])}<p>還沒點餐，從菜單挑一樣吧。</p></div>`}
    ${rc.length ? `<div class="upstrip"><div class="cap" style="margin:0 0 8px">再加一點？</div><div class="chips">${rc.map(m => `<button class="chip" data-up="${esc(m.id)}">＋ ${esc(m.n)}<small>$${+m.p || 0}</small></button>`).join('')}</div></div>` : ''}
    ${who}
    <label for="onote">給店家的備註</label><textarea id="onote" maxlength="300" placeholder="例如 不要香菜、餐具兩副">${esc(S.note)}</textarea>
    <div class="tot"><span>合計</span><span>$${t}</span></div>
    <div class="pay">付款方式：${S.mode === 'dine' ? '用餐後櫃檯結帳' : '取餐時付款'}</div>
    <div class="err" id="err">${paused ? '店家目前暫停接單，請稍後再試。' : ''}</div>
    <button class="btn" id="send"${n && !paused ? '' : ' disabled'}>送出訂單 $${t}</button>`;
}
function openItem(id, at = -1) {
  const m = B(id); if (!m || m.out) return; editAt = at;
  D = at >= 0 ? clone(S.cart[at]) : { id, q: 1, nt: '', ch: defCh(m) };
  drawItem(); show('#opt');
}
function drawItem() {
  const m = B(D.id), gs = G[m.g] || [];
  $('#opt').innerHTML = `<div class="sh" style="justify-content:flex-end"><button class="x" data-close aria-label="關閉">×</button></div>
    <div class="ohead"><div><h2 style="font-size:26px;font-weight:900">${esc(m.n)}</h2><p>${esc(m.d)}</p><p style="color:var(--ink);font-weight:700">$${+m.p || 0}</p></div>${pic(m)}</div>
    ${gs.map((g, gi) => `<div class="grp"><h3>${g.n}<small>${g.m ? '可多選' : '必選一項'}</small></h3><div class="chips">${g.o.map(([n, p]) => { const on = g.m ? D.ch[g.n].includes(n) : D.ch[g.n] === n; return `<button class="chip" data-g="${gi}" data-v="${n}" aria-pressed="${on}">${n}${p ? `<small>+$${p}</small>` : ''}</button>`; }).join('')}</div></div>`).join('')}
    <div class="grp"><label for="inote">單品備註</label><input id="inote" maxlength="60" placeholder="例如 湯分開裝" value="${esc(D.nt)}"></div>
    <div class="foot"><div class="step"><button data-dq="-1" aria-label="減少">−</button><b>${D.q}</b><button data-dq="1" aria-label="增加">+</button></div>
    <button class="btn" id="add">${editAt >= 0 ? '更新' : '加入購物車'} $${unit(D) * D.q}</button></div>`;
}
function addQuick(id) { const m = B(id); if (!m || m.out) return; const ch = defCh(m), k = JSON.stringify([id, ch, '']); const f = S.cart.find(l => JSON.stringify([l.id, l.ch, l.nt]) === k); if (f) f.q++; else S.cart.push({ id, ch, q: 1, nt: '', up: 1 }); saveC(); renderMenu(); renderCart(); }
function drawUp() {
  const c = STORE.menu.filter(m => m.rec && !m.out).slice(0, 4);
  $('#up').innerHTML = `<div class="sh"><h2>要不要加點？</h2><button class="x" data-close aria-label="關閉">×</button></div>
    <p class="sample" style="margin:0">${esc(upFor)} 已經放進購物車。很多客人會順便加這些：</p>
    <div class="ups">${c.map(m => { const inC = S.cart.some(l => l.id === m.id); return `<div class="upc">${pic(m)}<span><b>${esc(m.n)}</b><span class="pr">$${+m.p || 0}</span></span><button class="btn${inC ? ' ghost' : ''} sm" data-up="${esc(m.id)}"${inC ? ' disabled' : ''}>${inC ? '已加入' : '＋ 加入'}</button></div>`; }).join('')}</div>
    <div class="row2" style="margin-top:8px"><button class="btn ghost" data-close>繼續看菜單</button><button class="btn" id="upGo">去結帳 $${total()}</button></div>`;
}
function trackHTML(m) {
  const st = trk[m.id] ?? 0, lab = LAB[m.mode] || LAB.dine;
  if (st === 4) return '<p class="tmsg go">這張訂單已取消，有問題請找店員。</p>';
  const msg = ['店家已收到，正在確認', '廚房正在做你的餐點', m.mode === 'take' ? `可以來拿了，報單號 ${esc(m.no)} 就可以` : '餐點正在送到你的桌上', '謝謝光臨，歡迎再來'][st];
  return `<ol class="trk">${lab.map((x, i) => `<li class="${i < st ? 'done' : i === st ? 'now' : ''}">${x}</li>`).join('')}</ol><p class="tmsg${st === 2 ? ' go' : ''}">${msg}</p>`;
}
function renderMine() {
  S.mine = (S.mine || []).filter(m => m.day === tzDay());
  S.mine.forEach(m => {
    if (!subs[m.id]) subs[m.id] = db.doc(`stores/${SID}/orders/${m.id}`).onSnapshot(d => { if (d.exists) { trk[m.id] = d.data().st; renderMine(); } }, () => { });
    const st = trk[m.id];
    if (st != null) { if (lastSt[m.id] != null && lastSt[m.id] < 2 && st === 2) { ding(); toast(m.mode === 'take' ? `${m.no} 可以取餐了！` : `${m.no} 的餐點來了`); } lastSt[m.id] = st; }
  });
  $('#mine').innerHTML = S.mine.map(m => `<div class="mine"><div class="mh"><b>我的訂單 ${esc(m.no)}</b><button class="x" data-unmine="${esc(m.id)}" aria-label="不再顯示這張訂單">×</button></div>${trackHTML(m)}</div>`).join('');
  document.querySelectorAll('[data-track]').forEach(e => { const m = S.mine.find(x => x.id === e.dataset.track); if (m) e.innerHTML = trackHTML(m); });
}
async function send() {
  const err = $('#err'), btn = $('#send');
  if (!S.cart.length || STORE.accepting === false) return;
  unlock();
  const gone = S.cart.map(l => B(l.id)).find(m => m.out);
  if (gone) { err.textContent = `${gone.n} 剛賣完了，請先移除`; return; }
  if (S.mode === 'take') {
    if (!S.name.trim()) { err.textContent = '請填取餐人的稱呼'; $('#cname')?.focus(); return; }
    if (!/^[0-9\-\s+]{8,20}$/.test(S.phone.trim())) { err.textContent = '請填正確的手機號碼'; $('#cphone')?.focus(); return; }
  }
  const s = slots(), day = tzDay();
  const base = {
    mode: S.mode, table: S.mode === 'dine' ? String(S.table).slice(0, 6) : '', pickL: S.mode === 'take' ? (S.pick && s.includes(S.pick) ? S.pick : s[0]) : '',
    name: S.mode === 'take' ? S.name.trim().slice(0, 30) : '', phone: S.mode === 'take' ? S.phone.trim().slice(0, 20) : '', note: S.note.trim().slice(0, 300), st: 0, day,
    lines: S.cart.map(l => ({ n: B(l.id).n, o: [optTxt(l), l.nt ? '備註：' + l.nt : ''].filter(Boolean).join('、').slice(0, 160), q: l.q, s: unit(l) * l.q, up: l.up ? 1 : 0 })),
    total: total()
  };
  btn.disabled = true; btn.textContent = '送出中…';
  const cref = db.doc(`stores/${SID}/counters/${day}`), oref = db.collection(`stores/${SID}/orders`).doc();
  let no = '';
  try {
    await db.runTransaction(async tx => {
      const c = await tx.get(cref); const n = c.exists ? (c.data().n || 0) + 1 : 1;
      no = 'A' + String(n).padStart(3, '0');
      if (c.exists) tx.update(cref, { n }); else tx.set(cref, { n });
      tx.set(oref, { ...base, no, t: FV.serverTimestamp() });
    });
  } catch (e) {
    console.error(e);
    err.textContent = STORE.accepting === false ? '店家剛剛暫停接單了。' : '送出失敗，請再按一次，或直接跟店員點餐';
    btn.disabled = false; btn.textContent = `送出訂單 $${total()}`; return;
  }
  const o = { ...base, no, id: oref.id };
  S.cart = []; S.note = '';
  S.mine = [{ id: o.id, no, mode: o.mode, pickL: o.pickL, table: o.table, day }, ...(S.mine || []).filter(m => m.id !== o.id)].slice(0, 5);
  trk[o.id] = 0; saveC();
  renderMenu(); renderCart();
  $('#done').innerHTML = `<div class="sh" style="justify-content:flex-end"><button class="x" data-close aria-label="關閉">×</button></div>
    <div class="center"><div class="ok">✓</div><div>訂單已送出</div><div class="no">${esc(no)}</div>
    <p style="margin:6px 0 0">${o.mode === 'dine' ? `${esc(o.table)} 號桌，餐點做好會直接送到桌邊` : `請在 ${esc(o.pickL)} 到店取餐，報單號 ${esc(no)} 就可以`}</p>
    <p style="margin:2px 0 0;font-weight:900;font-size:20px">合計 $${o.total}</p></div>
    <div data-track="${esc(o.id)}"></div><p class="sample center" style="margin:0">進度會自動更新，關掉後也可以在菜單上方看到。</p>
    <div class="row2"><button class="btn ghost" data-close>繼續點餐</button></div>`;
  hide(); renderMine(); show('#done');
}
function bindCustomer() {
  document.addEventListener('click', e => {
    const t = e.target.closest('button,a'); if (!t) return; const ds = t.dataset;
    if (t.matches('.item')) return openItem(ds.id);
    if (ds.mode) { S.mode = ds.mode; saveC(); renderHeroC(); return renderCart(); }
    if (t.hasAttribute('data-close')) return hide();
    if (t.id === 'barbtn') return show('#cart');
    if (ds.g != null) { const g = G[B(D.id).g][+ds.g], v = ds.v; if (g.m) { const a = D.ch[g.n]; D.ch[g.n] = a.includes(v) ? a.filter(x => x !== v) : [...a, v]; } else D.ch[g.n] = v; D.nt = $('#inote').value; return drawItem(); }
    if (ds.dq) { D.q = Math.max(1, Math.min(99, D.q + +ds.dq)); D.nt = $('#inote').value; return drawItem(); }
    if (t.id === 'add') {
      D.nt = $('#inote').value.trim();
      if (editAt >= 0) S.cart[editAt] = D; else { const k = JSON.stringify([D.id, D.ch, D.nt]), f = S.cart.find(l => JSON.stringify([l.id, l.ch, l.nt]) === k); if (f) f.q += D.q; else S.cart.push(D); }
      const was = editAt >= 0, m = B(D.id); hide(); saveC(); renderMenu(); renderCart();
      if (!was && ['noodle', 'rice'].includes(m.c) && recs().length) { upFor = m.n; drawUp(); return show('#up'); }
      toast(was ? '已更新' : '已加入購物車'); if (was && !wide()) show('#cart'); return;
    }
    if (ds.up) { addQuick(ds.up); if ($('#up').classList.contains('open')) drawUp(); return toast(`已加入 ${B(ds.up)?.n || ''}`); }
    if (t.id === 'upGo') { hide(); if (!wide()) show('#cart'); return; }
    if (ds.unmine) { S.mine = S.mine.filter(m => m.id !== ds.unmine); saveC(); return renderMine(); }
    if (ds.edit) { hide(); return openItem(S.cart[+ds.edit].id, +ds.edit); }
    if (ds.inc) { S.cart[+ds.inc].q = Math.min(99, S.cart[+ds.inc].q + 1); saveC(); renderMenu(); return renderCart(); }
    if (ds.dec) { const i = +ds.dec; if (--S.cart[i].q < 1) S.cart.splice(i, 1); saveC(); renderMenu(); renderCart(); if (!S.cart.length && !wide()) hide(); return; }
    if (t.id === 'send') return send();
    if (t.closest('#cats')) { e.preventDefault(); document.getElementById(t.getAttribute('href').slice(1))?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); }
  });
  document.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'q') { q = t.value.trim(); renderMenu(); }
    if (t.id === 'cname') S.name = t.value; if (t.id === 'cphone') S.phone = t.value; if (t.id === 'onote') S.note = t.value;
    if (['cname', 'cphone', 'onote'].includes(t.id)) { $('#err').textContent = ''; saveC(); }
  });
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'table') { S.table = t.value; saveC(); renderHeroC(); }
    if (t.id === 'pick') { S.pick = t.value; saveC(); renderHeroC(); }
  });
  $('#bd').addEventListener('click', hide);
  addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
}
function bootCustomer() {
  try { const l = JSON.parse(localStorage.getItem(CK)); if (l && Array.isArray(l.cart)) S = { ...S, ...l }; } catch (e) { }
  const tq = Q.get('t'); if (tq) { S.table = String(tq).replace(/[^\w-]/g, '').slice(0, 6) || '1'; S.mode = 'dine'; saveC(); }
  document.body.classList.add('cust');
  let first = true;
  db.doc('stores/' + SID).onSnapshot(d => {
    if (!d.exists) { only('#missing'); return; }
    STORE = d.data(); STORE.menu = Array.isArray(STORE.menu) ? STORE.menu : [];
    only('#shop'); renderHeroC(); renderMenu(); renderCart(); renderMine();
    if (first) { first = false; bindCustomer(); }
  }, e => { console.error(e); only('#missing'); });
}

/* =====================================================================
   店家後台與廚房畫面
   ===================================================================== */
let ORD = [], NEW = new Set(), sound = true, editNo = null, editPrev = null, askNo = null, undo = null, ut = 0, tf = 0, baseT = '', ordUnsub = null, curDay = '', USER = null, IS_ADMIN = false;
try { sound = localStorage.getItem('dd-sound') !== '0'; } catch (e) { }
const O = id => ORD.find(o => o.id === id);
function alertNew(L) { L.forEach(o => NEW.add(o.id)); ding(sound); clearInterval(tf); let k = 0; tf = setInterval(() => { document.title = (k++ % 2) ? baseT : `（${NEW.size}）新訂單`; }, 1000); showAlert(); }
function showAlert() { const a = $('#alert'); if (!NEW.size) { a.hidden = true; return; } $('#alertT').textContent = `新訂單 ${ORD.filter(o => NEW.has(o.id)).map(o => o.no).join('、')} 進來了`; a.hidden = false; }
function ack() { NEW.clear(); clearInterval(tf); document.title = baseT; $('#alert').hidden = true; }
function setUndo(msg, fn) { undo = fn; $('#undoT').textContent = msg; $('#undo').classList.add('on'); clearTimeout(ut); ut = setTimeout(() => $('#undo').classList.remove('on'), 6000); }
const ORDER_FIELDS = o => ({ st: o.st, lines: o.lines, total: o.total, edited: o.edited ? 1 : FV.delete(), prevSt: o.prevSt != null ? o.prevSt : FV.delete() });
function commit(o) { db.doc(`stores/${SID}/orders/${o.id}`).update(ORDER_FIELDS(o)).catch(e => { console.error(e); toast('沒存到，請檢查網路'); }); }
function change(id, f, msg) {
  const o = O(id); if (!o) return; const prev = clone(o); f(o); NEW.delete(id); if (!NEW.size) ack(); else showAlert(); commit(o); renderOwner();
  setUndo(msg, () => { const i = ORD.findIndex(x => x.id === id); if (i >= 0) { ORD[i] = prev; commit(prev); renderOwner(); } });
}
function rowCells(o) { return [hm(o.t), o.no, o.mode === 'dine' ? `內用 ${o.table}桌` : `外帶 ${o.pickL}`, o.mode === 'take' ? `${o.name} ${o.phone}` : '—', o.lines.map(l => `${l.n}×${l.q}`).join('、'), '$' + o.total, ST[o.st]]; }
function sheetHTML(list) {
  const h = ['時間', '單號', '方式', '顧客', '品項', '金額', '狀態'];
  return `<table class="sheetT"><tr><th></th>${h.map((_, i) => `<th>${'ABCDEFG'[i]}</th>`).join('')}</tr><tr><td>1</td>${h.map(x => `<td>${x}</td>`).join('')}</tr>${list.map((o, i) => `<tr><td>${i + 2}</td>${rowCells(o).map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table>`;
}
function renderOwner() {
  if (VIEW === 'kitchen') return renderKds();
  const L = ORD, A = L.filter(o => o.st !== 4);
  $('#snd').textContent = `提醒聲音：${sound ? '開' : '關'}`;
  $('#acc').textContent = STORE.accepting === false ? '目前暫停接單（按這裡恢復）' : '接單中（按這裡暫停）';
  $('#acc').className = 'btn sm' + (STORE.accepting === false ? '' : ' ghost');
  $('#stats').innerHTML = `<div><b>${A.length}</b><span>今日訂單</span></div><div><b>${money(A.reduce((a, o) => a + o.total, 0))}</b><span>今日營業額</span></div><div><b>${A.filter(o => o.st < 2).length}</b><span>待處理</span></div><div><b>${money(A.reduce((a, o) => a + o.lines.reduce((b, l) => b + (l.up ? l.s : 0), 0), 0))}</b><span>加購推薦帶來</span></div>`;
  $('#ocards').innerHTML = L.map(o => {
    const ed = editNo === o.id, id = esc(o.id);
    return `<article class="oc s${o.st}${NEW.has(o.id) ? ' new' : ''}"><div class="och"><b>${esc(o.no)}</b><span class="pill">${o.mode === 'dine' ? `內用 ${esc(o.table)} 號桌` : `外帶 ${esc(o.pickL)} 取`}</span>${o.edited ? '<span class="pill">已修改</span>' : ''}<span class="pill s${o.st}">${ST[o.st]}</span></div>
    ${o.mode === 'take' ? `<div class="who">${esc(o.name)} · ${esc(o.phone)}</div>` : ''}
    <ul>${o.lines.map((l, j) => `<li><span>${esc(l.n)} ×${l.q}${l.o ? ` <small>${esc(l.o)}</small>` : ''}</span>${ed ? `<span class="step"><button data-lq="${id}|${j}|-1" aria-label="減少">−</button><b>${l.q}</b><button data-lq="${id}|${j}|1" aria-label="增加">+</button></span>` : `<span>$${l.s}</span>`}</li>`).join('')}</ul>
    ${o.note ? `<div class="nt">備註：${esc(o.note)}</div>` : ''}
    ${askNo === o.id ? `<div class="ask"><p>確定要取消 ${esc(o.no)} 嗎？記得另外通知客人。</p><div class="acts" style="justify-content:flex-start"><button class="btn sm" data-cancel-ok="${id}">確定取消</button><button class="btn ghost sm" data-cancel-no>不要取消</button></div></div>` : ''}
    <div class="ocf"><span><b>$${o.total}</b> <span class="sample">${hm(o.t)} 下單</span></span><span class="acts">${ed ? `<button class="btn" data-edit-done="${id}">完成修改</button>` : o.st === 4 ? `<button class="btn ghost" data-restore="${id}">恢復訂單</button>` : `${o.st > 0 ? `<button class="btn ghost" data-back="${id}">退回上一步</button>` : ''}${o.st < 3 ? `<button class="btn${o.st ? ' ghost' : ''}" data-adv="${id}">${NEXT[o.st]}</button>` : ''}`}</span></div>
    ${!ed && o.st < 3 && askNo !== o.id ? `<div class="more"><button class="lnk" data-edit-o="${id}">修改品項</button><button class="lnk red" data-cancel="${id}">取消訂單</button></div>` : ''}</article>`;
  }).join('') || '<p class="none">今天還沒有訂單。</p>';
  $('#gsheet').innerHTML = sheetHTML(L);
  renderReport(false);
  showAlert();
}
function renderMenuAdmin() {
  $('#mlist').innerHTML = C.map(([k, n]) => {
    const L = STORE.menu.filter(m => m.c === k); if (!L.length) return '';
    return `<div class="mcat"><h3>${n}</h3>${L.map(m => { const id = esc(m.id); return `<div class="mrow"><input data-mf="n" data-id="${id}" maxlength="40" value="${esc(m.n)}" aria-label="品名"><input data-mf="p" data-id="${id}" type="number" min="0" inputmode="numeric" value="${+m.p || 0}" aria-label="${esc(m.n)} 價格"><label class="sw"><input type="checkbox" data-mf="out" data-id="${id}"${m.out ? ' checked' : ''}>售完</label><label class="sw"><input type="checkbox" data-mf="rec" data-id="${id}"${m.rec ? ' checked' : ''}>推薦加購</label><button class="lnk red" data-mdel="${id}">刪除</button><input class="d" data-mf="d" data-id="${id}" maxlength="80" value="${esc(m.d)}" placeholder="一句話介紹（可不填）" aria-label="${esc(m.n)} 介紹"></div>`; }).join('')}</div>`;
  }).join('') || '<p class="none">還沒有菜色，從上面新增第一道。</p>';
}
function renderSettings() {
  ['name', 'open', 'close', 'addr', 'tel', 'tables'].forEach(k => { const e = $('#set-' + k); if (e && document.activeElement !== e) e.value = STORE[k] ?? ''; });
  $('#links').innerHTML = [['客人點餐（外帶、社群貼文用）', link(SID)], ['店家後台', link(SID, '&v=admin')], ['廚房出餐畫面', link(SID, '&v=kitchen')]].map(([n, u]) => `<div class="lk"><span>${n}</span><a href="${esc(u)}" target="_blank" rel="noopener">${esc(u)}</a></div>`).join('');
}
function qrSvg(text) { const qr = qrcode(0, 'M'); qr.addData(text); qr.make(); return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); }
function renderQr() {
  const n = Math.min(STORE.tables || 0, 60);
  const cards = [{ t: '外帶點餐', u: link(SID) }, ...Array.from({ length: n }, (_, i) => ({ t: `${i + 1} 號桌`, u: link(SID, `&t=${i + 1}`) }))];
  $('#qrs').innerHTML = cards.map(c => `<div class="qcard"><b class="qn">${esc(STORE.name)}</b><div class="qimg">${qrSvg(c.u)}</div><b class="qt">${esc(c.t)}</b><span>手機掃碼點餐・免下載</span></div>`).join('');
}
const MENU_PUSH = () => db.doc('stores/' + SID).update({ menu: STORE.menu, updatedAt: FV.serverTimestamp() });
let mt = 0;
function menuChanged() { renderMenuAdmin(); clearTimeout(mt); mt = setTimeout(() => MENU_PUSH().then(() => toast('菜單已更新')).catch(e => { console.error(e); toast('菜單沒存到，請檢查網路'); }), 500); }

/* 報表：近 7 天營業額、熱銷、尖峰時段；順便每天更新一次客人看到的「熱銷」 */
let HIST = null;
async function loadReport() {
  const today = dayStart(tzDay()), since = new Date(today.getTime() - 29 * 864e5);
  try { HIST = (await db.collection(`stores/${SID}/orders`).where('t', '>=', TS.fromDate(since)).where('t', '<', TS.fromDate(today)).get()).docs.map(d => norm(d.id, d.data())); }
  catch (e) { console.error(e); $('#rep').innerHTML = '<p class="none">報表讀取失敗。</p>'; return; }
  renderReport(true);
}
function renderReport(pushHot) {
  if (!HIST || VIEW === 'kitchen') return;
  const docs = HIST.concat(ORD).filter(o => o.st !== 4);
  const days = Array.from({ length: 7 }, (_, i) => tzDay(new Date(Date.now() - (6 - i) * 864e5)));
  const byDay = Object.fromEntries(days.map(d => [d, 0])); docs.forEach(o => { if (o.day in byDay) byDay[o.day] += o.total; });
  const mx = Math.max(1, ...Object.values(byDay));
  const items = {}; docs.forEach(o => o.lines.forEach(l => { items[l.n] = (items[l.n] || 0) + l.q; }));
  const top = Object.entries(items).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const hours = Array(24).fill(0); docs.forEach(o => hours[new Date(o.t).getHours()]++);
  const peak = hours.map((c, h) => [h, c]).filter(x => x[1]).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const wk = days.reduce((a, d) => a + byDay[d], 0);
  $('#rep').innerHTML = `<div class="rgrid"><div><h3>近 7 天營業額 <b class="rv">${money(wk)}</b></h3>${days.map(d => `<div class="bar"><span>${d.slice(5).replace('-', '/')}</span><i style="width:${(byDay[d] / mx * 100).toFixed(1)}%"></i><em>${money(byDay[d])}</em></div>`).join('')}</div>
    <div><h3>近 30 天熱銷</h3>${top.length ? `<ol class="toplist">${top.map(([n, c]) => `<li><span>${esc(n)}</span><b>${c} 份</b></li>`).join('')}</ol>` : '<p class="none">還沒有資料</p>'}
    <h3 style="margin-top:18px">最忙的時段</h3>${peak.length ? `<p class="peak">${peak.map(([h, c]) => `${h}:00–${h + 1}:00（${c} 張）`).join('、')}</p>` : '<p class="none">還沒有資料</p>'}</div></div>`;
  const today = tzDay();
  if (pushHot && STORE.hotDay !== today) db.doc('stores/' + SID).update({ hot: top.map(([n, c]) => ({ n: String(n).slice(0, 40), q: c })), hotDay: today }).catch(() => { });
}
/* 訂單資料可能被人亂塞，讀進來時先整理成安全的格式 */
function norm(id, x) {
  const n = v => Number.isFinite(+v) ? +v : 0;
  const lines = (Array.isArray(x.lines) ? x.lines : []).slice(0, 60).map(l => ({ n: String(l?.n ?? '').slice(0, 40), o: String(l?.o ?? '').slice(0, 160), q: Math.max(0, Math.round(n(l?.q))), s: n(l?.s), up: l?.up ? 1 : 0 }));
  const o = { id, no: String(x.no ?? '').slice(0, 8), day: String(x.day ?? ''), t: toMs(x.t), st: [0, 1, 2, 3, 4].includes(x.st) ? x.st : 0, mode: x.mode === 'take' ? 'take' : 'dine', table: String(x.table ?? ''), pickL: String(x.pickL ?? ''), name: String(x.name ?? ''), phone: String(x.phone ?? ''), note: String(x.note ?? ''), lines, total: n(x.total) };
  if (x.edited) o.edited = 1; if (x.prevSt != null) o.prevSt = x.prevSt;
  return o;
}
function csv(list) { const rows = [['日期', '時間', '單號', '方式', '桌號/取餐', '顧客', '電話', '品項', '金額', '狀態', '備註'], ...list.map(o => [o.day, hm(o.t), o.no, o.mode === 'dine' ? '內用' : '外帶', o.mode === 'dine' ? o.table : o.pickL, o.name, o.phone, o.lines.map(l => `${l.n}×${l.q}`).join('、'), o.total, ST[o.st], o.note])]; return '\ufeff' + rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n'); }

function subscribeOrders() {
  ordUnsub?.(); curDay = tzDay(); let first = true;
  ordUnsub = db.collection(`stores/${SID}/orders`).where('t', '>=', TS.fromDate(dayStart(curDay))).orderBy('t', 'desc').onSnapshot(snap => {
    const nw = first ? [] : snap.docChanges().filter(c => c.type === 'added' && c.doc.data().st === 0).map(c => ({ id: c.doc.id }));
    ORD = snap.docs.map(d => norm(d.id, d.data())).map(o => o.id === editNo ? (O(editNo) || o) : o);
    first = false; if (nw.length) alertNew(nw);
    $('#live').textContent = `即時連線中 · ${hm(Date.now())} 更新`;
    renderOwner();
  }, e => { console.error(e); $('#live').textContent = '連線中斷，正在重新連線…'; });
  setInterval(() => { if (tzDay() !== curDay) { ack(); subscribeOrders(); loadReport(); } }, 60000);
}
function renderKds() {
  const L = ORD.filter(o => o.st <= 1).slice().reverse();
  $('#kgrid').innerHTML = L.map(o => {
    const mins = Math.floor((Date.now() - o.t) / 60000);
    return `<article class="kc${o.st === 0 ? ' k0' : ''}${mins >= 15 ? ' late' : ''}${NEW.has(o.id) ? ' new' : ''}"><div class="kh"><b>${esc(o.no)}</b><span>${o.mode === 'dine' ? `內用 ${esc(o.table)} 桌` : `外帶 ${esc(o.pickL)}`}</span><em>${mins} 分鐘</em></div>
      <ul>${o.lines.map(l => `<li><b>${l.q}</b><span>${esc(l.n)}${l.o ? `<small>${esc(l.o)}</small>` : ''}</span></li>`).join('')}</ul>${o.note ? `<div class="nt">${esc(o.note)}</div>` : ''}
      <button class="btn" data-adv="${esc(o.id)}">${o.st === 0 ? '開始做' : '出餐'}</button></article>`;
  }).join('') || '<p class="kempty">目前沒有要做的單</p>';
  $('#kcount').textContent = `待做 ${L.length} 張`;
  showAlert();
}
function bindOwner() {
  document.addEventListener('click', e => {
    const t = e.target.closest('button,a'); if (!t) return; const ds = t.dataset;
    if (ds.adv) { const o = O(ds.adv); if (!o) return; const n = Math.min(3, o.st + 1); return change(ds.adv, x => x.st = n, `${o.no} 改成「${ST[n]}」`); }
    if (ds.back) { const o = O(ds.back); if (!o) return; const n = Math.max(0, o.st - 1); return change(ds.back, x => x.st = n, `${o.no} 退回「${ST[n]}」`); }
    if (ds.cancel) { askNo = ds.cancel; editNo = null; return renderOwner(); }
    if (t.hasAttribute('data-cancel-no')) { askNo = null; return renderOwner(); }
    if (ds.cancelOk) { askNo = null; const o = O(ds.cancelOk); return change(ds.cancelOk, x => { x.prevSt = x.st; x.st = 4; }, `${o?.no} 已取消`); }
    if (ds.restore) { const o = O(ds.restore); return change(ds.restore, x => { x.st = x.prevSt ?? 0; delete x.prevSt; }, `${o?.no} 已恢復`); }
    if (ds.editO) { editNo = ds.editO; editPrev = clone(O(editNo)); askNo = null; $('#undo').classList.remove('on'); return renderOwner(); }
    if (ds.lq) { const [id, j, d] = ds.lq.split('|'), o = O(id), l = o?.lines[+j]; if (!l) return; const u = l.u ?? l.s / l.q; l.u = u; l.q = Math.max(0, l.q + +d); l.s = Math.round(u * l.q); o.total = o.lines.reduce((a, x) => a + x.s, 0); return renderOwner(); }
    if (ds.editDone) {
      const id = ds.editDone, o = O(id), prev = editPrev; editNo = null; if (!o) return renderOwner();
      if (JSON.stringify(o.lines.map(l => l.q)) === JSON.stringify(prev.lines.map(l => l.q))) { const i = ORD.findIndex(x => x.id === id); ORD[i] = prev; return renderOwner(); }
      o.lines = o.lines.filter(l => l.q > 0).map(({ u, ...l }) => l); o.edited = 1; if (!o.lines.length) { o.prevSt = o.st; o.st = 4; }
      commit(o); renderOwner();
      return setUndo(`${o.no} 已修改，合計 $${o.total}`, () => { const i = ORD.findIndex(x => x.id === id); if (i >= 0) { ORD[i] = prev; commit(prev); renderOwner(); } });
    }
    if (t.id === 'undoB') { if (undo) { undo(); undo = null; } $('#undo').classList.remove('on'); return toast('已復原'); }
    if (t.id === 'alertB') { ack(); return renderOwner(); }
    if (t.id === 'snd') { sound = !sound; try { localStorage.setItem('dd-sound', sound ? '1' : '0'); } catch (e) { } unlock(); ding(sound); return renderOwner(); }
    if (t.id === 'acc') { const v = STORE.accepting === false; return db.doc('stores/' + SID).update({ accepting: v }).then(() => toast(v ? '已恢復接單' : '已暫停接單，客人那邊會看到提示')).catch(() => toast('沒存到，請檢查網路')); }
    if (t.id === 'signout') return auth.signOut().then(() => location.reload());
    if (t.id === 'fs') { document.documentElement.requestFullscreen?.().catch(() => { }); return; }
    if (t.id === 'printQr') { $('#qrprint').innerHTML = $('#qrs').innerHTML; return window.print(); }
    if (t.id === 'copyAll') { const txt = [['時間', '單號', '方式', '顧客', '品項', '金額', '狀態'], ...ORD.map(rowCells)].map(r => r.join('\t')).join('\n'); navigator.clipboard?.writeText(txt).then(() => toast('已複製，可直接貼到試算表'), () => toast('這裡不能複製')); return; }
    if (t.id === 'csvAll') { const list = (HIST || []).concat(ORD); const u = URL.createObjectURL(new Blob([csv(list.sort((a, b) => a.t - b.t))], { type: 'text/csv' })); const a = document.createElement('a'); a.href = u; a.download = `${SID}-近30天訂單-${tzDay()}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); return; }
    if (t.id === 'saveSet') {
      const v = k => $('#set-' + k).value.trim(), tb = Math.round(+v('tables'));
      if (!v('name')) return toast('請填店名'); if (!/^\d{1,2}:\d{2}$/.test(v('open')) || !/^\d{1,2}:\d{2}$/.test(v('close'))) return toast('營業時間請用 11:00 這種格式'); if (!(tb >= 0 && tb <= 200)) return toast('桌數請填 0～200');
      return db.doc('stores/' + SID).update({ name: v('name').slice(0, 40), open: v('open'), close: v('close'), addr: v('addr').slice(0, 80), tel: v('tel').slice(0, 30), tables: tb, updatedAt: FV.serverTimestamp() }).then(() => toast('店家資料已更新')).catch(e => { console.error(e); toast('沒存到，請檢查格式或網路'); });
    }
    if (ds.mdel) { const i = STORE.menu.findIndex(m => m.id === ds.mdel); if (i < 0) return; const [m] = STORE.menu.splice(i, 1); menuChanged(); return setUndo(`已刪除 ${m.n}`, () => { STORE.menu.splice(i, 0, m); menuChanged(); }); }
    if (t.id === 'nadd') {
      const n = $('#nn').value.trim(), p = Math.round(+$('#np').value);
      if (!n) { toast('請填品名'); return $('#nn').focus(); } if (!(p > 0)) { toast('請填價格'); return $('#np').focus(); }
      if (STORE.menu.length >= 150) return toast('菜單最多 150 道');
      const g = $('#ng').value, m = { id: 'u' + Date.now().toString(36), c: $('#nc').value, n: n.slice(0, 40), d: $('#nd').value.trim().slice(0, 80), p }; if (g) m.g = g;
      STORE.menu.push(m); ['#nn', '#np', '#nd'].forEach(s => $(s).value = ''); menuChanged();
      return setUndo(`已新增 ${n}`, () => { STORE.menu = STORE.menu.filter(x => x.id !== m.id); menuChanged(); });
    }
  });
  document.addEventListener('change', e => {
    const t = e.target; if (!t.dataset.mf) return;
    const i = STORE.menu.findIndex(x => x.id === t.dataset.id); if (i < 0) return;
    const prev = clone(STORE.menu[i]), m = STORE.menu[i], f = t.dataset.mf;
    if (f === 'p') { const v = Math.round(+t.value); if (!(v >= 0)) { t.value = m.p; return; } m.p = v; }
    else if (f === 'out' || f === 'rec') { m[f] = t.checked ? 1 : 0; }
    else { const v = t.value.trim(); if (f === 'n' && !v) { t.value = m.n; return; } m[f] = v.slice(0, f === 'n' ? 40 : 80); }
    menuChanged();
    setUndo(f === 'rec' ? `${m.n} ${m.rec ? '加入' : '移出'}加購推薦` : f === 'out' ? `${m.n} ${m.out ? '標成售完' : '恢復供應'}` : f === 'p' ? `${m.n} 改成 $${m.p}` : `已修改 ${m.n}`, () => { const j = STORE.menu.findIndex(x => x.id === prev.id); if (j >= 0) STORE.menu[j] = prev; menuChanged(); });
  });
}
function gate(title, text, err = '') {
  only('#gate'); $('#gateT').textContent = title; $('#gateP').textContent = text; $('#gateErr').textContent = err;
  $('#gateOut').hidden = !USER; $('#gateIn').hidden = !!USER;
}
$('#gateIn').addEventListener('click', () => { unlock(); auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()).catch(e => { $('#gateErr').textContent = e.code === 'auth/popup-closed-by-user' ? '' : '登入沒有成功，請再試一次'; }); });
$('#gateOut').addEventListener('click', () => auth.signOut());

function bootOwner() {
  document.body.classList.add(VIEW === 'kitchen' ? 'kitchen' : 'boss');
  $('#nc').innerHTML = C.map(([k, n]) => `<option value="${k}">${n}</option>`).join('');
  $('#ng').innerHTML = GN.map(([k, n]) => `<option value="${k}">${n}</option>`).join('');
  let started = false;
  auth.onAuthStateChanged(async u => {
    USER = u;
    if (!u) return gate('店家登入', '請用店家的 Google 帳號登入，才能看到訂單。');
    let ok = false;
    try { ok = (await db.doc('acl/' + SID).get()).exists; } catch (e) { ok = false; }
    if (!ok) return gate('這個帳號沒有權限', `你登入的是 ${u.email}，它不是這家店的管理者。請換帳號，或請平台把這個信箱加進店主名單。`);
    if (started) return; started = true;
    db.doc('stores/' + SID).onSnapshot(d => {
      if (!d.exists) { only('#missing'); return; }
      const fresh = !STORE; STORE = d.data(); STORE.menu = Array.isArray(STORE.menu) ? STORE.menu : [];
      baseT = STORE.name + (VIEW === 'kitchen' ? ' 廚房' : ' 後台'); if (!NEW.size) document.title = baseT;
      storeHero();
      if (VIEW === 'kitchen') { only('#kds'); $('#kname').textContent = STORE.name; }
      else { only('#store'); if (document.activeElement?.dataset?.mf == null) renderMenuAdmin(); renderSettings(); renderQr(); }
      renderOwner();
      if (fresh) { bindOwner(); subscribeOrders(); if (VIEW !== 'kitchen') loadReport(); setInterval(() => VIEW === 'kitchen' && renderKds(), 30000); }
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
        b.set(ref, { name: name.slice(0, 40), open: '11:00', close: '20:30', addr: '', tel: '', tables: 10, accepting: true, menu: $('#p-sample').checked ? clone(DEFMENU) : [], hot: [], hotDay: '', updatedAt: FV.serverTimestamp() });
        b.set(db.doc('acl/' + id), { owners });
        await b.commit(); ['#p-id', '#p-name', '#p-owners'].forEach(s => $(s).value = ''); toast(`已開好 ${name}`); loadStores();
      } catch (err) { console.error(err); toast('建立失敗：' + (err.code || '')); }
    }
    if (t.dataset.own) {
      const id = t.dataset.own, inp = document.querySelector(`[data-owners="${CSS.escape(id)}"]`);
      const owners = inp.value.split(/[\s,，]+/).map(s => s.trim().toLowerCase()).filter(Boolean);
      if (!owners.length) return toast('至少要有一位店主');
      db.doc('acl/' + id).set({ owners }).then(() => toast('店主名單已更新')).catch(() => toast('更新失敗'));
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
function bootLanding() {
  document.body.classList.add('land');
  hero(CFG.brand || '點餐平台', '小店的手機點餐系統', '不抽成・不綁約・即時接單');
  only('#landing');
  $('#demoLink').href = link(CFG.demoStore || 'demo');
  $('#contact').textContent = CFG.contact ? `想導入？聯絡我們：${CFG.contact}` : '';
}

if (VIEW === 'platform') bootPlatform();
else if (!SID) bootLanding();
else if (VIEW === 'admin' || VIEW === 'kitchen') bootOwner();
else bootCustomer();
})();
