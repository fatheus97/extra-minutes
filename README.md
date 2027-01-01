# Minuty navíc

Kolik minut života ti přidá běh, hrst ořechů nebo vitamin D. Na co se zaměřit a co pustit z hlavy. Česky a anglicky, pro 235 zemí, bez registrace.
Statická stránka bez závislostí: `site/`. Data počítají skripty v `scripts/`.

**Extra Minutes** works out how many minutes of life each habit adds, from meta-analyses on PubMed: 285 habits, foods, supplements and worries, 22 diseases, 235 countries, in English and Czech. Try it: https://fatheus97.github.io/extra-minutes/en/

## Jak to funguje

1. `scripts/search.mjs` projde PubMed: každý návyk × úmrtí a nemoci. Stáhne abstrakty metaanalýz a vytáhne poměry rizik.
2. `data/evidence.json` drží ověřená čísla: studie, odhad, interval, srovnání a věta, ve které číslo stojí. Test hlídá, že číslo v té větě opravdu je.
3. `scripts/build.mjs` vyřadí duplicity, studie spojí, u pozorovacích strhne 9 % za zkreslení a zapíše `site/data.json`.
4. `site/model.js` v prohlížeči pustí poměr rizik na úmrtnostní tabulku země, pohlaví a ročníku a převede ho na minuty.

Odkud a kam: studie srovnává dva stavy (2 000 a 7 000 kroků). `data/levels.mjs` má mezi nimi stupnici: kolik účinku už člověk na které úrovni má, kde je běžný člověk a kam mířit. Appka počítá jen zbytek. Kroky (`num`) člověk zadává přesným číslem, mezi úrovněmi se dopočítá přímkou.
Tamtéž jsou návyky s podmínkou (`WHEN`), které stojí stranou, dokud je člověk nepotvrdí.

Astma: kdo ho nahoře zaškrtne, tomu se posune výchozí riziko (`asthma` ve `factors`), potvrdí se karta „Léčit astma“ (`for: { asthma: 1 }` v katalogu) a u karet s větou `asthma` v `data/text.mjs` přibude, co to znamená pro něj.

Duplicity (`current` v `site/model.js`): metaanalýzy sdílejí původní studie. Práce s `same` má tytéž lidi jako jiná v seznamu a nepočítá se. Jednotlivá studie se počítá, jen když je novější než všechny metaanalýzy, nebo má `solo` (rok, do kterého je ověřeno, že v žádné není). Malá studie s širokým rozmezím ustoupí přesnější. Přehled přehledů vypadne, jsou-li aspoň dvě běžné metaanalýzy. Jsou-li aspoň tři práce mladší deseti let, vypadnou starší. V appce zůstanou vidět s poznámkou, že se nepočítají.
Nejistota spojeného čísla (`pool`): metaanalýzy se berou jako jeden celek, protože mají společné lidi, takže jejich počet jistotu nezvyšuje. Samostatné studie (`kind: 'one'`) mají každá jiné lidi a rozmezí zužují jako v běžné metaanalýze s náhodnými efekty, ale jen když každá započtená práce sama prokázala stejný směr. Dvě studie z téže kohorty (UK Biobank, NHANES) proto nesmějí být obě započtené: ta druhá dostane `same`.
Ze studie s více modely se bere číslo s nejúplnější úpravou, z více dávek to pro dávku na kartě. Přepočet (`power`) jen když studie aspoň polovinu toho rozdílu opravdu pokryla. `info` u záznamu = studie neměřily délku života zdravých lidí (jen nemocní, jen rakovina, jen moč nebo krev): ukážou se s popisem `what`, minuty z nich nejsou. `people` u něj shrnuje, co studie na lidech ukázaly. `doubt` = odborný rozbor vysvětlil celý účinek zkreslením, počítá se nula. `wild` = studie se mezi sebou skoro úplně rozcházejí (1 = I² nad 95 %), nebo výsledek podle odborného rozboru závisí na způsobu měření (PMID toho rozboru, musí být i v `more`). Důkaz je pak nejvýš slabý.

Jiné druhy důkazů (`lab` v `data/evidence.json`): `who` = zařazení karcinogenu podle IARC, `chem` = látka za daných podmínek prokazatelně vzniká nebo se uvolňuje, `bio` = pokusy na zvířatech a buňkách, `trial` = randomizované pokusy na lidech, které místo délky života měřily tlak, cholesterol, kondici, váhu nebo infarkty, `case` = otravy a úmrtí hlášené toxikologickým centrům, `gen` = mendelovská randomizace (kdo se s nějakým sklonem narodil), `nat` = přirozený pokus (zákaz kouření, konec přídělu cukru), `twin` = dvojčata, z nichž návyk má jen jedno, `long` = losované pokusy, které spočítaly úmrtí, ale nejsou hlavním číslem. `virus` = vědci nakapali všem do nosu stejný virus a sledovali, kdo onemocní (spánek, vztahy a podobně jen změřili, nelosovali, takže se do příčiny nepočítá). `chg` = sledování lidí, kteří návyk během života opravdu změnili, proti těm, kdo zůstali u starého (`live` = umírali méně, `noch` = bez rozdílu, `added` = škodilo přidat, ubrat nepomohlo nebo se neměřilo). Do pravidla o příčině se nepočítá, protože ke změně se lidé rozhodli sami. Každý má větu pro čtenáře (`say`), citaci a směr (`way`). Říkají, jak jistá škoda nebo prospěch je, ne kolik to dělá na délce života, takže do minut ani do známky nevstupují a v appce mají vlastní bublinu. Test hlídá, že číslo ve větě stojí v citaci.

Příčina (`judge` v `scripts/build.mjs`): sledování lidí samo nepozná, jestli návyk život prodlužuje, nebo ho jen mají zdravější lidé. Když slabý důkaz potvrdí (`back`) aspoň dva druhy z `gen`, `twin`, `nat`, je střední. Když střední potvrdí aspoň tři cesty, je silný. Tam se počítá i `long`, `ctrl` = `pass` a verdikt odborníků (`who` = 1 nebo `grade` = `high`), ten ale jen když žádný posudek `grade` nedal míň. Když některý hledal a nenašel nic (`none`) a žádný další nemluví pro, je nejvýš slabý. Číslo se tím nemění.

Kdo začal až později (`late` v `data/evidence.json` i `site/model.js`): studie, kde šlo proti stejným lidem srovnat toho, kdo návyk změnil, i toho, kdo tak žil pořád. Poměr logaritmů říká, jakou část zisku změna dá. Prostřední hodnota je v oddílu o tom, jak čísla vznikla.

Kdy a v jakém věku: `when` = za jak dlouho se účinek v pokusech ukázal, `age` = co se s ním děje po šedesátce (`still` = drží, `fade` = váží míň). `well` = o kolik let déle bez nemoci nebo postižení (`yr`, případně rozdíl čísel `from`), `old` = větší šance zestárnout zdravě. `ctrl` = zkouška na klam: účinek na něco, na co návyk působit nemůže (nehody, úrazy). `fake` = vyšel stejně velký, takže návyk nejspíš klame, `part` = zčásti, `pass` = žádný. `dose` = kolik toho stačí (`dmore`/`dless` = účinek roste s dávkou, `cap` = má strop, `mid` = nejlíp středně, `over` = škodí až hodně, `from` = až od určité míry, `any` = nezáleží, `wait`, `alone`, `bright`, `clean`, `fast` = totéž vlastními slovy), `rev` = co zbylo po vynechání úmrtí z prvních let (`stays`, `weaker`, `mixed`), `grade` = jistota podle GRADE, NutriGrade a podobných stupnic. Ukazují se v detailu pod vlastním nadpisem a do minut se nepočítají. `fake` ale stropuje důkaz na slabý, pokud příčinu nepotvrdil (`back`) žádný z druhů `gen`, `twin`, `nat`.
Sčítání (`rank` a `combine` v `site/model.js`): ve skupině platí druhý účinek z poloviny, třetí ze čtvrtiny. `apart` v katalogu znamená, že se podle studií přičítá celý (posilování), doklady jsou v `mix` v `data/evidence.json`.
Model je bere odsud: `fade` v `data/evidence.json` jsou poměry rizik u mladších a u starších, `fading` v `site/model.js` z nich spočítá, o kolik účinek po šedesátce ročně slábne. Pohyb (bez posilování, to ve studii nebylo), zdravé jídlo a blízcí lidé neslábnou, váha o 1,9 %. Kde to nikdo nezměřil, platí odhad 1,5 % (`FADE`). `ramp` tamtéž jsou studie, podle kterých účinek nabíhá (kouření 20 let, léky 2, prohlídky 10). Test hlídá, že čísla stojí v citaci a že je katalog i model opravdu používají.

Výpočet (`throughCauses` a `chain` v `site/model.js`, bublina „Výpočet:“) má dvě cesty. Přes příčiny úmrtí: poměry rizik nemocí a výsledků ze seznamu `BIG` v `scripts/build.mjs` (srdce a cévy, rakovina celkem, zápal plic, jícen, žaludek, játra, kůže, cirhóza, nehody, pády) × podíl té příčiny na úmrtích v daném věku, pohlaví a zemi (`cod` v `site/c/*.json`, WHO). Přes tlak a cholesterol: změna z pokusů (`n` u záznamu `trial`) × účinek léků na úmrtnost. Slouží jako kontrola: „sedí“ = doloží aspoň polovinu čísla ze studií, „jen část“ aspoň pětinu, a to jen tam, kde známe srdce i rakovinu. Hlavním číslem je jen u návyků s `calc: 1` v katalogu, kde délku života nikdo neměřil, a vždy jako slabý důkaz. Porovnat průměrné věky úmrtí nejde: na mrtvici umírají lidé stejně staří jako na všechno ostatní.

Hranice (`LEAST` a `shelf` v `site/model.js`): co přidá míň než 5 minut denně, u slabého důkazu míň než 10, je nula. Zbytek se dělí na čtyři police: „levná jistota“ (škoda má důkaz, třeba jen ze studií na lidech, jen ne v minutách, a v `data/text.mjs` je výměna zadarmo, `swap`), „pusť z hlavy“ (změřeno a nic, drobné, nebo `calm` = to, čeho se lidé bojí, se ve studiích na lidech celkově neukázalo), „smysl to má“ (sráží riziko nemoci aspoň o 5 %, nebo `good`) a „neví se“. `top` = mluví se o tom nejvíc, v přehledu nahoře má přednost.

Skrytá třetí věc (`hidden` a `proof` v `site/model.js`, `unseen` a `unseenHow` v `site/view.js`): u každého prokázaného rozdílu v úmrtích ze sledování lidí bublina říká, jak silná by musela být neměřená věc, aby ho vyrobila sama (E-hodnota). Počítá se z poměru před srážkou za zkreslení, minuty nemění. Odkaz `#s-id` sjede na vysvětlivku, která výpočet předvede na čísle z té karty. U losovaných pokusů místo čísla stojí, že ji vyloučil los.

Výpočet a texty k němu (`site/view.js`) nesahají na stránku, takže je používá appka i generátor stránek níž. Podmínka, kterou člověk nepotvrdil, se vždy píše s „když“ („když žiješ bez partnera“), nikdy jako tvrzení o něm. V části o nemocech stojí takové návyky pod vlastním nadpisem a samy se nevyberou. Hlídá to test.

Hledání bere název, text karty a slova z `data/words.mjs` (cigarety, ibuprofen, 5G). Háčky ani koncovky nevadí. Odkaz `#n-teflon` skočí na návyk, `#d-demence` na nemoc.

Přehled nahoře (`brief` v `site/app.js`) ukazuje jen to, co se týká každého, nebo co člověk sám potvrdil. Podmíněné návyky (samota, kouření, vysoký tlak…) čekají v části „Jen když se tě to týká“.

Riziko nemocí a jejich zdroje jsou v `data/baseline.json`, texty návyků v `data/text.mjs`, texty appky v `site/i18n.js`.

## Vyhledávače a jazykové modely

Roboti jazykových modelů nespouštějí JavaScript, z appky samotné by viděli prázdnou stránku. `npm run pages` (`scripts/pages.mjs`) proto složí `_site/`, který se nasazuje:

- `/cs/` a `/en/` s textem přímo v HTML, `/` podle jazyka prohlížeče,
- stránku pro každý návyk a nemoc v obou řečech (čísla pro vzorové lidi, česky Česko, anglicky USA) a přehled od A do Z,
- popisky, náhledy pro sdílení, strukturovaná data schema.org, `sitemap.xml`, `llms.txt` a `llms-full.txt`.

Adresy drží `data/slugs.json`: jednou zapsaná se nemění, ani když se návyk přejmenuje. Datum změny v mapě webu se hne, jen když se změnil obsah (`pages.json`, otisk z minulého nasazení). Po nasazení `scripts/ping.mjs` pošle změněné adresy přes IndexNow (Bing, Seznam a další). Google čte `sitemap.xml` z Search Console. Ověřovací značka je `GOOGLE` v `scripts/pages.mjs` a musí na hlavní stránce zůstat.
`robots.txt` patří do kořene domény, kam tenhle projekt nedosáhne. Žádný tam není, takže roboti smějí všude.

## Aktualizace

`.github/workflows/update.yml` běží každý měsíc. Nová metaanalýza projde sama jen tehdy, když jde o stejné srovnání, obecnou populaci a jednoznačné číslo. `scripts/fresh.mjs` k tomu do `data/novinky.md` vypíše nové velké pokusy a studie s geny, dvojčaty a přirozenými pokusy, protože metaanalýza je často dožene až za roky. Ty nic nezapočítají, musí je přečíst člověk. Ručně: `npm run fresh` (nebo `node scripts/fresh.mjs 12` za poslední rok). Přečtené práce drží `data/seen.json`.
Zbytek vypíše do `data/novinky.md`. Když se výsledek hodně pohne nebo časopis použitou práci stáhl, otevře pull request a čeká na člověka.

Úmrtnost a rizikové faktory zemí se mění pomalu, `scripts/countries.py` stačí pustit jednou za dva roky (Python, soubor `mx1dt.rda` z balíčku wpp2024) a po něm `scripts/causes.py` na příčiny úmrtí.
Stav na konci roku 2026: OSN má nejnovější revizi 2024 (s výhledem do roku 2100), WHO příčiny úmrtí a prach do roku 2023, tlak do roku 2015. Studie žádnou horní hranici roku nemají.

## Spuštění

```
npm test
npm run build
npm run serve
```

Na GitHubu: Settings → Pages → Source: GitHub Actions. Z veřejného repozitáře je web i měsíční aktualizace zdarma. Adresa: https://fatheus97.github.io/extra-minutes/

## Peníze

Bez reklam. `site/config.json`: `donateUrl` ukáže tlačítko na dobrovolný příspěvek, prázdné = vypnuto. Podmínky GitHub Pages příspěvky výslovně dovolují.
Data WHO jsou jen k nekomerčnímu použití, takže reklama by potřebovala její souhlas.

## Zdroje a licence dat

PubMed (NLM). UN World Population Prospects 2024, CC BY 3.0 IGO. WHO Global Health Observatory a Global Health Estimates: rizikové faktory, prach a příčiny úmrtí zemí, upravené (`site/c/`, `data/baseline.json`). WHO je dává k nekomerčnímu použití s uvedením zdroje. Příjmové skupiny zemí: Natural Earth. Písmo Archivo, SIL OFL.

Minuty jsou průměr za velkou skupinu lidí, ne lékařská rada.
