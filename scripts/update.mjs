// Automatická aktualizace. Nová metaanalýza se do výpočtu dostane jen tehdy, když
//  1) jsme ji ještě neviděli, není stažená a popisuje obecnou populaci,
//  2) má návyk v názvu a věta s výsledkem popisuje přesně to srovnání, které používáme (pole `auto` v evidence.json),
//  3) nejbližší zmínka výsledku před číslem je ten náš a číslo není mimo rozumné meze.
// Ostatní nálezy se vypíšou do data/novinky.md. Zároveň vyhodí práce, které časopis mezitím stáhl.
import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs';
import { build } from './build.mjs';
import { INTERVENTIONS } from '../data/catalog.mjs';
import { quoted, nearestOutcome, aligned } from './lib/extract.mjs';
import { articles, retracted } from './lib/pubmed.mjs';

const J = f => JSON.parse(readFileSync(f, 'utf8'));
const PATIENTS = /patient|sepsis|management|hypertensi|elderly|survivor|dialysis|with (type 2 )?(diabetes|heart failure|cancer|chronic|coronary|cardiovascular)|critically|surgery|hospitali[sz]ed|COVID|children|pregnan/i;
const TERM = Object.fromEntries(INTERVENTIONS.map(i => [i.id, new RegExp(i.term, 'i')]));

export function accept(c, e, abstract) {
  const rule = (e.auto ?? []).find(r => new RegExp(r.re, 'i').test(c.sentence));
  if (!rule || e.design === 'rct' && !/randomi[sz]ed|trial/i.test(c.title + abstract)) return null;
  if (!TERM[c.i].test(c.title) || !TERM[c.i].test(c.sentence) || PATIENTS.test(c.title)) return null;
  // Výčty („0,89 pro 1 šálek, 0,87 pro 3“, „long and short“) stroj spolehlivě nerozdělí. „Respectively“ jen tehdy, když sedí počet výsledků a čísel.
  if (/exceed|\blong\b.*\bshort\b|\bshort\b.*\blong\b|joint|combined with/i.test(c.sentence)) return null;
  if ((/respectively/i.test(c.sentence) ? aligned(c.sentence, c) : nearestOutcome(abstract, c)) !== 'all') return null;
  const p = rule.power ?? 1, l = Math.log(c.est) * p;
  // Meze: spojený účinek na úmrtnost u jednoho návyku nebývá pod 0,45 ani nad 1,3 a příliš široký interval nic neřekne.
  if (l < Math.log(0.45) || l > Math.log(1.3) || Math.log(c.hi / c.lo) * Math.abs(p) > 0.7) return null;
  return quoted(abstract, c) ? { power: p } : null;
}

if (process.argv[1]?.endsWith('update.mjs')) {
  const ev = J('data/evidence.json'), found = J('.cache/candidates.json'), arts = J('.cache/articles.json');
  const first = !existsSync('data/seen.json'), seen = new Set(first ? Object.keys(arts) : J('data/seen.json')), before = build();
  const added = [], queue = [], gone = [];

  const used = [...new Set([...ev.effects, ...ev.lab].flatMap(e => e.studies.map(s => s.pmid)))];
  const bad = new Set((await articles(used)).filter(retracted).map(a => a.pmid));
  for (const e of [...ev.effects, ...ev.lab]) e.studies = e.studies.filter(s => !bad.has(s.pmid) || !gone.push(`${e.i}/${e.out ?? e.kind}: ${s.author} ${s.year}`));
  ev.effects = ev.effects.filter(e => e.studies.length); ev.lab = ev.lab.filter(e => e.studies.length);

  // Práce, která nabízí víc různých použitelných čísel, není jednoznačná. Tu ať rozhodne člověk.
  const fits = (c, e) => accept(c, e, arts[c.pmid].abstract), kinds = new Map();
  for (const c of found) for (const out of seen.has(c.pmid) ? [] : c.out) {
    const e = ev.effects.find(e => e.i === c.i && e.out === out && !e.level), k = `${c.i}/${out}/${c.pmid}`;
    if (e && fits(c, e)) kinds.set(k, (kinds.get(k) ?? new Set()).add(`${c.est} ${c.lo} ${c.hi}`));
  }
  for (const c of found) {
    if (seen.has(c.pmid)) continue;
    for (const out of c.out) {
      const e = ev.effects.find(e => e.i === c.i && e.out === out && !e.level);
      if (!e) continue;
      const ok = !e.info && !e.doubt && !e.studies.some(s => s.pmid === c.pmid) && kinds.get(`${c.i}/${out}/${c.pmid}`)?.size === 1 && fits(c, e);
      if (ok) {
        const { pmid, est, lo, hi, year, author, journal, title } = c;
        e.studies.push({ pmid, est, lo, hi, ...(ok.power !== 1 && { power: ok.power }), ...(/umbrella review(?! and (updated )?(systematic review and )?meta)/i.test(title) && { kind: 'umbrella' }), author, year, journal, title, quote: c.sentence, auto: true });
        added.push(`${c.i}: ${author} ${year}, ${est} (${lo}–${hi})`);
      } else queue.push(c);
    }
  }
  writeFileSync('data/evidence.json', JSON.stringify(ev, null, 1) + '\n');
  writeFileSync('data/seen.json', JSON.stringify([...new Set([...seen, ...Object.keys(arts)])].sort((a, b) => a - b)));

  const after = build();
  writeFileSync('site/data.json', JSON.stringify(after));
  let big = gone.length > 0;
  const moves = after.items.flatMap(n => {
    const o = before.items.find(x => x.id === n.id);
    if (!o?.hr || !n.hr || o.hr.logHR === n.hr.logHR) return [];
    if (Math.abs(n.hr.logHR - o.hr.logHR) > Math.max(0.03, 0.25 * Math.abs(o.hr.logHR))) big = true;
    return [`- ${n.name[0]}: poměr rizik ${Math.exp(o.hr.logHR).toFixed(3)} → ${Math.exp(n.hr.logHR).toFixed(3)}`];
  });
  const cell = s => String(s).replace(/[\[\]<>|`@]/g, ' '), li = a => (a.length ? a.map(x => '- ' + cell(x)) : ['nic']);
  writeFileSync('data/novinky.md', [
    `# Aktualizace ${after.updated}`, '', '## Zařazeno automaticky', ...li(added), '', '## Vyřazeno, časopis práci stáhl', ...li(gone),
    '', '## Změny výsledků', ...(moves.length ? moves : ['žádné']),
    '', '## Nové, ale nezapočítané (jiné srovnání, jiní lidé nebo nejasná věta)',
    ...queue.slice(0, 150).map(c => `- **${c.i}** ${cell(c.author)} ${c.year}: ${c.est} (${c.lo}–${c.hi}), https://pubmed.ncbi.nlm.nih.gov/${c.pmid}/ ${cell(c.title)}`), ''
  ].join('\n'));
  console.log(`zařazeno ${added.length}, vyřazeno ${gone.length}, ve frontě ${queue.length}, velká změna: ${big}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `big=${big}\nadded=${added.length}\n`);
}
