// Vytahuje z abstraktů poměry rizik s 95% intervalem a pozná, čeho se týkají.
const NUM = '(\\d{1,2}[.·]\\d{1,3})';
const GAP = '[^0-9]{0,30}?';
const EFFECT = new RegExp(
  '\\b(a?HRs?|a?RRs?|a?ORs?|SHR|SRR|RRR|(?:(?:pooled|summary|adjusted|multivariable|relative|risk|hazards?|odds|rate|mortality)[ -]){1,3}(?:ratios?|risks?|RRs?|HRs?))\\b' +
  '[^0-9.;]{0,60}?' + NUM + '\\s*[,;:]?\\s*[\\[(]?\\s*' +
  '(?:95\\s?%\\s*(?:CIs?|confidence intervals?|credible intervals?|CrI|uncertainty intervals?|UI)?(?:\\s*\\(?CIs?\\)?)?' + GAP + ')?' +
  NUM + '\\s*(?:-|–|—|−|to|,|;|and)\\s*' + NUM, 'gi');

export function sentences(text) {
  return text.replace(/·/g, '.').split(/(?<=[a-z)\]%0-9][.?!])\s+(?=[A-Z(])/);
}

// Výčet na konci věty: „RRs for CHD, stroke and all-cause mortality were 0.81 (0.75-0.87), 0.91 (0.84-0.99) and 0.77 (0.73-0.81), respectively“.
const LISTED = new RegExp('(?<![\\d.])' + NUM + '\\s*[\\[(]\\s*(?:95\\s?%\\s*CIs?\\s*[:=,]?\\s*)?' + NUM + '\\s*(?:-|–|—|−|to|,)\\s*' + NUM + '\\s*[\\])]', 'g');
const RATIO = /\b(RRs?|HRs?|ORs?|SRRs?|(?:relative|hazard|risk|odds|rate) (?:risks?|ratios?))\b/i;
const sane = (est, lo, hi) => {
  if (!(lo > 0 && lo <= est && est <= hi && hi < 30 && hi > lo)) return false;
  // Interval musí být zhruba souměrný v logaritmu, jinak jsme spojili čísla, která k sobě nepatří.
  const a = Math.log(est / lo), b = Math.log(hi / est);
  return Math.abs(a - b) <= 0.35 * (a + b) + 0.02;
};
const listed = s => (/respectively/i.test(s) && RATIO.test(s) ? [...s.matchAll(LISTED)].map(m => ({ est: +m[1], lo: +m[2], hi: +m[3], at: m.index })) : []);

export function effects(text) {
  const out = [];
  for (const s of sentences(text)) {
    EFFECT.lastIndex = 0;
    const seen = new Set(), add = (est, lo, hi, measure, at) => { const k = `${est} ${lo} ${hi}`; if (sane(est, lo, hi) && !seen.has(k)) { seen.add(k); out.push({ est, lo, hi, measure, at, sentence: s.trim() }); } };
    for (let m; (m = EFFECT.exec(s));) add(+m[2], +m[3], +m[4], m[1], m.index);
    for (const m of listed(s)) add(m.est, m.lo, m.hi, s.match(RATIO)[1], m.at);
  }
  return out;
}

const ALLCAUSE = /all[- ]cause (mortality|death)|total mortality|overall mortality|(mortality|death) from (all|any) cause|death from any cause|all[- ]cause/i;
export const isAllCause = s => ALLCAUSE.test(s);

// Objeví se přesně tahle trojice čísel v textu? Pojistka proti překlepu i vymyšlenému číslu.
export function quoted(text, { est, lo, hi }) {
  const t = text.replace(/·/g, '.');
  const f = v => String(v).replace(/^0\./, '0?.').replace('.', '\\.') + '0*';   // časopisy v psychologii píšou .85 bez nuly
  return new RegExp(`(?<![\\d.])${f(est)}(?!\\d)[\\s\\S]{0,60}?(?<![\\d.])${f(lo)}(?!\\d)[\\s\\S]{0,14}?(?<![\\d.])${f(hi)}(?!\\d)`).test(t);
}

// Ve výčtu s „respectively“ patří n-té číslo n-tému výsledku. Platí jen tehdy, když jich je stejně.
const NAMED = /all[- ]cause mortality|total mortality|overall mortality|(?:mortality|death) from (?:all|any) causes?|(?:CVD|CHD|cancer|cardiovascular(?: disease)?|coronary heart disease|stroke|heart failure)(?:\s*\([A-Z]+\))?(?: mortality| incidence)?/gi;
export function aligned(sentence, { est, lo, hi }) {
  const nums = listed(sentence.replace(/·/g, '.')), k = nums.findIndex(n => n.est === est && n.lo === lo && n.hi === hi); if (k < 0) return null;
  const names = [...sentence.slice(0, nums[0].at).matchAll(NAMED)].map(m => m[0]);
  return names.length === nums.length ? (isAllCause(names[k]) || /^(total|overall)|(all|any) cause/i.test(names[k]) ? 'all' : 'other') : null;
}

// Které zmínce výsledku číslo patří? Hledá poslední zmínku ve větě před číslem.
// 'all' = úmrtí ze všech příčin, 'other' = konkrétní nemoc nebo jiný výsledek, null = nepoznáme.
export function nearestOutcome(text, { est, lo }) {
  const f = v => String(v).replace('.', '\\.') + '0*';
  // Mezi odhadem a jeho dolní mezí nesmí být znovu týž odhad, jinak jsme chytili mez předchozího intervalu.
  const re = new RegExp(`(?<![\\d.])${f(est)}(?!\\d)(?:(?!${f(est)}(?!\\d))[\\s\\S]){0,60}?(?<![\\d.])${f(lo)}(?!\\d)[^.;)\\]]{0,6}[\\d.]*[)\\]]*(.{0,30})`);
  const s = sentences(text).find(s => re.test(s)); if (!s) return null;
  const at = s.search(re), pre = s.slice(0, at).slice(-110);
  if (/^\s*(?:for|in|among|at)\s+(?:\d|those|the (?:low|high)|low|high|one|two|three)/i.test(s.match(re)[1])) return null;
  // Mezi zmínkou a naším číslem nesmí stát jiný interval, jinak je to výčet a číslo může patřit něčemu dalšímu.
  const tail = pre.split(/\d\s*(?:-|–|to|,)\s*\d?\.\d+\s*[\])]*/).pop();
  const all = [...tail.matchAll(/all[- ]cause|total mortality|overall mortality|(?:from|of) (?:all|any) causes?/gi)].pop();
  const other = [...tail.matchAll(/cardiovascular|CVD|CHD|coronary|cancer|stroke|cardiac|heart|respiratory|incidence|diabetes|dementia|fracture|cause-specific/gi)].pop();
  if (!all) return other ? 'other' : null;
  return !other || other.index < all.index ? 'all' : 'other';
}
