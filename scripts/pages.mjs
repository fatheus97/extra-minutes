// Složí veřejný web do _site/: appku pro obě řeči s textem přímo v HTML, stránku pro každý návyk a nemoc, mapu webu a llms.txt.
// Důvod: roboti jazykových modelů JavaScript nespouštějí a bez tohohle by viděli prázdnou stránku.
import { readFileSync, writeFileSync, readdirSync, mkdirSync, cpSync, rmSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname } from 'node:path';
import { T } from '../site/i18n.js';
import { danger, LEAST } from '../site/model.js';
import * as V from '../site/view.js';

const root = new URL('../', import.meta.url), read = f => readFileSync(new URL(f, root), 'utf8'), J = f => JSON.parse(read(f));
export const SITE = process.env.SITE_URL || 'https://fatheus97.github.io/extra-minutes/';
// Ověření pro Google Search Console. Musí zůstat na hlavní stránce, jinak ověření přestane platit. Je to veřejný kód.
export const GOOGLE = '5EnTYq1y1DbwVsWD16KJ-A39O7hodkaVQiDoqLjQOjk';
const LANGS = ['cs', 'en'], HOME = { cs: ['CZ', 'CZE'], en: ['US', 'USA'] };
const D = J('site/data.json'), slugs = existsSync(new URL('data/slugs.json', root)) ? J('data/slugs.json') : {};
const { esc, fill, nf, list, low, signed, span, pct, count, studies, tags, detail, iff, verdict, ills, at } = V;
const plain = h => h.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, '’').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').replace(/ ([.,:;])/g, '$1').trim();
const cut = (s, n) => (s.length <= n ? s : s.slice(0, s.lastIndexOf(' ', n - 1)).replace(/[\s,;:.–]+$/, '') + '…');
const slug = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/* ---------- texty stránek ---------- */
const W = {
  cs: {
    man: ['muž', '{a}letému muži'], woman: ['žena', '{a}leté ženě'], who: '{w}, {a} let', smoker: ', kouří', and: 'a',
    ttl: { min: '{n}: kolik minut života přidá?', harm: '{n}: ubírá život?', care: '{n}: škodí zdraví?', open: '{n}: co říkají studie?', drop: '{n}: prodlouží život?', good: '{n}: má to smysl?', fear: '{n}: je na místě?' },
    add: '{l} to v Česku přidá asi {m} života denně.', addOne: '{l} asi {m}', weak: 'Možná přidá {l} života denně. Důkaz je ale slabý a rozmezí sahá až k nule.', wild: 'Možná přidá {l} života denně. Důkaz je ale slabý, protože se studie hodně liší.', only: 'Platí to, jen {w}.',
    drop: { unproven: 'Na délku života nic: studie žádný účinek neprokázaly.', tiny: 'Na délce života to skoro nepoznáš: míň než {m} minut denně.', calm: 'Studie na lidech celkově žádnou škodu neprokázaly.', slight: 'Něco na tom je, na délce života se to ale nepozná.' },
    harm: 'V pokusech umíralo o {p} víc lidí.', care: '{d}. Kolik minut života to stojí, nikdo nespočítal.', careSum: '{d}. Podle výpočtu to stojí {m} života denně.', swap: 'Místo toho: {s}.', good: 'Minuty života nečekej, ale smysl to má.', goodIll: 'Minuty života nečekej, ale riziko snižuje: {d} o {p}.',
    open: { clash: 'Zatím se neví, studie se hádají.', scarce: 'Zatím se neví, pořádných studií na lidech je málo.', blank: 'Zatím se neví, studie na lidech chybí.' },
    go: 'Spočítat podle sebe', table: 'Kolik minut to přidá', cols: ['Kdo', 'Odkud kam', 'Denně', 'Za život'], tnote: 'Průměrní lidé v Česku. Rozmezí v závorce je nejistota studií.', proof: 'Z čeho to víme',
    ills: 'Vliv na nemoci', related: 'Další: {g}', back: 'Všechno od A do Z', updated: 'Aktualizováno {d}.', risk: 'Riziko o {p} nižší',
    iTtl: '{d}: jak snížit riziko', iLead: 'Během života ji dostane {l}.', im: '{n} ze 100 mužů', iz: '{n} ze 100 žen', ib: '{n} ze 100 lidí', from: '(od {n} let)', iNo: 'Žádný návyk zatím nemá dost dobrých studií.', iTable: 'Co riziko snižuje', iCols: ['Co', 'Muži', 'Ženy', 'Riziko'], iNote: 'O kolik lidí ze 100 onemocní během života míň. Průměrní lidé v Česku.', iAsk: 'Jen když se tě to týká', iZero: 'Neprokázáno', iSrc: 'Studie', iOther: 'Další nemoci',
    aTtl: 'Od A do Z: co prodlužuje život, co je zbytečné a co škodí', aH: 'Všechno od A do Z', aLead: '{n} návyků, jídel, doplňků, vyšetření a obav a {d} nemocí. Co se o nich ví a z jakých studií.', aCols: ['Co', 'Muž, 40 let', 'Žena, 40 let'], aNote: 'Průměrní lidé v Česku. Minuty života za den a pod nimi součet za celý život.', na: 'netýká se', ills2: 'Nemoci', crumb: 'Od A do Z', path: 'vse',
    ogAlt: 'Mřížka let života, poslední dvě políčka jsou žlutá', desc: 'Kolik minut života ti přidá běh, ořechy nebo vitamin D a co pustit z hlavy. {n} návyků a {d} nemocí, spočítáno z metaanalýz, bez registrace.', lost: 'Tahle stránka tu není', lostGo: 'Na hlavní stránku', example: 'Příklad: {w}, Česko.'
  },
  en: {
    man: ['man', 'a {a}-year-old man'], woman: ['woman', 'a {a}-year-old woman'], who: '{w}, age {a}', smoker: ', smoker', and: 'and',
    ttl: { min: '{n}: how many minutes of life does it add?', harm: '{n}: does it shorten life?', care: '{n}: is it harmful?', open: '{n}: what do studies say?', drop: '{n}: does it make you live longer?', good: '{n}: is it worth it?', fear: '{n}: is it justified?' },
    add: 'In the United States it gives {l} of life a day.', addOne: '{l} about {m}', weak: 'It may give {l} of life a day. The evidence is weak, though, and the range reaches down to zero.', wild: 'It may give {l} of life a day. The evidence is weak, though, because the studies differ a lot.', only: 'This applies only {w}.',
    drop: { unproven: 'Nothing for length of life: studies have shown no effect.', tiny: 'You will hardly notice it in length of life: under {m} minutes a day.', calm: 'Overall, studies in people have shown no harm.', slight: 'There is something to it, but not enough to notice in length of life.' },
    harm: 'In trials, {p} more people died.', care: '{d}. Nobody has worked out how many minutes of life it costs.', careSum: '{d}. By our calculation it costs {m} of life a day.', swap: 'Instead: {s}.', good: 'Do not expect extra minutes, but it is worth doing.', goodIll: 'Do not expect extra minutes, but it lowers risk: {d} by {p}.',
    open: { clash: 'Nobody knows yet, the studies disagree.', scarce: 'Nobody knows yet, there are few good studies in people.', blank: 'Nobody knows yet, there are no studies in people.' },
    go: 'Work it out for yourself', table: 'How many minutes it adds', cols: ['Who', 'From and to', 'Per day', 'Over a lifetime'], tnote: 'Average people in the United States. The range in brackets is the uncertainty of the studies.', proof: 'How we know',
    ills: 'Effect on diseases', related: 'More: {g}', back: 'Everything from A to Z', updated: 'Updated {d}.', risk: 'Risk {p} lower',
    iTtl: '{d}: how to lower your risk', iLead: 'Over a lifetime {l} get it.', im: '{n} in 100 men', iz: '{n} in 100 women', ib: '{n} in 100 people', from: '(from age {n})', iNo: 'No habit has enough good studies yet.', iTable: 'What lowers the risk', iCols: ['What', 'Men', 'Women', 'Risk'], iNote: 'How many fewer people in 100 get it over a lifetime. Average people in the United States.', iAsk: 'Only if it applies to you', iZero: 'Unproven', iSrc: 'Studies', iOther: 'Other diseases',
    aTtl: 'A to Z: what adds years to life, what is pointless and what harms', aH: 'Everything from A to Z', aLead: '{n} habits, foods, supplements, checks and worries, and {d} diseases. What is known about each and from which studies.', aCols: ['What', 'Man, 40', 'Woman, 40'], aNote: 'Average people in the United States. Minutes of life per day, with the lifetime total underneath.', na: 'does not apply', ills2: 'Diseases', crumb: 'A to Z', path: 'all',
    ogAlt: 'A grid of years of life with the last two squares in yellow', desc: 'How many minutes of life running, nuts or vitamin D add, and what to stop worrying about. {n} habits and {d} diseases, worked out from meta-analyses, no sign-up.', lost: 'This page does not exist', lostGo: 'Go to the home page', example: 'Example: {w}, United States.'
  }
};

/* ---------- výpočet pro vzorové lidi ---------- */
const land = lang => J(`site/c/${HOME[lang][1][0]}.json`)[HOME[lang][1]];
const PEOPLE = [['m', 40], ['z', 40], ['m', 60], ['z', 60], ['m', 70], ['z', 70], ['m', 40, 1], ['z', 40, 1], ['m', 60, 1], ['z', 60, 1]].map(([sex, age, smoke]) => ({ sex, age, smoke }));
function person(lang, C, { sex, age, smoke }) {
  V.use({ D, C, iso: HOME[lang][1], S: { lang, cc: HOME[lang][0], sex, age, plan: [], done: [], on: [], lv: {}, ex: {}, ...(smoke && { smoke: 'current' }) }, t: T[lang], L: lang === 'cs' ? 0 : 1 });
  V.compute();
  return V.P;
}
// Kde návyk u člověka skončil: minuty, nebo jedna z polic.
function place(P, id) {
  for (const r of [...P.sure, ...P.weak, ...P.ask]) if (r.i.id === id) return { kind: 'min', ...r };
  for (const k of ['care', 'drop', 'good', 'open']) for (const x of P[k]) if (x.i.id === id) return { kind: k, ...x };
  return null;
}
const word = r => { if (r.kind === 'min') return signed(r.g.perDay); const { n, u } = verdict(r); return u && r.kind !== 'care' ? `${n} (${u})` : n; };
const cap = s => s[0].toUpperCase() + s.slice(1);
// Tady se lidé neptají, jestli to škodí, ale jestli to k něčemu je.
const HOPE = ['bio', 'lepek', 'oleje', 'soja', 'light'];

/* ---------- kostra ---------- */
const flat = o => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
// `alt` = adresa téže stránky v obou řečech, `x` = společná adresa bez jazyka (jen u hlavní stránky).
function head({ lang, title, desc, path, alt, up, ld, x, noindex }) {
  const url = SITE + path, w = W[lang], other = lang === 'cs' ? 'en' : 'cs';
  return `<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
${noindex ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${url}">
${LANGS.map(l => `<link rel="alternate" hreflang="${l}" href="${SITE + alt[l]}">`).join('\n')}
<link rel="alternate" hreflang="x-default" href="${SITE + (x ?? alt.en)}">
<meta name="robots" content="max-image-preview:large, max-snippet:-1">
<meta property="og:type" content="${ld ? 'article' : 'website'}">
<meta property="og:site_name" content="${T[lang].name}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${url}">
<meta property="og:locale" content="${T[lang].loc.replace('-', '_')}">
<meta property="og:locale:alternate" content="${T[other].loc.replace('-', '_')}">
<meta property="og:image" content="${SITE}og-${lang}.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${w.ogAlt}">
<meta name="twitter:card" content="summary_large_image">`}
<meta name="theme-color" content="#c60f2b">
<link rel="icon" href="${up}favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="${up}style.css">
<link rel="stylesheet" href="${up}page.css">`;
}
const org = { '@type': 'Organization', name: 'Extra Minutes', url: SITE };
function page({ lang, title, desc, path, alt, h1, answer, go, body, crumbs, cite = [], about }) {
  const w = W[lang], other = lang === 'cs' ? 'en' : 'cs', up = '../'.repeat(path.split('/').length - 1), url = SITE + path;
  const ld = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'WebPage', '@id': url, url, name: title, headline: h1, description: desc, inLanguage: lang, dateModified: '%DATE%', isPartOf: { '@type': 'WebSite', name: T[lang].name, url: SITE }, publisher: org, primaryImageOfPage: `${SITE}og-${lang}.png`, ...(about && { about }),
      ...(cite.length && { citation: cite.map(s => ({ '@type': 'ScholarlyArticle', name: `${s.a} ${s.y}, ${s.j}`, url: `https://pubmed.ncbi.nlm.nih.gov/${s.pmid}/`, identifier: `PMID:${s.pmid}` })) }) },
    { '@type': 'BreadcrumbList', itemListElement: crumbs.map(([name, p], k) => ({ '@type': 'ListItem', position: k + 1, name, item: SITE + p })) }
  ] };
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${head({ lang, title: title.length > 58 ? title : `${title} | ${T[lang].name}`, desc, path, alt, up, ld })}
${flat(ld)}
</head>
<body>
<header class="band hero">
  <div class="wrap">
    <nav class="top"><a href="${up}${lang}/">${T[lang].name}</a><a href="${up}${lang}/${w.path}/">${w.crumb}</a><a href="${up}${alt[other]}" hreflang="${other}" lang="${other}">${other === 'cs' ? 'Česky' : 'English'}</a></nav>
    <h1>${esc(h1)}</h1>
    <p class="answer">${esc(answer)}</p>
    <a class="go" href="${up}${lang}/${go}">${w.go}</a>
  </div>
</header>
<main class="band"><div class="wrap text">
${body}
</div></main>
<footer class="band foot"><div class="wrap">
<p>${T[lang].foot}</p>
<p class="small">${fill(w.updated, { d: `<time datetime="%DATE%">%DAY-${lang}%</time>` })} ${T[lang].foot2}</p>
</div></footer>
</body>
</html>
`;
}
const ul = (a, up) => `<ul class="links">${a.map(([name, p]) => `<li><a href="${up}${p}">${esc(name)}</a></li>`).join('')}</ul>`;
const uniq = a => [...new Map(a.map(s => [s.pmid, s])).values()];

/* ---------- všechny stránky najednou ---------- */
export function pages() {
  const out = {}, names = [], sheet = { cs: [], en: [] }, nameOf = i => (i.swap && i.thing) || i.name;
  // Adresa se jednou zapíše a dál drží, i kdyby se název změnil. Jinak by přestaly fungovat odkazy odjinud.
  for (const [id, name] of [...D.items.map(i => [i.id, nameOf(i)]), ...D.diseases.map(d => ['d-' + d.id, d.name])]) slugs[id] ??= name.map(slug);
  const path = (id, lang) => `${lang}/${slugs[id][lang === 'cs' ? 0 : 1]}/`, alt = id => ({ cs: path(id, 'cs'), en: path(id, 'en') });
  const all = { cs: 'cs/vse/', en: 'en/all/' };
  for (const lang of LANGS) {
    const w = W[lang], t = T[lang], L = lang === 'cs' ? 0 : 1, C = land(lang), items = {}, sick = {}, rowsAZ = {}, up = '../../';
    for (const p of PEOPLE) {
      const P = person(lang, C, p), who = `${fill(w.who, { w: (p.sex === 'm' ? w.man : w.woman)[0], a: p.age })}${p.smoke ? w.smoker : ''}`;
      for (const { id } of D.items) {
        const r = place(P, id); if (!r) continue;
        const { i } = r, one = { p, who, kind: r.kind, r, text: word(r), i };
        if (r.kind === 'min') Object.assign(one, { m: V.time(r.g.perDay), day: signed(r.g.perDay), all: V.whole(r.g), life: `${span(r.g.years)} <small>(${span(Math.max(0, r.g.yearsLo))} ${t.loc === 'cs-CZ' ? 'až' : 'to'} ${span(r.g.yearsHi)})</small>`, way: i.levels && i.goal !== null ? `${at(i)} → ${i.levels.at[i.goal].l[L]}` : i.air ? `${fill(t.air, { v: nf(P.p.pm, 0) })} → ${t.airGoal}` : i.dose[L] });
        // Podrobnosti a bubliny patří k prvnímu člověku, kterého se návyk týká.
        if (!items[id]) Object.assign(one, { tags: tags(i, r.kind === 'min' ? { g: r.g } : { tiny: r.tiny, ill: r.kind === 'good' && r.ill, shelf: r.shelf }), detail: detail(i, r.g ?? null, r.tiny, r.most, r.kind === 'good' && r.ill), sum: V.calc(i).sick });
        (items[id] ??= []).push(one);
      }
      // Očkování a vyšetření začínají až od padesáti, proto se ke čtyřicátníkům přidá, co platí pro šedesátníky.
      if (p.age <= 60 && !p.smoke) for (const d of D.diseases) if (!d.sex || d.sex === p.sex) {
        const { life, r, ask } = ills(d);
        const mine = (sick[d.id] ??= {})[p.sex] ??= { life, rows: [] }, from = x => (x.i.for?.min > 40 ? ' ' + fill(w.from, { n: x.i.for.min }) : '');
        mine.rows.push(...[...r, ...ask].filter(x => !mine.rows.some(o => o.id === x.i.id)).map(x => ({ id: x.i.id, name: x.name + from(x), ask: x.i.ask && iff(x.i), cut: x.cut, grade: x.hr.grade, few: x.r.fewer, text: x.text, why: x.hr.why, st: x.e.studies })));
      }
    }

    /* návyky */
    for (const it of D.items) {
      const a = items[it.id], one = a[0], { i, r, kind } = one, name = nameOf(it)[L], cond = i.when ? iff(i) : '', harm = i.hr?.logHR > 0;
      const mins = a.filter(x => x.kind === 'min' && !!x.p.smoke === !!one.p.smoke), pair = mins.filter(x => x.p.age === mins[0].p.age).slice(0, 2), weak = kind === 'min' && i.hr.cause !== 1 && (!(r.g.yearsLo > 0) || i.hr.wild);
      const fear = /^(Strach|Fear)\b/.test(name), key = fear ? 'fear' : harm ? 'harm' : kind === 'drop' && it.group === 'strach' && !HOPE.includes(it.id) ? 'care' : kind;
      const to = x => fill((x.p.sex === 'm' ? w.man : w.woman)[1], { a: x.p.age });
      const said = kind === 'min' ? (weak ? fill(r.g.yearsLo > 0 ? w.wild : w.weak, { l: pair.map(x => fill(w.addOne, { l: to(x), m: x.m })).join(` ${w.and} `) }) : cap(fill(w.add, lang === 'cs' ? { l: to(pair[0]), m: pair[0].m + (pair[1] ? ` ${w.and} ${to(pair[1])} ${pair[1].m}` : '') } : { l: list(pair.map(x => fill(w.addOne, { l: to(x), m: x.m }))) })))
        : harm ? fill(w.harm, { p: pct(i.full.raw).replace('-', '') }) : kind === 'care' ? fill(one.sum?.v > 0 ? w.careSum : w.care, { d: cap(t.danger[danger(i)]), m: one.sum && (one.sum.v < 1 ? t.under1 : V.time(one.sum.v)) }) : kind === 'good' ? (r.ill ? fill(w.goodIll, { d: low(r.ill.d.name[L]), p: pct(r.ill.l) }) : w.good)
        : kind === 'open' ? w.open[r.clash ? 'clash' : verdict(r).n === t.blank ? 'blank' : 'scarce'] : i.calm && !i.hr && !HOPE.includes(it.id) ? w.drop[i.people === 'mixed' ? 'slight' : it.group === 'prevence' ? 'unproven' : 'calm'] : i.hr?.logHR < 0 ? fill(w.drop.tiny, { m: i.hr.grade > 1 ? LEAST.firm : LEAST.weak }) : w.drop.unproven;
      const answer = [said, cond && fill(w.only, { w: cond }), i.swap && fill(w.swap, { s: i.swap[L] })].filter(Boolean).join(' '), h1 = fill(w.ttl[key], { n: name }), P1 = path(it.id, lang);
      const dis = D.diseases.filter(d => it.dis[d.id]).map(d => { const x = (sick[d.id].m ?? sick[d.id].z).rows.find(x => x.id === it.id) ?? sick[d.id].z?.rows.find(x => x.id === it.id); return x && { d, x }; }).filter(Boolean);
      const cite = uniq([...it.studies, ...(it.lab ?? []).flatMap(l => l.studies), ...Object.values(it.dis).flatMap(e => e.studies)]).slice(0, 25);
      const same = D.items.filter(o => o.group === it.group && o.id !== it.id).map(o => [nameOf(o)[L], path(o.id, lang)]);
      const far = s => s.replaceAll('href="#s-', `href="${up}${lang}/#s-`);   // vysvětlivka je jen na hlavní stránce
      const body = `<p>${esc(i.say[L])}</p>${far(one.tags)}
${mins.length ? `<h2>${w.table}</h2><table class="nums"><thead><tr><th>${w.cols[0]}</th><th class="wide-only">${w.cols[1]}</th><th>${w.cols[2]}</th><th>${w.cols[3]}</th></tr></thead><tbody>${mins.map(x => `<tr><td>${x.who}</td><td class="wide-only">${esc(x.way)}</td><td><strong>${x.day}</strong></td><td>${x.life}</td></tr>`).join('')}</tbody></table><p class="small">${w.tnote}${cond ? ' ' + esc(fill(w.only, { w: cond })) : ''}</p>` : ''}
<h2>${w.proof}</h2>${mins.length ? `<p class="small">${fill(w.example, { w: one.who })}</p>` : ''}
${far(one.detail.replace('<details>', '<details open>'))}
${dis.length ? `<h2>${w.ills}</h2><table><tbody>${dis.map(({ d, x }) => `<tr><td><a href="${up}${path('d-' + d.id, lang)}">${esc(d.name[L])}</a></td><td>${x.cut < 0 ? fill(w.risk, { p: pct(x.cut) }) : x.cut > 0 ? fill(t.higher, { p: pct(x.cut) }) : w.iZero}</td></tr>`).join('')}</tbody></table>` : ''}
<h2>${esc(fill(w.related, { g: low(D.groups[it.group][L]) }))}</h2>
${ul(same, up)}`;
      out[P1] = page({ lang, title: h1, h1, desc: cut(`${name}: ${answer} ${i.say[L]}`, 158), path: P1, alt: alt(it.id), answer, go: `#n-${it.id}`, body, cite, about: { '@type': 'Thing', name }, crumbs: [[t.name, `${lang}/`], [w.crumb, all[lang]], [name, P1]] });
      const at40 = s => a.find(x => x.p.sex === s && x.p.age === 40 && !x.p.smoke);
      (rowsAZ[it.group] ??= []).push([name, P1, at40('m')?.text ?? (a.find(x => x.p.sex === 'm') ? `${a.find(x => x.p.sex === 'm').text} (${a.find(x => x.p.sex === 'm').who})` : w.na), at40('z')?.text ?? (a.find(x => x.p.sex === 'z') ? `${a.find(x => x.p.sex === 'z').text} (${a.find(x => x.p.sex === 'z').who})` : w.na), cond, answer, i.say[L], at40('m')?.all, at40('z')?.all]);
      sheet[lang].push({ name, url: SITE + P1, answer, say: i.say[L], cite, kind, day: one.day, r, cond, id: it.id, text: one.text, group: it.group, swap: i.swap?.[L] });
    }

    /* nemoci */
    for (const d of D.diseases) {
      const { m, z } = sick[d.id], ids = [...new Set([...(m?.rows ?? []), ...(z?.rows ?? [])].map(x => x.id))], P1 = path('d-' + d.id, lang), name = d.name[L];
      const lines = ids.map(id => { const a = m?.rows.find(x => x.id === id), b = z?.rows.find(x => x.id === id), x = a ?? b; return { ...x, a, b, sum: (a?.few ?? 0) + (b?.few ?? 0) }; }).sort((x, y) => y.sum - x.sum);
      const cell = x => (x ? `<strong>${x.cut < 0 ? '−' : x.cut > 0 ? '+' : ''}${x.cut ? count(Math.abs(x.few)) : 0}</strong>` : '–');
      const table = a => a.map(x => `<tr><td><a href="${up}${path(x.id, lang)}">${esc(x.name)}</a>${x.ask ? `<small>${esc(x.ask)}</small>` : ''}</td>${m ? `<td>${cell(x.a)}</td>` : ''}${z ? `<td>${cell(x.b)}</td>` : ''}<td>${x.cut < 0 ? '−' + pct(x.cut) : x.cut > 0 ? '+' + pct(x.cut) : w.iZero}</td></tr>`).join('');
      const sure = lines.filter(x => !x.ask), cond = lines.filter(x => x.ask), { first, text } = V.helps(lines);
      const answer = `${fill(w.iLead, { l: m && z && count(m.life * 100) === count(z.life * 100) ? fill(w.ib, { n: count(m.life * 100) }) : [m && fill(w.im, { n: count(m.life * 100) }), z && fill(w.iz, { n: count(z.life * 100) })].filter(Boolean).join(` ${w.and} `) })} ${text || w.iNo}`, h1 = fill(w.iTtl, { d: name });
      const top = `<table class="nums"><thead><tr><th>${w.iCols[0]}</th>${m ? `<th>${w.iCols[1]}</th>` : ''}${z ? `<th>${w.iCols[2]}</th>` : ''}<th>${w.iCols[3]}</th></tr></thead><tbody>`;
      const body = `<p>${esc(d.note[L])} <a href="${esc(d.url)}">${esc(d.source)}</a></p>
${[sure.length && `<h2>${w.iTable}</h2>${top}${table(sure)}</tbody></table>`, cond.length && `<h2>${w.iAsk}</h2>${top}${table(cond)}</tbody></table>`].filter(Boolean)[first ? 'reverse' : 'slice']().join('\n')}
${lines.length ? `<p class="small">${w.iNote}</p>` : ''}
${lines.length ? `<h2>${w.iSrc}</h2><div class="in">${lines.map(x => `<div><b>${esc(x.name)}</b>${studies(x.st)}</div>`).join('')}</div>` : ''}
<h2>${w.iOther}</h2>
${ul(D.diseases.filter(o => o.id !== d.id).map(o => [o.name[L], path('d-' + o.id, lang)]), up)}`;
      out[P1] = page({ lang, title: h1, h1, desc: cut(answer, 158), path: P1, alt: alt('d-' + d.id), answer, go: `#d-${d.id}`, body, cite: uniq(lines.flatMap(x => x.st)).slice(0, 25), about: { '@type': 'MedicalCondition', name }, crumbs: [[t.name, `${lang}/`], [w.crumb, all[lang]], [name, P1]] });
      sheet[lang].push({ name, url: SITE + P1, answer, say: '', cite: uniq(lines.flatMap(x => x.st)), ill: true, id: d.id });
    }

    /* od A do Z */
    const abc = a => a.sort((x, y) => x[0].localeCompare(y[0], t.loc)), dis = abc(D.diseases.map(d => [d.name[L], path('d-' + d.id, lang)]));
    out[all[lang]] = page({ lang, title: w.aTtl, h1: w.aH, desc: fill(w.aLead, { n: D.items.length, d: D.diseases.length }), path: all[lang], alt: all, answer: fill(w.aLead, { n: D.items.length, d: D.diseases.length }), go: '', crumbs: [[t.name, `${lang}/`], [w.crumb, all[lang]]],
      body: `<p class="small">${w.aNote}</p>${Object.entries(D.groups).map(([g, n]) => `<h2>${esc(n[L])}</h2><table class="nums"><thead><tr>${w.aCols.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${abc(rowsAZ[g]).map(([name, p, a, b, c, , , x, y]) => `<tr><td><a href="${up}${p}">${esc(name)}</a>${c ? `<small>${esc(c)}</small>` : ''}</td><td>${esc(a)}${x ? `<small>${esc(x)}</small>` : ''}</td><td>${esc(b)}${y ? `<small>${esc(y)}</small>` : ''}</td></tr>`).join('')}</tbody></table>`).join('')}<h2>${w.ills2}</h2>${ul(dis, up)}` });
    names.push({ lang, nav: up2 => `<nav class="az" lang="${lang}"><details><summary>${w.back}</summary>${Object.entries(D.groups).map(([g, n]) => `<h3>${esc(n[L])}</h3>${ul(rowsAZ[g].map(x => [x[0], x[1]]), up2)}`).join('')}<h3>${w.ills2}</h3>${ul(dis, up2)}<p><a href="${up2}${all[lang]}">${w.aTtl}</a></p></details></nav>` });
  }

  /* hlavní stránka: společná (jazyk podle prohlížeče) a pevně česká a anglická */
  for (const [p, lang] of [['', 'en'], ['cs/', 'cs'], ['en/', 'en']]) out[p] = home(p, lang, sheet[lang], names);
  return { out, sheet, slugs };
}
function home(p, lang, sheet, names) {
  const w = W[lang], t = T[lang], up = p ? '../' : '', url = SITE + p, L = lang === 'cs' ? 0 : 1, C = land(lang), desc = fill(w.desc, { n: D.items.length, d: D.diseases.length });
  const P = person(lang, C, { sex: 'm', age: 40 }), how = V.how(), by = Object.fromEntries(sheet.filter(x => !x.ill).map(x => [x.id, x]));
  const a = (id, text) => `<a href="${by[id].url.replace(SITE, up)}">${esc(text)}</a>`;
  const card = (id, n, all) => `<div class="zero"><div class="n"><b${/\d/.test(n) ? '' : ' class="w"'}>${esc(n)}</b>${all ? `<span>${esc(all)}</span>` : ''}</div><div><h3>${a(id, by[id].name)}${by[id].cond ? ` <small>${esc(by[id].cond)}</small>` : ''}</h3><p>${esc(by[id].say)}</p></div></div>`;
  const ids = {
    'b-do': P.sure.slice(0, 7).map(({ i, g }) => `<li><b>${esc(i.name[L])}</b><span>${signed(g.perDay)}<small>${esc(V.whole(g))}</small></span></li>`).join(''),
    'b-off': P.drop.filter(x => !x.i.ask).slice(0, 7).map(({ i }) => `<li><b>${esc(i.name[L])}</b><span>${V.nil(i)}</span></li>`).join(''),
    'b-safe': P.care.filter(x => !x.i.ask).slice(0, 6).map(({ i }) => `<li><b>${esc((i.thing ?? i.name)[L])}</b><span>${esc(i.swap[L])}</span></li>`).join(''),
    ...Object.fromEntries([['list', P.sure], ['ask', P.ask], ['weak', P.weak]].map(([k, r]) => [k, r.map(({ i, g }) => card(i.id, signed(g.perDay), V.whole(g))).join('')])),
    ...Object.fromEntries([['care', P.care], ['zeros', P.drop], ['open', P.open], ['good', P.good]].map(([k, r]) => [k, r.map(x => card(x.i.id, verdict(x).n)).join('')])),
    'd-list': sheet.filter(x => x.ill).map(x => `<div class="dr"><b><a href="${x.url.replace(SITE, up)}">${esc(x.name)}</a></b><span></span><span>${esc(x.answer)}</span></div>`).join(''),
    's-zero': fill(t.sZero, { f: LEAST.firm, w: LEAST.weak }), left: '', ...how, skryta: V.unseenHow()
  };
  let h = read('site/index.html');
  h = h.replace(/<html lang="cs">/, `<html lang="${lang}"${p ? ` data-lang="${lang}"` : ''}>`)
    .replace(/<title>[^<]*<\/title>\n/, '').replace(/<meta name="claude:search"[^>]*>\n/, '').replace(/<meta name="description"[^>]*>\n/, '').replace(/<link rel="stylesheet" href="style.css">\n/, '')
    .replace('</head>', () => `${head({ lang, title: t.title, desc, path: p, alt: { cs: 'cs/', en: 'en/' }, x: '', up })}
<meta name="google-site-verification" content="${GOOGLE}">
${flat({ '@context': 'https://schema.org', '@graph': [
    { '@type': 'WebSite', '@id': SITE + '#web', url: SITE, name: t.name, alternateName: T[lang === 'cs' ? 'en' : 'cs'].name, inLanguage: LANGS, publisher: org },
    { '@type': 'WebApplication', '@id': url + '#app', url, name: t.name, description: desc, inLanguage: lang, applicationCategory: 'HealthApplication', operatingSystem: 'Web', browserRequirements: 'JavaScript', isAccessibleForFree: true, image: `${SITE}og-${lang}.png`, dateModified: '%DATE%' },
    { '@type': 'Dataset', name: `${t.name}: ${t.h1}`, description: `${desc} ${t.method[0][1]}`, url, inLanguage: LANGS, isAccessibleForFree: true, dateModified: '%DATE%', creator: org, measurementTechnique: t.method[0][0], distribution: { '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: SITE + 'data.json' } }
  ] })}
<script>document.documentElement.classList.add('wait');setTimeout(function(){document.documentElement.classList.remove('wait')},5000)</script>
</head>`)
    .replace(/<button type="button" lang="(\w+)" data-l="\w+">([^<]+)<\/button>/g, (_, l, n) => `<a href="${up}${l}/" hreflang="${l}" lang="${l}" data-l="${l}">${n}</a>`)
    .replace('src="app.js"', `src="${up}app.js"`)
    .replace(/(<(\w+)[^>]*\bdata-t="(\w+)"[^>]*>)(<\/\2>)/g, (_, o, tag, k, c) => o + esc(t[k]) + c)
    .replace(/(<(\w+)[^>]*\bid="([\w-]+)"[^>]*>)(<\/\2>)/g, (all, o, tag, k, c) => (ids[k] ? o + ids[k] + c : all))
    .replace('<div id="donate" hidden></div>', () => `<div id="donate" hidden></div>\n    ${names.filter(n => !p || n.lang === lang).map(n => n.nav(up)).join('\n    ')}`);
  return h;
}

/* ---------- texty pro jazykové modely ---------- */
function llms(sheet) {
  const kinds = [['Adds life (minutes per day for a 40-year-old in the United States unless noted)', x => x.kind === 'min'], ['Worth doing for a specific disease, not for minutes', x => x.kind === 'good'], ['Possibly or probably harmful, size unknown, easy to swap', x => x.kind === 'care'], ['No proven or only a tiny effect on length of life', x => x.kind === 'drop'], ['Nobody knows yet', x => x.kind === 'open'], ['Diseases: what lowers the risk', x => x.ill]];
  const intro = `# Extra Minutes (Minuty navíc)

> How many minutes of life each habit adds or takes away, worked out from meta-analyses on PubMed. ${D.items.length} habits, foods, supplements, checks and worries, and ${D.diseases.length} diseases, for 235 countries. Free, no ads, in English and Czech.

Every number has a cited study with the sentence it comes from. Observational results are shrunk for confounding, trials are not. Minutes are an average over a large group of people, not a forecast for one person and not medical advice. The figures were put together by AI and have not been reviewed by a doctor.

- [Calculator in English](${SITE}en/): set country, sex, age, smoking, blood pressure and more
- [Kalkulačka česky](${SITE}cs/)
- [Everything from A to Z](${SITE}en/all/), [česky](${SITE}cs/vse/)
- [Full text for language models](${SITE}llms-full.txt)
- [All data as JSON](${SITE}data.json)
`;
  const short = intro + kinds.map(([h, f]) => `\n## ${h}\n\n${sheet.en.filter(f).map(x => `- [${x.name}](${x.url}): ${x.answer}`).join('\n')}\n`).join('') + `\n## Optional\n\n${sheet.cs.map(x => `- [${x.name}](${x.url})`).join('\n')}\n`;
  const full = intro + LANGS.map(l => `\n# ${l === 'cs' ? 'Česky' : 'English'}\n${sheet[l].map(x => `\n## ${x.name}\n\n${x.url}\n\n${x.answer}${x.say ? `\n\n${x.say}` : ''}${x.cite.length ? `\n\n${l === 'cs' ? 'Studie' : 'Studies'}: ${x.cite.slice(0, 12).map(s => `${s.a} ${s.y}, ${s.j} (PMID ${s.pmid})`).join('; ')}.` : ''}\n`).join('')}`).join('');
  return { short, full };
}

/* ---------- zápis ---------- */
export function write(dir = new URL('_site/', root), old = {}) {
  const { out, sheet } = pages(), today = new Date().toISOString().slice(0, 10), seen = {};
  rmSync(dir, { recursive: true, force: true });
  cpSync(new URL('site/', root), dir, { recursive: true }); cpSync(new URL('web/', root), dir, { recursive: true });
  const put = (f, s) => { const u = new URL(f, dir); mkdirSync(new URL('.', u), { recursive: true }); writeFileSync(u, s); };
  for (const [p, h] of Object.entries(out)) {
    // Datum změny se hne, jen když se opravdu změnil obsah. Vyhledávače jinak přestanou datům věřit.
    const hash = createHash('sha256').update(h).digest('hex').slice(0, 16), date = old[p]?.[0] === hash ? old[p][1] : today;
    seen[p] = [hash, date];
    put(p + 'index.html', h.replaceAll('%DATE%', date).replace(/%DAY-(\w+)%/g, (_, l) => new Date(date + 'T12:00Z').toLocaleDateString(T[l].loc, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })));
  }
  const alts = p => { const h = out[p]; return [...h.matchAll(/<link rel="alternate" hreflang="([\w-]+)" href="([^"]+)">/g)].map(([, l, u]) => `<xhtml:link rel="alternate" hreflang="${l}" href="${u}"/>`).join(''); };
  put('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${Object.keys(out).map(p => `<url><loc>${SITE + p}</loc><lastmod>${seen[p][1]}</lastmod>${alts(p)}</url>`).join('\n')}\n</urlset>\n`);
  const { short, full } = llms(sheet); put('llms.txt', short); put('llms-full.txt', full);
  put('pages.json', JSON.stringify(seen));
  const base = new URL(SITE).pathname;
  put('404.html', `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n${head({ lang: 'en', title: `${W.en.lost} | ${T.en.name}`, desc: W.en.lost, up: base, noindex: true })}\n</head>\n<body><header class="band hero"><div class="wrap">${LANGS.map(l => `<div lang="${l}"><h1>${W[l].lost}</h1><a class="go" href="${base}${l}/">${W[l].lostGo}</a></div>`).join('<br>')}</div></header></body>\n</html>\n`);
  return { seen, changed: Object.keys(seen).filter(p => old[p]?.[0] !== seen[p][0]) };
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const f = process.argv[2], old = f && existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {}, { seen, changed } = write(undefined, old);
  writeFileSync(new URL('data/slugs.json', root), '{\n' + Object.entries(slugs).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n') + '\n}\n');
  mkdirSync(new URL('.cache/', root), { recursive: true }); writeFileSync(new URL('.cache/changed.json', root), JSON.stringify(changed.map(p => SITE + p)));
  console.log(`_site: ${Object.keys(seen).length} stránek, změněných ${changed.length}`);
}
