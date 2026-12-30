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

export function effects(text) {
  const out = [];
  for (const s of sentences(text)) {
    EFFECT.lastIndex = 0;
    for (let m; (m = EFFECT.exec(s));) {
      const [est, lo, hi] = [m[2], m[3], m[4]].map(Number);
      if (!(lo > 0 && lo <= est && est <= hi && hi < 30 && hi > lo)) continue;
      // Interval musí být zhruba souměrný v logaritmu, jinak jsme spojili čísla, která k sobě nepatří.
      const a = Math.log(est / lo), b = Math.log(hi / est);
      if (Math.abs(a - b) > 0.35 * (a + b) + 0.02) continue;
      out.push({ est, lo, hi, measure: m[1], at: m.index, sentence: s.trim() });
    }
  }
  return out;
}

const ALLCAUSE = /all[- ]cause (mortality|death)|total mortality|overall mortality|(mortality|death) from (all|any) cause|death from any cause|all[- ]cause/i;
export const isAllCause = s => ALLCAUSE.test(s);

// Objeví se přesně tahle trojice čísel v textu? Pojistka proti překlepu i vymyšlenému číslu.
export function quoted(text, { est, lo, hi }) {
  const t = text.replace(/·/g, '.');
  const f = v => String(v).replace('.', '\\.') + '0*';
  return new RegExp(`(?<![\\d.])${f(est)}(?!\\d)[\\s\\S]{0,60}?(?<![\\d.])${f(lo)}(?!\\d)[\\s\\S]{0,14}?(?<![\\d.])${f(hi)}(?!\\d)`).test(t);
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
