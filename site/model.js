// Výpočetní jádro. Stejný soubor používá appka v prohlížeči i skripty v Node.
// Všechno je čistá funkce: vstup jsou úmrtnostní tabulky a poměry rizik, výstup roky a minuty.

export const MAX_AGE = 110;
export const MIN_PER_YEAR = 365.25 * 24 * 60;

// S věkem poměry rizik slábnou. U tlaku je účinek v 80 letech poloviční proti čtyřicátníkům (Lewington 2002),
// u kouření neslábne ani do 90 (Doll 2004). Bereme střed: do 60 let plný účinek, pak o 1,5 % ročně míň.
export function ageWeight(age) {
  return Math.min(1, Math.max(0, 1 - 0.015 * (age - 60)));
}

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
  let alive = 1, years = 0;
  for (let a = age; a < MAX_AGE; a++) {
    const w = ageWeight(a + 0.5), t = a - age + 0.5;
    let log = base * w;
    for (const e of effects) log += e.logHR * w * rampWeight(t, e.ramp);
    const hazard = mu[a] * Math.exp(log), dies = 1 - Math.exp(-hazard);
    years += alive * (hazard > 1e-12 ? dies / hazard : 1);
    alive *= 1 - dies;
  }
  return years;
}

// Průměrná populace je směs lidí s rizikovým faktorem a bez něj.
// Vrací log-násobek rizika proti průměru pro člověka, který faktor má / nemá.
export function mixBase(share, logRR, exposed) {
  const mean = share * Math.exp(logRR) + (1 - share);
  return (exposed ? logRR : 0) - Math.log(mean);
}

// Spojení více metaanalýz téhož srovnání.
// Metaanalýzy sdílejí část původních studií, takže nejsou nezávislé. Váha je podle přesnosti,
// ale nejistota se bere, jako by byly plně korelované, plus rozptyl mezi nimi (DerSimonian-Laird).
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
  const within = x.reduce((s, i, j) => s + v[j] / V * i.se, 0);
  const se = Math.sqrt(within ** 2 + tau2);
  return { logHR: mu, se, tau2, k: x.length };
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
    proven: lo * hi > 0,           // syrový interval neobsahuje nulu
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
  if (p.active) {
    const lazy = c.lazy[s];
    out.active = L(f.active[p.active]) - mean([[lazy, (1 + f.active.some) / 2], [1 - lazy, f.active.enough]]);
  }
  if (p.drink) out.drink = L(f.drink[p.drink]);
  return out;
}
export const bmi = p => p.weight / (p.height / 100) ** 2;
export const bmiRisk = (b, table) => table.find(r => b < r.to).rr;
const sum = o => Object.values(o).reduce((a, b) => a + b, 0);

// Co z databáze platí pro konkrétního člověka. Vrací návyk s poměrem rizik na míru, nebo null.
export function fit(item, p) {
  const b = p.height && p.weight ? bmi(p) : null, f = item.for ?? {};
  if (f.sex && f.sex !== p.sex) return null;
  if (p.age < (f.min ?? 0) || p.age > (f.max ?? 200)) return null;
  if (f.smoke && !f.smoke.includes(p.smoke ?? 'never')) return null;   // kdo kouření nevyplnil, toho bereme jako nekuřáka
  if (f.bmi && b && b < f.bmi) return null;
  if (f.sbp) {                                    // léky srazí tlak na 125, víc vysoký tlak = větší zisk
    if (!p.sbp) return item;
    if (p.sbp < f.sbp) return null;
    const k = Math.min(4, (p.sbp - 125) / 10), h = item.hr;
    return { ...item, hr: { ...h, logHR: h.logHR * k, lo: h.lo * k, hi: h.hi * k } };
  }
  if (item.levels) {
    if (p.drink === 'none' || p.drink === 'light') return null;
    const v = item.levels[p.drink ?? 'heavy'];
    return { ...item, ...v };
  }
  return item;
}

// Kolik toho člověk už nacvičil. Bereme to jako hotový zvyk ze skupiny pohyb, aby se nic nepočítalo dvakrát.
export function moving(p, f, c) {
  const L = Math.log, lazy = c.lazy[p.sex];
  const l = p.active ? L(f.active[p.active]) : (1 - lazy) * L(f.active.enough);
  return l < 0 ? [{ group: 'pohyb', ramp: 0, hr: { logHR: l } }] : [];
}

// Více zvyků najednou. Účinky se překrývají, proto se nesčítají naplno:
// v každé skupině platí nejsilnější zvyk celý, každý další v pořadí jen z poloviny předchozí váhy.
// `done` jsou zvyky, které člověk už má. Počítá se jen to, co přibude navíc.
export function combine(items, done = []) {
  const groups = {}, sum = g => [...g].sort((a, b) => a.hr.logHR - b.hr.logHR).reduce((s, i, k) => s + i.hr.logHR * 0.5 ** k, 0);
  for (const i of items) (groups[i.group] ??= []).push(i);
  return Object.entries(groups).map(([k, g]) => {
    const had = done.filter(d => d.group === k), w = g.reduce((s, i) => s + Math.abs(i.hr.logHR), 0);
    return { logHR: sum([...had, ...g]) - sum(had), ramp: w ? g.reduce((s, i) => s + i.ramp * Math.abs(i.hr.logHR), 0) / w : 0 };
  });
}

const total = b => (typeof b === 'number' ? b : sum(b));
// Kolik let a minut zvyk přidá konkrétnímu člověku.
export function gain(mu, age, base, item, done = []) {
  const b = total(base), before = remainingYears(mu, age, { base: b });
  const years = item.days
    ? [item.days.est, item.days.lo, item.days.hi].map(d => d / 365.25)
    : [item.hr.logHR, item.hr.lo, item.hr.hi].map(l => remainingYears(mu, age, { base: b, effects: combine([{ ...item, hr: { logHR: l } }], done) }) - before);
  const mid = years[0], ends = years.slice(1).sort((x, y) => x - y);
  const perDay = y => y * MIN_PER_YEAR / (before * 365.25), perUnit = y => (item.days ? y * MIN_PER_YEAR : perDay(y) * 7 / item.perWeek);
  return {
    before, years: mid, yearsLo: ends[0], yearsHi: ends[1], perDay: perDay(mid), perDayLo: perDay(ends[0]), perDayHi: perDay(ends[1]),
    perUnit: perUnit(mid), perUnitLo: perUnit(ends[0]), perUnitHi: perUnit(ends[1])
  };
}

export function planGain(mu, age, base, items, done = []) {
  const b = total(base), before = remainingYears(mu, age, { base: b });
  const fixed = items.filter(i => i.days).reduce((s, i) => s + i.days.est / 365.25, 0);
  const years = remainingYears(mu, age, { base: b, effects: combine(items.filter(i => !i.days), done) }) - before + fixed;
  return { before, after: before + years, years, perDay: years * MIN_PER_YEAR / (before * 365.25) };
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
