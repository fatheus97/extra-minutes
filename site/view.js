// Výpočet pro člověka a texty k němu. Nesahá na stránku, proto ho používá appka i generátor stránek pro vyhledávače.
import { hidden, proof, cohort, personBase, habitBase, fit, gain, diseaseRisk, diseaseShift, throughCauses, worth, shelf, danger, late, LEAST } from './model.js';

// Společný stav: data, země (C, iso), nastavení člověka (S), texty (t) a jazyk (L = 0 česky, 1 anglicky). P = všechno spočítané.
export let D, C, iso, S, t, L, P;
export function use(o) { ({ D, C, iso, S, t, L } = { D, C, iso, S, t, L, ...o }); }

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fill = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k]);
export const nf = (v, d = 0) => v.toLocaleString(t.loc, { minimumFractionDigits: d, maximumFractionDigits: d });
export const list = a => new Intl.ListFormat(t.loc, { type: 'conjunction' }).format(a);
export const unit = (n, u) => new Intl.NumberFormat(t.loc, { style: 'unit', unit: u, unitDisplay: 'long', maximumFractionDigits: 0 }).format(n);
export const low = s => (/^\p{Lu}[\p{Ll} ]/u.test(s) && !/^Mediterranean/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
export const year = n => fill(t.years[0], { n: nf(n, 1) });

export function time(min) {                                 // 45 s, 7 min, 3,5 h, 12 dní
  const a = Math.abs(min);
  if (a < 1) return `${nf(Math.round(a * 60))} ${t.s}`;
  if (a < 100) return `${nf(Math.round(a))} ${t.min}`;
  if (a < 2880) return `${nf(a / 60, a < 600 ? 1 : 0)} ${t.h}`;
  return unit(Math.round(a / 1440), 'day');
}
export const signed = m => (m < 0 ? '−' : '+') + time(m);
export const span = y => (y >= 0.95 ? year(y) : y * 12 >= 3 ? unit(Math.round(y * 12), 'month') : unit(Math.round(y * 365.25), 'day'));
// Totéž za celý život: 53 dní, 1,2 roku.
export const whole = g => fill(t.whole, { y: (g.years < 0 ? '−' : '') + span(Math.abs(g.years)) });
export const share = v => nf(Math.abs(v) * 100, Math.abs(v) < 0.095 ? 1 : 0) + (L ? '%' : ' %');
export const pct = l => share(1 - Math.exp(l));

/* ---------- výpočet pro člověka ---------- */
const now = new Date().getFullYear();
export const ILLS = ['diabetes', 'mi', 'stroke', 'asthma'];
// Věta na kartě. Kdo má astma, dozví se navíc, co to pro něj znamená.
export const say = i => i.say[L] + (S.asthma && i.asthma ? ' ' + i.asthma[L] : '');
export function compute() {
  const p = { sex: S.sex, age: S.age };
  for (const k of ['smoke', 'active', 'drink', 'height', 'weight', 'sbp']) if (S[k]) p[k] = S[k];
  const told = S.healthy || ILLS.some(k => S[k]);
  for (const k of ILLS) if (S[k]) p[k] = true; else if (told) p[k] = false;
  Object.assign(p, { lv: S.lv, ex: S.ex, on: S.on, done: S.done, pm: C.risk.pm.v });
  const mu = cohort(C, p.sex, p.age, now), items = D.items.map(i => fit(i, p)).filter(Boolean), base = { ...personBase(p, D.factors, C.risk), habits: habitBase(items) };
  // Kdo o kouření nic neřekl, tomu ukážeme zisk kuřáka z kuřákova výchozího stavu.
  const from = i => (i.ask && i.id === 'koureni' ? { ...base, ...personBase({ ...p, smoke: 'current' }, D.factors, C.risk) } : base);
  const rows = items.filter(i => i.hr?.logHR < 0).map(i => ({ i, g: gain(mu, p.age, from(i), i, items) }));
  // Drobnosti a nejisté drobky do žebříčku nepatří.
  const good = rows.filter(r => worth(r.i.hr.grade, r.g.perDay)).sort((a, b) => b.g.perDay - a.g.perDay), mine = good.filter(r => !r.i.ask), sure = r => r.i.hr.grade > 1;
  // Co drží návyk, který už člověk má: kolik by ztratil, kdyby přestal.
  const keeps = i => { const l = i.had; return !i.levels && l < 0 ? gain(mu, p.age, base, { ...i, hr: { logHR: l, lo: l, hi: l } }, items.map(x => (x.id === i.id ? { ...x, had: 0 } : x))) : { perDay: 0, years: 0 }; };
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
    drop: out('drop'), good: out('good'), care: out('care').sort((a, b) => (S.asthma ? !!b.i.asthma - !!a.i.asthma : 0) || danger(b.i) - danger(a.i)),
    // Nejdřív to, o čem se studie hádají, pak to, k čemu žádné pořádné nejsou.
    open: out('open').map(x => ({ ...x, clash: x.i.hr?.k > 1 || x.i.people === 'mixed' })).sort((a, b) => !!b.clash - !!a.clash),
    plan: mine.filter(r => S.plan.includes(r.i.id)).map(r => r.i)
  };
}

export const link = s => `<a href="https://pubmed.ncbi.nlm.nih.gov/${esc(s.pmid)}/">${esc(s.a)} ${esc(s.y)}, ${esc(s.j)}</a>`;
export function studies(a) {
  return '<ul>' + a.map(s => {
    const tags = [s.off && t.off, s.sex && t.only[s.sex], s.p && (s.p === -1 ? t.flip : t.power), s.full && t.full, s.auto && t.auto].filter(Boolean);
    return `<li${s.off ? ' class="off"' : ''}>${link(s)}: ${s.w ? `${esc(s.w[L])}, ` : ''}${fill(t.rr, { e: nf(s.est, 2), lo: nf(s.lo, 2), hi: nf(s.hi, 2) })}${tags.length ? `, ${tags.join(', ')}` : ''}<q lang="en">${esc(s.q)}</q></li>`;
  }).join('') + '</ul>';
}
// Dopočet: kolik minut by návyk přidal jen přes nemoci, na které podle studií působí (sick), a jen přes tlak nebo cholesterol (mid).
export function calc(i) {
  const cod = C.cod?.[S.sex], out = {};
  const code = Object.fromEntries(Object.entries(D.causes?.names ?? {}).filter(([, n]) => n.dis).map(([c, n]) => [n.dis, +c]));
  const known = D.diseases.filter(d => i.dis[d.id] && code[d.id] && (!d.sex || d.sex === S.sex)).map(d => ({ c: code[d.id], name: d.name[L], ...illCut(i, d.id) }));
  const wide = Object.entries(D.causes.big).filter(([k]) => i.big?.[k]).map(([k, c]) => ({ c, name: t.big[k] ?? D.causes.names[c].name[L], ...illCut({ ...i, dis: i.big }, k) })), list = [...known, ...wide];
  // Souhrnná skupina bere jen to, co nemá vlastní číslo: srdce a cévy bez infarktu a mrtvice, rakovina bez jednotlivých nádorů.
  for (const [c, from, to] of [[1100, 1100, 1170], [610, 610, 800]]) { const x = wide.find(x => x.c === c); if (x) x.but = list.map(x => x.c).filter(x => x > from && x < to); }
  if (cod && list.some(x => x.hr.logHR)) {
    const at = k => throughCauses(P.mu, P.p.age, P.base, cod, list.map(x => ({ c: x.c, but: x.but, l: x.hr.why || !x.hr.logHR ? 0 : x.l * x.hr[k] / x.hr.logHR })), i.ramp, i.fade).perDay;
    const [lo, hi] = [at('lo'), at('hi')].sort((a, b) => a - b), has = (...k) => k.every(x => i.dis[x] || i.big?.[x]);
    out.sick = { v: at('logHR'), lo, hi, names: list.filter(x => x.hr.logHR && !x.hr.why).map(x => low(x.name)), full: (has('kv') || has('ichs', 'mrtvice')) && (i.design === 'rct' || has('nador') || has('plice', 'strevo')), src: wide };
    // Srážka za zkreslení ubírá malým účinkům na jednotlivé nemoci víc než celku, proto se pro srovnání berou neočištěná čísla na obou stranách.
    if (i.full?.raw < 0 && i.part) out.share = at('raw') / gain(P.mu, P.p.age, P.base, { ...i, had: 0, hr: { logHR: i.full.raw * i.part, lo: 0, hi: 0 } }).perDay;
  }
  if (i.calc) { const g = gain(P.mu, P.p.age, P.base, { ...i, hr: i.calc }); out.mid = { v: g.perDay, lo: g.perDayLo, hi: g.perDayHi }; }
  return out;
}
export const about = x => (Math.abs(x.v) < 1 ? t.under1 : signed(x.v));
// Sedí dopočet s číslem ze studií? Že nesedí, řekneme jen tam, kde známe srdce i rakovinu, tedy většinu úmrtí.
function fits(c, g) {
  if (!g || !c.sick && !c.mid) return null;
  const k = Math.max(c.share ?? 0, (c.mid?.v ?? 0) / g.perDay);
  return k >= 0.5 ? 'fits' : !c.sick?.full ? null : k >= 0.2 ? 'some' : 'bare';
}
// Skrytá třetí věc: jak silná by musela být, aby rozdíl v úmrtích vyrobila sama. Jen kde studie rozdíl prokázaly. U pokusů ji vyloučil los.
export function unseen(i) {
  const h = i.full, at = v => Math.round(Math.exp(Math.max(0, v)) * 100) / 100;
  if (!h?.raw || i.design === 'calc' || h.why === 'unproven' || h.why === 'doubt') return null;
  if (i.design === 'rct') return { draw: true };
  const r = at(Math.abs(h.raw)), near = at(h.raw < 0 ? -h.rawHi : h.rawLo);
  return { r, near, e: hidden(r), low: hidden(near), firm: hidden(near) >= D.factors.diabetes };
}
const mark = '<i aria-hidden="true">i</i>';
// Vysvětlivka dole na stránce: co číslo znamená a výpočet krok za krokem na kartě, ze které člověk přišel.
export function unseenHow(id = 'konopi') {
  const h = t.hid, from = P.items.find(i => i.id === id), u = from && unseen(from), i = u && !u.draw ? from : P.items.find(i => i.id === 'konopi'), x = unseen(i), n2 = v => nf(v, 2), c = proof(Math.round(x.e * 100) / 100);
  const v = { c: esc(i.contrast?.[L] ?? fill(h.vs, { a: i.levels.at[i.goal].l[L], b: i.cur.l[L] })), r: n2(x.r), m: n2(x.r - 1), e: n2(x.e), p: nf(c.share * 100), a: nf(c.a), b: nf(c.b), n: n2(x.near), o: n2(x.near - 1), l: n2(x.low) };
  const steps = h.steps.map(([b, ...a], k) => `<li><b>${b}</b>${(k === 3 && x.near === 1 ? [h.edge] : a).map(s => (/[√÷]/.test(s) ? `<span class="sum">${fill(s, v)}</span>` : `<span>${fill(s, v)}</span>`)).join('')}</li>`).join('');
  const text = h.text.map(([b, s, src]) => `<p><b>${b}</b>${fill(s, { d: nf(D.factors.diabetes, 1), s: nf(D.factors.current[S.sex], S.sex === 'z' ? 0 : 1) })}${src ? ' ' + src.map(([p, n]) => `<a href="https://pubmed.ncbi.nlm.nih.gov/${p}/">${n}</a>`).join(', ') : ''}</p>`).join('');
  return `<h3>${h.h}</h3><div class="hid"><div>${text}</div><div class="steps"><h4>${fill(h.ex, { n: esc(i.name[L]) })}</h4>${u?.draw ? `<p class="small">${fill(h.not, { n: esc(from.name[L]) })}</p>` : ''}<ol>${steps}</ol></div></div>`;
}
// Bubliny: jaký druh důkazu existuje a co z něj vyšlo.
const years = v => (Number.isInteger(v) ? `${v} ${t.yrsN(v)}` : `${nf(v, 1)} ${t.yrs}`);
export function tags(i, { g, tiny, ill, shelf } = {}) {
  const out = [], hr = i.full, add = (kind, text, cls) => out.push(`<span class="tag ${cls}"><b>${t.kind[kind]}</b> ${text}</span>`);
  if (hr?.logHR > 0) add(i.design, t.way.harm, 'bad');
  else if (g) add(i.design, t.proof[i.hr.grade], 'yes');
  else if (hr && !hr.why) add(i.design, tiny ? t.way.tiny : t.proof[hr.grade], 'nil');
  else if (hr) { const clash = hr.why === 'unproven' && hr.rawLo < Math.log(0.8); add(i.design, clash ? (hr.k > 1 ? t.way.mixed : t.way.few) : t.way.none, clash ? 'half' : 'nil'); }
  else if (i.people) add(i.design ?? 'people', t.way[i.people], { none: 'nil', harm: 'bad', help: 'yes' }[i.people] ?? 'half');
  else if (shelf !== 'good') add('people', Object.keys(i.dis).length ? t.way.few : trials(i).length ? t.way.nolife : t.way.no, Object.keys(i.dis).length ? 'half' : 'gap');
  const u = unseen(i);
  if (u) out.push(`<a class="tag ${u.draw || u.firm ? 'yes' : 'half'}" href="#s-${i.id}" title="${t.hid.link}"><b>${t.kind.hid}</b> ${u.draw ? t.hid.draw : fill(t.hid.least, { e: nf(u.e, 1) })} ${mark}</a>`);
  if (ill) add(ill.e.design, t.way.ill, 'yes');
  else if (shelf === 'good' && !i.hr && !i.people) { const e = D.diseases.filter(d => i.dis[d.id] && (!d.sex || d.sex === S.sex)).map(d => i.dis[d.id])[0]; if (e) add(e.design, t.way.few, 'half'); }   // nemoc hlídá, ale důkaz je slabý
  for (const l of [...trials(i), ...trials(i, false)]) l.kind === 'who' ? add('who', t.who[l.way], l.way === '2B' ? 'half' : 'bad') : add(l.kind, l.yr ? fill(t.way.well, { n: years(l.yr) }) : l.kind === 'chem' && l.way === 'harm' ? t.way.stuff : t.way[l.way], { harm: 'bad', liver: 'bad', ldlup: 'bad', bpup: 'bad', none: 'nil', horm: 'nil', nokg: 'nil', nomem: 'nil', nocramp: 'nil', tiny: 'nil', clock: 'half', predia: 'half', narrow: 'half', nosick: 'nil', maysick: 'half', halfcalm: 'half', sleepq: 'half', mixed: 'half', clot: 'half', pulse: 'half', few: 'half', hint: 'half', part: 'half', fake: 'nil', t120: 'half', slow: 'half', fade: 'half', maybe: 'half', added: 'half', same: 'nil', noch: 'nil', any: 'nil', weaker: 'half', myth: 'half', lowmod: 'half', low: 'half', split: 'half', vlow: 'nil', sureno: 'nil', lungs: 'bad', asthma: 'half', returns: 'half' }[l.way] ?? 'yes');
  if (i.design !== 'calc') {
    const c = calc(i), f = fits(c, g), x = c.sick && c.mid ? (c.sick.v > c.mid.v ? c.sick : c.mid) : c.sick ?? c.mid;
    if (f) add('calc', t.way[f], { fits: 'yes', some: 'half', bare: 'nil' }[f]);
    else if (x && !(g && i.design === 'rct')) add('calc', (g && x.v >= 1 ? t.least : '') + about(x) + (x.lo < 0 && x.v > 0 ? ` ${t.unsure}` : ''), x.v < 0 ? 'bad' : Math.abs(x.v) < 1 ? 'nil' : x.lo < 0 ? 'half' : 'yes');
  }
  return out.length ? `<span class="tags">${out.join('')}</span>` : '';
}
// Pokusy na lidech, lidé, kteří návyk změnili, množství, výsledek bez nemocných, zdravé roky, rychlost účinku, stáří, zkouška na klam a posudek odborníků mají vlastní nadpis. Geny, chemie a zvířata jsou až za nimi.
const OWN = ['virus', 'chg', 'dose', 'rev', 'well', 'when', 'age', 'ctrl', 'grade'], order = l => (OWN.includes(l.kind) ? OWN.indexOf(l.kind) : OWN.length);
export const trials = (i, yes = true) => (i.lab ?? []).filter(l => (l.kind === 'trial') === yes).sort((a, b) => order(a) - order(b));
const labs = i => [['trialHead', trials(i)], ...OWN.map(k => [`${k}Head`, trials(i, false).filter(l => l.kind === k)]), ['labHead', trials(i, false).filter(l => !OWN.includes(l.kind))]].map(([head, a]) =>
  a.length ? `<p><b>${t[head]}</b></p>` + a.map(l => `<div><p>${head === 'labHead' ? `${t.kind[l.kind]} ` : ''}${esc(l.say[L])}</p><ul>${l.studies.map(s => `<li>${link(s)}<q lang="en">${esc(s.q)}</q></li>`).join('')}</ul></div>`).join('') : ''
).join('');
function sums(i, g) {
  const c = calc(i), f = fits(c, g), out = [], v = x => ({ m: about(x), lo: signed(x.lo), hi: signed(x.hi) }), pm = (p, n) => `<a href="https://pubmed.ncbi.nlm.nih.gov/${p}/">${n}</a>`;
  if (c.sick) out.push(`<p>${fill(t.cSick, { ...v(c.sick), l: esc(list(c.sick.names)) })}${f ? ' ' + t['c_' + f] : ''}</p>`, ...c.sick.src.map(x => `<p>${esc(x.name)}:</p>${studies(x.e.studies)}`));
  if (c.mid) out.push(`<p>${fill(t[i.calc.v < 0 ? 'cLess' : 'cMore'][i.calc.by], { ...v(c.mid), v: nf(Math.abs(i.calc.v), 1) })}${i.calc.by === 'ldl' ? ` ${pm(D.chain.ldl.pmid, `${esc(D.chain.ldl.author)} ${D.chain.ldl.year}`)}` : ''}</p>`);
  return out.length ? `<p><b>${g && i.design !== 'calc' ? t.calcHead : t.calcOwn}</b></p>${out.join('')}` : '';
}
export function detail(i, g, tiny, most, ill) {
  const out = [], hr = i.full;
  // Procenta u nemoci mají vlastní studie, ty patří nahoru.
  const sick = ill ? `<p>${esc(ill.d.name[L])}: ${fill(t.lower, { p: pct(ill.l) })}. ${fill(t.contrast, { c: esc(ill.e.contrast[L]) })}</p>${studies(ill.e.studies)}${hr || i.studies.length ? `<p><b>${t.life}</b></p>` : ''}` : '';
  if (g) {
    out.push(fill(g.yearsLo > 0 ? t.total : t.totalWeak, { y: span(g.years), lo: span(Math.max(0, g.yearsLo)), hi: span(g.yearsHi) }) +
      (i.time ? ' ' + fill(g.perUnit > i.time ? t.net : t.loss, { t: i.time, n: time(g.perUnit - i.time) }) : ''));
    if (i.design === 'calc') out.push(t.calcOnly); else out.push(fill(i.design === 'rct' ? t.rct : t.cohort, { p: pct(hr.raw), q: pct(hr.logHR) }) + (i.levels && !i.per ? (i.part < 0.995 ? ' ' + fill(t.part, { k: share(i.part) }) : i.part > 1.005 ? ' ' + t.partMore : '') : ''));
    if (i.design !== 'calc') out.push(hr.wild ? t.gWild : hr.cause ? t.gCause[hr.cause] : t['g' + hr.grade]);
  } else if (hr) {
    const v = { r: nf(Math.exp(hr.raw), 2), lo: nf(Math.exp(hr.rawLo), 2), hi: nf(Math.exp(hr.rawHi), 2) };
    out.push(hr.logHR > 0 ? fill(t.harm, { p: pct(hr.raw) }) : fill(i.design === 'calc' ? t.calcTiny : most ? t.most : tiny ? t.tiny : t[hr.why] ?? t.tiny, { ...v, m: hr.grade > 1 ? LEAST.firm : LEAST.weak }));
  } else if (i.studies.length) out.push(t.other);
  const u = unseen(i);
  if (u) out.push(`<b>${t.kind.hid}</b> ${u.draw ? t.hid.drawn : `${fill(t.hid.one, { e: nf(u.e, 1) })} ${u.near > 1 ? fill(t.hid.low, { e: nf(u.low, 1) }) : t.hid.zero}`} <a class="to" href="#s-${i.id}">${t.hid.link} ${mark}</a>`);
  const small = [i.contrast && fill(t.contrast, { c: esc(i.contrast[L]) }), i.found?.metas > 0 && fill(t.found, { n: nf(i.found.metas), u: nf(i.found.usable) })].filter(Boolean).join(' ');
  return `<details><summary>${hr || ill ? t.why : t.whyNot}</summary><div class="in">${sick}${out.map(x => `<p>${x}</p>`).join('')}<p class="small">${small}</p>${i.studies.length ? studies(i.studies) : ''}${sums(i, g)}${labs(i)}${i.more ? `<p class="small">${t.further} ${i.more.map(([p, n]) => `<a href="https://pubmed.ncbi.nlm.nih.gov/${esc(p)}/">${esc(n)}</a>`).join(', ')}.</p>` : ''}</div></details>`;
}
export const at = i => (i.levels.num ? `${nf(i.cur.v)} ${i.levels.num[L]}` : i.cur.l[L]);
// Celoživotní riziko nemoci v zemi, posunuté podle toho, co člověk o sobě vyplnil.
export function lifeRisk(d, p = P.p) {
  const raw = (d.places?.[iso] ?? d.inc?.[C.inc] ?? d.risk)[S.sex], get = id => { const e = D.items.find(i => i.id === id)?.dis[d.id]; return e?.by?.[S.sex] ?? e?.hr; };
  const shift = diseaseShift(p, Object.fromEntries(['koureni', 'hmotnost', 'aerobni'].map(k => [k, get(k)?.logHR])), C.risk);
  return { life: shift ? diseaseRisk(raw, shift).with / 100 : raw, own: shift !== 0 };
}
export const count = v => nf(v, v < 9.95 ? 1 : 0);
export const illCut = (i, id) => { const e = i.dis[id], hr = e.by?.[S.sex] ?? e.hr; return { e, hr, l: hr.logHR * (!e.own && (i.levels || i.air || i.for?.sbp) ? i.part : 1) }; };
// Před čím návyk prokazatelně chrání nejvíc.
export const bestIll = i => D.diseases.filter(d => i.dis[d.id] && (!d.sex || d.sex === S.sex)).map(d => ({ d, ...illCut(i, d.id) })).filter(x => x.hr.grade > 1 && x.l < 0).sort((a, b) => a.l - b.l)[0];
// Podmínka, kterou člověk nepotvrdil: „když žiješ bez partnera“. Nikdy ne „žiješ bez partnera“, to o něm nevíme.
export const iff = i => `${t.when} ${low(i.when[L])}`;
// Účinek návyku na nemoc. U návyků s úrovněmi jen ta část, která člověku ještě chybí.
export function onIll(i, id) {
  const { e, hr, l } = illCut(i, id);
  const text = i.ask ? iff(i) : i.levels && !e.own && i.goal !== null ? `${at(i)} → ${i.levels.at[i.goal].l[L]}` : i.air ? `${fill(t.air, { v: nf(P.p.pm, 0) })} → ${t.airGoal}` : e.contrast[L];
  return { e, hr, l, text };
}
// Co sráží riziko jedné nemoci: `r` = co platí pro každého nebo co člověk potvrdil, `ask` = jen když se ho to týká.
export function ills(d) {
  const { life, own } = lifeRisk(d);
  // Kouření a váha se týkají jen části lidí. Kdo je nevyplnil, tomu ukážeme čísla pro kuřáka a pro obézního, ne pro průměr.
  const as = { koureni: !S.smoke && [{ smoke: 'current' }, S.sex === 'z' ? t.whoSmokez : t.whoSmoke], hmotnost: !(S.height && S.weight) && [{ height: 180, weight: 105 }, t.whoBig] };
  const all = P.items.filter(i => i.dis[d.id] && !i.have).map(i => {
    const o = onIll(i, d.id), x = as[i.id], l = x ? lifeRisk(d, { ...P.p, ...x[0] }).life : life;
    return { i, ...o, l, cut: o.l, who: x && x[1], name: (i.disName ?? i.name)[L], r: diseaseRisk(l, o.l), zero: !o.l };
  }).sort((a, b) => b.r.fewer - a.r.fewer);
  return { life, own, r: all.filter(x => !x.i.ask), ask: all.filter(x => x.i.ask) };
}
// Co proti nemoci pomáhá nejvíc, jednou nebo dvěma větami. `a` = návyky { name, ask, cut, grade } od nejsilnějšího.
// Do věty jen to, co má aspoň střední důkaz. Největší účinek jde první: u rakoviny plic kouření, ne zelenina.
export function helps(a) {
  const good = a.filter(x => x.cut < 0), top = (ask, n) => { const b = good.filter(x => !!x.ask === ask), c = b.filter(x => x.grade > 1); return (c.length ? c : b).slice(0, n); };
  const all = top(false, 3), some = top(true, 3), first = some.length > 0 && !(all.length && good.indexOf(all[0]) < good.indexOf(some[0])), say = b => b.map(x => low(x.name)).join(', ');
  const text = first ? [fill(t.dieFirst, { l: say(some) }), all.length && fill(t.dieAll, { l: say(all) })] : [all.length && fill(t.dieDo, { l: say(all) }), some.length && fill(t.dieAsk, { l: say(some) })];
  return { first, text: text.filter(Boolean).join(' ') };
}
// Slovo u toho, co pustit z hlavy: změřená nula, drobnost, nebo neprokázáno.
export const nil = i => i.hr ? t.zero : i.people === 'mixed' ? t.slight : t.unprovenS;
// Co o návyku říct jedním slovem, když nemá minuty: 0 min, škodí, studie se hádají…
export function verdict({ i, ill, clash, shelf }) {
  if (i.hr?.logHR > 0) { const g = gain(P.mu, P.p.age, P.base, i, P.items); return { n: signed(g.perUnit), u: `${i.unit[L]}, ${whole(g)}` }; }
  if (shelf === 'good' && ill) return { n: `−${pct(ill.l)}`, u: low(ill.d.name[L]) };
  if (shelf === 'care') { const v = calc(i).sick?.v; return { n: t.danger[danger(i)], u: v > 0 ? fill(t.sized, { m: v < 1 ? t.under1 : time(v) }) : t.unsized }; }
  if (shelf === 'open') return { n: clash ? t.clash : i.hr || i.people || Object.keys(i.dis).length || trials(i).length || i.lab?.some(l => l.kind === 'nat') ? t.scarce : t.blank, u: '' };
  return { n: i.hr || i.calm ? nil(i) : t.noNum, u: '' };
}
export const pick = i => i.levels.num ? `<span class="ex"><input type="number" inputmode="numeric" min="0" max="60000" step="any" data-ex="${i.id}" value="${i.cur.v}" aria-label="${esc(i.name[L])}: ${t.now}, ${esc(i.levels.num[L])}">${esc(i.levels.num[L])}</span>` : `<select data-lv="${i.id}" aria-label="${esc(i.name[L])}: ${t.now}">${i.ask ? `<option value="" selected>${t.unknown}</option>` : ''}${i.levels.at.map((l, k) => `<option value="${k}"${k === i.now && !i.ask ? ' selected' : ''}>${esc(l.l[L])}</option>`).join('')}</select>`;
// Odkud a kam. U návyků s úrovněmi si „teď“ člověk nastaví sám.
export function way(i) {
  const air = i.air && [fill(t.air, { v: nf(P.p.pm, 0) }), t.airGoal], from = i.levels ? pick(i) : air ? esc(air[0]) : !i.ask && i.from && esc(i.from[L]);
  const to = i.levels ? i.goal === null ? '' : i.levels.at[i.goal].l[L] : air ? air[1] : i.dose[L];
  return `<div class="way">${i.ask ? `<span class="if">${esc(iff(i))}</span>` : ''}${from ? `<span>${t.now} ${from}</span>` : ''}${to ? `<span>${t.goal} <b>${esc(to)}</b></span>` : ''}${i.levels ? `<small>${esc(i.dose[L])}</small>` : ''}</div>`;
}
// Jak ta čísla vznikla: počty studií, postup a zkouška proti cizím výpočtům.
export function how() {
  const facts = [D.uniqueStudies, D.uniqueMetas, D.used].map((n, k) => `<div><b>${nf(n)}</b>${t.facts[k]}</div>`).join('');
  const src = (u, n) => (u ? ` <a href="${/^\d+$/.test(u) ? `https://pubmed.ncbi.nlm.nih.gov/${u}/` : u}">${esc(n)}</a>` : '');
  const method = t.method.map(([h, x, u, n]) => `<p><b>${h}</b>${fill(x, { b: nf((D.bias.ratio - 1) * 100), f: LEAST.firm, w: LEAST.weak, n: D.late.length, s: nf(late(D.late) * 100) })}${D[u] ? D[u].map(s => src(s.pmid, `${s.a} ${s.y}`)).join(',') : src(u, n)}</p>`).join('');
  const cols = t.cols.map(c => `<th>${c}</th>`).join('');
  const yrs = (a, whole = a.every(Number.isInteger)) => a.map(v => nf(v, whole ? 0 : 1)).join(` ${t.and} `) + ' ' + (whole ? t.yrsN(a.at(-1)) : t.yrs);
  const checks = D.checks.map(c => `<tr><td>${t.checks[c.id]}</td><td data-l="${t.cols[1]}">${yrs(c.pub)}${src(c.pmid, c.src)}</td><td data-l="${t.cols[2]}">${yrs(c.ours, false)}</td></tr>`).join('');
  return { facts, method, cols, checks };
}
