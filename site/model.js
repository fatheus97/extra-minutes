// Výpočetní jádro. Stejný soubor používá appka v prohlížeči i skripty v Node.
// Všechno je čistá funkce: vstup jsou úmrtnostní tabulky a poměry rizik, výstup roky a minuty.

export const MAX_AGE = 110;
export const MIN_PER_YEAR = 365.25 * 24 * 60;

// S věkem poměry rizik většinou slábnou: do 60 let plný účinek, pak každý rok o `fade` míň. Kde slábnutí změřily studie (`fade` v data/evidence.json),
// platí jejich číslo. Jinde bereme 1,5 % ročně, odhad mezi pohybem (neslábne) a váhou (1,9 %).
export const FADE = 0.015;
export const FACTOR = { active: 0, bmi: 0.019 };   // co o sobě člověk vyplnil
export function ageWeight(age, fade = FADE) {
  return Math.min(1, Math.max(0, 1 - fade * (age - 60)));
}
// Roční slábnutí po šedesátce ze dvou věkových skupin, každá [poměr rizik, věk]. Mezi nimi vede přímka, kdo zesílil, má nulu.
export function fading(young, old) {
  const [y, o] = [young, old].map(([rr]) => Math.abs(Math.log(rr))), at60 = y + (o - y) * Math.max(0, 60 - young[1]) / (old[1] - young[1]);
  return Math.max(0, Math.round((1 - o / at60) / (old[1] - 60) * 1000) / 1000);
}
// Výchozí riziko: číslo, nebo části s vlastním slábnutím ({ smoke: 0.9, bmi: 0.1, habits: [{ l, fade }] }).
const parts = b => (typeof b === 'number' ? [{ l: b }] : Object.entries(b).flatMap(([k, v]) => (typeof v === 'number' ? { l: v, fade: FACTOR[k] } : v)));
const load = (list, age) => list.reduce((s, x) => s + x.l * ageWeight(age, x.fade), 0);

// Zvyk nezabere hned. Účinek lineárně nabíhá `ramp` let.
export function rampWeight(yearsIn, ramp) {
  return ramp > 0 ? Math.min(1, yearsIn / ramp) : 1;
}

// Úmrtnost konkrétního ročníku. life.y jsou roky, life.m / life.z logaritmy úmrtnosti po letech věku (×1000).
// Kdo je dnes třicátník, bude osmdesátníkem až za půl století, proto se s věkem posouváme i v kalendáři.
export function cohort(life, sex, age, start) {
  const { y } = life, rows = life[sex], mu = Array(MAX_AGE).fill(0);
  for (let a = 0; a < MAX_AGE; a++) {
    const when = Math.min(y.at(-1), Math.max(y[0], start + Math.max(0, a - age)));
    let k = y.findIndex(v => v >= when); if (k < 1) k = 1;
    const f = (when - y[k - 1]) / (y[k] - y[k - 1]), i = Math.min(a, rows[0].length - 1);
    mu[a] = Math.exp((rows[k - 1][i] * (1 - f) + rows[k][i] * f) / 1000);
  }
  return mu;
}

// Zbývající roky života ve věku `age`. mu[a] = míra úmrtnosti ve věku a.
// `base` násobí riziko trvale (kuřák, vysoký tlak), `effects` jsou zvyky, které začínají dnes.
export function remainingYears(mu, age, { base = 0, effects = [] } = {}) {
  const own = parts(base);
  let alive = 1, years = 0;
  for (let a = age; a < MAX_AGE; a++) {
    const t = a - age + 0.5;
    let log = load(own, a + 0.5);
    for (const e of effects) log += e.logHR * ageWeight(a + 0.5, e.fade) * rampWeight(t, e.ramp);
    const hazard = mu[a] * Math.exp(log), dies = 1 - Math.exp(-hazard);
    years += alive * (hazard > 1e-12 ? dies / hazard : 1);
    alive *= 1 - dies;
  }
  return years;
}

// Které práce se počítají. Novější metaanalýza většinou obsahuje i studie té starší, takže bez výběru bychom stejné lidi počítali víckrát.
//  0) `same` = člověk ověřil, že jde o tytéž lidi jako v jiné práci ze seznamu.
//  1) Jednotlivá studie se nepočítá, když existuje stejně stará nebo novější metaanalýza: ta ji už nejspíš zahrnuje. Výjimka `solo` = rok, do kterého je ověřeno, že v žádné není.
//  2) Přehled přehledů se nepočítá, jsou-li aspoň dvě běžné metaanalýzy.
//  3) Malá jednotlivá studie s širokým rozmezím (horní mez přes 1,6násobek dolní) se nepočítá, když je po ruce přesnější práce.
//  4) Jsou-li aspoň tři práce mladší deseti let, starší vypadnou.
const count = a => new Set(a.map(s => s.pmid)).size;
export function current(list, year) {
  list = list.filter(s => !s.same);
  const meta = list.filter(s => !s.kind), last = Math.max(0, ...meta.map(s => s.year)), many = count(meta) >= 2;   // kind: 'one' = jedna skupina lidí, 'umbrella' = přehled přehledů
  const vague = s => s.kind === 'one' && s.hi / s.lo > 1.6, firm = list.some(s => !vague(s));
  const a = list.filter(s => !s.kind || (s.kind === 'one' ? (s.year > last || s.solo >= last) && !(firm && vague(s)) : !many)), fresh = a.filter(s => s.year >= year - 10);
  return count(fresh) >= 3 ? fresh : a;
}

// Spojení více prací o témž srovnání, váha je podle přesnosti.
// Metaanalýzy sdílejí část původních studií, takže nejsou nezávislé: jejich nejistota se bere, jako by byly plně korelované, plus rozptyl mezi nimi (DerSimonian-Laird).
// Samostatné studie (kind 'one') mají každá jiné lidi (o to se stará `same`), a tak nejistotu zmenšují. Jen když každá práce zvlášť prokázala stejný směr: když se hádají, víc lidí jistotu nepřidá.
export function pool(list) {
  const x = list.map(e => {
    const k = e.power ?? 1;
    return {
      y: Math.log(e.est) * k,
      se: Math.abs((Math.log(e.hi) - Math.log(e.lo)) / (2 * 1.959964) * k)
    };
  });
  const w = x.map(i => 1 / i.se ** 2), W = w.reduce((a, b) => a + b, 0);
  const mu0 = x.reduce((s, i, j) => s + w[j] * i.y, 0) / W;
  const Q = x.reduce((s, i, j) => s + w[j] * (i.y - mu0) ** 2, 0);
  const C = W - w.reduce((s, v) => s + v * v, 0) / W;
  const tau2 = x.length > 1 ? Math.max(0, (Q - (x.length - 1)) / C) : 0;
  const v = x.map(i => 1 / (i.se ** 2 + tau2)), V = v.reduce((a, b) => a + b, 0);
  const mu = x.reduce((s, i, j) => s + v[j] * i.y, 0) / V;
  // Prokázala stejný směr každá práce zvlášť? Pak rozpor jen ve velikosti neznamená „neprokázáno“.
  const agree = x.every(i => Math.abs(i.y) > 1.959964 * i.se && i.y * mu > 0);
  const own = j => agree && list[j].kind === 'one', w1 = v.map(i => i / V), sum = f => x.reduce((s, i, j) => s + f(i, w1[j], j), 0);
  const within = sum((i, w, j) => own(j) ? 0 : w * i.se), block = sum((i, w, j) => own(j) ? 0 : w);
  const se = Math.sqrt(within ** 2 + block ** 2 * tau2 + sum((i, w, j) => own(j) ? w ** 2 * (i.se ** 2 + tau2) : 0));
  // Jediná práce, jejíž zveřejněné rozmezí sahá na 1,00, neprokázala nic. Přepočet ze zaokrouhlených čísel by ji mohl o vlásek pustit.
  const edge = list.length === 1 && (list[0].lo - 1) * (list[0].hi - 1) <= 0;
  return { logHR: mu, se, tau2, k: x.length, agree, edge };
}

// Pozorovací studie účinek nadsazují (zdravější lidé dělají víc zdravých věcí najednou).
// Odhad i oba konce intervalu posuneme k nule o naměřený průměrný rozdíl proti randomizovaným studiím.
// Přes nulu nikdy nejdeme: korekce umí účinek smazat, ne otočit.
export function correct(p, design, bias) {
  const lo = p.logHR - 1.959964 * p.se, hi = p.logHR + 1.959964 * p.se;
  const shift = design === 'rct' ? 0 : Math.log(bias);
  const toNull = v => (p.logHR < 0 ? v + shift : v - shift);
  const m = toNull(p.logHR);
  return {
    logHR: p.logHR < 0 ? Math.min(0, m) : Math.max(0, m),
    lo: toNull(lo), hi: toNull(hi),
    rawLo: lo, rawHi: hi, raw: p.logHR,
    proven: !p.edge && (lo * hi > 0 || !!p.agree),   // syrový interval neobsahuje nulu, nebo ji neobsahuje žádná z prací
    gone: p.logHR < 0 ? m >= 0 : m <= 0
  };
}

// Výchozí riziko člověka proti průměru jeho země, z toho, co o sobě vyplnil.
// f = poměry rizik z metaanalýz, c = podíly rizikových faktorů v zemi. Nevyplněné se bere jako průměr.
export function personBase(p, f, c) {
  const L = Math.log, s = p.sex, out = {};
  const mean = parts => L(parts.reduce((a, [share, rr]) => a + share * rr, 0));
  if (p.smoke) {
    const cur = c.smoke[s], ex = Math.min(f.exShare, 1 - cur);
    out.smoke = L({ never: 1, former: f.former, current: f.current[s] ?? f.current }[p.smoke]) - mean([[cur, f.current[s] ?? f.current], [ex, f.former], [1 - cur - ex, 1]]);
  }
  if (p.height && p.weight) {
    const b = bmi(p), ob = c.obese[s], ow = Math.max(0, c.over[s] - ob);
    out.bmi = L(bmiRisk(b, f.bmi)) - mean([[ob, f.bmiObese], [ow, f.bmiOver], [1 - ob - ow, 1]]);
  }
  if (p.sbp) out.sbp = -(Math.max(115, p.sbp) - c.sbp[s]) / 10 * L(f.per10);
  const ill = ['diabetes', 'mi', 'stroke'].filter(k => p[k]);
  if (ill.length) out.ill = L(ill.length === 1 ? f[ill[0]] : ill.length === 2 ? f.two : f.three);
  else if (p.diabetes === false) out.ill = -mean([[c.diabetes[s], f.diabetes], [1 - c.diabetes[s], 1]]);
  if (p.asthma) out.asthma = L(f.asthma);   // jen astma, které trvá; poměr je už očištěný o kouření, váhu a další nemoci
  if (p.active) {
    const lazy = c.lazy[s];
    out.active = L(f.active[p.active]) - mean([[lazy, (1 + f.active.some) / 2], [1 - lazy, f.active.enough]]);
  }
  if (p.drink) out.drink = L(f.drink[p.drink]);
  return out;
}
export const bmi = p => p.weight / (p.height / 100) ** 2;
export const bmiRisk = (b, table) => table.find(r => b < r.to).rr;

// Přesná hodnota mezi úrovněmi: účinek i čas dopočítá přímkou. Mimo stupnici platí krajní úroveň, tam už studie nic neříkají.
export function between(at, v) {
  const c = Math.min(at.at(-1).v, Math.max(at[0].v, v)), k = Math.max(1, at.findIndex(l => l.v >= c)), a = at[k - 1], b = at[k], f = (c - a.v) / (b.v - a.v), mid = (p, q) => p + (q - p) * f;
  return { x: mid(a.x, b.x), t: mid(a.t, b.t), v, near: f < 0.5 ? k - 1 : k };
}

// Návyk na míru: jestli se člověka týká, na jaké úrovni je teď, kam míří a kolik z účinku mu ještě chybí.
// Studie srovnávají určité rozpětí (třeba 2 000 a 7 000 kroků). Úroveň x říká, jakou část toho účinku člověk už má.
// p.lv = úrovně, které člověk zadal, p.ex = přesná čísla místo úrovní (kroky), p.done = návyky, které už má, p.on = podmínky, které se ho týkají.
export function fit(item, p) {
  const b = p.height && p.weight ? bmi(p) : null, f = item.for ?? {}, full = item.by?.[p.sex] ?? item.hr, L = item.levels;
  if (f.sex && f.sex !== p.sex) return null;
  if (p.age < (f.min ?? 0) || p.age > (f.max ?? 200)) return null;
  // ask = návyk s podmínkou, o které člověk nic neřekl. Patří zvlášť, ne mezi čísla pro něj.
  let ask = !!item.when && !p.on?.includes(item.id), now = null, cur = null, goal = null, part = 1, had = 0, hr = full, have = !!p.done?.includes(item.id);
  if (f.smoke) {
    if (p.smoke ? !f.smoke.includes(p.smoke) : item.prof !== 'smoke' && !f.smoke.includes('never')) return null;
    if (p.smoke && item.prof === 'smoke') ask = false;
  }
  if (f.asthma && p.asthma !== undefined) { if (!p.asthma) return null; ask = false; }
  if (f.bmi && b) { if (b < f.bmi) return null; ask = false; }
  if (f.sbp && p.sbp) { if (p.sbp < f.sbp) return null; ask = false; part = Math.min(4, (p.sbp - 125) / 10); }   // léky srazí tlak na 125
  if (item.air) part = Math.max(0, (p.pm - 5) / 20);
  if (L) {
    const x = i => L.at[i].x, exact = L.num && p.ex?.[item.id] >= 0 ? between(L.at, p.ex[item.id]) : null, given = exact ? exact.near : item.prof ? L.at.findIndex(l => l.k === p[item.prof]) : p.lv?.[item.id] ?? -1, own = given >= 0 && given < L.at.length;
    now = own ? given : ask ? L.ask : L.now;
    if (own) ask = false;
    cur = exact ?? L.at[now];
    goal = L.goals.find(g => x(g) > cur.x + (exact ? 0.05 : 1e-9)) ?? null;   // komu do cíle chybí sotva pár procent, tomu ukážeme až další
    if (item.per) { hr = item.per[L.at[now].k]; part = 1; } else { part = goal === null ? 0 : x(goal) - cur.x; had = own && full ? (cur.x - x(L.now)) * full.logHR : 0; }
    have = own && goal === null;
  } else if (have) had = (full?.logHR ?? 0) * part;
  if (have) ask = false;
  const k = have || L && goal === null ? 0 : part;
  const per = L && goal !== null && L.at[goal].n !== undefined ? L.at[goal].n - L.at[now].n : 0, t = L && goal !== null ? L.at[goal].t - cur.t : NaN;
  return {
    ...item, full: hr, hr: hr && { ...hr, logHR: hr.logHR * k, lo: hr.lo * k, hi: hr.hi * k }, now, cur, goal, part: k, had: had < 0 || L ? had : 0, have, ask,
    perWeek: per > 0 ? per : item.perWeek, daily: L?.at[0].n !== undefined && !(per > 0), time: t >= 0 ? Math.round(t) : item.time
  };
}

// Skrytá třetí věc (E-hodnota, VanderWeele 2017): kolikrát častější na jedné straně a zároveň kolikrát škodlivější by musela být, aby rozdíl vyrobila sama.
// r = kolikrát častěji se umíralo na horší straně srovnání, vždy aspoň 1.
export const hidden = r => r + Math.sqrt(r * (r - 1));
// Zkouška opačným směrem: dvě skupiny, kde by bez skryté věci umřelo po 1 000 lidech. V první ji mají všichni, ve druhé e-krát míň lidí.
export const proof = e => ({ share: 1 / e, a: 1000 * e, b: 2000 - 1000 / e });

// Účinky v jedné skupině se překrývají, proto se nesčítají naplno: nejsilnější platí celý, další v pořadí vždy z poloviny předchozí váhy.
// Prospěch a škoda se řadí zvlášť.
export function rank(list) {
  const one = a => a.sort((x, y) => Math.abs(y) - Math.abs(x)).reduce((s, v, k) => s + v * 0.5 ** k, 0);
  return one(list.filter(v => v < 0)) + one(list.filter(v => v > 0));
}
// Průměr vlastnosti (náběh, slábnutí) vážený velikostí účinku.
const mix = (list, get, w = list.reduce((s, [l]) => s + Math.abs(l), 0)) => (w ? list.reduce((s, [l, i]) => s + get(i) * Math.abs(l), 0) / w : 0);
const fadeOf = i => i.fade ?? FADE;
// `apart` = účinek se podle studií přičítá celý, i když je skupina stejná (posilování vedle běhu, `mix` v data/evidence.json).
const set = i => (i.apart ? i.id : i.group);
// Kolik z druhého účinku zbude, když se spojí se silnějším: alone = poměry rizik zvlášť, both = dohromady.
export function kept(alone, both) {
  const [a, b] = alone.map(Math.log).sort((x, y) => x - y);
  return (Math.log(both) - a) / b;
}
// Co přibude, když člověk k tomu, co už má (`had` u všech návyků), přidá návyky `add`.
export function combine(add, all = add) {
  const extra = new Map(add.map(i => [i.id, i])), pool = [...all, ...add.filter(i => !all.some(a => a.id === i.id))];
  return [...new Set(add.map(set))].map(g => {
    const mine = pool.filter(i => set(i) === g), mineAdd = add.filter(i => set(i) === g).map(i => [i.hr.logHR, i]);
    return {
      logHR: rank(mine.map(i => (i.had ?? 0) + (extra.get(i.id)?.hr.logHR ?? 0))) - rank(mine.map(i => i.had ?? 0)),
      ramp: mix(mineAdd, i => i.ramp), fade: mix(mineAdd, fadeOf)
    };
  });
}
// O kolik se člověk liší od typického obyvatele tím, na jakých úrovních je. Pohyb a alkohol už počítá personBase.
export function habitBase(all) {
  const mine = all.filter(i => i.levels && !i.prof);
  return [...new Set(mine.map(set))].map(g => { const a = mine.filter(i => set(i) === g); return { l: rank(a.map(i => i.had)), fade: mix(a.map(i => [i.had, i]), fadeOf) }; });
}

// Kolik minut denně musí návyk přidat, aby stálo za to se jím zabývat. Míň zaokrouhlujeme na nulu, u slabého důkazu chceme dvojnásobek.
export const LEAST = { firm: 5, weak: 10 };
export const worth = (grade, minutes) => Math.round(minutes) >= (grade > 1 ? LEAST.firm : LEAST.weak);

// Kdo začal později × kdo tak žil pořád, obojí proti lidem, kteří zůstali u špatného. Podíl zisku je poměr logaritmů: 0,78 a 0,77 → 95 %. Vrací prostřední studii.
export function late(list) {
  const a = list.map(s => Math.log(s.now[0]) / Math.log(s.always[0])).sort((x, y) => x - y), n = a.length;
  return (a[(n - 1) >> 1] + a[n >> 1]) / 2;
}

// Jak jistá je škoda podle WHO, chemie, pokusů na zvířatech a studií na lidech. Neříká, jak je velká. 3 = škodí, 2 = nejspíš, 1 = možná, 0 = nic takového.
export function danger(i) {
  const lab = i.lab ?? [], who = lab.find(l => l.kind === 'who')?.way;
  if (!who && i.people !== 'harm' && !lab.some(l => l.way === 'harm')) return 0;
  if (i.people === 'none') return 1;                  // u lidí se to hledalo a nenašlo
  return who === '1' ? 3 : who === '2A' || i.people === 'harm' || lab.some(l => l.kind === 'case' && l.way === 'harm') ? 2 : 1;
}

// Kam patří návyk, který se do žebříčku nedostal:
//  care = škoda má důkaz, jen ji nejde převést na minuty, a existuje výměna, která nic nestojí (swap)
//  good = život neprodlouží, ale chrání před nemocí nebo má jiný prokázaný smysl (cut = o kolik sráží riziko nemoci, log)
//  open = nikdo to nezměřil, nebo se studie rozcházejí tak, že nejde vyloučit ani o pětinu míň úmrtí
//  drop = změřeno a nic, nebo tak málo, že si s tím nemusíš lámat hlavu
export function shelf(i, cut = 0) {
  if (i.hr?.logHR > 0) return 'drop';
  if (i.good || cut <= Math.log(0.95)) return 'good';
  if (i.swap && !i.calm && !i.full?.why && danger(i)) return 'care';
  if (!i.hr) return i.calm ? 'drop' : 'open';
  return i.full.why === 'unproven' && i.full.rawLo < Math.log(0.8) ? 'open' : 'drop';
}

const perDay = (years, left) => years * MIN_PER_YEAR / (left * 365.25);
// Kolik let a minut zvyk přidá konkrétnímu člověku.
export function gain(mu, age, base, item, all = []) {
  const before = remainingYears(mu, age, { base });
  const [years, ...ends] = [item.hr.logHR, item.hr.lo, item.hr.hi].map(l => remainingYears(mu, age, { base, effects: combine([{ ...item, hr: { logHR: l } }], all) }) - before);
  const [lo, hi] = ends.sort((x, y) => x - y), day = v => perDay(v, before), unit = v => day(v) * 7 / item.perWeek;
  return { before, years, yearsLo: lo, yearsHi: hi, perDay: day(years), perDayLo: day(lo), perDayHi: day(hi), perUnit: unit(years), perUnitLo: unit(lo), perUnitHi: unit(hi) };
}

// Dopočet přes příčiny úmrtí. Rozdíl průměrných věků úmrtí nestačí: na mrtvici umírají lidé stejně staří jako na všechno ostatní.
// V každém věku proto ubereme tolik úmrtí, kolik jich nemoc má krát o kolik ji návyk snižuje, a délku života spočítáme znovu.
// cod[kód] = podíl příčiny na všech úmrtích po pětiletkách od 15 let (v desetitisícinách).
// cuts = [{ c: kód, l: log poměru rizik, but: kódy, které už mají vlastní číslo }]
export function throughCauses(mu, age, base, cod, cuts, ramp = 10, fade = FADE) {
  const own = parts(base), part = (c, a) => { const x = cod?.[c]; return x ? x[Math.min(x.length - 1, Math.max(0, Math.floor((a - 15) / 5)))] / 1e4 : 0; };
  const live = list => {
    let alive = 1, years = 0;
    for (let a = age; a < MAX_AGE; a++) {
      const r = ageWeight(a + 0.5, fade) * rampWeight(a - age + 0.5, ramp);
      const k = list.reduce((s, { c, l, but = [] }) => s - Math.max(0, part(c, a) - but.reduce((x, d) => x + part(d, a), 0)) * (1 - Math.exp(l * r)), 1);
      const hazard = mu[a] * Math.exp(load(own, a + 0.5)) * k, dies = 1 - Math.exp(-hazard);
      years += alive * (hazard > 1e-12 ? dies / hazard : 1); alive *= 1 - dies;
    }
    return years;
  };
  const before = live([]), years = live(cuts) - before;
  return { years, perDay: perDay(years, before) };
}
// Dopočet přes tlak nebo cholesterol: co udělal návyk v pokusech s tlakem × co udělá stejný pokles s úmrtností (oboje z randomizovaných pokusů).
// x = { est, lo, hi } změna v jednotkách, per = { logHR, lo, hi } účinek jedné jednotky dolů. Nejistoty obou kroků se sčítají.
export function chain(x, per) {
  const se = o => Math.abs(o.hi - o.lo) / (2 * 1.959964), l = -x.est * per.logHR, s = Math.hypot(x.est * se(per), per.logHR * se(x), se(x) * se(per));
  return { logHR: l, lo: l - 1.959964 * s, hi: l + 1.959964 * s };
}

export function planGain(mu, age, base, items, all = []) {
  const before = remainingYears(mu, age, { base }), after = remainingYears(mu, age, { base, effects: combine(items, all) });
  return { before, after, years: after - before, perDay: perDay(after - before, before) };
}

// Posun rizika nemoci podle toho, co o sobě člověk vyplnil (kouření, váha, pohyb), proti průměru země.
// r = syrové log-poměry rizik nemoci: koureni, hmotnost, aerobni (záporné = zvyk chrání).
export function diseaseShift(p, r, c) {
  const s = p.sex; let out = 0;
  const rel = (mine, parts) => mine - Math.log(parts.reduce((a, [w, l]) => a + w * Math.exp(l), 0));
  if (r.koureni && p.smoke) {
    const l = -r.koureni, cur = c.smoke[s], ex = Math.min(0.2, 1 - cur);
    out += rel({ never: 0, former: l * 0.28, current: l }[p.smoke], [[cur, l], [ex, l * 0.28], [1 - cur - ex, 0]]);
  }
  if (r.hmotnost && p.height && p.weight) {
    const l = -r.hmotnost, b = bmi(p), ob = c.obese[s], ow = Math.max(0, c.over[s] - ob);
    out += rel(b >= 30 ? l : b >= 25 ? l / 2 : 0, [[ob, l], [ow, l / 2], [1 - ob - ow, 0]]);
  }
  if (r.aerobni && p.active) {
    const l = r.aerobni, lazy = c.lazy[s];
    out += rel({ none: 0, some: l / 2, enough: l, lots: l }[p.active], [[lazy, l / 4], [1 - lazy, l]]);
  }
  return out;
}

// Riziko nemoci: kolik lidí ze 100 ji dostane bez zvyku a se zvykem.
// Poměr rizik se aplikuje na kumulativní riziko přes intenzitu, aby výsledek nikdy nepřelezl 100 %.
export function diseaseRisk(lifetime, logRR) {
  const without = lifetime * 100;
  const withIt = (1 - (1 - lifetime) ** Math.exp(logRR)) * 100;
  return { without, with: withIt, fewer: without - withIt };
}
