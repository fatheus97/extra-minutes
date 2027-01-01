// Úrovně návyků: odkud a kam. Studie měří rozdíl mezi dvěma stavy, tady je celá stupnice mezi nimi.
// x = jaká část účinku ze srovnání ve studiích na téhle úrovni platí (0 = výchozí stav studie, 1 = její cíl),
// l = popis [česky, anglicky], n = kolik dávek týdně to je, t = kolik minut denně to zabere,
// v = přesná hodnota; s `num` (jednotka) ji člověk zadá číslem a mezi úrovněmi se dopočítá přímkou,
// now = typický člověk, goals = kam mířit, ask = na jaké úrovni počítáme toho, koho se podmínka týká.
// src = odkud je tvar křivky a typická úroveň. U srovnání „nejvíc proti nejmíň“ je typický člověk uprostřed.
const at = (...a) => a.map(([x, cs, en, more]) => ({ x, l: [cs, en], ...more }));
export const LEVELS = {
  // Ding 2025 (2 000 → 7 000), Liu 2022 (4 000 = polovina účinku), Stens 2023, Paluch 2022. Typicky 5 000: Althoff 2017, 111 zemí, průměr 4 961.
  kroky: { now: 2, goals: [3, 4], num: ['kroků denně', 'steps a day'], src: ['28693034', '35819337', '35247352', '37676198'], at: at([0, '2 000 kroků denně', '2,000 steps a day', { v: 2000, t: 20 }], [0.42, '3 500 kroků denně', '3,500 steps a day', { v: 3500, t: 35 }], [0.7, '5 000 kroků denně', '5,000 steps a day', { v: 5000, t: 50 }], [1, '7 000 kroků denně', '7,000 steps a day', { v: 7000, t: 70 }], [1.15, '10 000 kroků denně', '10,000 steps a day', { v: 10000, t: 100 }]) },
  // Garcia 2023, tabulka 1: 0,77 / 0,69 / 0,66 při poloviční, celé a dvojnásobné doporučené dávce.
  aerobni: { now: 1, goals: [2, 3], src: ['36854652'], at: at([0, 'skoro žádný', 'almost none', { k: 'none', n: 0 }], [0.7, '75 minut týdně', '75 minutes a week', { k: 'some', n: 2.5 }], [1, '150 minut týdně', '150 minutes a week', { k: 'enough', n: 5 }], [1.12, '300 minut týdně', '300 minutes a week', { k: 'lots', n: 10 }]) },
  // Patterson 2018: riziko roste hlavně nad 8 hodin. Sagelv 2023: 12 proti 8 hodinám škodí jen těm, kdo se svižně hýbou pod 22 minut denně.
  sezeni: { now: 1, goals: [2], src: ['29589226', '37875329'], at: at([0, '12 hodin denně', '12 hours a day'], [0.5, '10 hodin denně', '10 hours a day'], [1, '8 hodin denně', '8 hours a day']) },

  stredomorska: { now: 1, goals: [3], at: at([-0.5, 'skoro nikdy', 'almost never'], [0, 'občas', 'now and then'], [0.5, 'každý druhý den', 'every other day'], [1, 'skoro každý den', 'almost every day']) },
  // Liu 2026: 28 g za týden 0,92. Aune 2016: nad 20 g denně už skoro nic. Typicky 3 g denně: GBD 2017.
  orechy: { now: 1, goals: [3], src: ['41350177', '27916000', '30954305'], at: at([0, 'žádné', 'none', { n: 0 }], [0.35, 'hrst týdně', 'one handful a week', { n: 1 }], [0.8, 'hrst obden', 'a handful every other day', { n: 3.5 }], [1, 'hrst denně', 'a handful a day', { n: 7 }]) },
  // Wang 2021: 2 až 5 porcí, pak rovina. Typicky 3 až 4 porce po 80 g: GBD 2017.
  ovozel: { now: 2, goals: [4], src: ['33641343', '30954305'], at: at([-0.4, '1 porce denně', '1 serving a day'], [0, '2 porce denně', '2 servings a day'], [0.4, '3 porce denně', '3 servings a day'], [0.7, '4 porce denně', '4 servings a day'], [1, '5 porcí denně', '5 servings a day']) },
  // Typicky 29 g denně: GBD 2017.
  celozrnne: { now: 1, goals: [3], src: ['30954305'], at: at([0, 'žádné', 'none'], [0.4, '1 porce denně', '1 serving a day'], [0.75, '2 porce denně', '2 servings a day'], [1, '3 porce denně', '3 servings a day']) },
  vlaknina: { now: 1, goals: [3], at: at([0, '15 g denně', '15 g a day'], [0.35, '20 g denně', '20 g a day'], [0.7, '25 g denně', '25 g a day'], [1, '30 g denně', '30 g a day']) },
  olivovy: { now: 0, goals: [2], at: at([0, 'skoro žádný', 'almost none', { n: 0 }], [0.6, '1 lžíce denně', '1 tablespoon a day', { n: 7 }], [1, '2 lžíce denně', '2 tablespoons a day', { n: 14 }]) },
  // Zhao 2015 a Kim 2019: nejníž při 3 až 4 šálcích, potom zase nahoru.
  kava: { now: 2, goals: [3], src: ['25089347', '31055709'], at: at([0, 'žádná', 'none', { n: 0 }], [0.55, '1 šálek denně', '1 cup a day', { n: 7 }], [0.85, '2 šálky denně', '2 cups a day', { n: 14 }], [1, '3 až 4 šálky denně', '3 to 4 cups a day', { n: 24.5 }], [0.8, '5 a víc šálků denně', '5 or more cups a day', { n: 35 }]) },
  caj: { now: 0, goals: [2], src: ['38938012'], at: at([0, 'skoro žádný', 'almost none', { n: 0 }], [0.6, '1 šálek denně', '1 cup a day', { n: 7 }], [1, '2 a víc šálků denně', '2 or more cups a day', { n: 14 }]) },
  uzeniny: { now: 2, goals: [4], at: at([-1, '100 g denně', '100 g a day'], [0, '50 g denně', '50 g a day'], [0.5, 'obden', 'every other day'], [0.85, 'jednou týdně', 'once a week'], [1, 'skoro nikdy', 'almost never']) },
  limonady: { now: 2, goals: [3], at: at([-1, '2 plechovky denně', '2 cans a day'], [0, 'plechovka denně', 'a can a day'], [0.7, 'dvě za týden', 'two a week'], [1, 'skoro nikdy', 'almost never']) },
  upf: { now: 1, goals: [2], at: at([0, 'většina jídla', 'most of what I eat'], [0.5, 'tak půlka jídla', 'about half of it'], [1, 'jen výjimečně', 'only rarely']) },
  vegetarian: { now: 1, goals: [2], at: at([0, 'maso i dvakrát denně', 'meat twice a day'], [0.5, 'maso skoro denně', 'meat most days'], [1, 'maso jen výjimečně', 'meat only rarely']) },
  mlecne: { now: 1, goals: [2], at: at([0, 'žádný jogurt', 'no yoghurt'], [0.5, 'párkrát týdně', 'a few times a week'], [1, 'jogurt denně', 'yoghurt every day']) },
  // Hodnota pro dnešní stav se bere z pole Alkohol, každá má vlastní číslo z Zhao 2023.
  alkohol: { now: 1, ask: 3, goals: [1], at: at([1, 'nepiju', 'I don’t drink', { k: 'none' }], [1, 'nejvýš 1 pivo denně', 'up to 1 beer a day', { k: 'light' }], [0, '2 piva denně', '2 beers a day', { k: 'mid' }], [0, '3 piva denně', '3 beers a day', { k: 'heavy' }], [0, '4 a víc piv denně', '4 or more beers a day', { k: 'max' }]) },

  spanek: { now: 2, ask: 0, goals: [2], src: ['26900147'], at: at([0, '5 hodin a míň', '5 hours or less'], [0.5, '6 hodin', '6 hours'], [1, '7 až 8 hodin', '7 to 8 hours']) },
  smysl: { now: 1, goals: [2], at: at([0, 'spíš ne', 'not really'], [0.5, 'tak napůl', 'sort of'], [1, 'rozhodně ano', 'definitely']) },
  optimismus: { now: 1, goals: [2], at: at([0, 'čekám spíš špatné', 'I expect the worst'], [0.5, 'tak napůl', 'somewhere in between'], [1, 'čekám spíš dobré', 'I expect good things']) }
};

// Podmíněné návyky: mají smysl jen pro toho, koho se to týká. Dokud to člověk nepotvrdí, stojí stranou.
// Věta se vždy ukazuje za slovem „když“, nikdy jako tvrzení o člověku.
export const WHEN = {
  koureni: ['Kouříš', 'You smoke'], alkohol: ['Piješ víc než jedno pivo denně', 'You have more than one beer a day'], hmotnost: ['Máš BMI nad 30', 'Your BMI is over 30'],
  spanek: ['Spíš pod 7 hodin', 'You sleep under 7 hours'], pasivni: ['Žiješ nebo pracuješ s kuřákem', 'You live or work with a smoker'], sluch: ['Špatně slyšíš a naslouchátko nenosíš', 'You hear poorly and wear no aid'],
  nocni: ['Děláš na směny', 'You work shifts'], prace: ['Pracuješ 55 a víc hodin týdně', 'You work 55 or more hours a week'], vztahy: ['Býváš často v samotě', 'You are often alone or lonely'], manzelstvi: ['Žiješ bez partnera', 'You live without a partner'],
  hudba: ['Nemáš žádného koníčka', 'You have no hobby'], snidane: ['Snídani vynecháváš', 'You skip breakfast'], sladidla: ['Piješ každý den nápoje se sladidly', 'You drink diet drinks daily'],
  pravidelny: ['Chodíš spát každý den jindy', 'You go to bed at a different time every day'], tma: ['Ti v ložnici v noci něco svítí', 'Something lights up your bedroom at night'], siesta: ['Spíš přes den hodinu a víc', 'You nap for an hour or more'],
  apnoe: ['Máš spánkovou apnoi', 'You have sleep apnoea'], astma: ['Máš astma', 'You have asthma'], hrt: ['Tě trápí přechod', 'The menopause troubles you'], radon: ['Bydlíš v přízemí nebo ve starém domě', 'You live on a ground floor or in an old house'], vape: ['Kouříš', 'You smoke'],
  injekce: ['Máš nadváhu a nemoc srdce nebo cév', 'You are overweight and have heart or vessel disease'], cukrleky: ['Máš cukrovku 2. typu', 'You have type 2 diabetes'], predb: ['Máš prediabetes', 'You have prediabetes'],
  rehab: ['Máš za sebou infarkt', 'You have had a heart attack'], bolest: ['Bereš skoro denně diklofenak nebo koxib', 'You take diclofenac or a coxib almost daily'], spani: ['Bereš prášky na spaní', 'You take sleeping pills'],
  snus: ['Užíváš snus nebo žvýkací tabák', 'You use snus or chewing tobacco'], stres: ['Je na tebe v práci velký tlak a nic neovlivníš', 'Your job is high pressure and you have no say'], dzus: ['Piješ džus každý den', 'You drink juice every day'],
  jojo: ['Pořád dokola hubneš a přibíráš', 'You keep losing and regaining weight'],
  tlak: ['Máš horní tlak přes 135', 'Your systolic pressure is over 135'], statiny: ['Máš zvýšený cholesterol a lékař statin doporučuje', 'Your cholesterol is raised and a doctor recommends a statin'],
  televize: ['Koukáš na televizi přes 4 hodiny denně', 'You watch TV for over 4 hours a day'],
  kokos: ['Vaříš na kokosovém oleji', 'You cook with coconut oil'],
  konopi: ['Užíváš pravidelně konopí', 'You use cannabis regularly'],
  dymka: ['Kouříš doutníky, dýmku nebo vodní dýmku', 'You smoke cigars, a pipe or a waterpipe'],
  krb: ['Topíš doma v krbu nebo kamnech na dřevo', 'You burn wood in a fireplace or stove at home'],
  leceni: ['Máš depresi', 'You have depression'],
  kojeni: ['Čekáš dítě nebo máš miminko', 'You are expecting or have a baby'],
  osteo: ['Máš osteoporózu', 'You have osteoporosis'],
  zrak: ['Máš šedý zákal', 'You have a cataract'],
  helico: ['Máš v žaludku Helicobacter pylori', 'You have Helicobacter pylori in your stomach'],
  kliste: ['Žiješ nebo jezdíš tam, kde je klíšťová encefalitida, třeba v Česku', 'You live in or travel to an area with tick-borne encephalitis, such as Czechia'],
  tempo: ['Chodíš spíš pomalu', 'You tend to walk slowly'],
  lehky: ['Většinu dne prosedíš nebo proležíš', 'You spend most of the day sitting or lying down'],
  zahrada: ['Máš zahradu, ale skoro na ní nepracuješ', 'You have a garden but hardly work in it'],
  drina: ['Máš fyzicky těžkou práci', 'You have a physically demanding job'],
  ubrat: ['Kouříš', 'You smoke'],
  light: ['Kouříš', 'You smoke'],
  digestor: ['Vaříš bez digestoře', 'You cook without a hood'],
  respirator: ['Žiješ ve městě se smogem', 'You live in a smoggy city'],
  cohlasic: ['Topíš nebo ohříváš vodu plynem, dřevem nebo uhlím', 'You heat your home or water with gas, wood or coal'],
  iqos: ['Kouříš', 'You smoke'],
  sacky: ['Používáš nikotinové sáčky', 'You use nicotine pouches'],
  anabolika: ['Bereš anabolika', 'You take anabolic steroids'],
  kultura: ['Za kulturou skoro nikdy nejdeš', 'You hardly ever go out for culture'],
  adhd: ['Máš ADHD', 'You have ADHD'],
  redeni: ['Máš fibrilaci síní', 'You have atrial fibrillation'],
  selhlek: ['Máš srdeční selhání se slabým stahem srdce', 'You have heart failure with a weakly pumping heart'],
  ledviny: ['Máš nemocné ledviny', 'You have kidney disease'],
  zloutenka: ['Máš žloutenku typu C', 'You have hepatitis C'],
  betablok: ['Máš za sebou infarkt a srdce ti stahuje normálně', 'You have had a heart attack and your heart pumps normally'],
  cukrpod: ['Máš cukrovku 2. typu', 'You have type 2 diabetes'],
  revize: ['Bereš pět a víc léků', 'You take five or more medicines'],
  opiaty: ['Bereš dlouhodobě tramadol nebo jiné opiáty na záda či klouby', 'You have long taken tramadol or other opioids for your back or joints'],
  poctive: ['Bereš nějaké léky dlouhodobě', 'You take any medicines long-term'],
  antichol: ['Bereš léky na přecitlivělý močový měchýř, starší prášky na alergii nebo jiná anticholinergika', 'You take drugs for an overactive bladder, older allergy pills or other anticholinergics'],
  vecer: ['Bereš léky na tlak', 'You take blood pressure medication'],
  stent: ['Máš zúžené tepny srdce a bolí tě na hrudi při námaze', 'Your heart arteries are narrowed and your chest hurts on exertion'],
  teplo: ['Je ti přes 65, máš nemocné srdce a v zimě doma mrzneš', 'You are over 65, have heart disease and freeze at home in winter'],
  bariatr: ['Máš BMI nad 35 a jinak zhubnout nejde', 'Your BMI is over 35 and nothing else has worked'],
  polypil: ['Lékař ti doporučuje léky na tlak i na cholesterol', 'A doctor recommends you drugs for both blood pressure and cholesterol'],
  mereni: ['Máš horní tlak přes 135', 'Your systolic pressure is over 135'],
  kolchi: ['Máš za sebou infarkt', 'You have had a heart attack'],
  paracet: ['Bereš paracetamol skoro každý den', 'You take paracetamol almost every day'],
  alterna: ['Máš rakovinu', 'You have cancer'],
  motorka: ['Jezdíš na motorce nebo na skútru', 'You ride a motorcycle or scooter'],
  lod: ['Jezdíš na loď, raft nebo paddleboard', 'You go boating, rafting or paddleboarding'],
  zbran: ['Máš doma střelnou zbraň', 'You have a firearm at home'],
  pozdni: ['Jíš i po půlnoci', 'You eat after midnight'],
  kratom: ['Bereš kratom', 'You take kratom'],
  svetla: ['Jezdíš na kole v provozu', 'You cycle in traffic'],
  fastfood: ['Jíš fastfood aspoň dvakrát týdně', 'You eat fast food at least twice a week'],
  dovolena: ['Dovolenou si skoro nebereš', 'You hardly ever take time off'],
  vyziva: ['Hubneš, i když nechceš', 'You are losing weight without trying'],
};
// Které pole nahoře o návyku rozhoduje.
export const PROF = { aerobni: 'active', alkohol: 'drink', koureni: 'smoke', hmotnost: 'bmi', tlak: 'sbp' };
