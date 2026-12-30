// Z ověřených odhadů spočítá výsledné poměry rizik a zapíše site/data.json pro appku.
import { readFileSync, writeFileSync } from 'node:fs';
import { INTERVENTIONS, DISEASES, GROUPS } from '../data/catalog.mjs';
import { TEXT } from '../data/text.mjs';
import * as M from '../site/model.js';
const { pool, correct } = M;

const J = f => JSON.parse(readFileSync(f, 'utf8'));
const r = v => Math.round(v * 1e5) / 1e5;
// Zkouška: pustíme model na otázky, které už někdo spočítal na lidech a publikoval.
function checks(F, items, start) {
  const us = J('site/c/U.json').USA, gb = J('site/c/G.json').GBR, L = Math.log, sum = o => Object.values(o).reduce((a, b) => a + b, 0);
  const mu = (s, a, c = us) => M.cohort(c, s, a, start), left = (s, a, b, c) => M.remainingYears(mu(s, a, c), a, { base: b });
  const who = x => sum(M.personBase({ sex: 'm', ...x }, F, us.risk)), one = v => Math.round(v * 10) / 10;
  const quit = items.find(i => i.id === 'koureni'), eat = items.filter(i => i.group === 'jidlo' && i.hr?.logHR < 0);
  const q = a => M.gain(mu('m', a), a, who({ smoke: 'current' }), quit).years, food = s => M.planGain(mu(s, 20), 20, 0, eat).years;
  const five = s => left(s, 50, L(1.9 * 0.26)) - left(s, 50, L(1.9));
  return [
    { id: 'smoke', pub: [10], ours: [one(left('m', 30, who({ smoke: 'never' })) - left('m', 30, who({ smoke: 'current' })))], pmid: '15213107', src: 'Doll 2004, BMJ' },
    { id: 'quit', pub: [9, 6], ours: [one(q(40)), one(q(50))], pmid: '15213107', src: 'Doll 2004, BMJ' },
    { id: 'move', pub: [4.5], ours: [one(left('m', 40, who({ active: 'lots' })) - left('m', 40, who({ active: 'none' })))], pmid: '23139642', src: 'Moore 2012, PLoS Med' },
    { id: 'five', pub: [12.2, 14], ours: [one(five('m')), one(five('z'))], pmid: '29712712', src: 'Li 2018, Circulation' },
    { id: 'ill', pub: [12], ours: [one(left('m', 60, 0, gb) - left('m', 60, L(F.two), gb))], pmid: '26151266', src: 'Di Angelantonio 2015, JAMA' },
    { id: 'food', pub: [13, 10.7], ours: [one(food('m')), one(food('z'))], pmid: '35134067', src: 'Fadnes 2022, PLoS Med' }
  ];
}

export function build() {
  const ev = J('data/evidence.json'), base = J('data/baseline.json'), log = J('data/search-log.json');
  const result = e => {
    const c = correct(pool(e.studies), e.design, ev.bias.ratio), k = new Set(e.studies.map(s => s.pmid)).size;
    // Neprůkazné a korekcí smazané výsledky se počítají jako nula. Žádné „možná trochu“.
    const why = !c.proven ? 'unproven' : c.gone ? 'gone' : null;
    // Síla důkazu: 3 = randomizované pokusy, 2 = sledování lidí a i po korekci je celé rozmezí na jedné straně, 1 = rozmezí sahá k nule.
    const firm = c.logHR < 0 ? c.hi < 0 : c.lo > 0;
    return { logHR: why ? 0 : r(c.logHR), lo: r(c.lo), hi: r(c.hi), raw: r(c.raw), rawLo: r(c.rawLo), rawHi: r(c.rawHi), why, grade: e.design === 'rct' ? 3 : firm ? 2 : 1, k };
  };
  const cite = s => ({ pmid: s.pmid, a: s.author, y: s.year, j: s.journal, est: s.est, lo: s.lo, hi: s.hi, q: s.quote, ...(s.power && { p: s.power }), ...(s.auto && { auto: 1 }) });
  const pack = e => ({ hr: result(e), design: e.design, contrast: e.contrast, studies: e.studies.map(cite) });
  const items = [];
  for (const { q, term, ...it } of INTERVENTIONS) {
    const mine = ev.effects.filter(e => e.i === it.id);
    if (!TEXT[it.id]) continue;
    const death = mine.filter(e => e.out === 'umrti'), one = death.find(e => !e.level), lev = death.filter(e => e.level), d = one?.days;
    items.push({
      ...it, ...TEXT[it.id], ...(one && !d ? pack(one) : { hr: null, studies: [] }),
      ...(lev.length && { levels: Object.fromEntries(lev.map(e => [e.level, pack(e)])) }),
      ...(d && { days: { est: d.est, lo: d.lo, hi: d.hi }, design: 'rct', contrast: one.contrast, studies: [{ pmid: d.pmid, a: d.author, y: d.year, j: d.journal, q: d.quote, days: [d.est, d.lo, d.hi] }] }),
      found: log.items[it.id],
      dis: Object.fromEntries(mine.filter(e => e.out !== 'umrti').map(e => [e.out, pack(e)]))
    });
  }
  const used = new Set(ev.effects.flatMap(e => [...e.studies.map(s => s.pmid), ...(e.days ? [e.days.pmid] : [])]));
  return {
    updated: log.checked, uniqueStudies: log.uniqueStudies, uniqueMetas: log.uniqueMetas, used: used.size,
    bias: ev.bias, factors: ev.factors, groups: GROUPS, items, checks: checks(ev.factors, items, +log.checked.slice(0, 4)),
    causes: base.causes,
    diseases: DISEASES.filter(d => base.diseases[d.id]).map(({ q, term, ...d }) => ({ ...d, ...base.diseases[d.id] }))
  };
}
if (process.argv[1]?.endsWith('build.mjs')) {
  const d = build();
  writeFileSync('site/data.json', JSON.stringify(d));
  console.log(`data.json: ${d.items.length} návyků, ${d.diseases.length} nemocí, ${d.used} použitých prací, ${Math.round(JSON.stringify(d).length / 1024)} kB`);
}
