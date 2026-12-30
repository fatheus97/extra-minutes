// Pojistky na data: každé číslo musí být doslova v citaci, výsledný soubor musí odpovídat zdrojům.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { quoted, nearestOutcome } from '../scripts/lib/extract.mjs';
import { build } from '../scripts/build.mjs';
import { accept } from '../scripts/update.mjs';
import { INTERVENTIONS, DISEASES } from '../data/catalog.mjs';
import { TEXT } from '../data/text.mjs';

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
    if (e.days) assert.ok(e.days.quote.includes(`${e.days.est} days`));
    assert.ok(e.studies.length || e.days, `${e.i}/${e.out} nemá studii`);
  }
});
test('odkazy mezi soubory sedí a oba jazyky jsou vyplněné', () => {
  const I = new Set(INTERVENTIONS.map(i => i.id)), D = new Set(DISEASES.map(d => d.id));
  const two = (v, w) => assert.ok(Array.isArray(v) && v.length === 2 && v.every(x => typeof x === 'string' && x.trim()), w);
  for (const i of INTERVENTIONS) { assert.ok(TEXT[i.id], 'chybí text ' + i.id); for (const k of ['dose', 'unit', 'say']) two(TEXT[i.id][k], i.id + '.' + k); two(i.name, i.id); }
  for (const k of Object.keys(TEXT)) assert.ok(I.has(k), 'text navíc ' + k);
  for (const e of ev.effects) { assert.ok(I.has(e.i), e.i); assert.ok(e.out === 'umrti' || D.has(e.out) && base.diseases[e.out], e.out); two(e.contrast, `${e.i}/${e.out}`); }
  for (const [k, d] of Object.entries(base.diseases)) for (const r of [d.risk, ...(d.inc ?? []), ...Object.values(d.places ?? {})]) assert.ok(r.m >= 0 && r.m < 1 && r.z >= 0 && r.z < 1 && r.m + r.z > 0, k);
});
test('minuty „za den“ jen u toho, co se dělá denně', () => {
  for (const i of INTERVENTIONS) {
    const u = TEXT[i.id].unit;
    if (u[0] === 'za den' || u[0] === 'za noc') assert.equal(i.perWeek, 7, i.id);
    if (u[0] === 'za týden') assert.equal(i.perWeek, 1, i.id);
  }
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
    for (const s of ['m', 'z']) { assert.equal(c[s].length, c.y.length); for (const k of ['smoke', 'over', 'obese', 'diabetes', 'lazy', 'sbp']) assert.ok(c.risk[k][s] >= 0, f + k); }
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
