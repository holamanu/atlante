// Lingua dell'interfaccia: italiano o inglese. Si ricorda nel browser.
export type Lang = 'it' | 'en';

const KEY = 'atlante.lingua';
const stored = (() => { try { return localStorage.getItem(KEY); } catch { return null; } })();
export let lang: Lang = stored === 'it' || stored === 'en' ? stored
  : typeof navigator !== 'undefined' && !navigator.language?.toLowerCase().startsWith('it') ? 'en' : 'it';

export function setLang(l: Lang, save = true) {
  lang = l;
  if (typeof document !== 'undefined') document.documentElement.lang = l;
  if (save) try { localStorage.setItem(KEY, l); } catch { /* niente salvataggio */ }
}

export const locale = () => (lang === 'en' ? 'en-GB' : 'it-IT');
export const fmt = (v: number, maxDigits = 0) => new Intl.NumberFormat(locale(), { maximumFractionDigits: maxDigits }).format(v);
/** Sceglie il testo nella lingua corrente. */
export const L = <T>(it: T, en: T): T => (lang === 'en' ? en : it);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const CONTINENTI_EN: Record<string, string> = {
  Europa: 'Europe', Africa: 'Africa', Asia: 'Asia', 'Nord America': 'North America', 'Sud America': 'South America', Oceania: 'Oceania',
};
/** I continenti restano in italiano come chiavi; questo è il nome da mostrare. */
export const continentLabel = (c: string | null) => (c == null ? L('Mondo', 'World') : L(c, CONTINENTI_EN[c] ?? c));

export const T = {
  tagline: () => L('Geografia vera. Gira il globo e scegli dove giocare.', 'Real geography. Spin the globe and pick where to play.'),
  ringTitle: () => L('Stati che hai già indovinato', 'Countries you have already got right'),
  zone: () => L('Zona', 'Region'),
  daily: () => L('Sfida del giorno', 'Daily challenge'),
  dailyDone: (score: number, max: number) => L(`Fatta: ${score}/${max} · rigioca per allenarti`, `Done: ${score}/${max} · replay to practise`),
  dailyNew: (n: number) => L(`${n} domande, uguali per tutti`, `${n} questions, the same for everyone`),
  mode: {
    stato: () => L('Trova lo stato', 'Find the country'),
    capitale: () => L('Capitali', 'Capitals'),
    confini: () => L('Di confine in confine', 'Border to border'),
    chi: () => L('Chi ne ha di più?', 'Who has more?'),
    storia: () => L("Com'era il mondo", 'The world as it was'),
  },
  modeSub: {
    stato: () => L('Tocca lo stato giusto sulla mappa', 'Tap the right country on the map'),
    capitale: () => L('Riordina le lettere del nome, poi posizionala', 'Unscramble the name, then place it on the map'),
    confini: () => L("Da uno stato all'altro passando solo per i confini", 'From one country to another, crossing only land borders'),
    confiniOff: () => L("Qui sono quasi tutte isole: scegli un'altra zona", 'Almost all islands here: pick another region'),
    chi: () => L('Due stati, un dato vero: chi ne ha di più?', 'Two countries, one real figure: who has more?'),
    storia: () => L('Un nome di un tempo: trova lo stato di oggi', 'A name from the past: find the country today'),
    storiaOff: () => L('Pochi nomi storici qui: scegli un\'altra zona', 'Few historical names here: pick another region'),
  },
  past: {
    ask: () => L('Oggi dove si trova', 'Where is it today'),
    until: (y: number) => L(`nome usato fino al ${y}`, `name used until ${y}`),
    was: (old: string, y: number) => L(`Si chiamava ${old} fino al ${y}.`, `It was called ${old} until ${y}.`),
  },
  didYouKnow: () => L('Lo sapevi?', 'Did you know?'),
  source: (fonte: string, ver: string, flags: string) => L(
    `Dati: ${fonte} ${ver}, verificati con Wikidata. Bandiere: ${flags}.`,
    `Data: ${fonte.replace('punto di vista Italia', 'Italian point of view')} ${ver}, checked against Wikidata. Flags: ${flags}.`),
  language: () => L('Lingua', 'Language'),
  flagAlt: (n: string) => L(`Bandiera: ${n}`, `Flag: ${n}`),
  back: () => L('Torna al menu', 'Back to menu'),
  next: () => L('Avanti', 'Next'),
  seeResult: () => L('Vedi il risultato', 'See your score'),
  // trova lo stato
  find: () => L('Trova ', 'Find '),
  tapCountry: () => L('Tocca lo stato sulla mappa. Puoi ingrandire con due dita.', 'Tap the country on the map. Pinch to zoom.'),
  worthUpTo: (n: number) => L(`Ora vale fino a ${n} punti.`, `Now worth up to ${n} points.`),
  helpZone: () => L('Zona', 'Region'),
  helpCandidates: () => L('4 candidati', '4 options'),
  itIsIn: () => L('Si trova in: ', 'It is in: '),
  // capitali
  whatCapital: () => L('Qual è la capitale di ', 'What is the capital of '),
  nameWorth: (n: number) => L(`Il nome vale ${n} punti.`, `The name is worth ${n} points.`),
  removeLetter: (ch: string) => L(`Togli ${ch}`, `Remove ${ch}`),
  emptySlot: () => L('Casella vuota', 'Empty box'),
  itWas: () => L('Era ', 'It was '),
  revealLetter: () => L('Rivela una lettera', 'Reveal a letter'),
  clear: () => L('Cancella', 'Clear'),
  skipQuestion: () => L('Salta la domanda', 'Skip question'),
  skip: () => L('Salta', 'Skip'),
  placeValue: (nameOk: boolean, nameP: number, max: number) => L(
    `${nameOk ? `${nameP} punti per il nome. ` : 'Nome sbagliato. '}La posizione vale fino a ${max} punti.`,
    `${nameOk ? `${nameP} points for the name. ` : 'Wrong name. '}The location is worth up to ${max} points.`),
  right: () => L('Giusto! ', 'Right! '),
  nowTapWhere: () => L('Ora tocca dove si trova ', 'Now tap where it is: '),
  showArea: () => L("Mostra l'area", 'Show the area'),
  // esito
  exact: () => L('Esatto!', 'Correct!'),
  thatIs: (n: string) => L(`Quello è ${n}`, `That is ${n}`),
  offTarget: () => L('Fuori bersaglio', 'Off target'),
  skipped: () => L('Domanda saltata', 'Question skipped'),
  perfect: () => L('Perfetto!', 'Perfect!'),
  veryGood: () => L('Molto bene', 'Very good'),
  nameOkFar: () => L('Nome giusto, posizione lontana', 'Right name, wrong place'),
  toReview: () => L('Da ripassare', 'One to review'),
  kmFromBorder: (km: string) => L(`Eri a ${km} dal confine.`, `You were ${km} from its border.`),
  nameDistance: (ok: boolean, km: string) => L(`Nome ${ok ? 'giusto' : 'sbagliato'} · distanza ${km}.`, `${ok ? 'Right' : 'Wrong'} name · ${km} away.`),
  capitalSeeNote: () => L('Capitale: vedi nota', 'Capital: see note'),
  capital: (n: string) => L(`Capitale: ${n}`, `Capital: ${n}`),
  km: (km: number) => (km < 1 ? L('meno di 1 km', 'less than 1 km') : `${fmt(Math.round(km))} km`),
  // confini
  routeAsk: () => L(['Da ', ' a '], ['From ', ' to ']),
  routeHint: (n: number, v: number) => L(`Bastano ${n} stati in mezzo. Ora vale fino a ${v} punti.`, `${n} countries in between are enough. Now worth up to ${v} points.`),
  noBorder: (a: string, b: string, cost: number) => L(`${a} non confina con ${b} (via terra). −${cost}`, `${a} does not share a land border with ${b}. −${cost}`),
  nextStep: () => L('Prossimo passo', 'Next step'),
  undo: () => L('Annulla', 'Undo'),
  showRoute: () => L('Mostra la strada', 'Show the route'),
  routeShown: () => L('Ecco la strada', "Here's the route"),
  routePerfect: () => L('Percorso perfetto!', 'Perfect route!'),
  arrived: () => L('Arrivato!', 'You made it!'),
  yourRoute: (n: number) => L(`Il tuo percorso (${plural(n, 'stato', 'stati')} in mezzo): `, `Your route (${plural(n, 'country', 'countries')} in between): `),
  shortest: (n: number) => L(`Il più breve (${n} in mezzo): `, `The shortest (${n} in between): `),
  mistakes: (e: number, a: number) => [
    e ? L(`${plural(e, 'tentativo', 'tentativi')} senza confine`, `${plural(e, 'try', 'tries')} with no border`) : '',
    a ? L(plural(a, 'aiuto', 'aiuti'), plural(a, 'hint', 'hints')) : '',
  ].filter(Boolean).join(' · '),
  bordersSource: () => L('Confini terrestri da Natural Earth, verificati con Wikidata.', 'Land borders from Natural Earth, checked against Wikidata.'),
  // chi ne ha di più
  or: (a: string, b: string) => L(`${a} o ${b}`, `${a} or ${b}`),
  noItIs: (n: string) => L(`No, è ${n}`, `No, it's ${n}`),
  times: (n: string, x: string) => L(`${n} ne ha circa ${x} volte tanto.`, `${n} has about ${x} times as much.`),
  years: (a: string, ya: number, b: string, yb: number) => (ya === yb ? L(`dato ${ya}`, `${ya} data`) : L(`dati ${a} ${ya}, ${b} ${yb}`, `data: ${a} ${ya}, ${b} ${yb}`)),
  statSource: (ind: string, years: string, fonte: string, lic: string) => L(`${ind}, ${years}. Fonte: ${fonte} (${lic}).`, `${ind}, ${years}. Source: ${fonte.replace('Banca Mondiale', 'World Bank')} (${lic}).`),
  // i tuoi risultati
  stats: {
    title: () => L('I tuoi risultati', 'Your results'),
    gamesCount: (n: number) => L(plural(n, 'partita', 'partite'), plural(n, 'game', 'games')),
    empty: () => L('Gioca una partita: qui vedrai lo storico, i progressi e gli stati dove sbagli di più.', 'Play a game: this is where you will see your history, progress and the countries you miss most.'),
    games: () => L('Partite', 'Games'),
    accuracy: () => L('Risposte giuste', 'Correct answers'),
    streak: () => L('Giorni di fila', 'Day streak'),
    known: () => L('Stati indovinati', 'Countries found'),
    trend: () => L('Andamento', 'Progress'),
    trendAria: (n: number) => L(`Punteggio delle ultime ${n} partite`, `Score of the last ${n} games`),
    trendNote: (n: number) => L(`Ultime ${n} partite, punteggio in % del massimo. Tocca una barra per i dettagli.`, `Last ${n} games, score as % of the maximum. Tap a bar for details.`),
    byGame: () => L('Per gioco', 'By game'),
    avg: () => L('Media', 'Average'),
    best: () => L('Migliore', 'Best'),
    missCountries: () => L('Stati che sbagli di più', 'Countries you miss most'),
    missOf: (e: number, n: number) => L(`${e} su ${n}`, `${e} of ${n}`),
    confusions: () => L('Li confondi con…', 'You mix them up'),
    confusion: (a: string, b: string) => L(`Cerchi ${a}, tocchi ${b}`, `Looking for ${a}, you tap ${b}`),
    missCapitals: () => L('Capitali che sbagli di più', 'Capitals you miss most'),
    medianKm: (km: string) => L(`Quando indovini il nome, metti la capitale in media (mediana) a ${km}.`, `When you get the name right, you place the capital ${km} away (median).`),
    perfectRoutes: (p: string) => L(`Percorsi più brevi trovati: ${p}.`, `Shortest routes found: ${p}.`),
    indicators: () => L('Chi ne ha di più? per tipo di dato', 'Who has more? by type of data'),
    recent: () => L('Ultime partite', 'Recent games'),
    saveTitle: () => L('Salva i progressi', 'Save your progress'),
    saveNote: () => L('I risultati restano in questo browser. Esportali in un file per tenerne una copia o per portarli su un altro dispositivo.', 'Your results stay in this browser. Export them to a file to keep a copy or move them to another device.'),
    export: () => L('Esporta file', 'Export file'),
    import: () => L('Importa file', 'Import file'),
    imported: () => L('Progressi importati e uniti a quelli che avevi.', 'Progress imported and merged with what you had.'),
    importFailed: () => L('Questo file non sembra un salvataggio di Atlante.', 'This file does not look like an Atlante save.'),
  },
  account: {
    title: () => L('Account', 'Account'),
    why: () => L('Accedi per salvare i progressi online e ritrovarli su tutti i tuoi dispositivi.', 'Sign in to save your progress online and find it on all your devices.'),
    email: () => L('Email', 'Email'),
    password: () => L('Password (almeno 8 caratteri)', 'Password (at least 8 characters)'),
    signIn: () => L('Accedi', 'Sign in'),
    signUp: () => L('Crea account', 'Create account'),
    signOut: () => L('Esci', 'Sign out'),
    signedIn: () => L('Sei dentro come ', 'Signed in as '),
    synced: (t: string) => L(`Progressi salvati online alle ${t}.`, `Progress saved online at ${t}.`),
    syncing: () => L('Salvo i progressi online…', 'Saving your progress online…'),
    syncError: () => L('Non riesco a salvare online: riprovo alla prossima partita. In questo browser è tutto salvato.', "Couldn't save online: I'll retry after your next game. Everything is saved in this browser."),
    checkEmail: (e: string) => L(`Ti ho mandato un'email a ${e}: apri il link per confermare, poi accedi.`, `We sent an email to ${e}: open the link to confirm, then sign in.`),
    error: (m: string) => L(
      /invalid login/i.test(m) ? 'Email o password sbagliate.' : /already registered/i.test(m) ? 'Esiste già un account con questa email: accedi.' : /not confirmed/i.test(m) ? "Conferma prima l'email con il link che ti abbiamo mandato." : /fetch|network/i.test(m) ? 'Connessione non riuscita: controlla la rete e riprova.' : `Errore: ${m}`,
      /invalid login/i.test(m) ? 'Wrong email or password.' : /already registered/i.test(m) ? 'An account with this email already exists: sign in.' : /not confirmed/i.test(m) ? 'Please confirm your email with the link we sent first.' : /fetch|network/i.test(m) ? 'Connection failed: check your network and try again.' : `Error: ${m}`),
  },
  // fine
  newRecord: () => L('Nuovo record!', 'New record!'),
  copied: () => L('Copiato!', 'Copied!'),
  copyFailed: () => L('Copia non riuscita', 'Copy failed'),
  share: () => L('Condividi', 'Share'),
  playAgain: () => L('Gioca ancora', 'Play again'),
  menu: () => L('Menu', 'Menu'),
  loading: () => L('Carico la mappa…', 'Loading the map…'),
  loadError: (m: string) => L(`Errore nel caricamento dei dati: ${m}`, `Could not load the data: ${m}`),
};
