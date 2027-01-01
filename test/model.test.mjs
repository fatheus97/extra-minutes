import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../site/model.js';

// Gompertzova úmrtnost jako umělá, ale realistická populace.
const mu = Array.from({ length: 111 }, (_, a) => 3.2e-5 * Math.exp(0.098 * a));
const near = (a, b, e, msg) => assert.ok(Math.abs(a - b) <= e, `${msg ?? ''} ${a} vs ${b}`);

test('konstantní úmrtnost dává známé analytické řešení', () => {
  const h = 0.1, q = Array(111).fill(h);
  near(m.remainingYears(q, 0), (1 - Math.exp(-h * 110)) / h, 1e-9);
});
test('HR 1 nepřidá nic, HR < 1 přidá, HR > 1 ubere', () => {
  const f = l => m.remainingYears(mu, 40, { effects: [{ logHR: l, ramp: 10 }] }) - m.remainingYears(mu, 40);
  near(f(0), 0, 1e-12); assert.ok(f(-0.2) > 0); assert.ok(f(0.2) < 0);
});
test('větší účinek přidá víc a starší člověk získá méně let', () => {
  const g = (age, l) => m.gain(mu, age, 0, { group: 'x', hr: { logHR: l, lo: l - .05, hi: l + .05 }, ramp: 10, perWeek: 7 });
  assert.ok(g(40, -0.3).years > g(40, -0.1).years);
  assert.ok(g(40, -0.3).years > g(70, -0.3).years);
});
test('minuty na dávku sedí na celkový součet', () => {
  const g = m.gain(mu, 40, 0, { group: 'x', hr: { logHR: -0.2, lo: -0.3, hi: -0.1 }, ramp: 0, perWeek: 3 });
  near(g.perUnit * 3 / 7 * g.before * 365.25 / m.MIN_PER_YEAR, g.years, 1e-9);
  assert.ok(g.perUnitLo < g.perUnit && g.perUnit < g.perUnitHi);
});
test('pool: jeden odhad projde beze změny', () => {
  const p = m.pool([{ est: 0.8, lo: 0.7, hi: 0.9143 }]);
  near(Math.exp(p.logHR), 0.8, 1e-9); near(p.se, (Math.log(0.9143) - Math.log(0.7)) / 3.919928, 1e-9);
});
test('pool: stejné metaanalýzy dvakrát nezmenší nejistotu', () => {
  const a = { est: 0.8, lo: 0.7, hi: 0.9143 };
  near(m.pool([a, a]).se, m.pool([a]).se, 1e-12);
});
test('pool: přesnější studie má větší váhu, rozpor zvětší nejistotu', () => {
  const A = { est: 0.7, lo: 0.68, hi: 0.72 }, B = { est: 0.95, lo: 0.8, hi: 1.13 };
  const p = m.pool([A, B]);
  assert.ok(Math.exp(p.logHR) < 0.83); assert.ok(p.se > m.pool([A]).se);
});
test('pool: samostatné studie na různých lidech nejistotu zmenší, metaanalýzy a hádka ne', () => {
  const a = { est: .85, lo: .78, hi: .92 }, b = { est: .87, lo: .80, hi: .93 }, one = s => ({ ...s, kind: 'one' }), se = (...l) => m.pool(l).se, no = { est: .97, lo: .9, hi: 1.05 };
  assert.ok(se(one(a), one(b)) < Math.min(se(a), se(b)) && se(a, b) >= Math.min(se(a), se(b)));
  near(se(one(a), one(a)), se(a) / Math.SQRT2, 1e-12);                      // jako běžná metaanalýza s náhodnými efekty
  near(se(a, one(a)), Math.hypot(se(a), se(a)) / 2, 1e-12);
  near(se(one(a), one(no)), se(a, no), 1e-12);                              // jedna z nich nic neprokázala
  near(m.pool([one(a), one(b)]).logHR, m.pool([a, b]).logHR, 1e-12);        // číslo zůstává, mění se jen rozmezí
});
test('pool: přepočet dávky mocninou', () => {
  near(Math.exp(m.pool([{ est: 0.9, lo: 0.85, hi: 0.953, power: 2 }]).logHR), 0.81, 1e-9);
});
test('korekce táhne k nule, nikdy přes ni, a RCT nechává být', () => {
  const c = m.correct({ logHR: Math.log(0.8), se: 0.02 }, 'cohort', 1.09);
  near(Math.exp(c.logHR), 0.872, 1e-9);
  const z = m.correct({ logHR: Math.log(0.95), se: 0.01 }, 'cohort', 1.09);
  assert.equal(z.logHR, 0); assert.ok(z.gone && z.proven);
  const harm = m.correct({ logHR: Math.log(1.3), se: 0.02 }, 'cohort', 1.09);
  near(Math.exp(harm.logHR), 1.3 / 1.09, 1e-9);
  near(Math.exp(m.correct({ logHR: Math.log(0.9), se: 0.02 }, 'rct', 1.09).logHR), 0.9, 1e-12);
});
test('neprůkazný výsledek se pozná', () => {
  assert.equal(m.correct({ logHR: Math.log(0.98), se: 0.03 }, 'rct', 1.09).proven, false);
});
test('riziko nemoci zůstává mezi 0 a 100', () => {
  const r = m.diseaseRisk(0.9, Math.log(1.8)); assert.ok(r.with < 100 && r.with > 90);
  near(m.diseaseRisk(0.05, Math.log(0.5)).with, 2.53, 0.01);
});

test('ročník: s věkem se posouvá i kalendář', () => {
  const flat = v => Array(101).fill(Math.log(v) * 1000);
  const life = { y: [2027, 2077], m: [flat(0.02), flat(0.01)] };
  const c = m.cohort(life, 'm', 30, 2027);
  near(c[30], 0.02, 1e-12); near(c[80], 0.01, 1e-12); near(c[55], Math.sqrt(0.02 * 0.01), 1e-12); near(c[109], 0.01, 1e-12);
});
const F = { current: 2.8, former: 1.4, exShare: 0.2, per10: 0.87, bmi: [{ to: 25, rr: 1 }, { to: 30, rr: 1.1 }, { to: 99, rr: 1.5 }], bmiOver: 1.1, bmiObese: 1.5, diabetes: 1.9, mi: 2, stroke: 2.1, two: 3.7, three: 6.9, asthma: 1.4, active: { none: 1, some: 0.8, enough: 0.69, lots: 0.61 }, drink: { none: 1 } };
const C = { smoke: { m: 0.3 }, over: { m: 0.7 }, obese: { m: 0.3 }, sbp: { m: 130 }, diabetes: { m: 0.1 }, lazy: { m: 0.3 } };
test('základ: prázdný profil je průměr, rizikové faktory mají správné znaménko', () => {
  const b = p => Object.values(m.personBase({ sex: 'm', ...p }, F, C)).reduce((a, x) => a + x, 0);
  assert.equal(b({}), 0);
  assert.ok(b({ smoke: 'current' }) > 0.4 && b({ smoke: 'never' }) < -0.3);
  assert.ok(b({ height: 180, weight: 75 }) < 0 && b({ height: 180, weight: 120 }) > 0);
  near(b({ sbp: 130 }), 0, 1e-12); near(b({ sbp: 150 }), -2 * Math.log(0.87), 1e-12);
  assert.ok(b({ diabetes: true }) > 0.6 && b({ diabetes: false }) < 0);
  near(b({ asthma: true }), Math.log(1.4), 1e-12); assert.equal(b({ asthma: false }), 0);
  assert.ok(b({ active: 'none' }) > 0 && b({ active: 'lots' }) < 0);
  assert.ok(b({ diabetes: true, mi: true, stroke: true }) > b({ diabetes: true, mi: true }));
});
test('stárnutí: co neslábne, přidá víc, a výchozí riziko může mít části s vlastním tempem', () => {
  const mu = Array.from({ length: m.MAX_AGE }, (_, a) => 0.00005 * Math.exp(0.095 * a)), g = fade => m.gain(mu, 40, 0, { group: 'x', hr: { logHR: -.2, lo: -.3, hi: -.1 }, ramp: 0, perWeek: 7, fade }).years;
  assert.ok(g(0) > g(undefined) && g(undefined) > g(.03)); near(g(undefined), g(m.FADE), 1e-12);
  near(m.ageWeight(80), .7, 1e-12); near(m.ageWeight(80, 0), 1, 1e-12); assert.equal(m.ageWeight(50, .1), 1);
  assert.equal(m.fading([.84, 25], [.78, 85]), 0); assert.equal(m.fading([1.5, 60], [1.5, 80]), 0); near(m.fading([1.5, 60], [Math.sqrt(1.5), 80]), .025, 1e-9);
  near(m.remainingYears(mu, 40, { base: .3 }), m.remainingYears(mu, 40, { base: { smoke: .1, ill: .1, habits: [{ l: .1 }] } }), 1e-9);
  assert.ok(m.remainingYears(mu, 40, { base: { active: .3 } }) < m.remainingYears(mu, 40, { base: { smoke: .3 } }));
});
test('průměr populace přes kouření zůstane jedna', () => {
  const r = k => Math.exp(m.personBase({ sex: 'm', smoke: k }, F, C).smoke);
  near(0.3 * r('current') + 0.2 * r('former') + 0.5 * r('never'), 1, 1e-12);
});
test('nemoc: průměr populace přes kouření a váhu sedí, znaménka taky', () => {
  const r = { koureni: Math.log(1 / 8), hmotnost: Math.log(1 / 2), aerobni: Math.log(0.8) };
  const k = s => Math.exp(m.diseaseShift({ sex: 'm', smoke: s }, r, C));
  near(0.3 * k('current') + 0.2 * k('former') + 0.5 * k('never'), 1, 1e-12);
  assert.ok(m.diseaseShift({ sex: 'm', height: 180, weight: 120 }, r, C) > 0 && m.diseaseShift({ sex: 'm', height: 180, weight: 70 }, r, C) < 0);
  assert.equal(m.diseaseShift({ sex: 'm' }, r, C), 0);
});

const hr = (l, w = .05) => ({ logHR: l, lo: l - w, hi: l + w });
const steps = { id: 'kroky', group: 'pohyb', ramp: 0, perWeek: 7, time: 30, hr: hr(-0.4), levels: { now: 2, goals: [3], at: [{ x: 0, t: 20 }, { x: .4, t: 35 }, { x: .7, t: 50 }, { x: 1, t: 70 }] } };
const me = { sex: 'm', age: 40 };
test('úrovně: počítá se jen zbývající část účinku ze studie', () => {
  const f = m.fit(steps, me);
  near(f.hr.logHR, -0.4 * .3, 1e-12, 'typický člověk'); near(f.had, 0, 1e-12); assert.equal(f.time, 20); assert.ok(!f.have);
  const low = m.fit(steps, { ...me, lv: { kroky: 0 } });
  near(low.hr.logHR, -0.4, 1e-12, 'od nuly platí celé srovnání'); near(low.had, 0.28, 1e-12, 'a výchozí riziko je vyšší'); assert.equal(low.time, 50);
  const top = m.fit(steps, { ...me, lv: { kroky: 3 } });
  assert.ok(top.have); near(top.hr.logHR, 0, 1e-12); near(top.had, -0.12, 1e-12);
});
test('úrovně: kdo je níž, získá víc, a cesta po krocích dá totéž co naráz', () => {
  const g = lv => { const p = { ...me, lv: { kroky: lv } }, i = m.fit(steps, p); return m.gain(mu, 40, m.habitBase([i]), i, [i]).years; };
  assert.ok(g(0) > g(1) && g(1) > g(2) && g(2) > 0); near(g(3), 0, 1e-12);
  const left = lv => { const i = m.fit(steps, { ...me, lv: { kroky: lv } }); return m.remainingYears(mu, 40, { base: m.habitBase([i]) }); };
  near(g(0) + left(0), g(2) + left(2), 1e-9, 'cíl je pro všechny stejný');
});
test('přesný počet kroků: mezi úrovněmi přímka, mimo stupnici krajní hodnota', () => {
  const v = [2000, 3500, 5000, 7000], at = [...steps.levels.at.map((l, k) => ({ ...l, v: v[k] })), { x: 1.15, t: 100, v: 10000 }], it = { ...steps, levels: { ...steps.levels, goals: [3, 4], num: ['', ''], at } };
  const f = n => m.fit(it, { ...me, ex: { kroky: n } });
  near(f(5000).hr.logHR, m.fit(it, me).hr.logHR, 1e-12, 'přesných 5 000 = úroveň 5 000'); near(f(6192).part / f(5000).part, 808 / 2000, 1e-9); assert.equal(f(6192).time, 8);
  assert.equal(f(6900).goal, 4, 'sto kroků před cílem ukážeme až další cíl'); assert.ok(f(12000).have && f(12000).hr.logHR === 0 && f(12000).cur.v === 12000);
  near(f(500).part, f(2000).part, 1e-12); near(f(0).part, 1, 1e-12); assert.ok(f(500).hr.logHR < f(3000).hr.logHR && f(3000).hr.logHR < f(6000).hr.logHR);
});
test('podmíněný návyk stojí stranou, dokud ho člověk nepotvrdí nebo nevyplní', () => {
  const i = { id: 'hudba', when: ['', ''], group: 'a', ramp: 0, perWeek: 7, hr: hr(-.2) };
  assert.ok(m.fit(i, me).ask); assert.ok(!m.fit(i, { ...me, on: ['hudba'] }).ask);
  const t = { id: 'tlak', when: ['', ''], prof: 'sbp', for: { sbp: 135 }, group: 'l', hr: hr(-.1) };
  assert.ok(m.fit(t, me).ask); assert.equal(m.fit(t, { ...me, sbp: 125 }), null);
  const f = m.fit(t, { ...me, sbp: 155 }); assert.ok(!f.ask); near(f.hr.logHR, -0.3, 1e-12);
  const s = { id: 'koureni', when: ['', ''], prof: 'smoke', for: { smoke: ['current'] }, group: 'k', hr: hr(-.7) };
  assert.ok(m.fit(s, me).ask); assert.equal(m.fit(s, { ...me, smoke: 'never' }), null); assert.ok(!m.fit(s, { ...me, smoke: 'current' }).ask);
  const w = { id: 'hmotnost', when: ['', ''], prof: 'bmi', for: { bmi: 30 }, group: 'v', hr: hr(-.3) };
  assert.equal(m.fit(w, { ...me, height: 180, weight: 75 }), null); assert.ok(m.fit(w, me).ask); assert.ok(!m.fit(w, { ...me, height: 180, weight: 120 }).ask);
  assert.equal(m.fit({ for: { sex: 'z' } }, me), null);
});
test('muži a ženy dostanou vlastní číslo, když ho studie mají', () => {
  const i = { id: 'a', group: 'a', hr: hr(-.2), by: { m: hr(-.3), z: hr(-.1) } };
  assert.equal(m.fit(i, me).hr.logHR, -.3); assert.equal(m.fit(i, { ...me, sex: 'z' }).hr.logHR, -.1);
});
test('ovzduší: zisk roste s prachem v zemi a pod 5 µg/m³ je nula', () => {
  const i = { id: 'vzduch', air: true, group: 'a', hr: hr(-.2) }, f = pm => m.fit(i, { ...me, pm }).hr.logHR;
  near(f(15), -.1, 1e-12); near(f(25), -.2, 1e-12); near(f(4), 0, 1e-12);
});
test('překryv: nejsilnější celý, další z poloviny, škoda zvlášť', () => {
  near(m.rank([-.1, -.2, -.4]), -.4 - .1 - .025, 1e-12); near(m.rank([-.2, .1]), -.1, 1e-12); assert.equal(m.rank([]), 0);
});
test('kombinace: v jedné skupině se účinky nesčítají naplno', () => {
  const i = (id, group, l, had = 0) => ({ id, group, ramp: 0, had, hr: { logHR: l } });
  const sum = (a, all) => m.combine(a, all).reduce((s, e) => s + e.logHR, 0);
  near(sum([i('a', 'x', -.2), i('b', 'x', -.1)]), -.25, 1e-12); near(sum([i('a', 'x', -.2), i('b', 'y', -.1)]), -.3, 1e-12);
  near(sum([i('a', 'x', -.2), { ...i('b', 'x', -.1), apart: 1 }]), -.3, 1e-12); near(m.kept([.5, .8], .4), 1, 1e-12); near(m.kept([.8, .5], .5), 0, 1e-12);
  // Co už člověk má, přidávaný návyk oslabí. Pořadí přidávání na součtu nic nemění.
  const have = i('b', 'x', 0, -.2), add = i('a', 'x', -.1);
  near(sum([add], [have, add]), -.05, 1e-12); near(sum([i('a', 'x', -.4)], [have]), -.3, 1e-12);
});
test('duplicity: přehled přehledů a jednotlivá studie ustoupí metaanalýzám, staré ustoupí novým', () => {
  const s = (pmid, year, kind, x) => ({ pmid, year, kind, lo: .8, hi: .9, ...x }), ids = a => m.current(a, 2026).map(x => x.pmid).join('');
  assert.equal(ids([s('a', 2020), s('b', 2021), s('c', 2021, 'one'), s('d', 2022, 'umbrella')]), 'ab');
  assert.equal(ids([s('a', 2020), s('b', 2021), s('c', 2022, 'one')]), 'abc', 'novější jednotlivá studie v metaanalýzách ještě být nemůže');
  assert.equal(ids([s('a', 2020), s('c', 2019, 'one', { solo: 2020 })]), 'ac', 'ověřeno, že ji metaanalýza nezahrnuje');
  assert.equal(ids([s('a', 2020), s('b', 2025), s('c', 2019, 'one', { solo: 2020 })]), 'ab', 'pro novější metaanalýzu už ověření neplatí');
  assert.equal(ids([s('a', 2020, 'one'), s('c', 2022, 'one', { lo: .4, hi: .7 })]), 'a', 'malá nejistá studie nepřebije přesnou'); assert.equal(ids([s('c', 2022, 'one', { lo: .4, hi: .7 })]), 'c');
  assert.equal(ids([s('a', 2010), s('b', 2020), s('c', 2021), s('d', 2022)]), 'bcd');
  assert.equal(ids([s('a', 2010), s('b', 2020), s('c', 2021)]), 'abc');
  assert.equal(ids([s('a', 2010), s('b', 2020), s('b', 2020), s('b', 2020)]), 'abbb', 'tři čísla z jedné práce nejsou tři práce');
});
test('rozpor jen ve velikosti není „neprokázáno“, rozpor ve směru ano', () => {
  const a = { est: .55, lo: .5, hi: .605 }, b = { est: .95, lo: .92, hi: .981 }, c = { est: 1.02, lo: .95, hi: 1.095 };
  assert.ok(m.correct(m.pool([a, b]), 'cohort', 1.09).proven); assert.ok(!m.correct(m.pool([a, c]), 'cohort', 1.09).proven);
});
test('hranice: drobnosti jsou nula, slabý důkaz musí přidat dvakrát tolik', () => {
  assert.ok(m.worth(2, m.LEAST.firm) && m.worth(3, m.LEAST.firm) && !m.worth(2, m.LEAST.firm - 1));
  assert.ok(m.worth(1, m.LEAST.weak) && !m.worth(1, m.LEAST.weak - 1) && m.LEAST.weak > m.LEAST.firm);
});
test('police: škoda a změřená nula ven z hlavy, očkování a screening ne, nezměřené se neví', () => {
  const nul = (lo, why = 'unproven') => ({ hr: { logHR: 0 }, full: { why, rawLo: Math.log(lo) } });
  assert.equal(m.shelf({ hr: { logHR: 0.05 }, good: 1 }), 'drop');
  assert.equal(m.shelf(nul(0.95)), 'drop');
  assert.equal(m.shelf(nul(0.7)), 'open');
  assert.equal(m.shelf(nul(0.7, 'doubt')), 'drop');
  assert.equal(m.shelf(nul(0.95), Math.log(0.8)), 'good');
  assert.equal(m.shelf(nul(0.95), Math.log(0.97)), 'drop');
  assert.equal(m.shelf({ hr: null }), 'open');
  assert.equal(m.shelf({ hr: null, calm: 1 }), 'drop');
  assert.equal(m.shelf({ hr: null, good: 1 }), 'good');
});
test('jistota škody: rozhoduje WHO a studie na lidech, ne počet bublin, a výměna patří do levné jistoty', () => {
  const who = way => ({ kind: 'who', way }), bio = { kind: 'bio', way: 'harm' };
  assert.equal(m.danger({}), 0);
  assert.equal(m.danger({ lab: [{ kind: 'bio', way: 'none' }] }), 0);
  assert.equal(m.danger({ lab: [{ kind: 'trial', way: 'ldlup' }] }), 0);
  assert.equal(m.danger({ lab: [who('1')] }), 3);
  assert.equal(m.danger({ lab: [who('2A')] }), 2);
  assert.equal(m.danger({ lab: [bio], people: 'harm' }), 2);
  assert.equal(m.danger({ lab: [bio, { kind: 'case', way: 'harm' }] }), 2);   // hlášené otravy
  assert.equal(m.danger({ lab: [who('2B'), bio] }), 1);
  assert.equal(m.danger({ lab: [who('1')], people: 'none' }), 1);
  const swap = ['a', 'a'];
  assert.equal(m.shelf({ hr: null, swap, lab: [bio] }), 'care');
  assert.equal(m.shelf({ hr: null, lab: [bio] }), 'open');
  assert.equal(m.shelf({ hr: null, swap, calm: 1, lab: [bio] }), 'drop');
  assert.equal(m.shelf({ hr: { logHR: 0 }, full: { why: 'gone', rawLo: -0.1 }, swap, lab: [who('2A')] }), 'drop');
});
test('dopočet přes příčiny úmrtí: bez účinku nula, všechny příčiny naráz = účinek na celou úmrtnost', () => {
  const mu = Array.from({ length: m.MAX_AGE }, (_, a) => 0.00005 * Math.exp(0.095 * a)), l = Math.log(0.8), whole = m.remainingYears(mu, 40, { effects: [{ logHR: l, ramp: 10 }] }) - m.remainingYears(mu, 40);
  const cod = { 1100: Array(15).fill(4000), 1140: Array(15).fill(1000), 610: Array(15).fill(6000) }, y = cuts => m.throughCauses(mu, 40, 0, cod, cuts, 10).years;
  assert.equal(y([]), 0);
  assert.ok(Math.abs(y([{ c: 1100, l }, { c: 610, l }]) - whole) < 0.01);
  assert.ok(Math.abs(y([{ c: 1140, l }, { c: 1100, l, but: [1140] }]) - y([{ c: 1100, l }])) < 1e-9);   // mrtvice se nepočítá dvakrát
  assert.ok(y([{ c: 1140, l: -l }]) < 0); assert.equal(y([{ c: 999, l }]), 0);
});
test('dopočet přes tlak: o 10 mmHg níž = účinek léků, nejistota nikdy menší než u nich', () => {
  const per = { logHR: -0.0127, lo: -0.0183, hi: -0.0070 }, x = m.chain({ est: -10, lo: -12, hi: -8 }, per);
  assert.ok(Math.abs(x.logHR + 0.127) < 1e-9 && x.hi - x.lo > 10 * (per.hi - per.lo) && x.hi < 0);
  assert.ok(m.chain({ est: 5, lo: 3, hi: 7 }, per).logHR > 0);
});
test('skrytá třetí věc: vzorec dává publikovaný příklad a zkouška vrátí rozdíl, ze kterého se vyšlo', () => {
  near(m.hidden(2), 3.41, 0.005);   // VanderWeele 2022: poměr 2 → 3,41
  assert.equal(m.hidden(1), 1);
  for (let r = 1.01; r < 6; r += 0.01) { const e = m.hidden(r), c = m.proof(e); near(c.a / c.b, r, 1e-9); near(c.a, 1000 * e, 1e-9); }
});
test('astma: karta čeká stranou, po zaškrtnutí patří k člověku, kdo ho nemá, ten ji nevidí', () => {
  const i = { id: 'astma', for: { asthma: 1 }, when: ['', ''], hr: null }, me = { sex: 'm', age: 40 };
  assert.equal(m.fit(i, me).ask, true); assert.equal(m.fit(i, { ...me, asthma: true }).ask, false); assert.equal(m.fit(i, { ...me, asthma: false }), null);
});
