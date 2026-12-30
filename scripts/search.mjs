// Projde PubMed: každý návyk × úmrtí a všechny nemoci z katalogu. Bez omezení roku, o váze rozhoduje přesnost studie.
// Uloží počty všech studií, stáhne abstrakty všech metaanalýz a vytáhne z nich poměry rizik.
import { writeFileSync, readFileSync, mkdirSync, existsSync } from 'node:fs';
import { INTERVENTIONS, DISEASES } from '../data/catalog.mjs';
import { search, every, articles, retracted } from './lib/pubmed.mjs';
import { effects, isAllCause } from './lib/extract.mjs';

const now = new Date();
const MA = ' AND (meta-analysis[pt] OR "meta-analysis"[ti] OR "pooled analysis"[ti] OR "umbrella review"[ti])';
const DEATH = '(mortality[tiab] OR "life expectancy"[tiab] OR longevity[tiab])';
const only = process.argv.slice(2);

mkdirSync('.cache', { recursive: true });
const cacheFile = '.cache/articles.json';
const cache = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, 'utf8')) : {};
const logFile = 'data/search-log.json';
const log = existsSync(logFile) ? JSON.parse(readFileSync(logFile, 'utf8')) : { items: {} };
const candidates = [], allIds = new Set(), allStudies = new Set();
const outcomes = [{ id: 'umrti', q: DEATH }, ...DISEASES];
const anyOutcome = '(' + outcomes.map(o => o.q).join(' OR ') + ')';

for (const it of INTERVENTIONS) {
  if (only.length && !only.includes(it.id)) continue;
  const [all, meta] = await Promise.all([every(it.q + ' AND ' + anyOutcome), search(it.q + ' AND ' + anyOutcome + MA, 9999)]);
  const total = new Set(all).size;   // práce s dvěma daty vydání přijde dvakrát
  all.forEach(id => allStudies.add(+id));
  const missing = meta.ids.filter(id => !cache[id]);
  for (const a of await articles(missing)) cache[a.pmid] = a;
  meta.ids.forEach(id => allIds.add(id));

  const term = new RegExp(it.term, 'i');
  let usable = 0;
  for (const id of meta.ids) {
    const a = cache[id]; if (!a || retracted(a)) continue;
    const about = term.test(a.title);
    let hit = false;
    for (const e of effects(a.abstract)) {
      if (!term.test(e.sentence) && !about) continue;
      const out = [];
      if (isAllCause(e.sentence)) out.push('umrti');
      for (const d of DISEASES) if (new RegExp(d.term, 'i').test(e.sentence)) out.push(d.id);
      if (!out.length) continue;
      hit = true;
      candidates.push({ i: it.id, out, pmid: id, est: e.est, lo: e.lo, hi: e.hi, measure: e.measure, year: a.year, author: a.author, journal: a.journal, title: a.title, about, sentence: e.sentence.slice(0, 700) });
    }
    if (hit) usable++;
  }
  log.items[it.id] = { studies: total, metas: meta.count, usable };
  console.log(it.id.padEnd(14), 'studií', String(total).padStart(7), ' metaanalýz', String(meta.count).padStart(5), ' s použitelným číslem', usable);
  writeFileSync(cacheFile, JSON.stringify(cache));
}

if (!only.length) {
  log.uniqueMetas = allIds.size;
  log.checked = now.toISOString().slice(0, 10);
  // Kolik různých studií celkem. Jeden dotaz přes všechno nejde: tak dlouhý ho PubMed potichu ořízne.
  log.uniqueStudies = allStudies.size;
  writeFileSync(logFile, JSON.stringify(log, null, 1));
}
writeFileSync('.cache/candidates.json', JSON.stringify(candidates));
console.log('unikátních studií', log.uniqueStudies, ' metaanalýz', log.uniqueMetas, ' odhadů', candidates.length);
