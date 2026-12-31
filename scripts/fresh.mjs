// Doplněk k search.mjs, který sleduje jen metaanalýzy. Velký pokus přitom může výsledek převrátit roky předtím, než ho někdo shrne.
// Vypíše nové pokusy z předních časopisů a studie, které umějí poznat příčinu (geny, dvojčata, přirozený pokus). Nic nezapočítá, jen je dá k přečtení.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { INTERVENTIONS } from '../data/catalog.mjs';
import { search, articles, retracted } from './lib/pubmed.mjs';

const JOURNALS = ['N Engl J Med', 'Lancet', 'JAMA', 'BMJ', 'Ann Intern Med', 'Nat Med', 'JAMA Intern Med', 'JAMA Cardiol', 'JAMA Neurol', 'JAMA Oncol', 'JAMA Netw Open', 'Lancet Healthy Longev', 'Lancet Public Health',
  'Lancet Diabetes Endocrinol', 'Lancet Neurol', 'Lancet Oncol', 'Lancet Respir Med', 'Circulation', 'Eur Heart J', 'J Am Coll Cardiol', 'EClinicalMedicine', 'Diabetes Care', 'Am J Clin Nutr', 'PLoS Med', 'NEJM Evid', 'Br J Sports Med', 'Age Ageing'];
const DEATH = '(mortality[tiab] OR death[tiab] OR deaths[tiab] OR died[tiab] OR survival[tiab] OR lifespan[tiab] OR longevity[tiab])';
const KINDS = {
  'Velké pokusy': `(${JOURNALS.map(j => `"${j}"[ta]`).join(' OR ')}) AND ("randomized controlled trial"[pt] OR randomized[ti] OR randomised[ti]) AND ${DEATH}`,
  'Geny': `("mendelian randomization"[ti] OR "mendelian randomisation"[ti] OR "genetically predicted"[tiab]) AND ${DEATH}`,
  'Dvojčata a sourozenci': `("co-twin"[tiab] OR "discordant twins"[tiab] OR "twin pairs"[tiab] OR "sibling comparison"[tiab] OR "sibling-controlled"[tiab]) AND ${DEATH}`,
  'Přirozené pokusy': `("natural experiment"[tiab] OR "regression discontinuity"[tiab] OR "difference-in-differences"[ti] OR "interrupted time series"[ti]) AND ${DEATH}`
};
// Laboratorní hledání genů, porody a provoz nemocnic. S návyky nesouvisí, jen zaplavují seznam.
const NOISE = /single-?cell|transcriptom|omics?\b|eQTL|candidate gene|gene expression|genes?\b.*\bprogno|surg|fetal|f(o)?etus|preterm|neonat|pregnan|obstetric|inpatient|stewardship|perioperative|sepsis|emergency (department|care)/i;
// Které návyky práce nejspíš zmiňuje. Rozhoduje název, abstrakt zmíní kdeco. Zkratky jako „CT“ platí jen jako celé slovo, jinak je najde i „factor“.
const TERMS = INTERVENTIONS.map(i => [i.id, new RegExp(i.term, 'gi'), new RegExp(`\\b(?:${i.term})s?\\b`, 'i')]);
// Název o úmrtích bez známého návyku dostane „?“: může jít o nové téma nebo o synonymum, které výčet nezná.
export const about = title => {
  if (NOISE.test(title)) return [];
  const ids = TERMS.filter(([, any, whole]) => whole.test(title) || (title.match(any) ?? []).some(m => m.length > 4)).map(([id]) => id);
  return ids.length ? ids : /mortality|longevity|life ?span|life expectancy|cotwin|co-twin|discordant/i.test(title) ? ['?'] : [];
};

if (process.argv[1]?.endsWith('fresh.mjs')) {
  const months = +(process.argv[2] ?? 3), from = new Date(); from.setMonth(from.getMonth() - months);
  const since = `${from.getFullYear()}/${String(from.getMonth() + 1).padStart(2, '0')}`, seen = new Set(JSON.parse(readFileSync('data/seen.json', 'utf8')));
  const out = [], shown = new Set(), cell = s => String(s).replace(/[\[\]<>|`@]/g, ' ');
  for (const [name, q] of Object.entries(KINDS)) {
    const { ids } = await search(`${q} AND ${since}:3000[edat]`, 2000), fresh = ids.filter(id => !seen.has(id) && !shown.has(id));
    const rows = (await articles(fresh)).filter(a => !retracted(a)).map(a => ({ a, i: about(a.title) })).filter(x => x.i.length);
    rows.forEach(x => shown.add(x.a.pmid));
    out.push('', `## ${name} k přečtení`, ...(rows.length ? rows.map(({ a, i }) => `- **${i.slice(0, 3).join(', ')}** ${cell(a.author)} ${a.year}, ${cell(a.journal)}: ${cell(a.title)} https://pubmed.ncbi.nlm.nih.gov/${a.pmid}/`) : ['nic']));
  }
  const file = 'data/novinky.md', head = existsSync(file) ? readFileSync(file, 'utf8').split('\n## Velké pokusy k přečtení')[0].trimEnd() : '# Aktualizace';
  writeFileSync(file, `${head}\n${out.join('\n')}\n`);
  writeFileSync('data/seen.json', JSON.stringify([...seen, ...shown].sort((a, b) => a - b)));
  console.log(`k přečtení ${shown.size} prací od ${since}, seznam je v ${file}`);
}
