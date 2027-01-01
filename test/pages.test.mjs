// Stránky pro vyhledávače a jazykové modely: všechny existují, odkazy vedou někam a o člověku se nic netvrdí bez jeho potvrzení.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { pages, SITE, GOOGLE } from '../scripts/pages.mjs';
import * as V from '../site/view.js';
import { T } from '../site/i18n.js';
import { WORDS } from '../data/words.mjs';
import { WHEN } from '../data/levels.mjs';

const J = f => JSON.parse(readFileSync(new URL('../' + f, import.meta.url))), saved = J('data/slugs.json');
const { out, slugs } = pages(), D = J('site/data.json'), all = Object.entries(out), text = h => h.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ');

test('každý návyk a nemoc má stránku v obou řečech a adresa se nemění', () => {
  assert.equal(all.length, 2 * (D.items.length + D.diseases.length + 1) + 3);
  for (const [id, s] of Object.entries(slugs)) assert.deepEqual(saved[id], s, `${id}: spusť npm run pages a ulož data/slugs.json`);
  for (const k of [0, 1]) assert.equal(new Set(Object.values(slugs).map(s => s[k])).size, Object.keys(slugs).length);
});
test('titulky a popisy jsou jedinečné a rozumně dlouhé', () => {
  const inner = all.filter(([p]) => p.split('/').length > 2), t = inner.map(([, h]) => h.match(/<title>(.*?)<\/title>/)[1]), d = inner.map(([, h]) => h.match(/name="description" content="(.*?)"/)[1]);
  assert.equal(new Set(t).size, t.length); assert.equal(new Set(d).size, d.length);
  for (const [k, x] of d.entries()) assert.ok(x.length > 40 && x.length < 190, `${inner[k][0]}: ${x}`);
});
test('žádné díry v textu a jeden nadpis první úrovně', () => {
  for (const [p, h] of all) {
    assert.ok(!/undefined|NaN|\[object|\{\w+\}/.test(text(h)), p + ' ' + text(h).match(/.{30}(undefined|NaN|\[object|\{\w+\}).{20}/)?.[0]);
    assert.equal(h.match(/<h1/g).length, 1, p); assert.ok(text(h).length > 900, p);
  }
});
test('vnitřní odkazy, obrázky a styly existují', () => {
  const files = new Set([...readdirSync(new URL('../site/', import.meta.url)), ...readdirSync(new URL('../web/', import.meta.url))]);
  for (const [p, h] of all) for (const [, u] of h.matchAll(/(?:href|src)="([^"#]*)(?:#[^"]*)?"/g)) {
    if (!u || /^(https?:)?\/\//.test(u) && !u.startsWith(SITE)) continue;
    const x = new URL(u, SITE + p).href.replace(SITE, '');
    assert.ok(x in out || files.has(x), `${p} → ${u}`);
  }
});
test('strojová data se dají přečíst a jazykové verze na sebe ukazují', () => {
  for (const [p, h] of all) {
    const g = JSON.parse(h.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1])['@graph'];
    assert.ok(g.length >= 2, p);
    assert.equal(h.match(/rel="canonical" href="(.*?)"/)[1], SITE + p);
    const alt = Object.fromEntries([...h.matchAll(/hreflang="([\w-]+)" href="([^"]+)">/g)].map(([, l, u]) => [l, u.replace(SITE, '')]));
    for (const l of ['cs', 'en']) assert.ok(out[alt[l]].includes(`hreflang="${l}" href="${SITE + alt[l]}"`), p);
  }
});
test('nepotvrzená podmínka se nikde netvrdí jako fakt', () => {
  const C = J('site/c/C.json').CZE;
  for (const lang of ['cs', 'en']) for (const sex of ['m', 'z']) for (const age of [35, 60]) {
    const L = lang === 'cs' ? 0 : 1;
    V.use({ D, C, iso: 'CZE', S: { lang, cc: 'CZ', sex, age, plan: [], done: [], on: [], lv: {}, ex: {} }, t: T[lang], L }); V.compute();
    for (const d of D.diseases) {
      const { r, ask } = V.ills(d);
      assert.ok(r.every(x => !x.i.ask), d.id);
      for (const x of ask) assert.equal(x.text, V.iff(x.i));
    }
    for (const i of V.P.items.filter(i => i.ask)) {
      const w = V.way(i);
      assert.ok(w.includes(V.esc(V.iff(i))) && V.iff(i).startsWith(T[lang].when + ' '), i.id);
      if (i.from) assert.ok(!w.includes(`${T[lang].now} ${V.esc(i.from[L])}`), i.id);
    }
    // Jakmile to člověk potvrdí, patří návyk mezi ostatní.
    V.use({ S: { ...V.S, on: ['manzelstvi'] } }); V.compute();
    assert.ok(V.ills(D.diseases.find(d => d.id === 'demence')).r.some(x => x.i.id === 'manzelstvi'));
  }
  // Po „když“ musí věta dávat smysl: příklonky (tě, ti, se, je) nesmí stát až za slovesem.
  for (const [id, [cs]] of Object.entries(WHEN)) assert.ok(!/^(Trápí|V práci|V ložnici) /.test(cs), id);
});
test('hlavní stránka nese ověření pro Google', () => {
  assert.ok(out[''].split('</head>')[0].includes(`<meta name="google-site-verification" content="${GOOGLE}">`));
});
test('slova pro hledání patří ke skutečným návykům', () => {
  const ids = new Set(D.items.map(i => i.id));
  for (const [id, w] of Object.entries(WORDS)) { assert.ok(ids.has(id), id); assert.equal(w.length, 2); assert.ok(w[0] || w[1], id); }
});
test('skrytá třetí věc: číslo jen u prokázaného rozdílu, čísla v příkladu na sebe sedí a odkaz vede na vysvětlivku', () => {
  const C = J('site/c/C.json').CZE;
  for (const [lang, L] of [['cs', 0], ['en', 1]]) for (const S of [{ sex: 'm', age: 40 }, { sex: 'z', age: 65, smoke: 'current' }]) {
    V.use({ D, C, iso: 'CZE', S: { lang, cc: 'CZ', plan: [], done: [], on: [], lv: {}, ex: {}, ...S }, t: T[lang], L }); V.compute();
    let seen = 0;
    for (const i of V.P.items) {
      const u = V.unseen(i), h = i.full, tag = V.tags(i, {});
      assert.equal(tag.includes(`href="#s-${i.id}"`), !!u, i.id);
      if (!u) continue;
      assert.ok(h.raw && !['unproven', 'doubt'].includes(h.why) && i.design !== 'calc', i.id); assert.equal(!!u.draw, i.design === 'rct', i.id);
      const html = V.unseenHow(i.id); assert.ok(!/undefined|NaN|\{\w+\}/.test(html), i.id);
      if (u.draw) { assert.ok(html.includes(V.esc(i.name[L]))); continue; }
      seen++;
      assert.ok(u.low <= u.e && u.low >= 1, i.id);
      // To, co si čtenář přepočítá na kalkulačce: zobrazená úmrtí děleno sebou = zobrazený rozdíl.
      const num = s => +s.replace(/[\s\u00a0\u202f]/g, '').replace(lang === 'cs' ? ',' : '§', '.').replace(lang === 'en' ? /,/g : '§', ''), [, a, b, r] = html.match(/<span class="sum">([^<÷]+) ÷ ([^=<]+) = <b>([^<]+)</);
      assert.ok(Math.abs(num(a) / num(b) - num(r)) < 0.0101, `${i.id}: ${a} ÷ ${b} ≠ ${r}`);
    }
    assert.ok(seen > 40);
  }
  for (const [p, h] of all) for (const [, u] of h.matchAll(/href="([^"]*#s-[a-z0-9]+)"/g)) assert.ok(/^(cs|en)\/$|^$/.test(p) ? false : /^\.\.\/\.\.\/(cs|en)\/#s-/.test(u), `${p}: ${u}`);
  for (const p of ['', 'cs/', 'en/']) assert.ok((out[p] ?? out[p.slice(0, -1)]).includes('class="steps"'), p);
});
