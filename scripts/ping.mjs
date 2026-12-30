// Po nasazení řekne vyhledávačům přes IndexNow, které stránky se změnily. Klíč je veřejný, jen dokazuje, že web je náš.
import { readFileSync, readdirSync } from 'node:fs';
import { SITE } from './pages.mjs';

const root = new URL('../', import.meta.url), urlList = JSON.parse(readFileSync(new URL('.cache/changed.json', root)));
const file = readdirSync(new URL('web/', root)).find(f => /^[0-9a-f]{32}\.txt$/.test(f));
if (!urlList.length) console.log('IndexNow: nic se nezměnilo');
else {
  const r = await fetch('https://api.indexnow.org/indexnow', { method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify({ host: new URL(SITE).host, key: file.slice(0, -4), keyLocation: SITE + file, urlList }) });
  console.log(`IndexNow: ${urlList.length} stránek, odpověď ${r.status} ${await r.text()}`);
  if (!r.ok) process.exitCode = 1;
}
