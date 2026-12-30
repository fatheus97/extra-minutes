// Po nasazení řekne vyhledávačům přes IndexNow, které stránky se změnily. Klíč je veřejný, jen dokazuje, že web je náš.
import { readFileSync, readdirSync } from 'node:fs';
import { SITE } from './pages.mjs';

const root = new URL('../', import.meta.url), J = f => JSON.parse(readFileSync(new URL(f, root)));
const urlList = process.argv[2] === 'all' ? Object.keys(J('_site/pages.json')).map(p => SITE + p) : J('.cache/changed.json');
const file = readdirSync(new URL('web/', root)).find(f => /^[0-9a-f]{32}\.txt$/.test(f)), body = JSON.stringify({ host: new URL(SITE).host, key: file.slice(0, -4), keyLocation: SITE + file, urlList });
if (!urlList.length) console.log('IndexNow: nic se nezměnilo');
// Nový klíč si služba nejdřív chvíli ověřuje a mezitím vrací 403, proto pár pokusů po minutě.
else for (let k = 1; ; k++) {
  const r = await fetch('https://api.indexnow.org/indexnow', { method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' }, body });
  console.log(`IndexNow: ${urlList.length} stránek, pokus ${k}, odpověď ${r.status} ${await r.text()}`);
  if (r.ok) break;
  if (k === 6) { process.exitCode = 1; break; }
  await new Promise(f => setTimeout(f, 60000));
}
