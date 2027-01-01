// Z ověřených odhadů spočítá výsledné poměry rizik a zapíše site/data.json pro appku.
import { readFileSync, writeFileSync } from 'node:fs';
import { INTERVENTIONS, DISEASES, GROUPS } from '../data/catalog.mjs';
import { LEVELS, WHEN, PROF } from '../data/levels.mjs';
import { TEXT } from '../data/text.mjs';
import { WORDS } from '../data/words.mjs';
import * as M from '../site/model.js';
const { pool, correct, current } = M;

const J = f => JSON.parse(readFileSync(f, 'utf8'));
const r = v => Math.round(v * 1e5) / 1e5;
// Výsledky jen pro dopočet přes příčiny úmrtí a jejich kódy WHO: srdce a cévy, rakovina celkem, pak jednotlivé příčiny.
export const BIG = { kv: 1100, nador: 610, pneumonie: 390, jicen: 630, zaludek: 640, jatra: 660, melanom: 690, cirhoza: 1230, nehoda: 1530, pady: 1550 };

// Zkouška: pustíme model na otázky, které už někdo spočítal na lidech a publikoval.
function checks(F, items, start) {
  const us = J('site/c/U.json').USA, gb = J('site/c/G.json').GBR, L = Math.log;
  const mu = (s, a, c = us) => M.cohort(c, s, a, start), left = (s, a, b, c) => M.remainingYears(mu(s, a, c), a, { base: b });
  const who = x => M.personBase({ sex: 'm', ...x }, F, us.risk), one = v => Math.round(v * 10) / 10;
  const quit = age => { const p = { sex: 'm', age, smoke: 'current' }; return M.gain(mu('m', age), age, who(p), M.fit(items.find(i => i.id === 'koureni'), p)).years; };
  // Jídelníček: z nejhorší úrovně všeho rovnou na cíl.
  const food = sex => {
    const p = { sex, age: 40, lv: Object.fromEntries(items.filter(i => i.levels).map(i => [i.id, 0])) }, all = items.map(i => M.fit(i, p)).filter(Boolean);
    return M.planGain(mu(sex, 40, gb), 40, { habits: M.habitBase(all) }, all.filter(i => i.group === 'jidlo' && i.hr?.logHR < 0 && !i.ask), all).years;
  };
  // Čtyři léky na srdeční selhání v 70 letech, průměr muže a ženy: přímo poměr rizik ze studie, léky zabírají do roka.
  const heart = ['m', 'z'].reduce((a, s) => { const p = { sex: s, age: 70 }; return a + M.gain(mu(s, 70), 70, 0, M.fit({ ...items.find(i => i.id === 'selhlek'), when: undefined }, p)).years / 2; }, 0);
  const five = s => left(s, 50, L(1.9 * 0.26)) - left(s, 50, L(1.9));
  return [
    { id: 'smoke', pub: [10], ours: [one(left('m', 30, who({ smoke: 'never' })) - left('m', 30, who({ smoke: 'current' })))], pmid: '15213107', src: 'Doll 2004, BMJ' },
    { id: 'quit', pub: [9, 6], ours: [one(quit(40)), one(quit(50))], pmid: '15213107', src: 'Doll 2004, BMJ' },
    { id: 'move', pub: [4.5], ours: [one(left('m', 40, who({ active: 'lots' })) - left('m', 40, who({ active: 'none' })))], pmid: '23139642', src: 'Moore 2012, PLoS Med' },
    { id: 'five', pub: [12.2, 14], ours: [one(five('m')), one(five('z'))], pmid: '29712712', src: 'Li 2018, Circulation' },
    { id: 'ill', pub: [12], ours: [one(left('m', 60, 0, gb) - left('m', 60, L(F.two), gb))], pmid: '26151266', src: 'Di Angelantonio 2015, JAMA' },
    { id: 'food', pub: [10.8, 10.4], ours: [one(food('m')), one(food('z'))], pmid: '37985698', src: 'Fadnes 2023, Nat Food' },
    { id: 'heart', pub: [5.3], ours: [one(heart)], pmid: '40892608', src: 'van Essen 2025, J Am Coll Cardiol' }
  ];
}

export function result(studies, design, bias, wild) {
  const c = correct(pool(studies), design, bias), k = new Set(studies.map(s => s.pmid)).size;
  // Neprůkazné a korekcí smazané výsledky se počítají jako nula. Žádné „možná trochu“.
  const why = !c.proven ? 'unproven' : c.gone ? 'gone' : null;
  // Síla důkazu: 3 = randomizované pokusy, 2 = sledování lidí a i po korekci je celé rozmezí na jedné straně, 1 = rozmezí sahá k nule.
  // Kde se studie rozcházejí skoro úplně (wild = 1, I² nad 95 %) nebo výsledek podle odborného rozboru závisí na způsobu měření (wild = PMID), je i tak slabý.
  const firm = !wild && (c.logHR < 0 ? c.hi < 0 : c.lo > 0);
  return { logHR: why ? 0 : r(c.logHR), lo: r(c.lo), hi: r(c.hi), raw: r(c.raw), rawLo: r(c.rawLo), rawHi: r(c.rawHi), why, grade: design === 'rct' ? 3 : firm ? 2 : 1, k, ...(wild && { wild: 1 }) };
}

// Víc vět z jedné práce patří pod jeden odkaz.
const quotes = a => [...new Set(a.map(s => s.pmid))].map(p => { const own = a.filter(s => s.pmid === p), [s] = own; return { pmid: p, a: s.author, y: s.year, j: s.journal, q: own.map(s => s.quote).join(' […] ') }; });
// Sledování lidí samo nepozná příčinu. Potvrdí-li ji aspoň dva ze tří druhů studií, které to umějí (geny, dvojčata, přirozený pokus), je důkaz aspoň střední.
// Potvrdí-li ji aspoň tři různé cesty, je silný. Počítají se i losované pokusy, které spočítaly úmrtí, čistě zvládnutá zkouška na klam a verdikt odborníků:
// prokázaný karcinogen podle WHO nebo nejvyšší jistota podle GRADE. Verdikt neplatí, když jiný posudek dal míň.
// Když ji žádný nepotvrdil a některý hledal a nenašel nic, je nejvýš slabý. Stejně tak, když návyk neobstál ve zkoušce na klam. Číslo se nemění.
const CAUSAL = ['gen', 'twin', 'nat'];
export function judge(hr, design, lab) {
  const said = w => lab.filter(l => CAUSAL.includes(l.kind) && l.way === w).length, has = (kind, way) => lab.some(l => l.kind === kind && l.way === way);
  const verdict = (has('who', '1') || has('grade', 'high')) && !lab.some(l => l.kind === 'grade' && l.way !== 'high');
  const sure = said('back') + has('long', 'back') + has('ctrl', 'pass') + verdict;
  if (design !== 'cohort' || !hr || hr.wild) return hr;
  if (hr.grade === 2 && sure > 2) return { ...hr, grade: 3, cause: 2 };
  if (hr.grade === 1 && said('back') > 1) return { ...hr, grade: 2, cause: 1 };
  if (hr.grade === 2 && said('none') && !said('back') && !said('mixed')) return { ...hr, grade: 1, cause: -1 };
  if (hr.grade === 2 && !said('back') && lab.some(l => l.kind === 'ctrl' && l.way === 'fake')) return { ...hr, grade: 1, cause: -2 };
  return hr;
}

export function build() {
  const ev = J('data/evidence.json'), base = J('data/baseline.json'), log = J('data/search-log.json'), year = +log.checked.slice(0, 4);
  const cite = (s, on) => ({ pmid: s.pmid, a: s.author, y: s.year, j: s.journal, est: s.est, lo: s.lo, hi: s.hi, q: s.quote, ...(s.power && { p: s.power }), ...(s.sex && { sex: s.sex }), ...(s.what && { w: s.what }), ...(s.full && { full: 1 }), ...(s.auto && { auto: 1 }), ...(!on && { off: 1 }) });
  const pack = e => {
    const use = new Set(current(e.studies, year)), list = e.studies.filter(s => use.has(s)), hr = a => { const h = result(a, e.design, ev.bias.ratio, e.wild); return e.doubt && !h.why ? { ...h, logHR: 0, why: 'doubt' } : h; };   // doubt = odborný rozbor vysvětlil celý účinek zkreslením
    // Když studie rozlišují pohlaví, má každé svoje číslo. Společné práce se počítají do obou.
    const by = list.some(s => s.sex) ? { m: hr(list.filter(s => s.sex !== 'z')), z: hr(list.filter(s => s.sex !== 'm')) } : null;
    return { hr: hr(list), ...(by && { by }), design: e.design, contrast: e.contrast, ...(e.own && { own: 1 }), studies: e.studies.map(s => cite(s, use.has(s))).sort((a, b) => (a.off ?? 0) - (b.off ?? 0)) };
  };
  const items = [], src = a => a.flatMap(x => x.studies).filter((s, k, all) => all.findIndex(x => x.pmid === s.pmid) === k).map(s => ({ pmid: s.pmid, a: s.author, y: s.year }));
  // O kolik účinek po šedesátce ročně slábne, kde to studie změřily.
  const fade = it => { const f = ev.fade.find(f => f.young && (f.ids?.includes(it.id) || f.group === it.group && !f.not?.includes(it.id))); return f && { fade: M.fading(f.young, f.old) }; };
  // Účinek jedné jednotky dolů na úmrtnost: horní tlak o 1 mmHg (léky na tlak), LDL o 1 mmol/l (statiny).
  const bp = result(current(ev.effects.find(e => e.i === 'tlak' && e.out === 'umrti').studies, year), 'rct', 1), ten = k => bp[k] / 10, ln = Math.log, { ldl } = ev.chain;
  const per1 = { sbp: { logHR: ten('logHR'), lo: ten('lo'), hi: ten('hi') }, ldl: { logHR: ln(ldl.est), lo: ln(ldl.lo), hi: ln(ldl.hi) } };
  for (const { q, term, ...it } of INTERVENTIONS) {
    const mine = ev.effects.filter(e => e.i === it.id), death = mine.filter(e => e.out === 'umrti'), one = death.find(e => !e.level && !e.info), per = death.filter(e => e.level);
    const info = death.find(e => e.info);   // studie neměřily délku života zdravých lidí po změně návyku: ukážeme je, minuty z nich nepočítáme
    // Jiný druh důkazu než studie na lidech: zařazení podle WHO, chemie, pokusy na zvířatech a buňkách. Do minut nevstupuje.
    const raw = ev.lab.filter(l => l.i === it.id), lab = raw.map(({ kind, way, say, yr, studies }) => ({ kind, way, say, ...(yr && { yr }), studies: quotes(studies) }));
    const { src, ...lev } = LEVELS[it.id] ?? {};
    // Dopočet z pokusů: o kolik návyk změnil tlak nebo cholesterol × co stejná změna dělá s úmrtností.
    const n = raw.find(l => l.n)?.n, via = n && M.chain(n, per1[n.by]), calc = via && { by: n.by, v: n.est, logHR: r(via.logHR), lo: r(via.lo), hi: r(via.hi) };
    // Vedlejší výsledky jen pro dopočet.
    const big = Object.fromEntries(mine.filter(e => BIG[e.out]).map(e => { const { studies, ...x } = pack(e); return [e.out, { ...x, studies: studies.map(({ q, ...s }) => ({ ...s, q })) }]; }));
    const main = one && pack(one);
    if (main) { main.hr = judge(main.hr, main.design, raw); if (main.by) for (const k in main.by) main.by[k] = judge(main.by[k], main.design, raw); }
    items.push({
      ...it, ...fade(it), ...TEXT[it.id], ...(WORDS[it.id] && { find: WORDS[it.id] }), ...(main || { hr: null, studies: (per[0] ? per : info ? [info] : []).flatMap(e => e.studies.map(s => cite(s, true))), ...(info && { contrast: info.contrast, people: info.people, design: info.design }) }),
      ...(lab.length && { lab }), ...(calc && { calc }), ...(Object.keys(big).length && { big }),
      // Kde délku života nikdo neměřil a návyk má ve výčtu `calc`, je hlavním číslem dopočet, vždy jako slabý důkaz.
      ...(it.calc && { hr: { ...calc, raw: calc.logHR, rawLo: calc.lo, rawHi: calc.hi, why: calc.hi < 0 ? null : 'unproven', grade: 1, k: 1 }, design: 'calc' }),
      ...(LEVELS[it.id] && { levels: lev }), ...(per.length && { per: Object.fromEntries(per.map(e => [e.level, judge(pack(e).hr, e.design, raw)])), design: per[0].design }),
      ...(WHEN[it.id] && { when: WHEN[it.id] }), ...(PROF[it.id] && { prof: PROF[it.id] }), found: log.items[it.id],
      dis: Object.fromEntries(mine.filter(e => e.out !== 'umrti' && !BIG[e.out]).map(e => [e.out, pack(e)]))
    });
  }
  return {
    updated: log.checked, uniqueStudies: log.uniqueStudies, uniqueMetas: log.uniqueMetas, used: new Set(ev.effects.flatMap(e => current(e.studies, year).map(s => s.pmid))).size,
    bias: ev.bias, factors: ev.factors, groups: GROUPS, items, checks: checks(ev.factors, items, year),
    causes: { ...base.causes, big: BIG }, chain: ev.chain, late: ev.late.map(({ pmid, i, now, always, author, year, quote }) => ({ pmid, i, now, always, a: author, y: year, q: quote })), ramp: src(ev.ramp), fade: src(ev.fade), mix: src(ev.mix), well: src(ev.well), ctrl: src(ev.lab.filter(l => l.kind === 'ctrl' && ['aerobni', 'televize', 'kava'].includes(l.i))),
    diseases: DISEASES.filter(d => base.diseases[d.id]).map(({ q, term, ...d }) => ({ ...d, ...base.diseases[d.id] }))
  };
}
if (process.argv[1]?.endsWith('build.mjs')) {
  const d = build();
  writeFileSync('site/data.json', JSON.stringify(d));
  console.log(`data.json: ${d.items.length} návyků, ${d.diseases.length} nemocí, ${d.used} použitých prací, ${Math.round(JSON.stringify(d).length / 1024)} kB`);
}
