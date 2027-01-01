import { planGain, LEAST } from './model.js';
import { T } from './i18n.js';
import { use, compute, D, C, S, t, L, P, esc, fill, nf, list, low, year, time, signed, span, whole, share, pct, studies, tags, detail, count, onIll, ills, helps, iff, verdict, nil, pick, way, how, unseen, unseenHow } from './view.js';

const $ = id => document.getElementById(id);
const load = f => fetch(new URL(f, import.meta.url)).then(r => { if (!r.ok) throw new Error(f); return r.json(); });

/* ---------- stav ---------- */
const KEY = 'minuty-navic', LISTS = { smoke: 'smokes', active: 'actives', drink: 'drinks' }, NUM = { height: [120, 230], weight: [30, 300], sbp: [80, 240] };
const nav = navigator.language || 'cs', fixed = document.documentElement.dataset.lang;   // stránky /cs/ a /en/ mají jazyk daný adresou
const S0 = { lang: /^(cs|sk)/.test(nav) ? 'cs' : 'en', cc: /^cs|^en$/.test(nav) ? 'CZ' : (nav.split('-')[1] || 'CZ').toUpperCase(), sex: 'm', age: 35, plan: ['kroky', 'orechy'], done: [], on: [], lv: {}, ex: {}, group: '', disease: 'cukrovka', more: false };
try { Object.assign(S0, JSON.parse(localStorage.getItem(KEY))); } catch { /* bez úložiště to jede taky */ }
if (fixed) S0.lang = fixed;
use({ S: S0, t: T[S0.lang], L: S0.lang === 'cs' ? 0 : 1 });
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* nevadí */ } };

let conf, places, best = '';                         // best = návyk vybraný u nemoci, platí jen do zavření stránky
try { let d; [d, conf, places] = await Promise.all(['data.json', 'config.json', 'countries.json'].map(load)); use({ D: d }); }
catch (e) { document.documentElement.classList.remove('wait'); document.querySelector('main').innerHTML = `<p class="band">${t.fail}</p>`; throw e; }
if (!places.some(p => p[0] === S.cc)) S.cc = 'CZ';
const files = {};
async function setCountry(cc) {
  const iso = places.find(p => p[0] === cc)[1];
  files[iso[0]] ??= await load(`c/${iso[0]}.json`);
  use({ C: files[iso[0]][iso], iso }); S.cc = cc;
}
const placeName = cc => { try { return new Intl.DisplayNames([S.lang], { type: 'region' }).of(cc); } catch { return cc; } };

/* ---------- vykreslení ---------- */
function hero() {
  const g = planGain(P.mu, P.p.age, P.base, P.plan, P.items);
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

const btn = (i, kind, on, text) => `<button type="button" class="have" data-${kind}="${i.id}" aria-pressed="${on}">${text}</button>`;
function row({ i, g }, max) {
  const w = v => Math.max(0, Math.min(100, v / max * 72)), hi = w(g.perDayHi), lo = w(g.perDayLo), name = `<b>${esc(i.name[L])}</b>`;
  return `<div class="row" id="n-${i.id}" data-id="${i.id}">${i.ask ? '' : `<input type="checkbox" id="p-${i.id}" data-p="${i.id}"${S.plan.includes(i.id) ? ' checked' : ''}>`}
    <div class="what">${i.ask ? `<div class="nm">${name}</div>` : `<label class="nm" for="p-${i.id}">${name}</label>`}${way(i)}</div>
    <div class="num"><b>${signed(g.perUnit)}</b><span>${esc(i.daily ? t.aDay : i.unit[L])}</span><span class="all">${esc(whole(g))}</span></div>
    <div class="bar" title="${fill(t.perDay, { t: time(g.perDay) })}"><i style="width:${w(g.perDay)}%"></i><u style="left:${lo}%;width:${hi - lo}%"></u></div>
    <p class="say">${esc(i.say[L])}${tags(i, { g })}</p>
    ${detail(i, g)}<div class="acts">${i.ask ? btn(i, 'on', false, t.mine) : i.levels ? '' : S.on.includes(i.id) ? btn(i, 'on', true, t.notMine) : btn(i, 'h', false, t.doing)}</div></div>`;
}
function rows() {
  const every = [...P.sure, ...P.weak, ...P.ask], most = a => Math.max(1, ...a.map(r => r.g.perDay)), max = most([...P.sure, ...P.weak]), groups = new Set(every.map(r => r.i.group));
  if (S.group && !groups.has(S.group)) S.group = '';
  $('chips').innerHTML = [['', t.all], ...Object.entries(D.groups).filter(([k]) => groups.has(k)).map(([k, n]) => [k, n[L]])]
    .map(([k, n]) => `<button type="button" data-g="${k}" aria-pressed="${S.group === k}">${esc(n)}</button>`).join('');
  const show = (id, a, max) => { const h = a.filter(r => !S.group || r.i.group === S.group).map(r => row(r, max)).join(''); $(id).innerHTML = h; if ($(id + '-box')) $(id + '-box').hidden = !h; };
  show('list', P.sure, max); show('ask', P.ask, most(P.ask)); show('weak', P.weak, max);
  $('have-box').hidden = !P.have.length;
  $('have').innerHTML = P.have.map(({ i, keeps, most }) => `<div class="got" id="n-${i.id}"><b>${esc(i.name[L])}</b><span>${most ? t.near : Math.round(keeps.perDay) >= LEAST.firm ? fill(t.keeps, { t: signed(keeps.perDay), y: whole(keeps) }) : ''}</span>${i.levels ? pick(i) : btn(i, 'h', true, t.doing)}</div>`).join('');
}
// Stručně nahoře: na co se zaměřit a co pustit z hlavy. Obojí má stejné místo.
function brief() {
  // Návyk s podmínkou, kterou člověk nepotvrdil (kouření, samota, tlak…), do přehledu nepatří: nevíme, jestli se ho týká.
  const sure = a => a.filter(r => !r.i.ask), best = P.sure.slice(0, 7), off = sure(P.drop).slice(0, 7);
  $('b-do').innerHTML = best.map(({ i, g }) => `<li><b>${esc(i.name[L])}</b><span>${signed(g.perDay)}<small>${esc(whole(g))}</small></span></li>`).join('');
  $('b-off').innerHTML = off.map(({ i }) => `<li><b>${esc(i.name[L])}</b><span>${nil(i)}</span></li>`).join('');
  const dunno = sure(P.open).filter(x => x.i.top);
  $('b-open').innerHTML = dunno.length ? `${esc(fill(t.dunno, { l: list(dunno.map(x => low(x.i.name[L]))) }))} <a href="#open-box">${t.more3}</a>` : '';
  const safe = sure(P.care).sort((a, b) => (b.i.top ?? 0) - (a.i.top ?? 0)).slice(0, 6);
  $('b-safe').innerHTML = safe.map(({ i }) => `<li><b>${esc((i.thing ?? i.name)[L])}</b><span>${esc(i.swap[L])}</span></li>`).join('');
  $('b-safe-box').hidden = !safe.length; $('b-safe-all').textContent = fill(t.allSafe, { n: P.care.length });
  $('b-do-all').textContent = t.allDo; $('b-off-all').textContent = fill(t.allOff, { n: P.drop.length });
}
function zeros() {
  const draw = (id, a) => {
    $(id).innerHTML = a.map(x => {
      const { i, tiny, most, ill, shelf } = x, help = id === 'good' && ill, { n, u } = verdict(x);
      return `<div class="zero" id="n-${i.id}"><div class="n"><b${/\d/.test(n) ? '' : ' class="w"'}>${esc(n)}</b>${u ? `<span>${esc(u)}</span>` : ''}</div><div><h3>${esc((id === 'care' && i.thing || i.name)[L])}${i.ask && !i.levels ? ` <small>${esc(iff(i))}</small>` : ''}</h3>${i.levels ? way(i) : ''}<p>${esc(i.say[L])}</p>${i.swap ? `<p class="swap"><b>${t.swap}</b> ${esc(i.swap[L])}.</p>` : ''}${tags(i, { tiny, ill: help && ill, shelf })}</div>${detail(i, null, tiny, most, help && ill)}</div>`;
    }).join('');
    $(id + '-box').hidden = !a.length;
  };
  draw('care', P.care); draw('zeros', P.drop); draw('good', P.good); draw('open', P.open);
}

const man = c => `<svg class="${c}" viewBox="0 0 20 34" aria-hidden="true"><circle cx="10" cy="6" r="5"/><path d="M3 13h14v12h-3v8H6v-8H3z"/></svg>`;
function disease() {
  const all = D.diseases.filter(d => !d.sex || d.sex === S.sex).sort((a, b) => a.name[L].localeCompare(b.name[L], t.loc));
  if (!all.some(d => d.id === S.disease)) S.disease = all[0].id;
  $('disease').innerHTML = all.map(d => `<option value="${d.id}"${d.id === S.disease ? ' selected' : ''}>${esc(d.name[L])}</option>`).join('');
  const d = all.find(d => d.id === S.disease), { life, own, r, ask } = ills(d), w = S.sex === 'm' ? t.men : t.women;
  // Sami předvybereme jen to, co platí pro každého nebo co člověk potvrdil. Podmíněné si musí rozkliknout.
  if (![...r, ...ask].some(x => x.i.id === best && x.cut < 0)) best = r[0]?.cut < 0 ? r[0].i.id : '';
  const b = [...r, ...ask].find(x => x.i.id === best), base = b?.l ?? life, total = Math.round(base * 100), saved = b ? Math.max(0, Math.min(total, Math.round(b.r.fewer))) : 0;
  $('d-head').textContent = fill(own ? t.illHead : t.illHeadAvg, { w: b?.who ? w + b.who : w, n: count(base * 100) }) + (b ? ' ' + fill(t.illLess, { h: b.name + (b.i.ask && !b.who ? `, ${iff(b.i)}` : ''), n: count(b.r.fewer) }) : '');
  $('hundred').innerHTML = Array.from({ length: 100 }, (_, k) => man(k < total - saved ? 's' : k < total ? 'f' : '')).join('');
  $('hundred').setAttribute('aria-label', fill(t.illAria, { n: total, s: saved }));
  $('d-src').innerHTML = `${esc(d.note[L])} <a href="${esc(d.url)}">${esc(d.source)}</a>${own ? ' ' + (S.sex === 'z' ? t.shiftedz : t.shifted) : ''}`;
  const line = ({ i, hr, cut, text, r, name, zero }) => `<button type="button" class="dr" data-d="${i.id}" aria-pressed="${i.id === best}"${cut < 0 ? '' : ' disabled'}>
      <b>${esc(name)}</b><strong>${cut < 0 ? '−' : cut > 0 ? '+' : ''}${fill(t.of100, { n: zero ? 0 : count(Math.abs(r.fewer)) })}</strong>
      <span>${esc(text)}</span><span>${cut < 0 ? fill(t.lower, { p: pct(cut) }) : cut > 0 ? fill(t.higher, { p: pct(cut) }) : hr.why === 'gone' ? t.goneS : t.unprovenS}</span></button>`;
  const every = [...r, ...ask];
  $('d-list').innerHTML = every.length ? r.map(line).join('') + (ask.length ? `<h3 class="dask">${t.hAsk}</h3>${ask.map(line).join('')}` : '') +
    `<details><summary>${t.illStudies}</summary><div class="in">${every.map(({ e, name }) => `<div><b>${esc(name)}</b>${studies(e.studies)}</div>`).join('')}</div></details>`
    : `<p>${t.illNone2}</p>`;
}

function causes() {
  const c = C.dead; $('priciny').hidden = !c; if (!c) return;
  const top = c[S.sex], max = top[0][1], pool = P.items.filter(i => !i.have);
  $('c-sub').innerHTML = `${fill(t.sDie, { w: S.sex === 'm' ? t.men : t.women, c: esc(placeName(S.cc)), y: c.y })} <a href="${esc(D.causes.url)}">${esc(D.causes.source)}</a>`;
  $('causes').innerHTML = top.map(([id, v]) => {
    const k = D.causes.names[id];
    const cuts = k.dis ? pool.filter(i => i.dis[k.dis]).map(i => { const { l, hr } = onIll(i, k.dis); return { name: (i.disName ?? i.name)[L], ask: i.ask, cut: l, grade: hr.grade }; }).sort((a, b) => a.cut - b.cut) : [];
    const say = k.tip ? k.tip[L] : helps(cuts).text;
    return `<div class="cause"><b>${esc(k.name[L])}</b><strong>${share(v)}</strong><div><i style="width:${v / max * 100}%"></i></div>${say ? `<span>${esc(say)}</span>` : ''}</div>`;
  }).join('');
}

/* ---------- co se mění jen s jazykem ---------- */
function words() {
  use({ t: T[S.lang], L: S.lang === 'cs' ? 0 : 1 });
  document.documentElement.lang = S.lang; document.title = t.title;
  for (const e of document.querySelectorAll('[data-t]')) e.textContent = t[e.dataset.t];
  $('q').placeholder = t.findHint; $('q').value = ''; $('hits').hidden = true; learn();
  $('s-zero').textContent = fill(t.sZero, { f: LEAST.firm, w: LEAST.weak });
  $('lang').setAttribute('aria-label', t.lang); $('chips').setAttribute('aria-label', t.group);
  for (const b of $('lang').children) b.setAttribute(b.href ? 'aria-current' : 'aria-pressed', b.dataset.l === S.lang);
  $('country').innerHTML = places.map(p => [p[0], placeName(p[0])]).sort((a, b) => a[1].localeCompare(b[1], t.loc)).map(([c, n]) => `<option value="${c}">${esc(n)}</option>`).join('');
  for (const k of ['diabetes', 'mi', 'stroke']) $(k).nextElementSibling.textContent = t.ills[k];
  const h = how(); for (const k of ['facts', 'method', 'cols', 'checks']) $(k).innerHTML = h[k];
  $('updated').textContent = fill(t.updated, { d: new Date(D.updated + 'T12:00').toLocaleDateString(t.loc, { day: 'numeric', month: 'long', year: 'numeric' }) });
  if (/^https:\/\//.test(conf.donateUrl)) { $('donate').hidden = false; $('donate').innerHTML = `<p>${t.gift}</p><a class="gift" href="${esc(conf.donateUrl)}">${t.donate}</a>`; }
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
// Překreslení nesmí zavřít otevřené podrobnosti ani ztratit fokus.
function render() {
  const open = [...document.querySelectorAll('.row details[open]')].map(d => d.parentElement.dataset.id);
  compute(); form(); hero(); brief(); rows(); zeros(); disease(); causes(); explain(); save();
  for (const id of open) { const d = document.querySelector(`.row[data-id="${id}"] details`); if (d) d.open = true; }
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
$('lang').addEventListener('click', e => { const b = e.target.closest('[data-l]'); if (!b) return; S.lang = b.dataset.l; if (b.href) save(); else { words(); render(); } });   // na /cs/ a /en/ je to odkaz
$('chips').addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (b) { S.group = b.dataset.g; rows(); save(); $('chips').querySelector(`[data-g="${S.group}"]`).focus(); } });
const again = (sel) => { render(); document.querySelector(sel)?.focus({ preventScroll: true }); };
// Úroveň pohybu a alkoholu je totéž pole jako nahoře ve formuláři.
function setLevel(id, k) {
  const i = D.items.find(i => i.id === id);
  if (i.prof) S[i.prof] = i.levels.at[k].k; else S.lv = { ...S.lv, [id]: k };
}
document.querySelector('main').addEventListener('change', e => {
  const { p, lv, ex } = e.target.dataset;
  // Prázdné nebo nesmyslné číslo = zpátky na běžného člověka.
  if (ex) { const v = Math.round(+e.target.value); S.ex = { ...S.ex, [ex]: e.target.value && v >= 0 && v <= 60000 ? v : undefined }; again(`[data-ex="${ex}"]`); }
  if (lv && e.target.value) { setLevel(lv, +e.target.value); again(`[data-lv="${lv}"]`); }
  if (p) { S.plan = e.target.checked ? [...S.plan, p] : S.plan.filter(x => x !== p); compute(); hero(); save(); }
});
$('navyky').addEventListener('click', e => {
  const { h, on } = e.target.dataset, flip = (a, id) => (a.includes(id) ? a.filter(x => x !== id) : [...a, id]);
  if (h) { S.done = flip(S.done, h); if (S.done.includes(h)) S.plan = S.plan.filter(x => x !== h); again(`[data-h="${h}"]`); }
  if (on) {
    const i = D.items.find(i => i.id === on);
    if (i.id === 'koureni') S.smoke = 'current'; else if (i.levels) setLevel(on, i.levels.ask); else S.on = flip(S.on, on);
    again(`.row[data-id="${on}"] :is(input,button,select)`);
  }
});
$('disease').addEventListener('change', e => { S.disease = e.target.value; best = ''; disease(); save(); });
$('d-list').addEventListener('click', e => { const b = e.target.closest('[data-d]'); if (b) { best = b.dataset.d; disease(); $('d-list').querySelector(`[data-d="${best}"]`)?.focus({ preventScroll: true }); } });

/* ---------- hledání ---------- */
const plain = s => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const words2 = s => plain(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
let index;
// Čím blíž názvu slovo stojí, tím výš výsledek. Háčky, čárky a koncovky nevadí: „panvicka“ najde pánev i podle začátku slova.
function learn() {
  const other = 1 - L, entry = (id, name, more) => ({ id, name, full: plain(name), at: [[90, name], ...more].map(([w, s]) => [w, words2(s)]) });
  index = [
    ...D.items.map(i => entry(i.id, (i.swap && i.thing || i.name)[L], [[90, i.name[L]], [75, i.find?.[L]], [55, `${i.name[other]} ${i.thing?.[other] ?? ''} ${i.find?.[other] ?? ''}`], [20, `${i.say[L]} ${i.dose?.[L] ?? ''} ${i.swap?.[L] ?? ''}`]])),
    ...D.diseases.map(d => ({ ...entry('d-' + d.id, d.name[L], [[55, d.name[other]]]), ill: true }))
  ];
}
function match(text) {
  const asked = words2(text); if (!asked.length) return [];
  const one = (e, w) => Math.max(0, ...e.at.map(([points, have]) => (have.some(h => h === w) ? points + 5 : have.some(h => h.startsWith(w)) ? points : w.length > 4 && have.some(h => h.startsWith(w.slice(0, w.length > 6 ? -3 : -1))) ? points * 0.6 : 0)));
  const mine = new Set(P.items.map(i => i.id));   // co pro tebe neplatí, ustoupí tomu, co platí
  return index.map(e => { const p = asked.map(w => one(e, w)); return { e, p: Math.min(...p) && p.reduce((a, b) => a + b) / p.length + (e.full.startsWith(asked.join(' ')) ? 20 : 0) - (e.ill || mine.has(e.id) ? 0 : 19) }; })
    .filter(x => x.p > 0).sort((a, b) => b.p - a.p).slice(0, 8).map(x => x.e);
}
const calmly = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
// Sjede na návyk nebo nemoc. Když ho schovává filtr skupiny, filtr zruší.
function go(id) {
  let el;
  if (id.startsWith('d-')) { S.disease = id.slice(2); best = ''; disease(); save(); el = $('nemoci').querySelector('h2'); if (S.disease !== id.slice(2)) return false; }
  else { el = $('n-' + id); if (!el && S.group) { S.group = ''; rows(); save(); el = $('n-' + id); } }
  if (!el) return false;
  try { history.replaceState(null, '', '#' + (id.startsWith('d-') ? id : 'n-' + id)); } catch { /* uvnitř jiné stránky to nejde */ }
  el.scrollIntoView({ block: 'start', behavior: calmly() });
  el.tabIndex = -1; el.focus({ preventScroll: true });
  el.classList.add('found'); setTimeout(() => el.classList.remove('found'), 3500);
  return true;
}
// Vysvětlivka ke skryté třetí věci. Příklad v ní počítá s kartou, na které člověk klikl.
let card = '';
function explain() {
  $('skryta').innerHTML = unseenHow(card || undefined);
  const i = card && P.items.find(i => i.id === card);
  if (i && $('n-' + card)) $('skryta').querySelector('.steps').insertAdjacentHTML('beforeend', `<a href="#n-${card}">${fill(t.hid.back, { n: esc(i.name[L]) })}</a>`);
}
function how2(id, push) {
  card = P.items.some(i => i.id === id && unseen(i)) ? id : ''; explain();
  if (push) try { history.pushState(null, '', '#s-' + id); } catch { /* uvnitř jiné stránky to nejde */ }
  const el = $('skryta').querySelector('h3');
  $('skryta').scrollIntoView({ block: 'start', behavior: calmly() });
  el.tabIndex = -1; el.focus({ preventScroll: true });
}
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#s-"], #skryta a[href^="#n-"]'); if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault(); const id = a.getAttribute('href').slice(3);
  a.closest('#skryta') ? go(id) : how2(id, true);
});
// Proč návyk v seznamu není: buď je jen pro kuřáky, nebo pro jiný věk či pohlaví.
const why = id => { const i = D.items.find(i => i.id === id); return i?.for?.smoke && i.when ? iff(i) : t.notYou; };
function hits() {
  const text = $('q').value.trim(), a = match(text), box = $('hits');
  box.hidden = !text;
  if (text && $('find').getBoundingClientRect().top > innerHeight / 3) $('find').scrollIntoView({ block: 'start' });   // jinak by výsledky byly pod okrajem
  box.innerHTML = a.length ? a.map(e => {
    const el = e.ill ? [...$('disease').options].some(o => 'd-' + o.value === e.id) : P.items.some(i => i.id === e.id), row = !e.ill && document.getElementById('n-' + e.id), n = e.ill ? t.isIll : row?.querySelector('.num b, .n b')?.textContent ?? '';
    return `<button type="button" data-hit="${e.id}"${el ? '' : ' disabled'}><b>${esc(e.name)}</b><span>${esc(el ? n : why(e.id))}</span></button>`;
  }).join('') : `<p>${t.noHit}</p>`;
  $('hits-n').textContent = text ? fill(t.hits, { n: a.length }) : '';
}
const close = () => { $('hits').hidden = true; };
$('q').addEventListener('input', hits);
$('q').addEventListener('focus', hits);
$('find').addEventListener('click', e => { const b = e.target.closest('[data-hit]'); if (b) { close(); go(b.dataset.hit); } });
$('find').addEventListener('keydown', e => {
  const a = [...$('hits').querySelectorAll('button:not(:disabled)')], k = a.indexOf(document.activeElement);
  if (e.key === 'Escape') { close(); $('q').focus(); close(); }
  if (e.key === 'Enter' && e.target === $('q')) { e.preventDefault(); a[0]?.click(); }
  if (e.key === 'ArrowDown' && a.length) { e.preventDefault(); a[Math.min(k + 1, a.length - 1)].focus(); }
  if (e.key === 'ArrowUp' && k >= 0) { e.preventDefault(); (a[k - 1] ?? $('q')).focus(); }
});
document.addEventListener('pointerdown', e => { if (!e.target.closest('#find')) close(); });
$('find').addEventListener('focusout', e => { if (e.relatedTarget && !e.relatedTarget.closest('#find')) close(); });

try { await setCountry(S.cc); } catch { await setCountry('CZ'); }
$('more').open = S.more;
words(); render();
document.documentElement.classList.remove('wait');
if (/^#[nd]-[a-z0-9]+$/.test(location.hash)) go(location.hash.slice(1).replace(/^n-/, ''));   // odkaz přímo na návyk (#n-teflon) nebo nemoc (#d-demence)
if (/^#s-[a-z0-9]+$/.test(location.hash)) how2(location.hash.slice(3));   // vysvětlivka z jiné stránky webu
