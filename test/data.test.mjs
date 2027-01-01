// Pojistky na data: každé číslo musí být doslova v citaci, výsledný soubor musí odpovídat zdrojům.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { quoted, nearestOutcome } from '../scripts/lib/extract.mjs';
import { build, judge, BIG } from '../scripts/build.mjs';
import { accept } from '../scripts/update.mjs';
import { INTERVENTIONS, DISEASES } from '../data/catalog.mjs';
import { TEXT } from '../data/text.mjs';
import { LEVELS, WHEN, PROF } from '../data/levels.mjs';
import { current, danger, late, fading, kept, FACTOR } from '../site/model.js';
import { T } from '../site/i18n.js';

const J = f => JSON.parse(readFileSync(new URL('../' + f, import.meta.url)));
const ev = J('data/evidence.json'), base = J('data/baseline.json'), site = J('site/data.json');

test('každé číslo je doslova v citované větě', () => {
  for (const e of ev.effects) {
    for (const s of e.studies) {
      const n = s.as ? { est: s.as[0], lo: s.as[1], hi: s.as[2] } : s;
      assert.ok(quoted(s.quote, n), `${e.i}/${e.out} ${s.pmid}`);
      if (s.as) assert.ok(Math.abs(1 - s.as[0] / 100 - s.est) < 1e-9 && Math.abs(1 - s.as[2] / 100 - s.lo) < 1e-9, s.pmid);
      assert.ok(s.lo <= s.est && s.est <= s.hi && s.title && s.author && s.year, s.pmid);
      assert.ok(!/^RETRACT/i.test(s.title), 'stažená práce ' + s.pmid);
    }
    assert.ok(e.studies.length, `${e.i}/${e.out} nemá studii`);
  }
});
test('odkazy mezi soubory sedí a oba jazyky jsou vyplněné', () => {
  const I = new Set(INTERVENTIONS.map(i => i.id)), D = new Set(DISEASES.map(d => d.id));
  const two = (v, w) => assert.ok(Array.isArray(v) && v.length === 2 && v.every(x => typeof x === 'string' && x.trim()), w);
  for (const i of INTERVENTIONS) { assert.ok(TEXT[i.id], 'chybí text ' + i.id); for (const k of ['dose', 'unit', 'say']) two(TEXT[i.id][k], i.id + '.' + k); two(i.name, i.id); }
  for (const k of Object.keys(TEXT)) assert.ok(I.has(k), 'text navíc ' + k);
  for (const e of ev.effects) { assert.ok(I.has(e.i), e.i); assert.ok(e.out === 'umrti' || BIG[e.out] || D.has(e.out) && base.diseases[e.out], e.out); two(e.contrast, `${e.i}/${e.out}`); }
  for (const [k, d] of Object.entries(base.diseases)) for (const r of [d.risk, ...(d.inc ?? []), ...Object.values(d.places ?? {})]) assert.ok(r.m >= 0 && r.m < 1 && r.z >= 0 && r.z < 1 && r.m + r.z > 0, k);
});
test('žádná práce se v jednom srovnání nepočítá dvakrát', () => {
  for (const e of ev.effects) {
    const seen = new Set();
    for (const s of e.studies) { const k = `${s.pmid} ${s.sex ?? ''} ${s.est} ${s.lo} ${s.hi}`; assert.ok(!seen.has(k), `${e.i}/${e.out} ${k}`); seen.add(k); }
    const use = current(e.studies, +J('data/search-log.json').checked.slice(0, 4)), metas = use.filter(s => !s.kind), last = Math.max(0, ...e.studies.filter(s => !s.kind).map(s => s.year));
    assert.ok(use.length, `${e.i}/${e.out}`); assert.ok(use.every(s => s.kind !== 'one' || s.year > last || s.solo >= last), `${e.i}/${e.out}: jednotlivá studie, kterou už může zahrnovat metaanalýza`);
    if (new Set(metas.map(s => s.pmid)).size >= 2) assert.ok(use.every(s => s.kind !== 'umbrella'), `${e.i}/${e.out}`);
  }
});
test('úrovně, podmínky a výchozí stav: platná id, dva jazyky, rostoucí cíl', () => {
  const I = new Map(INTERVENTIONS.map(i => [i.id, i])), two = (v, w) => assert.ok(Array.isArray(v) && v.length === 2 && v.every(x => x?.trim()), w);
  for (const [id, L] of Object.entries(LEVELS)) {
    assert.ok(I.has(id), id); assert.ok(L.at[L.now] && L.goals.length && L.goals.every(g => L.at[g]), id);
    L.at.forEach((l, k) => { two(l.l, `${id} ${k}`); assert.ok(l.x >= -1 && l.x <= 1.2, id); });
    assert.ok(!L.num || L.at.every((l, k) => l.v > (L.at[k - 1]?.v ?? 0)), id + ': přesné číslo potřebuje rostoucí stupnici');
    for (const k of ['n', 't', 'k', 'v']) { const c = L.at.filter(l => l[k] !== undefined).length; assert.ok(c === 0 || c === L.at.length, `${id}.${k} jen u některých úrovní`); }
    assert.ok(L.at.some(l => l.x === 0) && L.at.some(l => l.x === 1), id + ': stupnice musí obsahovat obě strany srovnání');
  }
  for (const [id, v] of Object.entries(WHEN)) { assert.ok(I.has(id), id); two(v, id); }
  for (const id of Object.keys(PROF)) assert.ok(I.has(id), id);
  // U každého návyku je vidět, odkud se zisk počítá: stupnice, věta „teď“, podmínka, nebo hodnota země.
  for (const i of site.items.filter(i => i.hr && !i.hr.why)) if (i.hr.logHR < 0) assert.ok(i.levels || i.from || i.when || i.air, 'chybí výchozí stav: ' + i.id);
});
test('data jen o nemocných se ukážou, ale minuty z nich nejsou', () => {
  for (const e of ev.effects.filter(e => e.info)) { const i = site.items.find(i => i.id === e.i); assert.equal(i.hr, null); assert.equal(i.studies.length, e.studies.length); assert.deepEqual(i.contrast, e.contrast); }
});
test('minuty „za den“ jen u toho, co se dělá denně', () => {
  for (const i of INTERVENTIONS) {
    const u = TEXT[i.id].unit;
    if (u[0] === 'za den' || u[0] === 'za noc') assert.equal(i.perWeek, 7, i.id);
    if (u[0] === 'za týden') assert.equal(i.perWeek, 1, i.id);
  }
});
test('kde se studie rozcházejí skoro úplně, je důkaz nejvýš slabý', () => {
  for (const e of ev.effects.filter(e => e.wild)) {
    if (e.wild !== 1) assert.ok(site.items.find(i => i.id === e.i).more.some(([p]) => p === e.wild), e.i);
    else assert.ok(e.studies.some(s => +(s.quote.match(/I ?(?:\(2\)|2|²)\s*[=:]\s*(\d+)/)?.[1] ?? 0) > 95), e.i);
    assert.equal(site.items.find(i => i.id === e.i).hr.grade, 1, e.i);
  }
});
test('příčiny pro dopočet mají jméno a podíly v zemích', () => {
  const { USA } = J('site/c/U.json');
  for (const [k, c] of Object.entries(BIG)) assert.ok((c === 1100 || c === 610 || base.causes.names[c]) && USA.cod.m[c] && USA.cod.z[c], k);
});
test('data.json odpovídá zdrojům', () => assert.deepEqual(JSON.parse(JSON.stringify(build())), site));
test('země: všechny mají úmrtnost, rizika i příjmovou skupinu', () => {
  const files = readdirSync(new URL('../site/c/', import.meta.url)).filter(f => f.endsWith('.json'));
  const all = Object.assign({}, ...files.map(f => J('site/c/' + f)));
  assert.deepEqual(J('site/countries.json').map(p => p[1]).filter(a => !all[a]), []);
  assert.ok(Object.keys(all).length > 200);
  for (const [f, c] of Object.entries(all)) {
    assert.ok([0, 1, 2, 3].includes(c.inc), f);
    for (const s of ['m', 'z']) for (const [id, v] of c.dead?.[s] ?? []) assert.ok(base.causes.names[id] && v > 0 && v < 1, `${f} příčina ${id}`);
    for (const s of ['m', 'z']) for (const [id, v] of Object.entries(c.cod?.[s] ?? {})) assert.ok(v.length === 15 && v.every((x, k) => x >= 0 && x <= 1e4 && (id < 1100 || id > 1150 || x <= c.cod[s][1100][k] + 1)), `${f} podíl ${id}`);
    for (const s of ['m', 'z']) { assert.equal(c[s].length, c.y.length); for (const k of ['smoke', 'over', 'obese', 'diabetes', 'lazy', 'sbp']) assert.ok(c.risk[k][s] >= 0, f + k); }
    assert.ok(c.risk.pm.v > 1 && c.risk.pm.v < 150, f + ' prach');
  }
});

const E = { i: 'orechy', out: 'umrti', design: 'cohort', auto: [{ re: '28[ -]?g' }] };
const C = x => ({ i: 'orechy', est: .8, lo: .75, hi: .86, title: 'Nut intake and mortality: a meta-analysis', sentence: '', ...x });
test('automat pozná, ke kterému výsledku číslo patří', () => {
  const t = 'For 28 g/day of nuts the RR was 0.80 (0.75-0.86).', a = 'The risk of all-cause mortality per 28 g/day of nuts was RR 0.80 (95% CI 0.75-0.86).';
  assert.equal(nearestOutcome(a, C()), 'all');
  assert.equal(nearestOutcome('All-cause mortality was 0.90 (0.85-0.95) and cardiovascular mortality 0.80 (0.75-0.86).', C()), 'other');
  assert.equal(nearestOutcome(t, C()), null);
  assert.deepEqual(accept(C({ sentence: a }), E, a), { power: 1 });
});
test('automat odmítne pacienty, jiné srovnání i divoké číslo', () => {
  const a = 'The risk of all-cause mortality per 28 g/day of nuts was RR 0.80 (95% CI 0.75-0.86).';
  assert.equal(accept(C({ sentence: a, title: 'Nut intake in patients with cancer' }), E, a), null);
  assert.equal(accept(C({ sentence: a.replace('28 g', '10 g') }), E, a), null);
  const l = 'The all-cause mortality RRs for 28 g/day of nuts were 0.80 (95% CI 0.75-0.86) for 1 serving and 0.70 (0.60-0.80) for 3.';
  assert.equal(accept(C({ sentence: l }), E, l), null);
  const w = 'The risk of all-cause mortality per 28 g/day of nuts was RR 0.30 (95% CI 0.25-0.36).';
  assert.equal(accept(C({ sentence: w, est: .3, lo: .25, hi: .36 }), E, w), null);
});
test('strašáci: „neprokázáno“ jen když žádná ukázaná studie škodu nenašla, a pochybnost má zdroj', () => {
  for (const i of site.items) {
    if (i.calm) {
      assert.equal(i.hr, null, i.id);
      assert.ok(i.studies.length, `${i.id} nemá čím doložit, že škoda není`);
      if (i.people !== 'mixed') for (const s of i.studies) assert.ok(s.lo <= 1, `${i.id}: ${s.pmid} škodu našla`);
    }
    for (const [pmid, name] of i.more ?? []) assert.ok(/^\d+$/.test(pmid) && /\d{4}/.test(name), i.id);
  }
  for (const e of ev.effects) {
    for (const s of e.studies) if (s.what) assert.ok(e.info && s.what.length === 2 && s.what.every(x => x.trim()), `${e.i} ${s.pmid}`);
    if (!e.doubt) continue;
    const i = site.items.find(i => i.id === e.i), hr = e.out === 'umrti' ? i.hr : i.dis[e.out].hr;
    assert.equal(hr.logHR, 0); assert.ok(i.more.some(([p]) => p === e.doubt), `${e.i}: rozbor není vidět v appce`);
  }
});
test('jiné druhy důkazů: platný druh i směr, dva jazyky a každé číslo z věty stojí v citaci', () => {
  const ids = new Set(INTERVENTIONS.map(i => i.id)), ways = { who: ['1', '2A', '2B'], chem: ['harm', 'less'], bio: ['harm', 'help', 'none', 'mixed'],
    trial: ['bp', 'ldl', 'ldlup', 'fit', 'kg', 'eat', 'cvd', 'mi', 'sugar', 'power', 'nokg', 'nomem', 'none', 'mixed', 'tiny', 'quit', 'clot', 'stone', 'butter', 'bpup', 'sleep', 'hosp', 'horm', 'safe', 'cold', 'stress', 'pulse', 'steps', 'calm', 'steady', 'crash', 'liver', 'sick', 'clock', 'mem', 'predia', 'nocramp', 'eyes', 'narrow', 'gut', 'hdeath', 'nosick', 'maysick', 'mild', 'work', 'focus', 'halfcalm', 'sleepq', 'asthma', 'attacks', 'smaller', 'returns'], virus: ['sick', 'maysick', 'mixed'], chg: ['live', 'maybe', 'sick', 'noch', 'added', 'mixed', 'gain', 'salty', 'stress', 'bp'], when: ['now', 't1', 't12', 't24', 't36', 't120', 'slow'], age: ['still', 'more', 'fade', 'mixed', 'harm'], dose: ['dmore', 'dless', 'cap', 'mid', 'over', 'from', 'any', 'wait', 'alone', 'bright', 'clean', 'fast', 'relief'], rev: ['stays', 'weaker', 'mixed', 'myth'], grade: ['high', 'modhigh', 'mod', 'lowmod', 'low', 'vlow', 'split', 'sureno', 'lungs', 'guide'], well: ['well', 'old'], ctrl: ['pass', 'part', 'fake'], gen: ['back', 'none', 'mixed', 'help', 'harm'], nat: ['back', 'help', 'harm', 'none', 'mixed'],
    twin: ['back', 'none', 'mixed', 'few', 'ldl', 'help'], long: ['back', 'hint', 'same', 'mixed'], case: ['harm'] };
  // „12 190“ i „12,190“ → 12190, desetinná čárka → tečka
  const plain = s => s.replace(/(\d)[ \u00a0,](?=\d{3}(?!\d))/g, '$1').replace(/(\d),(\d)/g, '$1.$2').replace(/(?<!\d)\.(?=\d)/g, '0.'), numbers = s => plain(s).match(/\d+(\.\d+)?/g) ?? [];
  for (const l of ev.lab) {
    const id = `${l.i}/${l.kind}`;
    assert.ok(ids.has(l.i) && ways[l.kind]?.includes(l.way), id);
    for (const lang of ['cs', 'en']) assert.ok(T[lang].kind[l.kind] && (l.kind === 'who' ? T[lang].who : T[lang].way)[l.way], `${id}: bublina ${lang}`);
    assert.ok(l.say.length === 2 && l.say.every(x => x.trim()) && l.studies.length, id);
    for (const s of l.studies) assert.ok(/^\d+$/.test(s.pmid) && s.quote && s.author && s.year && s.title && !/^RETRACT/i.test(s.title), `${id} ${s.pmid}`);
    const said = new Set(l.studies.flatMap(s => [...numbers(s.quote), String(s.year)]).flatMap(n => [n, String(Math.round(+n))]));
    for (const say of l.say) for (const n of numbers(say.replace(/\b(E171|Q10)\b/g, ''))) assert.ok(said.has(n), `${id}: ${n} není v citaci`);
    // Roky navíc stojí v citaci samy, nebo jako rozdíl dvou čísel z ní.
    if (l.way === 'well') assert.ok(l.from ? l.from.every(n => said.has(String(n))) && Math.abs(l.from[0] - l.from[1] - l.yr) < 0.05 : l.studies.some(s => numbers(s.quote).some(n => +n === l.yr || Math.round(+n * 10) / 10 === l.yr)), `${id}: ${l.yr}`);
    else assert.equal(l.yr, undefined, id);
    if (l.kind === 'who') assert.ok(l.studies.some(s => /International Agency|IARC|group 1 carcinogen/i.test(s.quote)), id);
  }
});
test('dopočet: změna tlaku a cholesterolu stojí v citaci, obě poloviny výpočtu mají zdroj', () => {
  const nums = s => (s.replace(/(?<!\d)\.(?=\d)/g, '0.').match(/\d+(\.\d+)?/g) ?? []).map(Number);
  assert.ok(quoted(ev.chain.ldl.quote, ev.chain.ldl));
  for (const l of ev.lab.filter(l => l.n)) {
    const { by, mg, pmid, est, lo, hi } = l.n, q = l.studies.find(s => s.pmid === pmid).quote, k = mg ? 38.67 : 1;
    assert.ok(['sbp', 'ldl'].includes(by) && lo < est && est < hi, l.i);
    for (const v of mg ?? [est, lo, hi]) assert.ok(nums(q).includes(Math.abs(v)), `${l.i}: ${v} není v citaci`);
    if (mg) assert.ok(Math.abs(mg[0] / k - est) < 1e-3, l.i);
  }
  for (const i of site.items.filter(i => INTERVENTIONS.find(x => x.id === i.id).calc)) assert.ok(i.calc && i.hr.grade === 1 && !i.studies.length, i.id);
});
test('kdo začal až později: čísla stojí v citaci a sedí na to, co o nich píšeme', () => {
  const nums = s => (s.replace(/(?<!\d)\.(?=\d)/g, '0.').match(/\d+(\.\d+)?/g) ?? []).map(Number), ids = new Set(INTERVENTIONS.map(i => i.id));
  assert.equal(new Set(ev.late.map(l => l.pmid)).size, ev.late.length);
  for (const l of ev.late) {
    assert.ok(ids.has(l.i) && l.author && l.year && !/^RETRACT/i.test(l.title), l.pmid);
    for (const n of l.said ?? [...l.now, ...l.always]) assert.ok(nums(l.quote).includes(n), `${l.pmid}: ${n} není v citaci`);
    // Procenta místo poměru: „o 29 % méně“ = 0,71, „o 28 % více“ v opačném směru = 1 / 1,28.
    if (l.said) for (const [v] of [l.now, l.always]) assert.ok(l.said.some(p => Math.abs(1 - p / 100 - v) < 0.006 || Math.abs(1 / (1 + p / 100) - v) < 0.006), l.pmid);
  }
  const of = (...k) => late(ev.late.filter(l => k.includes(l.i)));
  assert.ok(of('aerobni', 'hiit', 'kolo') > 0.85 && Math.abs(of('sezeni', 'televize') - 0.5) < 0.1);
});
test('stárnutí a náběh účinku: čísla stojí v citaci a model se jimi řídí', () => {
  const nums = s => (s.replace(/(?<!\d)\.(?=\d)/g, '0.').match(/\d+(\.\d+)?/g) ?? []).map(Number), said = f => f.studies.flatMap(s => nums(s.quote)), ids = new Set(INTERVENTIONS.map(i => i.id)), at = Object.fromEntries(site.items.map(i => [i.id, i]));
  for (const f of [...ev.fade, ...ev.ramp]) {
    assert.ok(f.studies.length && f.studies.every(s => s.quote && s.author && s.year && !/^RETRACT/i.test(s.title)), f.id);
    for (const id of [...f.ids ?? [], ...f.not ?? []]) assert.ok(ids.has(id), id);
  }
  for (const f of ev.fade.filter(f => f.young)) {
    for (const [v] of [f.young, f.old]) assert.ok(said(f).some(n => n === v || n === Math.round(100 * (1 - v))), `${f.id}: ${v} není v citaci`);
    const v = fading(f.young, f.old); if (f.factor) assert.equal(FACTOR[f.factor], v, f.id);
    for (const id of f.ids ?? []) assert.equal(at[id].fade, v, id);
  }
  assert.deepEqual(Object.keys(FACTOR).sort(), ev.fade.map(f => f.factor).filter(Boolean).sort());
  assert.equal(at.aerobni.fade, 0); assert.equal(at.drina.fade, undefined); assert.equal(at.koureni.fade, undefined);
  // Náběh v katalogu je ten, který uvádíme. U kouření ho dávají čtyři a sedmnáct let po konci: podíl zisku × roky.
  for (const f of ev.ramp) for (const id of f.ids) assert.equal(at[id].ramp, f.years, id);
  const s = ev.ramp.find(f => f.gain), full = s.gain.map(([rr, y]) => y / (Math.log(rr) / Math.log(s.full)));
  for (const n of [...s.gain.flat(), s.full]) assert.ok(said(s).includes(n), `${n} není v citaci`);
  assert.ok(Math.abs((full[0] + full[1]) / 2 - s.years) < 2);
});
test('sčítání: co se podle studií přičítá celé, a proč se skupiny násobí', () => {
  const nums = s => (s.replace(/(?<!\d)\.(?=\d)/g, '0.').match(/\d+(\.\d+)?/g) ?? []).map(Number), by = Object.fromEntries(ev.mix.map(m => [m.id, m]));
  for (const m of ev.mix) {
    assert.ok(m.studies.length && m.studies.every(s => s.quote && s.author && s.year), m.id);
    const said = m.studies.flatMap(s => nums(s.quote)); for (const v of [...m.alone ?? [], m.both].filter(Boolean)) assert.ok(said.includes(v), `${m.id}: ${v} není v citaci`);
  }
  assert.ok(kept(by.sila.alone, by.sila.both) > 1 && kept(by.skupiny.alone, by.skupiny.both) > 0.75);
  assert.deepEqual(INTERVENTIONS.filter(i => i.apart).map(i => i.id), by.sila.ids);
});
test('levná jistota: výměnu má jen to, co má i důkaz škody', () => {
  for (const i of site.items) if (i.swap) {
    assert.ok(i.swap.length === 2 && i.swap.every(x => x.trim() && !/[.!]$/.test(x)), i.id);
    assert.ok(danger(i) > 0, i.id);
  }
  for (const e of ev.effects.filter(e => e.info)) assert.ok(['none', 'mixed', 'few', 'harm', 'help'].includes(e.people), e.i);
});
test('příčina: dva druhy studií zvednou slabý důkaz na střední, tři střední na silný, hledání bez nálezu ho srazí, číslo zůstane', () => {
  const l = (...a) => a.map(x => { const [kind, way] = x.split(' '); return { kind, way }; }), hr = grade => ({ grade, logHR: -0.2 }), g = (n, design, ...a) => judge(hr(n), design, l(...a)).grade;
  assert.equal(g(1, 'cohort', 'gen back', 'nat back'), 2);
  assert.equal(g(1, 'cohort', 'gen back', 'trial bp'), 1);
  assert.equal(g(2, 'cohort', 'gen back', 'twin back', 'nat back'), 3);
  assert.equal(g(2, 'cohort', 'gen back', 'twin back', 'long back'), 3);
  assert.equal(g(2, 'cohort', 'gen back', 'twin back', 'long hint'), 2);
  assert.equal(g(1, 'cohort', 'gen back', 'twin back', 'nat back'), 2);
  // Verdikt odborníků a čistě zvládnutá zkouška na klam se počítají, dokud jiný posudek nedal míň. Množství a výsledek bez nemocných stupeň nemění.
  assert.equal(g(2, 'cohort', 'nat back', 'ctrl pass', 'who 1', 'grade high'), 3);
  assert.equal(g(2, 'cohort', 'nat back', 'who 1', 'grade high'), 2);
  assert.equal(g(2, 'cohort', 'nat back', 'gen back', 'who 1', 'grade low'), 2);
  assert.equal(g(2, 'cohort', 'nat back', 'gen back', 'grade mod', 'dose dmore', 'rev stays'), 2);
  assert.equal(g(2, 'cohort', 'gen none'), 1);
  assert.equal(g(2, 'cohort', 'gen none', 'twin mixed'), 2);
  assert.equal(g(3, 'rct', 'gen none'), 3);
  assert.equal(g(2, 'cohort', 'ctrl fake'), 1);
  assert.equal(g(2, 'cohort', 'ctrl fake', 'gen back'), 2);
  assert.equal(g(2, 'cohort', 'ctrl part'), 2);
  assert.equal(judge({ ...hr(1), wild: 1 }, 'cohort', l('gen back', 'nat back')).grade, 1);
  assert.equal(judge(hr(1), 'cohort', l('gen back', 'nat back')).logHR, -0.2);
  for (const i of site.items) if (i.hr?.cause) assert.ok(T.cs.gCause[i.hr.cause] && T.en.gCause[i.hr.cause] && i.lab.some(x => i.hr.cause === -2 ? x.way === 'fake' : ['gen', 'twin', 'nat'].includes(x.kind)), i.id);
});
