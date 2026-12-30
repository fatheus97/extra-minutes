import { cohort, personBase, fit, moving, gain, planGain, diseaseRisk, diseaseShift } from './model.js';
import { T } from './i18n.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const load = f => fetch(f).then(r => { if (!r.ok) throw new Error(f); return r.json(); });

/* ---------- stav ---------- */
const KEY = 'minuty-navic', LISTS = { smoke: 'smokes', active: 'actives', drink: 'drinks' }, NUM = { height: [120, 230], weight: [30, 300], sbp: [80, 240] };
const nav = navigator.language || 'cs';
let S = { lang: /^(cs|sk)/.test(nav) ? 'cs' : 'en', cc: /^cs|^en$/.test(nav) ? 'CZ' : (nav.split('-')[1] || 'CZ').toUpperCase(), sex: 'm', age: 35, plan: ['aerobni', 'orechy'], done: [], group: '', disease: 'cukrovka', best: '', more: false };
try { S = { ...S, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { /* bez úložiště to jede taky */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* nevadí */ } };

let D, conf, places, C;
try { [D, conf, places] = await Promise.all(['data.json', 'config.json', 'countries.json'].map(load)); }
catch (e) { document.querySelector('main').innerHTML = `<p class="band">${T[S.lang].fail}</p>`; throw e; }
if (!places.some(p => p[0] === S.cc)) S.cc = 'CZ';
const files = {};
async function setCountry(cc) {
  const iso = places.find(p => p[0] === cc)[1];
  files[iso[0]] ??= await load(`c/${iso[0]}.json`);
  C = files[iso[0]][iso]; S.cc = cc;
}

/* ---------- slova a čísla ---------- */
let t = T[S.lang], L = S.lang === 'cs' ? 0 : 1;
const fill = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k]);
const nf = (v, d = 0) => v.toLocaleString(t.loc, { minimumFractionDigits: d, maximumFractionDigits: d });
const list = a => new Intl.ListFormat(t.loc, { type: 'conjunction' }).format(a);
const unit = (n, u) => new Intl.NumberFormat(t.loc, { style: 'unit', unit: u, unitDisplay: 'long', maximumFractionDigits: 0 }).format(n);
const low = s => (/^\p{Lu}[\p{Ll} ]/u.test(s) && !/^Mediterranean/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
const placeName = cc => { try { return new Intl.DisplayNames([S.lang], { type: 'region' }).of(cc); } catch { return cc; } };
const year = n => fill(t.years[0], { n: nf(n, 1) });

function time(min) {                                 // 45 s, 7 min, 3,5 h, 12 dní
  const a = Math.abs(min);
  if (a < 1) return `${nf(Math.round(a * 60))} ${t.s}`;
  if (a < 100) return `${nf(Math.round(a))} ${t.min}`;
  if (a < 2880) return `${nf(a / 60, a < 600 ? 1 : 0)} ${t.h}`;
  return unit(Math.round(a / 1440), 'day');
}
const signed = m => (m < 0 ? '−' : '+') + time(m);
const span = y => (y >= 0.95 ? year(y) : Math.round(y * 12) >= 2 ? unit(Math.round(y * 12), 'month') : unit(Math.round(y * 365.25), 'day'));
const share = v => nf(Math.abs(v) * 100, Math.abs(v) < 0.095 ? 1 : 0) + (L ? '%' : ' %');
const pct = l => share(1 - Math.exp(l));

/* ---------- výpočet pro člověka ---------- */
const now = new Date().getFullYear();
let P;                                               // všechno spočítané pro aktuální nastavení
function compute() {
  const p = { sex: S.sex, age: S.age };
  for (const k of Object.keys(LISTS)) if (S[k]) p[k] = S[k];
  for (const k of Object.keys(NUM)) if (S[k]) p[k] = S[k];
  for (const k of ['diabetes', 'mi', 'stroke']) if (S[k]) p[k] = true; else if (S.healthy || S.diabetes || S.mi || S.stroke) p[k] = false;
  const mu = cohort(C, p.sex, p.age, now), base = personBase(p, D.factors, C.risk), move = moving(p, D.factors, C.risk);
  const items = D.items.map(i => fit(i, p)).filter(Boolean), real = i => i.days || i.hr?.logHR < 0;
  const done = items.filter(i => S.done.includes(i.id)), had = [...move, ...done.filter(i => i.hr?.logHR < 0)];
  const rows = items.filter(i => real(i) && !S.done.includes(i.id)).map(i => ({ i, g: gain(mu, p.age, base, i, had) }));
  // Míň než minuta denně je v mezích šumu, to do žebříčku nepatří.
  const good = rows.filter(r => r.g.perDay >= 1).sort((a, b) => b.g.perDay - a.g.perDay);
  const sure = r => r.i.days || r.i.hr.grade > 1;
  P = {
    p, mu, base, had, items, sure: good.filter(sure), weak: good.filter(r => !sure(r)),
    have: done.map(i => ({ i, g: real(i) && gain(mu, p.age, base, i, [...move, ...done.filter(x => x !== i && x.hr?.logHR < 0)]) })),
    zero: items.filter(i => !S.done.includes(i.id) && !good.some(r => r.i.id === i.id)).map(i => ({ i, tiny: rows.some(r => r.i.id === i.id) })),
    plan: good.filter(r => S.plan.includes(r.i.id)).map(r => r.i)
  };
}

/* ---------- vykreslení ---------- */
function hero() {
  const g = planGain(P.mu, P.p.age, P.base, P.plan, P.had);
  $('left').textContent = year(g.before);
  $('plan').innerHTML = P.plan.length
    ? `<p>${fill(t.plan, { y: esc(span(g.years)), d: esc(time(g.perDay)) })}</p><p class="mine">${fill(t.planList, { l: esc(P.plan.map(i => low(i.name[L])).join(', ')) })}</p>`
    : `<p>${t.planNone}</p>`;
  const end = S.age + g.before, plus = S.age + g.after, last = Math.round(plus);
  let h = '';
  for (let y = 0; y < last; y++) h += `<i class="${y < S.age ? '' : y < Math.round(end) ? 'r' : 'g'}">${y % 10 === 0 ? y : ''}</i>`;
  $('years').innerHTML = h;
  $('years').setAttribute('aria-label', fill(t.grid, { a: S.age, b: Math.round(g.before), c: nf(g.years, 1) }));
}

const link = s => `<a href="https://pubmed.ncbi.nlm.nih.gov/${esc(s.pmid)}/">${esc(s.a)} ${esc(s.y)}, ${esc(s.j)}</a>`;
function studies(a) {
  return '<ul>' + a.map(s => {
    const say = s.days ? fill(t.trial, { e: s.days[0], lo: s.days[1], hi: s.days[2] }) : fill(t.rr, { e: nf(s.est, 2), lo: nf(s.lo, 2), hi: nf(s.hi, 2) });
    const tags = [s.p && (s.p === -1 ? t.flip : t.power), s.full && t.full, s.auto && t.auto].filter(Boolean);
    return `<li>${link(s)}: ${say}${tags.length ? `, ${tags.join(', ')}` : ''}<q lang="en">${esc(s.q)}</q></li>`;
  }).join('') + '</ul>';
}
function detail(i, g, tiny) {
  const out = [], hr = i.hr;
  if (g) {
    out.push(fill(g.yearsLo > 0 || i.days ? t.total : t.totalWeak, { y: span(g.years), lo: span(Math.max(0, g.yearsLo)), hi: span(g.yearsHi) }) +
      (i.time ? ' ' + fill(g.perUnit > i.time ? t.net : t.loss, { t: i.time, n: time(g.perUnit - i.time) }) : ''));
    if (hr) out.push(fill(i.design === 'rct' ? t.rct : t.cohort, { p: pct(hr.raw), q: pct(hr.logHR) }));
    out.push(t['g' + (i.days ? 3 : hr.grade)]);
  } else if (hr) {
    const v = { r: nf(Math.exp(hr.raw), 2), lo: nf(Math.exp(hr.rawLo), 2), hi: nf(Math.exp(hr.rawHi), 2) };
    out.push(hr.logHR > 0 ? fill(t.harm, { p: pct(hr.raw) }) : fill(tiny ? t.tiny : t[hr.why], v));
  }
  const small = [i.contrast && fill(t.contrast, { c: esc(i.contrast[L]) }), i.found && fill(t.found, { n: nf(i.found.metas), u: nf(i.found.usable) })].filter(Boolean).join(' ');
  return `<details><summary>${i.studies.length ? t.why : t.whyNot}</summary><div class="in">${out.map(x => `<p>${x}</p>`).join('')}<p class="small">${small}</p>${i.studies.length ? studies(i.studies) : ''}</div></details>`;
}
const doBtn = (i, on) => `<button type="button" class="have" data-h="${i.id}" aria-pressed="${on}">${t.doing}</button>`;
function row({ i, g }, max) {
  const w = v => Math.max(0, Math.min(100, v / max * 72)), hi = w(g.perDayHi), lo = w(g.perDayLo);
  return `<div class="row"><input type="checkbox" id="p-${i.id}" data-p="${i.id}"${S.plan.includes(i.id) ? ' checked' : ''}>
    <label for="p-${i.id}"><b>${esc(i.name[L])}</b><span>${esc(i.dose[L])}</span></label>
    <div class="num"><b>${signed(g.perUnit)}</b><span>${esc(i.unit[L])}</span></div>
    <div class="bar" title="${fill(t.perDay, { t: time(g.perDay) })}"><i style="width:${w(g.perDay)}%"></i><u style="left:${lo}%;width:${hi - lo}%"></u></div>
    <p class="say">${esc(i.say[L])}</p>
    ${detail(i, g)}<div class="acts"><span>${t.proof[i.days ? 3 : i.hr.grade]}</span>${doBtn(i, false)}</div></div>`;
}
function rows() {
  const max = Math.max(1, ...[...P.sure, ...P.weak].map(r => r.g.perDay)), groups = new Set([...P.sure, ...P.weak].map(r => r.i.group));
  if (S.group && !groups.has(S.group)) S.group = '';
  $('chips').innerHTML = [['', t.all], ...Object.entries(D.groups).filter(([k]) => groups.has(k)).map(([k, n]) => [k, n[L]])]
    .map(([k, n]) => `<button type="button" data-g="${k}" aria-pressed="${S.group === k}">${esc(n)}</button>`).join('');
  const show = a => a.filter(r => !S.group || r.i.group === S.group).map(r => row(r, max)).join('');
  $('list').innerHTML = show(P.sure); $('weak').innerHTML = show(P.weak); $('weak-box').hidden = !$('weak').innerHTML;
  $('have-box').hidden = !P.have.length;
  $('have').innerHTML = P.have.map(({ i, g }) => `<div class="got"><b>${esc(i.name[L])}</b><span>${g && g.perDay >= 1 ? fill(t.keeps, { t: signed(g.perDay) }) : ''}</span>${doBtn(i, true)}</div>`).join('');
}
function zeros() {
  const rank = x => (x.i.hr?.logHR > 0 ? 0 : x.i.hr ? 1 : 2);
  $('zeros').innerHTML = P.zero.map((x, n) => ({ ...x, n })).sort((a, b) => rank(a) - rank(b) || a.n - b.n).map(({ i, tiny }) => {
    const harm = i.hr?.logHR > 0, g = harm && gain(P.mu, P.p.age, P.base, i, P.had);
    return `<div class="zero"><div class="n"><b>${harm ? signed(g.perUnit) : i.hr ? t.zero : '?'}</b>${harm ? `<span>${esc(i.unit[L])}</span>` : ''}</div><div><h3>${esc(i.name[L])}</h3><p>${esc(i.say[L])}</p></div>${detail(i, null, tiny)}</div>`;
  }).join('');
}

const iso3 = () => places.find(p => p[0] === S.cc)[1];
// Celoživotní riziko nemoci v zemi, posunuté podle toho, co člověk o sobě vyplnil.
function lifeRisk(d, p = P.p) {
  const raw = (d.places?.[iso3()] ?? d.inc?.[C.inc] ?? d.risk)[S.sex], get = id => D.items.find(i => i.id === id)?.dis[d.id]?.hr;
  const shift = diseaseShift(p, Object.fromEntries(['koureni', 'hmotnost', 'aerobni'].map(k => [k, get(k)?.logHR])), C.risk);
  return { life: shift ? diseaseRisk(raw, shift).with / 100 : raw, own: shift !== 0 };
}
const man = c => `<svg class="${c}" viewBox="0 0 20 34" aria-hidden="true"><circle cx="10" cy="6" r="5"/><path d="M3 13h14v12h-3v8H6v-8H3z"/></svg>`;
const count = v => nf(v, v < 9.95 ? 1 : 0);
function disease() {
  const all = D.diseases.filter(d => !d.sex || d.sex === S.sex).sort((a, b) => a.name[L].localeCompare(b.name[L], t.loc));
  if (!all.some(d => d.id === S.disease)) S.disease = all[0].id;
  $('disease').innerHTML = all.map(d => `<option value="${d.id}"${d.id === S.disease ? ' selected' : ''}>${esc(d.name[L])}</option>`).join('');
  const d = all.find(d => d.id === S.disease), { life, own } = lifeRisk(d), w = S.sex === 'm' ? t.men : t.women;
  // Kouření a váha se týkají jen části lidí. Kdo je nevyplnil, tomu ukážeme čísla pro kuřáka a pro obézního, ne pro průměr.
  const as = { koureni: !S.smoke && [{ smoke: 'current' }, S.sex === 'z' ? t.whoSmokez : t.whoSmoke], hmotnost: !(S.height && S.weight) && [{ height: 180, weight: 105 }, t.whoBig] };
  const pool = [...P.items, ...D.items.filter(i => i.id === 'koureni' && as.koureni)];
  const r = pool.filter(i => i.dis[d.id] && !S.done.includes(i.id)).map(i => {
    const x = as[i.id], l = x ? lifeRisk(d, { ...P.p, ...x[0] }).life : life;
    return { i, e: i.dis[d.id], l, who: x && x[1], name: (i.disName ?? i.name)[L], r: diseaseRisk(l, i.dis[d.id].hr.logHR) };
  }).sort((a, b) => b.r.fewer - a.r.fewer);
  if (!r.some(x => x.i.id === S.best && x.r.fewer > 0)) S.best = r[0]?.i.id;
  const b = r.find(x => x.i.id === S.best), base = b?.l ?? life, total = Math.round(base * 100), saved = b ? Math.max(0, Math.min(total, Math.round(b.r.fewer))) : 0;
  $('d-head').textContent = fill(own ? t.illHead : t.illHeadAvg, { w: b?.who ? w + b.who : w, n: count(base * 100) }) + (b?.r.fewer > 0 ? ' ' + fill(t.illLess, { h: b.name, n: count(b.r.fewer) }) : '');
  $('hundred').innerHTML = Array.from({ length: 100 }, (_, k) => man(k < total - saved ? 's' : k < total ? 'f' : '')).join('');
  $('hundred').setAttribute('aria-label', fill(t.illAria, { n: total, s: saved }));
  $('d-src').innerHTML = `${esc(d.note[L])} <a href="${esc(d.url)}">${esc(d.source)}</a>${own ? ' ' + (S.sex === 'z' ? t.shiftedz : t.shifted) : ''}`;
  $('d-list').innerHTML = r.length ? r.map(({ i, e, r, name, who }) => `<button type="button" class="dr" data-d="${i.id}" aria-pressed="${i.id === S.best}"${r.fewer > 0 ? '' : ' disabled'}>
      <b>${esc(name)}</b><strong>${r.fewer > 0 ? '−' : r.fewer < 0 ? '+' : ''}${fill(t.of100, { n: r.fewer ? count(Math.abs(r.fewer)) : 0 })}</strong>
      <span>${esc(e.contrast[L])}</span><span>${e.hr.logHR < 0 ? fill(t.lower, { p: pct(e.hr.logHR) }) : e.hr.logHR > 0 ? fill(t.higher, { p: pct(e.hr.logHR) }) : e.hr.why === 'gone' ? t.goneS : t.unprovenS}</span></button>`).join('') +
    `<details><summary>${t.illStudies}</summary><div class="in">${r.map(({ e, name }) => `<div><b>${esc(name)}</b>${studies(e.studies)}</div>`).join('')}</div></details>`
    : `<p>${t.illNone2}</p>`;
}

function causes() {
  const c = C.dead; $('priciny').hidden = !c; if (!c) return;
  const top = c[S.sex], max = top[0][1], pool = [...P.items, ...D.items.filter(i => i.id === 'koureni' && !S.smoke)];
  $('c-sub').innerHTML = `${fill(t.sDie, { w: S.sex === 'm' ? t.men : t.women, c: esc(placeName(S.cc)), y: c.y })} <a href="${esc(D.causes.url)}">${esc(D.causes.source)}</a>`;
  $('causes').innerHTML = top.map(([id, v]) => {
    const k = D.causes.names[id];
    const best = k.dis ? pool.filter(i => i.dis[k.dis]?.hr.logHR < 0).sort((a, b) => a.dis[k.dis].hr.logHR - b.dis[k.dis].hr.logHR).slice(0, 3) : [];
    const say = k.tip ? k.tip[L] : best.length ? fill(t.dieDo, { l: best.map(i => low((i.disName ?? i.name)[L])).join(', ') }) : '';
    return `<div class="cause"><b>${esc(k.name[L])}</b><strong>${share(v)}</strong><div><i style="width:${v / max * 100}%"></i></div>${say ? `<span>${esc(say)}</span>` : ''}</div>`;
  }).join('');
}

/* ---------- co se mění jen s jazykem ---------- */
function words() {
  t = T[S.lang]; L = S.lang === 'cs' ? 0 : 1;
  document.documentElement.lang = S.lang; document.title = t.title;
  for (const e of document.querySelectorAll('[data-t]')) e.textContent = t[e.dataset.t];
  $('lang').setAttribute('aria-label', t.lang); $('chips').setAttribute('aria-label', t.group);
  for (const b of $('lang').children) b.setAttribute('aria-pressed', b.dataset.l === S.lang);
  $('country').innerHTML = places.map(p => [p[0], placeName(p[0])]).sort((a, b) => a[1].localeCompare(b[1], t.loc)).map(([c, n]) => `<option value="${c}">${esc(n)}</option>`).join('');
  for (const k of ['diabetes', 'mi', 'stroke']) $(k).nextElementSibling.textContent = t.ills[k];
  $('facts').innerHTML = [D.uniqueStudies, D.uniqueMetas, D.used].map((n, k) => `<div><b>${nf(n)}</b>${t.facts[k]}</div>`).join('');
  const src = (u, n) => (u ? ` <a href="${/^\d+$/.test(u) ? `https://pubmed.ncbi.nlm.nih.gov/${u}/` : u}">${esc(n)}</a>` : '');
  $('method').innerHTML = t.method.map(([h, x, u, n]) => `<p><b>${h}</b>${fill(x, { b: nf((D.bias.ratio - 1) * 100) })}${src(u, n)}</p>`).join('');
  $('cols').innerHTML = t.cols.map(c => `<th>${c}</th>`).join('');
  const yrs = (a, whole = a.every(Number.isInteger)) => a.map(v => nf(v, whole ? 0 : 1)).join(` ${t.and} `) + ' ' + (whole ? t.yrsN(a.at(-1)) : t.yrs);
  $('checks').innerHTML = D.checks.map(c => `<tr><td>${t.checks[c.id]}</td><td data-l="${t.cols[1]}">${yrs(c.pub)}${src(c.pmid, c.src)}</td><td data-l="${t.cols[2]}">${yrs(c.ours, false)}</td></tr>`).join('');
  $('updated').textContent = fill(t.updated, { d: new Date(D.updated + 'T12:00').toLocaleDateString(t.loc, { day: 'numeric', month: 'long', year: 'numeric' }) });
  if (/^https:\/\//.test(conf.donateUrl)) { $('donate').hidden = false; $('donate').innerHTML = `<a class="gift" href="${esc(conf.donateUrl)}">${t.donate}</a>`; }
  $('ad').setAttribute('aria-label', t.ad);
}
function form() {
  const z = S.sex === 'z';
  for (const [k, n] of Object.entries(LISTS)) {
    const words = { ...t[n], ...(z && t[n + 'z']) };
    $(k).innerHTML = `<option value="">${t.unknown}</option>` + Object.entries(words).map(([v, x]) => `<option value="${v}">${x}</option>`).join(''); $(k).value = S[k] ?? '';
  }
  for (const k of Object.keys(NUM)) if (document.activeElement !== $(k)) $(k).value = S[k] ?? '';
  for (const k of ['diabetes', 'mi', 'stroke', 'healthy']) $(k).checked = !!S[k];
  $('sex-' + S.sex).checked = true; $('age').value = S.age; $('age-out').textContent = S.age; $('country').value = S.cc;
  $('ill-l').textContent = z ? t.illz : t.ill;
  const n = ['smoke', 'active', 'drink', 'height', 'weight', 'sbp'].filter(k => S[k]).length + (S.healthy || S.diabetes || S.mi || S.stroke ? 1 : 0);
  $('more-n').textContent = fill(t.moreN, { n, of: 7 });
  const miss = Object.keys(t.miss).filter(k => C.risk[k].y === 0);
  $('missing').textContent = miss.length ? fill(t.missing, { l: list(miss.map(k => t.miss[k])) }) : '';
}
function ads() {
  if (!/^ca-pub-\d+$/.test(conf.adsenseClient) || !conf.adsenseSlot) return;
  $('ad').hidden = false;
  $('ad').innerHTML = `<ins class="adsbygoogle" style="display:block" data-ad-client="${esc(conf.adsenseClient)}" data-ad-slot="${esc(conf.adsenseSlot)}" data-ad-format="auto" data-full-width-responsive="true"></ins>`;
  const s = document.createElement('script'); s.async = true; s.crossOrigin = 'anonymous';
  s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${conf.adsenseClient}`;
  document.head.append(s); (window.adsbygoogle = window.adsbygoogle || []).push({});
}
// Překreslení nesmí zavřít otevřené podrobnosti ani ztratit fokus.
function render() {
  const open = [...document.querySelectorAll('#list details[open],#weak details[open]')].map(d => d.parentElement.querySelector('[data-p]').dataset.p);
  compute(); form(); hero(); rows(); zeros(); disease(); causes(); save();
  for (const id of open) { const d = $('p-' + id)?.parentElement.querySelector('details'); if (d) d.open = true; }
}

/* ---------- ovládání ---------- */
$('me').addEventListener('submit', e => e.preventDefault());
$('me').addEventListener('input', async e => {
  const k = e.target.id;
  if (k === 'country') { const v = e.target.value; try { await setCountry(v); } catch { e.target.value = S.cc; return; } }
  else if (k === 'age') S.age = +e.target.value;
  else if (k.startsWith('sex-')) S.sex = e.target.value;
  else if (LISTS[k]) S[k] = e.target.value || undefined;
  else if (NUM[k]) { const v = +e.target.value.replace(',', '.'); S[k] = v >= NUM[k][0] && v <= NUM[k][1] ? v : undefined; }
  else if (k === 'healthy') { S.healthy = e.target.checked; if (S.healthy) S.diabetes = S.mi = S.stroke = false; }
  else { S[k] = e.target.checked; if (S[k]) S.healthy = false; }
  render();
});
$('more').addEventListener('toggle', () => { S.more = $('more').open; save(); });
$('lang').addEventListener('click', e => { const b = e.target.closest('[data-l]'); if (b) { S.lang = b.dataset.l; words(); render(); } });
$('chips').addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (b) { S.group = b.dataset.g; rows(); save(); $('chips').querySelector(`[data-g="${S.group}"]`).focus(); } });
$('navyky').addEventListener('change', e => {
  const id = e.target.dataset.p; if (!id) return;
  S.plan = e.target.checked ? [...S.plan, id] : S.plan.filter(x => x !== id); compute(); hero(); save();
});
$('navyky').addEventListener('click', e => {
  const id = e.target.dataset.h; if (!id) return;
  if (S.done.includes(id)) S.done = S.done.filter(x => x !== id); else { S.done = [...S.done, id]; S.plan = S.plan.filter(x => x !== id); }
  render(); document.querySelector(`[data-h="${id}"]`)?.focus({ preventScroll: true });
});
$('disease').addEventListener('change', e => { S.disease = e.target.value; S.best = ''; disease(); save(); });
$('d-list').addEventListener('click', e => { const b = e.target.closest('[data-d]'); if (b) { S.best = b.dataset.d; disease(); save(); $('d-list').querySelector(`[data-d="${S.best}"]`)?.focus(); } });

try { await setCountry(S.cc); } catch { await setCountry('CZ'); }
$('more').open = S.more;
words(); ads(); render();
