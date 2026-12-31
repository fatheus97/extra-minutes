import test from 'node:test';
import assert from 'node:assert/strict';
import { aligned, effects, isAllCause, quoted } from '../scripts/lib/extract.mjs';
import { about } from '../scripts/fresh.mjs';
import { parseArticles } from '../scripts/lib/pubmed.mjs';
const first = s => { const [e] = effects(s); return e && [e.est, e.lo, e.hi]; };

test('běžné zápisy', () => {
  assert.deepEqual(first('Lower all-cause mortality (HR 0.73, 95% CI 0.68 to 0.79) was seen.'), [0.73, 0.68, 0.79]);
  assert.deepEqual(first('The summary relative risk was 0.78 (95% CI: 0.72-0.84).'), [0.78, 0.72, 0.84]);
  assert.deepEqual(first('Hazard ratio, 0.90; 95% CI, 0.86-0.94; P < .001.'), [0.9, 0.86, 0.94]);
  assert.deepEqual(first('all-cause mortality (hazard ratio 0·53 [95% CI 0·46-0·60])'), [0.53, 0.46, 0.6]);
  assert.deepEqual(first('risk ratio [RR] = 0.85 [95% confidence interval (CI): 0.79, 0.93]'), [0.85, 0.79, 0.93]);
});
test('nesmysly se zahodí', () => {
  assert.equal(first('HR 0.73, 95% CI 0.88 to 0.99'), undefined);
  assert.equal(first('The mean age was 45.2 (12.1 to 60.4) years.'), undefined);
});
test('víc odhadů v jedné větě', () => {
  assert.equal(effects('RR 0.79 (95% CI 0.70-0.90) for CHD and RR 0.85 (95% CI 0.80-0.91) for cancer.').length, 2);
});
test('celková úmrtnost', () => {
  assert.ok(isAllCause('risk of all-cause mortality')); assert.ok(!isAllCause('cancer mortality'));
});
test('ověření citace', () => {
  const t = 'was 0·80 (95% CI 0·75-0·86) in';
  assert.ok(quoted(t, { est: 0.8, lo: 0.75, hi: 0.86 })); assert.ok(!quoted(t, { est: 0.81, lo: 0.75, hi: 0.86 }));
  assert.ok(quoted('HR = .85, 95% CI = .82, .89', { est: 0.85, lo: 0.82, hi: 0.89 })); assert.ok(!quoted('HR = 1.85, 95% CI = 1.82, 1.89', { est: 0.85, lo: 0.82, hi: 0.89 }));   // bez nuly před čárkou
});
test('PubMed XML', () => {
  const [a] = parseArticles('<PubmedArticle><PMID Version="1">123</PMID><Article><Journal><JournalIssue><PubDate><Year>2020</Year></PubDate></JournalIssue><ISOAbbreviation>BMJ</ISOAbbreviation></Journal><ArticleTitle>Nuts &amp; <i>death</i></ArticleTitle><Abstract><AbstractText Label="A">One.</AbstractText><AbstractText>P &lt; 1.</AbstractText></Abstract><AuthorList><Author><LastName>Aune</LastName></Author></AuthorList><PublicationTypeList><PublicationType UI="x">Meta-Analysis</PublicationType></PublicationTypeList></Article></PubmedArticle>');
  assert.deepEqual([a.pmid, a.title, a.year, a.journal, a.author, a.abstract, a.types[0]], ['123', 'Nuts & death', 2020, 'BMJ', 'Aune', 'One. P < 1.', 'Meta-Analysis']);
});
test('výčet s „respectively“: n-té číslo patří n-tému výsledku', () => {
  const s = 'Comparing highest versus lowest intake of nuts resulted in RRs (95% CIs) for CHD, stroke, CVD mortality and all-cause mortality of 0.81 (0.75-0.87), 0.91 (0.84-0.99), 0.74 (0.70-0.78) and 0.77 (0.73-0.81), respectively.';
  const e = effects(s);
  assert.deepEqual(e.map(x => [x.est, aligned(s, x)]), [[0.81, 'other'], [0.91, 'other'], [0.74, 'other'], [0.77, 'all']]);
  // Když počet výsledků a čísel nesedí, radši nic.
  const bad = s.replace('CHD, ', ''); assert.equal(aligned(bad, effects(bad)[0]), null);
});
test('čerstvé studie: název najde správný návyk a šum neprojde', () => {
  assert.ok(about('Atorvastatin, Cardiovascular Events, and Disability-free Survival in Older Adults.').includes('statin70'));
  assert.ok(about('Structured Exercise after Adjuvant Chemotherapy for Colon Cancer.').includes('aerobni'));
  assert.ok(about('Aspirin in Patients with Chronic Coronary Syndrome Receiving Oral Anticoagulation.').includes('aspirin'));
  assert.ok(!about('Genetic risk factors and causal associations with sudden cardiac arrest').includes('rentgen'));   // „CT“ uvnitř slova „factors“
  assert.deepEqual(about('Single-cell eQTL-driven Mendelian randomization prioritises candidate genes for alcohol use'), []);
});
