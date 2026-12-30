import { cohort, personBase, habitBase, fit, gain, planGain, diseaseRisk, diseaseShift, throughCauses, worth, shelf, danger, LEAST } from './model.js';
import { T } from './i18n.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const load = f => fetch(f).then(r => { if (!r.ok) throw new Error(f); return r.json(); });

/* ---------- stav ---------- */
const KEY = 'minuty-navic', LISTS = { smoke: 'smokes', active: 'actives', drink: 'drinks' }, NUM = { height: [120, 230], weight: [30, 300], sbp: [80, 240] };
const nav = navigator.language || 'cs';
let S = { lang: /^(cs|sk)/.test(nav) ? 'cs' : 'en', cc: /^cs|^en$/.test(nav) ? 'CZ' : (nav.split('-')[1] || 'CZ').toUpperCase(), sex: 'm', age: 35, plan: ['kroky', 'orechy'], done: [], on: [], lv: {}, ex: {}, group: '', disease: 'cukrovka', best: '', more: false };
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
  Object.assign(p, { lv: S.lv, ex: S.ex, on: S.on, done: S.done, pm: C.risk.pm.v });
  const mu = cohort(C, p.sex, p.age, now), items = D.items.map(i => fit(i, p)).filter(Boolean), base = { ...personBase(p, D.factors, C.risk), habits: habitBase(items) };
  // Kdo o kouření nic neřekl, tomu ukážeme zisk kuřáka z kuřákova výchozího stavu.
  const from = i => (i.ask && i.id === 'koureni' ? { ...base, ...personBase({ ...p, smoke: 'current' }, D.factors, C.risk) } : base);
  const rows = items.filter(i => i.hr?.logHR < 0).map(i => ({ i, g: gain(mu, p.age, from(i), i, items) }));
  // Drobnosti a nejisté drobky do žebříčku nepatří.
  const good = rows.filter(r => worth(r.i.hr.grade, r.g.perDay)).sort((a, b) => b.g.perDay - a.g.perDay), mine = good.filter(r => !r.i.ask), sure = r => r.i.hr.grade > 1;
  // Co drží návyk, který už člověk má: kolik by ztratil, kdyby přestal.
  const keeps = i => { const l = i.had; return !i.levels && l < 0 ? gain(mu, p.age, base, { ...i, hr: { logHR: l, lo: l, hi: l } }, items.map(x => (x.id === i.id ? { ...x, had: 0 } : x))).perDay : 0; };
  // Co se do žebříčku nedostalo. U návyků s úrovněmi si pamatujeme, jestli je účinek malý celý, nebo ho má člověk většinu za sebou.
  const rest = items.filter(i => !i.have && !good.some(r => r.i.id === i.id)).map(i => {
    const most = i.levels && i.hr?.logHR < 0 && worth(i.full.grade, gain(mu, p.age, from(i), { ...i, hr: i.full }, items).perDay);
    const own = i.levels && (S.lv[i.id] !== undefined || S.ex[i.id] !== undefined || (i.prof && S[i.prof])), ill = bestIll(i);
    return { i, tiny: i.hr?.logHR < 0, most, own, ill, shelf: shelf(i, ill?.l) };
  });
  const near = rest.filter(x => x.most && x.own), out = k => rest.filter(x => x.shelf === k && !near.includes(x)).sort((a, b) => (b.i.top ?? 0) - (a.i.top ?? 0));
  P = {
    p, mu, base, items, sure: mine.filter(sure), weak: mine.filter(r => !sure(r)), ask: good.filter(r => r.i.ask),
    have: [...items.filter(i => i.have).map(i => ({ i, keeps: keeps(i) })), ...near],
    drop: out('drop'), good: out('good'), care: out('care').sort((a, b) => danger(b.i) - danger(a.i)),
    // Nejdřív to, o čem se studie hádají, pak to, k čemu žádné pořádné nejsou.
    open: out('open').map(x => ({ ...x, clash: x.i.hr || x.i.people === 'mixed' })).sort((a, b) => !!b.clash - !!a.clash),
    plan: mine.filter(r => S.plan.includes(r.i.id)).map(r => r.i)
  };
}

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

const link = s => `<a href="https://pubmed.ncbi.nlm.nih.gov/${esc(s.pmid)}/">${esc(s.a)} ${esc(s.y)}, ${esc(s.j)}</a>`;
function studies(a) {
  return '<ul>' + a.map(s => {
    const tags = [s.off && t.off, s.sex && t.only[s.sex], s.p && (s.p === -1 ? t.flip : t.power), s.full && t.full, s.auto && t.auto].filter(Boolean);
    return `<li${s.off ? ' class="off"' : ''}>${link(s)}: ${s.w ? `${esc(s.w[L])}, ` : ''}${fill(t.rr, { e: nf(s.est, 2), lo: nf(s.lo, 2), hi: nf(s.hi, 2) })}${tags.length ? `, ${tags.join(', ')}` : ''}<q lang="en">${esc(s.q)}</q></li>`;
  }).join('') + '</ul>';
}
// Dopočet: kolik minut by návyk přidal jen přes nemoci, na které podle studií působí (sick), a jen přes tlak nebo cholesterol (mid).
function calc(i) {
  const cod = C.cod?.[S.sex], out = {};
  const code = Object.fromEntries(Object.entries(D.causes?.names ?? {}).filter(([, n]) => n.dis).map(([c, n]) => [n.dis, +c]));
  const known = D.diseases.filter(d => i.dis[d.id] && code[d.id] && (!d.sex || d.sex === S.sex)).map(d => ({ c: code[d.id], name: d.name[L], ...illCut(i, d.id) }));
  const wide = Object.entries(D.causes.big).filter(([k]) => i.big?.[k]).map(([k, c]) => ({ c, name: t.big[k], ...illCut({ ...i, dis: i.big }, k), but: known.map(x => x.c).filter(x => (k === 'kv') === (x > 1100 && x < 1170)) }));
  const list = [...known, ...wide];
  if (cod && list.some(x => x.hr.logHR)) {
    const at = k => throughCauses(P.mu, P.p.age, P.base, cod, list.map(x => ({ c: x.c, but: x.but, l: x.hr.why || !x.hr.logHR ? 0 : x.l * x.hr[k] / x.hr.logHR })), i.ramp).perDay;
    const [lo, hi] = [at('lo'), at('hi')].sort((a, b) => a - b), has = (...k) => k.every(x => i.dis[x] || i.big?.[x]);
    out.sick = { v: at('logHR'), lo, hi, names: list.filter(x => x.hr.logHR && !x.hr.why).map(x => low(x.name)), full: (has('kv') || has('ichs', 'mrtvice')) && (i.design === 'rct' || has('nador') || has('plice', 'strevo')), src: wide };
    // Srážka za zkreslení ubírá malým účinkům na jednotlivé nemoci víc než celku, proto se pro srovnání berou neočištěná čísla na obou stranách.
    if (i.full?.raw < 0 && i.part) out.share = at('raw') / gain(P.mu, P.p.age, P.base, { ...i, had: 0, hr: { logHR: i.full.raw * i.part, lo: 0, hi: 0 } }).perDay;
  }
  if (i.calc) { const g = gain(P.mu, P.p.age, P.base, { ...i, hr: i.calc }); out.mid = { v: g.perDay, lo: g.perDayLo, hi: g.perDayHi }; }
  return out;
}
const about = x => (Math.abs(x.v) < 1 ? t.under1 : signed(x.v));
// Sedí dopočet s číslem ze studií? Že nesedí, řekneme jen tam, kde známe srdce i rakovinu, tedy většinu úmrtí.
function fits(c, g) {
  if (!g || !c.sick && !c.mid) return null;
  const k = Math.max(c.share ?? 0, (c.mid?.v ?? 0) / g.perDay);
  return k >= 0.5 ? 'fits' : !c.sick?.full ? null : k >= 0.2 ? 'some' : 'bare';
}
// Bubliny: jaký druh důkazu existuje a co z něj vyšlo.
function tags(i, { g, tiny, ill, shelf } = {}) {
  const out = [], hr = i.full, add = (kind, text, cls) => out.push(`<span class="tag ${cls}"><b>${t.kind[kind]}</b> ${text}</span>`);
  if (hr?.logHR > 0) add(i.design, t.way.harm, 'bad');
  else if (g) add(i.design, t.proof[i.hr.grade], 'yes');
  else if (hr && !hr.why) add(i.design, tiny ? t.way.tiny : t.proof[hr.grade], 'nil');
  else if (hr) { const clash = hr.why === 'unproven' && hr.rawLo < Math.log(0.8); add(i.design, clash ? t.way.mixed : t.way.none, clash ? 'half' : 'nil'); }
  else if (i.people) add(i.design ?? 'people', t.way[i.people], { none: 'nil', harm: 'bad', help: 'yes' }[i.people] ?? 'half');
  else if (shelf !== 'good') add('people', Object.keys(i.dis).length ? t.way.few : trials(i).length ? t.way.nolife : t.way.no, Object.keys(i.dis).length ? 'half' : 'gap');
  if (ill) add(ill.e.design, t.way.ill, 'yes');
  for (const l of [...trials(i), ...trials(i, false)]) l.kind === 'who' ? add('who', t.who[l.way], l.way === '2B' ? 'half' : 'bad') : add(l.kind, l.kind === 'chem' && l.way === 'harm' ? t.way.stuff : t.way[l.way], { harm: 'bad', ldlup: 'bad', none: 'nil', nokg: 'nil', nomem: 'nil', tiny: 'nil', mixed: 'half', clot: 'half', few: 'half', hint: 'half', same: 'nil' }[l.way] ?? 'yes');
  if (i.design !== 'calc') {
    const c = calc(i), f = fits(c, g), x = c.sick && c.mid ? (c.sick.v > c.mid.v ? c.sick : c.mid) : c.sick ?? c.mid;
    if (f) add('calc', t.way[f], { fits: 'yes', some: 'half', bare: 'nil' }[f]);
    else if (x && !(g && i.design === 'rct')) add('calc', (g && x.v >= 1 ? t.least : '') + about(x) + (x.lo < 0 && x.v > 0 ? ` ${t.unsure}` : ''), x.v < 0 ? 'bad' : Math.abs(x.v) < 1 ? 'nil' : x.lo < 0 ? 'half' : 'yes');
  }
  return out.length ? `<span class="tags">${out.join('')}</span>` : '';
}
// Pokusy na lidech mají vlastní nadpis, chemie a zvířata jsou až za nimi.
const trials = (i, yes = true) => (i.lab ?? []).filter(l => (l.kind === 'trial') === yes);
const labs = i => [true, false].map(trial => {
  const a = trials(i, trial);
  return a.length ? `<p><b>${trial ? t.trialHead : t.labHead}</b></p>` + a.map(l => `<div><p>${trial ? '' : `${t.kind[l.kind]} `}${esc(l.say[L])}</p><ul>${l.studies.map(s => `<li>${link(s)}<q lang="en">${esc(s.q)}</q></li>`).join('')}</ul></div>`).join('') : '';
}).join('');
function sums(i, g) {
  const c = calc(i), f = fits(c, g), out = [], v = x => ({ m: about(x), lo: signed(x.lo), hi: signed(x.hi) }), pm = (p, n) => `<a href="https://pubmed.ncbi.nlm.nih.gov/${p}/">${n}</a>`;
  if (c.sick) out.push(`<p>${fill(t.cSick, { ...v(c.sick), l: esc(list(c.sick.names)) })}${f ? ' ' + t['c_' + f] : ''}</p>`, ...c.sick.src.map(x => `<p>${esc(x.name)}:</p>${studies(x.e.studies)}`));
  if (c.mid) out.push(`<p>${fill(t[i.calc.v < 0 ? 'cLess' : 'cMore'][i.calc.by], { ...v(c.mid), v: nf(Math.abs(i.calc.v), 1) })}${i.calc.by === 'ldl' ? ` ${pm(D.chain.ldl.pmid, `${esc(D.chain.ldl.author)} ${D.chain.ldl.year}`)}` : ''}</p>`);
  return out.length ? `<p><b>${g && i.design !== 'calc' ? t.calcHead : t.calcOwn}</b></p>${out.join('')}` : '';
}
function detail(i, g, tiny, most, ill) {
  const out = [], hr = i.full;
  // Procenta u nemoci mají vlastní studie, ty patří nahoru.
  const sick = ill ? `<p>${esc(ill.d.name[L])}: ${fill(t.lower, { p: pct(ill.l) })}. ${fill(t.contrast, { c: esc(ill.e.contrast[L]) })}</p>${studies(ill.e.studies)}${hr || i.studies.length ? `<p><b>${t.life}</b></p>` : ''}` : '';
  if (g) {
    out.push(fill(g.yearsLo > 0 ? t.total : t.totalWeak, { y: span(g.years), lo: span(Math.max(0, g.yearsLo)), hi: span(g.yearsHi) }) +
      (i.time ? ' ' + fill(g.perUnit > i.time ? t.net : t.loss, { t: i.time, n: time(g.perUnit - i.time) }) : ''));
    if (i.design === 'calc') out.push(t.calcOnly); else out.push(fill(i.design === 'rct' ? t.rct : t.cohort, { p: pct(hr.raw), q: pct(hr.logHR) }) + (i.levels && !i.per ? (i.part < 0.995 ? ' ' + fill(t.part, { k: share(i.part) }) : i.part > 1.005 ? ' ' + t.partMore : '') : ''));
    if (i.design !== 'calc') out.push(t['g' + hr.grade]);
  } else if (hr) {
    const v = { r: nf(Math.exp(hr.raw), 2), lo: nf(Math.exp(hr.rawLo), 2), hi: nf(Math.exp(hr.rawHi), 2) };
    out.push(hr.logHR > 0 ? fill(t.harm, { p: pct(hr.raw) }) : fill(most ? t.most : tiny ? t.tiny : t[hr.why] ?? t.tiny, { ...v, m: hr.grade > 1 ? LEAST.firm : LEAST.weak }));
  } else if (i.studies.length) out.push(t.other);
  const small = [i.contrast && fill(t.contrast, { c: esc(i.contrast[L]) }), i.found?.metas > 0 && fill(t.found, { n: nf(i.found.metas), u: nf(i.found.usable) })].filter(Boolean).join(' ');
  return `<details><summary>${hr || ill ? t.why : t.whyNot}</summary><div class="in">${sick}${out.map(x => `<p>${x}</p>`).join('')}<p class="small">${small}</p>${i.studies.length ? studies(i.studies) : ''}${sums(i, g)}${labs(i)}${i.more ? `<p class="small">${t.further} ${i.more.map(([p, n]) => `<a href="https://pubmed.ncbi.nlm.nih.gov/${esc(p)}/">${esc(n)}</a>`).join(', ')}.</p>` : ''}</div></details>`;
}
const btn = (i, kind, on, text) => `<button type="button" class="have" data-${kind}="${i.id}" aria-pressed="${on}">${text}</button>`;
const at = i => (i.levels.num ? `${nf(i.cur.v)} ${i.levels.num[L]}` : i.cur.l[L]);
const pick = i => i.levels.num ? `<span class="ex"><input type="number" inputmode="numeric" min="0" max="60000" step="any" data-ex="${i.id}" value="${i.cur.v}" aria-label="${esc(i.name[L])}: ${t.now}, ${esc(i.levels.num[L])}">${esc(i.levels.num[L])}</span>` : `<select data-lv="${i.id}" aria-label="${esc(i.name[L])}: ${t.now}">${i.levels.at.map((l, k) => `<option value="${k}"${k === i.now ? ' selected' : ''}>${esc(l.l[L])}</option>`).join('')}</select>`;
// Odkud a kam. U návyků s úrovněmi si „teď“ člověk nastaví sám.
function way(i) {
  const air = i.air && [fill(t.air, { v: nf(P.p.pm, 0) }), t.airGoal], from = i.levels ? pick(i) : air ? esc(air[0]) : i.from && esc(i.from[L]);
  const to = i.levels ? i.goal === null ? '' : i.levels.at[i.goal].l[L] : air ? air[1] : i.dose[L];
  return `<div class="way">${from ? `<span>${t.now} ${from}</span>` : ''}${to ? `<span>${t.goal} <b>${esc(to)}</b></span>` : ''}${i.levels ? `<small>${esc(i.dose[L])}</small>` : ''}</div>`;
}
function row({ i, g }, max) {
  const w = v => Math.max(0, Math.min(100, v / max * 72)), hi = w(g.perDayHi), lo = w(g.perDayLo), name = `<b>${esc(i.name[L])}</b>`;
  return `<div class="row" data-id="${i.id}">${i.ask ? '' : `<input type="checkbox" id="p-${i.id}" data-p="${i.id}"${S.plan.includes(i.id) ? ' checked' : ''}>`}
    <div class="what">${i.ask ? `<div class="nm">${name}</div>` : `<label class="nm" for="p-${i.id}">${name}</label>`}${way(i)}</div>
    <div class="num"><b>${signed(g.perUnit)}</b><span>${esc(i.daily ? t.aDay : i.unit[L])}</span></div>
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
  $('have').innerHTML = P.have.map(({ i, keeps, most }) => `<div class="got"><b>${esc(i.name[L])}</b><span>${most ? t.near : Math.round(keeps) >= LEAST.firm ? fill(t.keeps, { t: signed(keeps) }) : ''}</span>${i.levels ? pick(i) : btn(i, 'h', true, t.doing)}</div>`).join('');
}
const when = i => `<small>${t.when} ${esc(low(i.when[L]))}</small>`;
// Stručně nahoře: na co se zaměřit a co pustit z hlavy. Obojí má stejné místo.
function brief() {
  // Návyk s podmínkou, kterou člověk nepotvrdil (kouření, samota, tlak…), do přehledu nepatří: nevíme, jestli se ho týká.
  const sure = a => a.filter(r => !r.i.ask), best = P.sure.slice(0, 7), off = sure(P.drop).slice(0, 7);
  $('b-do').innerHTML = best.map(({ i, g }) => `<li><b>${esc(i.name[L])}</b><span>${signed(g.perDay)}</span></li>`).join('');
  $('b-off').innerHTML = off.map(({ i }) => `<li><b>${esc(i.name[L])}</b><span>${i.hr ? t.zero : t.unprovenS}</span></li>`).join('');
  const dunno = sure(P.open).filter(x => x.i.top);
  $('b-open').innerHTML = dunno.length ? `${esc(fill(t.dunno, { l: list(dunno.map(x => low(x.i.name[L]))) }))} <a href="#open-box">${t.more3}</a>` : '';
  const safe = sure(P.care).sort((a, b) => (b.i.top ?? 0) - (a.i.top ?? 0)).slice(0, 6);
  $('b-safe').innerHTML = safe.map(({ i }) => `<li><b>${esc((i.thing ?? i.name)[L])}</b><span>${esc(i.swap[L])}</span></li>`).join('');
  $('b-safe-box').hidden = !safe.length; $('b-safe-all').textContent = fill(t.allSafe, { n: P.care.length });
  $('b-do-all').textContent = t.allDo; $('b-off-all').textContent = fill(t.allOff, { n: P.drop.length });
}
function zeros() {
  const draw = (id, a) => {
    $(id).innerHTML = a.map(({ i, tiny, most, ill, clash, shelf }) => {
      const harm = i.hr?.logHR > 0, g = harm && gain(P.mu, P.p.age, P.base, i, P.items), help = id === 'good' && ill;
      const n = harm ? signed(g.perUnit) : help ? `−${pct(ill.l)}` : id === 'care' ? t.danger[danger(i)] : id === 'open' ? clash ? t.clash : i.people || Object.keys(i.dis).length || trials(i).length ? t.scarce : t.blank : i.hr ? t.zero : i.calm ? t.unprovenS : t.noNum, u = harm ? i.unit[L] : help ? low(ill.d.name[L]) : id === 'care' ? t.unsized : '';
      return `<div class="zero"><div class="n"><b${/\d/.test(n) ? '' : ' class="w"'}>${n}</b>${u ? `<span>${esc(u)}</span>` : ''}</div><div><h3>${esc((id === 'care' && i.thing || i.name)[L])}${i.ask ? ` ${when(i)}` : ''}</h3>${i.levels ? way(i) : ''}<p>${esc(i.say[L])}</p>${i.swap ? `<p class="swap"><b>${t.swap}</b> ${esc(i.swap[L])}.</p>` : ''}${tags(i, { tiny, ill: help && ill, shelf })}</div>${detail(i, null, tiny, most, help && ill)}</div>`;
    }).join('');
    $(id + '-box').hidden = !a.length;
  };
  draw('care', P.care); draw('zeros', P.drop); draw('good', P.good); draw('open', P.open);
}

const iso3 = () => places.find(p => p[0] === S.cc)[1];
// Celoživotní riziko nemoci v zemi, posunuté podle toho, co člověk o sobě vyplnil.
function lifeRisk(d, p = P.p) {
  const raw = (d.places?.[iso3()] ?? d.inc?.[C.inc] ?? d.risk)[S.sex], get = id => { const e = D.items.find(i => i.id === id)?.dis[d.id]; return e?.by?.[S.sex] ?? e?.hr; };
  const shift = diseaseShift(p, Object.fromEntries(['koureni', 'hmotnost', 'aerobni'].map(k => [k, get(k)?.logHR])), C.risk);
  return { life: shift ? diseaseRisk(raw, shift).with / 100 : raw, own: shift !== 0 };
}
const man = c => `<svg class="${c}" viewBox="0 0 20 34" aria-hidden="true"><circle cx="10" cy="6" r="5"/><path d="M3 13h14v12h-3v8H6v-8H3z"/></svg>`;
const count = v => nf(v, v < 9.95 ? 1 : 0);
const illCut = (i, id) => { const e = i.dis[id], hr = e.by?.[S.sex] ?? e.hr; return { e, hr, l: hr.logHR * (!e.own && (i.levels || i.air || i.for?.sbp) ? i.part : 1) }; };
// Před čím návyk prokazatelně chrání nejvíc.
const bestIll = i => D.diseases.filter(d => i.dis[d.id] && (!d.sex || d.sex === S.sex)).map(d => ({ d, ...illCut(i, d.id) })).filter(x => x.hr.grade > 1 && x.l < 0).sort((a, b) => a.l - b.l)[0];
// Účinek návyku na nemoc. U návyků s úrovněmi jen ta část, která člověku ještě chybí.
function onIll(i, id) {
  const { e, hr, l } = illCut(i, id);
  const text = i.ask ? i.when[L] : i.levels && !e.own && i.goal !== null ? `${at(i)} → ${i.levels.at[i.goal].l[L]}` : i.air ? `${fill(t.air, { v: nf(P.p.pm, 0) })} → ${t.airGoal}` : e.contrast[L];
  return { e, hr, l, text };
}
function disease() {
  const all = D.diseases.filter(d => !d.sex || d.sex === S.sex).sort((a, b) => a.name[L].localeCompare(b.name[L], t.loc));
  if (!all.some(d => d.id === S.disease)) S.disease = all[0].id;
  $('disease').innerHTML = all.map(d => `<option value="${d.id}"${d.id === S.disease ? ' selected' : ''}>${esc(d.name[L])}</option>`).join('');
  const d = all.find(d => d.id === S.disease), { life, own } = lifeRisk(d), w = S.sex === 'm' ? t.men : t.women;
  // Kouření a váha se týkají jen části lidí. Kdo je nevyplnil, tomu ukážeme čísla pro kuřáka a pro obézního, ne pro průměr.
  const as = { koureni: !S.smoke && [{ smoke: 'current' }, S.sex === 'z' ? t.whoSmokez : t.whoSmoke], hmotnost: !(S.height && S.weight) && [{ height: 180, weight: 105 }, t.whoBig] };
  const pool = P.items;
  const r = pool.filter(i => i.dis[d.id] && !i.have).map(i => {
    const o = onIll(i, d.id), x = as[i.id], l = x ? lifeRisk(d, { ...P.p, ...x[0] }).life : life;
    return { i, ...o, l, cut: o.l, who: x && x[1], name: (i.disName ?? i.name)[L], r: diseaseRisk(l, o.l), zero: !o.l };
  }).sort((a, b) => b.r.fewer - a.r.fewer);
  if (!r.some(x => x.i.id === S.best && x.cut < 0)) S.best = r[0]?.i.id;
  const b = r.find(x => x.i.id === S.best), base = b?.l ?? life, total = Math.round(base * 100), saved = b ? Math.max(0, Math.min(total, Math.round(b.r.fewer))) : 0;
  $('d-head').textContent = fill(own ? t.illHead : t.illHeadAvg, { w: b?.who ? w + b.who : w, n: count(base * 100) }) + (b?.cut < 0 ? ' ' + fill(t.illLess, { h: b.name, n: count(b.r.fewer) }) : '');
  $('hundred').innerHTML = Array.from({ length: 100 }, (_, k) => man(k < total - saved ? 's' : k < total ? 'f' : '')).join('');
  $('hundred').setAttribute('aria-label', fill(t.illAria, { n: total, s: saved }));
  $('d-src').innerHTML = `${esc(d.note[L])} <a href="${esc(d.url)}">${esc(d.source)}</a>${own ? ' ' + (S.sex === 'z' ? t.shiftedz : t.shifted) : ''}`;
  $('d-list').innerHTML = r.length ? r.map(({ i, hr, cut, text, r, name, zero }) => `<button type="button" class="dr" data-d="${i.id}" aria-pressed="${i.id === S.best}"${cut < 0 ? '' : ' disabled'}>
      <b>${esc(name)}</b><strong>${cut < 0 ? '−' : cut > 0 ? '+' : ''}${fill(t.of100, { n: zero ? 0 : count(Math.abs(r.fewer)) })}</strong>
      <span>${esc(text)}</span><span>${cut < 0 ? fill(t.lower, { p: pct(cut) }) : cut > 0 ? fill(t.higher, { p: pct(cut) }) : hr.why === 'gone' ? t.goneS : t.unprovenS}</span></button>`).join('') +
    `<details><summary>${t.illStudies}</summary><div class="in">${r.map(({ e, name }) => `<div><b>${esc(name)}</b>${studies(e.studies)}</div>`).join('')}</div></details>`
    : `<p>${t.illNone2}</p>`;
}

function causes() {
  const c = C.dead; $('priciny').hidden = !c; if (!c) return;
  const top = c[S.sex], max = top[0][1], pool = P.items.filter(i => !i.have);
  $('c-sub').innerHTML = `${fill(t.sDie, { w: S.sex === 'm' ? t.men : t.women, c: esc(placeName(S.cc)), y: c.y })} <a href="${esc(D.causes.url)}">${esc(D.causes.source)}</a>`;
  $('causes').innerHTML = top.map(([id, v]) => {
    const k = D.causes.names[id];
    const best = k.dis ? pool.filter(i => i.dis[k.dis]).map(i => ({ i, l: onIll(i, k.dis).l })).filter(x => x.l < 0).sort((a, b) => a.l - b.l).slice(0, 3).map(x => x.i) : [];
    const say = k.tip ? k.tip[L] : best.length ? fill(t.dieDo, { l: best.map(i => low((i.disName ?? i.name)[L])).join(', ') }) : '';
    return `<div class="cause"><b>${esc(k.name[L])}</b><strong>${share(v)}</strong><div><i style="width:${v / max * 100}%"></i></div>${say ? `<span>${esc(say)}</span>` : ''}</div>`;
  }).join('');
}

/* ---------- co se mění jen s jazykem ---------- */
function words() {
  t = T[S.lang]; L = S.lang === 'cs' ? 0 : 1;
  document.documentElement.lang = S.lang; document.title = t.title;
  for (const e of document.querySelectorAll('[data-t]')) e.textContent = t[e.dataset.t];
  $('s-zero').textContent = fill(t.sZero, { f: LEAST.firm, w: LEAST.weak });
  $('lang').setAttribute('aria-label', t.lang); $('chips').setAttribute('aria-label', t.group);
  for (const b of $('lang').children) b.setAttribute('aria-pressed', b.dataset.l === S.lang);
  $('country').innerHTML = places.map(p => [p[0], placeName(p[0])]).sort((a, b) => a[1].localeCompare(b[1], t.loc)).map(([c, n]) => `<option value="${c}">${esc(n)}</option>`).join('');
  for (const k of ['diabetes', 'mi', 'stroke']) $(k).nextElementSibling.textContent = t.ills[k];
  $('facts').innerHTML = [D.uniqueStudies, D.uniqueMetas, D.used].map((n, k) => `<div><b>${nf(n)}</b>${t.facts[k]}</div>`).join('');
  const src = (u, n) => (u ? ` <a href="${/^\d+$/.test(u) ? `https://pubmed.ncbi.nlm.nih.gov/${u}/` : u}">${esc(n)}</a>` : '');
  $('method').innerHTML = t.method.map(([h, x, u, n]) => `<p><b>${h}</b>${fill(x, { b: nf((D.bias.ratio - 1) * 100), f: LEAST.firm, w: LEAST.weak })}${src(u, n)}</p>`).join('');
  $('cols').innerHTML = t.cols.map(c => `<th>${c}</th>`).join('');
  const yrs = (a, whole = a.every(Number.isInteger)) => a.map(v => nf(v, whole ? 0 : 1)).join(` ${t.and} `) + ' ' + (whole ? t.yrsN(a.at(-1)) : t.yrs);
  $('checks').innerHTML = D.checks.map(c => `<tr><td>${t.checks[c.id]}</td><td data-l="${t.cols[1]}">${yrs(c.pub)}${src(c.pmid, c.src)}</td><td data-l="${t.cols[2]}">${yrs(c.ours, false)}</td></tr>`).join('');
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
  compute(); form(); hero(); brief(); rows(); zeros(); disease(); causes(); save();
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
$('lang').addEventListener('click', e => { const b = e.target.closest('[data-l]'); if (b) { S.lang = b.dataset.l; words(); render(); } });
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
  if (lv) { setLevel(lv, +e.target.value); again(`[data-lv="${lv}"]`); }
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
$('disease').addEventListener('change', e => { S.disease = e.target.value; S.best = ''; disease(); save(); });
$('d-list').addEventListener('click', e => { const b = e.target.closest('[data-d]'); if (b) { S.best = b.dataset.d; disease(); save(); $('d-list').querySelector(`[data-d="${S.best}"]`)?.focus(); } });

try { await setCountry(S.cc); } catch { await setCountry('CZ'); }
$('more').open = S.more;
words(); render();
