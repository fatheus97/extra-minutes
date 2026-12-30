// Klient pro PubMed E-utilities. Bez klíče max. 3 dotazy za vteřinu, držíme se pod tím.
const BASE = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/';
const KEY = process.env.NCBI_API_KEY ? `&api_key=${process.env.NCBI_API_KEY}` : '';
const GAP = KEY ? 110 : 380;
let next = 0;

async function call(path, body) {
  for (let i = 0; ; i++) {
    const at = Math.max(Date.now(), next), wait = at - Date.now(); next = at + GAP;
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    try {
      const r = await fetch(BASE + path, {
        method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: body + '&tool=extra-minutes' + KEY, signal: AbortSignal.timeout(60000)
      });
      const text = await r.text();
      if (r.ok && !/^\s*\{"error"/.test(text)) return text;
      throw new Error(`PubMed ${r.status}: ${text.slice(0, 120)}`);
    } catch (e) {
      if (i >= 4) throw e;
      await new Promise(r => setTimeout(r, 1500 * 2 ** i));
    }
  }
}

export async function search(term, retmax = 0) {
  const j = JSON.parse(await call('esearch.fcgi', `db=pubmed&retmode=json&retmax=${retmax}&sort=relevance&term=${encodeURIComponent(term)}`));
  return { count: +j.esearchresult.count, ids: j.esearchresult.idlist };
}

// Čísla všech prací k dotazu. PubMed jich najednou vydá nejvýš 9 999, proto delší výčet půlíme podle roku vydání.
export async function every(term, from = 1800, to = 2100) {
  const { esearchresult: e } = JSON.parse(await call('esearch.fcgi', `db=pubmed&retmode=json&retmax=9999&datetype=pdat&mindate=${from}&maxdate=${to}&term=${encodeURIComponent(term)}`));
  if (+e.count <= e.idlist.length || from === to) return e.idlist;
  const now = new Date().getFullYear(), mid = to > now ? now - 10 : (from + to) >> 1, cut = Math.min(Math.max(mid, from), to - 1);
  return [...await every(term, from, cut), ...await every(term, cut + 1, to)];
}

const unxml = s => s.replace(/<[^>]+>/g, '')
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ').trim();
const one = (x, tag) => { const m = x.match(new RegExp(`<${tag}[ >][\\s\\S]*?</${tag}>`)); return m ? unxml(m[0]) : ''; };

export function parseArticles(xml) {
  return (xml.match(/<PubmedArticle>[\s\S]*?<\/PubmedArticle>/g) ?? []).map(raw => {
    const x = raw.replace(/<ReferenceList>[\s\S]*?<\/ReferenceList>/g, '');
    return {
      pmid: one(x, 'PMID'),
      title: one(x, 'ArticleTitle'),
      journal: one(x, 'ISOAbbreviation') || one(x, 'Title'),
      year: +(x.match(/<PubDate>[\s\S]*?(\d{4})/)?.[1] ?? 0),
      author: one(x, 'LastName'),
      doi: x.match(/<ArticleId IdType="doi">([^<]+)</)?.[1] ?? '',
      types: (x.match(/<PublicationType[ >][\s\S]*?<\/PublicationType>/g) ?? []).map(unxml),
      abstract: (x.match(/<AbstractText[ >][\s\S]*?<\/AbstractText>/g) ?? []).map(unxml).join(' ')
    };
  });
}

export async function articles(ids) {
  const parts = [];
  for (let i = 0; i < ids.length; i += 200) parts.push(ids.slice(i, i + 200).join(','));
  return (await Promise.all(parts.map(p => call('efetch.fcgi', `db=pubmed&retmode=xml&id=${p}`)))).flatMap(parseArticles);
}

// Práce, kterou časopis stáhl. Do výpočtu nesmí.
export const retracted = a => /^RETRACT/i.test(a.title) || a.types.some(t => /Retracted/i.test(t));
