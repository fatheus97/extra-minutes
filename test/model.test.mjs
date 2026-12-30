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
test('kuřák a nekuřák dají dohromady průměr', () => {
  const s = 0.24, l = Math.log(2.8);
  near(s * Math.exp(m.mixBase(s, l, true)) + (1 - s) * Math.exp(m.mixBase(s, l, false)), 1, 1e-12);
});
test('kombinace: v jedné skupině se účinky nesčítají naplno', () => {
  const i = (group, l) => ({ group, ramp: 0, hr: { logHR: l } });
  const sum = a => m.combine(a).reduce((s, e) => s + e.logHR, 0);
  near(sum([i('a', -0.2), i('a', -0.1)]), -0.25, 1e-12);
  near(sum([i('a', -0.2), i('b', -0.1)]), -0.3, 1e-12);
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
const F = { current: 2.8, former: 1.4, exShare: 0.2, per10: 0.87, bmi: [{ to: 25, rr: 1 }, { to: 30, rr: 1.1 }, { to: 99, rr: 1.5 }], bmiOver: 1.1, bmiObese: 1.5, diabetes: 1.9, mi: 2, stroke: 2.1, two: 3.7, three: 6.9, active: { none: 1, some: 0.8, enough: 0.69, lots: 0.61 }, drink: { none: 1 } };
const C = { smoke: { m: 0.3 }, over: { m: 0.7 }, obese: { m: 0.3 }, sbp: { m: 130 }, diabetes: { m: 0.1 }, lazy: { m: 0.3 } };
test('základ: prázdný profil je průměr, rizikové faktory mají správné znaménko', () => {
  const b = p => Object.values(m.personBase({ sex: 'm', ...p }, F, C)).reduce((a, x) => a + x, 0);
  assert.equal(b({}), 0);
  assert.ok(b({ smoke: 'current' }) > 0.4 && b({ smoke: 'never' }) < -0.3);
  assert.ok(b({ height: 180, weight: 75 }) < 0 && b({ height: 180, weight: 120 }) > 0);
  near(b({ sbp: 130 }), 0, 1e-12); near(b({ sbp: 150 }), -2 * Math.log(0.87), 1e-12);
  assert.ok(b({ diabetes: true }) > 0.6 && b({ diabetes: false }) < 0);
  assert.ok(b({ active: 'none' }) > 0 && b({ active: 'lots' }) < 0);
  assert.ok(b({ diabetes: true, mi: true, stroke: true }) > b({ diabetes: true, mi: true }));
});
test('průměr populace přes kouření zůstane jedna', () => {
  const r = k => Math.exp(m.personBase({ sex: 'm', smoke: k }, F, C).smoke);
  near(0.3 * r('current') + 0.2 * r('former') + 0.5 * r('never'), 1, 1e-12);
});
test('kdo už cvičí, získá dalším cvičením míň', () => {
  const run = { group: 'pohyb', ramp: 0, perWeek: 2, hr: { logHR: -0.2, lo: -0.3, hi: -0.1 } };
  const g = active => m.gain(mu, 40, 0, run, m.moving({ sex: 'm', active }, F, C)).years;
  assert.ok(g('lots') < g('none') * 0.7);
  assert.ok(g(undefined) < g('none') && g(undefined) >= g('lots'));
});
test('co už člověk dělá, se podruhé nepočítá', () => {
  const i = l => ({ group: 'a', ramp: 0, hr: { logHR: l } });
  near(m.combine([i(-0.1)], [i(-0.2)])[0].logHR, -0.05, 1e-12);
  near(m.combine([i(-0.2)], [i(-0.1)])[0].logHR, -0.15, 1e-12);
  near(m.combine([i(-0.2), i(-0.1)])[0].logHR, m.combine([i(-0.2)])[0].logHR + m.combine([i(-0.1)], [i(-0.2)])[0].logHR, 1e-12);
});
test('fit: návyk jen pro toho, komu platí', () => {
  const p = { sex: 'm', age: 40 };
  assert.equal(m.fit({ for: { sex: 'z' } }, p), null);
  assert.equal(m.fit({ for: { smoke: ['current'] } }, { ...p, smoke: 'never' }), null);
  assert.equal(m.fit({ for: { smoke: ['current'] } }, p), null);
  assert.equal(m.fit({ for: { bmi: 30 } }, { ...p, height: 180, weight: 75 }), null);
  assert.ok(m.fit({ for: { bmi: 30 } }, p));
  const t = { for: { sbp: 135 }, hr: { logHR: -0.1, lo: -0.2, hi: -0.05 } };
  assert.equal(m.fit(t, { ...p, sbp: 125 }), null);
  near(m.fit(t, { ...p, sbp: 155 }).hr.logHR, -0.3, 1e-12);
  const a = { levels: { heavy: { hr: { logHR: -0.1 } }, max: { hr: { logHR: -0.3 } } } };
  assert.equal(m.fit(a, { ...p, drink: 'light' }), null);
  assert.equal(m.fit(a, { ...p, drink: 'max' }).hr.logHR, -0.3);
});
test('pevné dny z pokusu projdou beze změny', () => {
  const g = m.gain(mu, 55, 0, { group: 'lekar', days: { est: 110, lo: 0, hi: 274 }, perWeek: 7 });
  near(g.years, 110 / 365.25, 1e-12); near(g.perUnit, 110 * 1440, 1e-6); near(g.yearsLo, 0, 1e-12);
  near(m.planGain(mu, 55, 0, [{ days: { est: 110 } }]).years, 110 / 365.25, 1e-12);
});
test('nemoc: průměr populace přes kouření a váhu sedí, znaménka taky', () => {
  const r = { koureni: Math.log(1 / 8), hmotnost: Math.log(1 / 2), aerobni: Math.log(0.8) };
  const k = s => Math.exp(m.diseaseShift({ sex: 'm', smoke: s }, r, C));
  near(0.3 * k('current') + 0.2 * k('former') + 0.5 * k('never'), 1, 1e-12);
  assert.ok(m.diseaseShift({ sex: 'm', height: 180, weight: 120 }, r, C) > 0 && m.diseaseShift({ sex: 'm', height: 180, weight: 70 }, r, C) < 0);
  assert.equal(m.diseaseShift({ sex: 'm' }, r, C), 0);
});
