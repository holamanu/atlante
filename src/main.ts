import './style.css';
import { capitalName, capitalNote, capitalPrimary, cityName, loadData, type Country, type CountryFeature, type GameData } from './data';
import { formatKm } from './geo';
import {
  DAILY_ROUNDS, HELP, candidates, dailyQuestions, hintArea, letterTiles, makeQuestions,
  scoreCapital, scoreState, shareText, skipped, square, type Answer, type Mode, type Question,
} from './game';
import { Globe } from './globe';
import { ROUTE_COST, ROUTE_ROUNDS, borderOf, makeRoutes, scoreRoute, shortestPath, type Borders, type Route } from './borders';
import { DUEL_ROUNDS, INDICATORS, makeDuels, winner, type Duel, type StatsFile } from './stats';
import { PAST_MIN, didYouKnow, makePast, oldNameLabel, pastPool, setStoria, type PastQuestion, type StoriaFile } from './past';
import { addGame, computeStats, exportFile, importFile, type Turno } from './history';
import { accountConfigured, initAccount, schedulePush, signIn, signOut, signUp, type AccountState } from './account';
import { icon } from './icons';
import { MapView } from './map';
import { loadProgress, mastery, recordAnswer, saveProgress } from './progress';
import { REGIONS, regionByName } from './regions';
import { todayKey } from './rng';
import { T, continentLabel, fmt, lang, locale, setLang, type Lang } from './i18n';

const app = document.getElementById('app')!;
const panel = document.getElementById('panel')!;
const hud = document.getElementById('hud')!;

let data: GameData;
let borders: Borders;
let stats: StatsFile;
let map: MapView;
let globe: Globe;
let progress = loadProgress();
let account: AccountState = { email: null, sync: 'off', lastSync: null };
/** Salva in questo browser e, se c'è un account, anche online. */
function persist() {
  saveProgress(progress);
  schedulePush(progress);
}
const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* niente salvataggio */ } },
};
let continente: string | null = regionByName(store.get('atlante.continente'))?.nome ?? null;

function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, any> = {}, ...children: (Node | string | null | undefined | false)[]) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) el.setAttribute(k, String(v));
  }
  for (const c of children) if (c) el.append(c);
  return el;
}

const vibrate = (ms: number | number[]) => navigator.vibrate?.(ms);
const flag = (c: Country, cls = 'flag') => h('img', { class: cls, src: `./flags/${c.iso2}.svg`, alt: T.flagAlt(c.nome), loading: 'lazy', draggable: 'false' });
const regionIds = () => (continente ? new Set(data.playable.filter((c) => c.continente === continente).map((c) => c.id)) : null);

function sourceLine() {
  return h('p', { class: 'source' }, T.source(data.meta.fonte, data.meta.versione.replace(/^v/, ''), data.meta.bandiere ?? 'flag-icons'));
}

// ---------- Globo e schermata iniziale ----------
let palette: Record<string, string> = {};
function readPalette() {
  const css = getComputedStyle(app);
  for (const k of ['--land', '--land-dim', '--accent', '--g1', '--g2', '--g3']) palette[k] = css.getPropertyValue(k).trim();
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => readPalette());

function globeFill(f: CountryFeature) {
  const id = f.properties.id;
  const c = data.byId.get(id);
  const inRegion = !continente || c?.continente === continente;
  const m = f.properties.gioca ? mastery(progress, id) : 0;
  if (m && inRegion) return palette[`--g${m}`];
  if (continente && inRegion && f.properties.gioca) return palette['--accent'];
  return palette[inRegion ? '--land' : '--land-dim'];
}

function setView(v: 'home' | 'game') {
  app.dataset.view = v;
  if (v === 'home') globe.start();
  else globe.stop();
}

function selectContinent(c: string | null) {
  continente = c;
  store.set('atlante.continente', c ?? '');
  const r = regionByName(c);
  globe.focusView(r ? { lon: r.lon, lat: r.lat, zoom: r.zoom } : null);
  showHome(false);
}

function showHome(refocus = true) {
  setView('home');
  hud.hidden = true;
  map.setTapHandler(null);
  if (refocus) { const r = regionByName(continente); globe.focusView(r ? { lon: r.lon, lat: r.lat, zoom: r.zoom } : null); }
  globe.setPickHandler((f) => {
    const c = data.byId.get(f.properties.id);
    if (c && REGIONS.some((r) => r.nome === c.continente)) selectContinent(c.continente === continente ? null : c.continente);
  });

  const pool = data.playable.filter((c) => !continente || c.continente === continente);
  const known = pool.filter((c) => mastery(progress, c.id) > 0).length;
  const day = todayKey();
  const doneToday = progress.giornaliere[day];
  const pct = pool.length ? known / pool.length : 0;

  panel.className = 'sheet home';
  panel.replaceChildren(
    h('div', { class: 'top' },
      h('div', {}, h('h1', {}, 'Atlante'), h('p', { class: 'tagline' }, T.tagline())),
      h('button', { class: 'ring', style: `--p:${pct}`, title: T.ringTitle(), 'aria-label': T.stats.title(), onclick: () => showStats() },
        h('strong', {}, String(known)), h('span', {}, `/${pool.length}`))),
    h('div', { class: 'chips', role: 'radiogroup', 'aria-label': T.zone() },
      ...[null, ...REGIONS.map((r) => r.nome)].map((n) => h('button', {
        class: 'chip' + (n === continente ? ' on' : ''), role: 'radio', 'aria-checked': String(n === continente),
        onclick: () => selectContinent(n),
      }, continentLabel(n)))),
    h('button', { class: 'daily', onclick: () => startGame('giornaliera') },
      icon('daily'),
      h('span', { class: 'txt' },
        h('span', { class: 'title' }, T.daily()),
        h('span', { class: 'sub' }, doneToday != null ? T.dailyDone(doneToday, DAILY_ROUNDS * 100) : T.dailyNew(DAILY_ROUNDS))),
      icon('chevron')),
    h('div', { class: 'modes' },
      modeRow('stato', T.modeSub.stato()),
      modeRow('capitale', T.modeSub.capitale()),
      modeRow('confini', routesOk() ? T.modeSub.confini() : T.modeSub.confiniOff(), !routesOk()),
      modeRow('chi', T.modeSub.chi()),
      modeRow('storia', pastOk() ? T.modeSub.storia() : T.modeSub.storiaOff(), !pastOk())),
    h('button', { class: 'stats-entry', onclick: () => showStats() }, icon('trend'),
      h('span', {}, T.stats.title()), h('span', { class: 'n' }, account.email ?? (progress.partite.length ? T.stats.gamesCount(progress.partite.length) : (accountConfigured() ? T.account.title() : ''))), icon('chevron')),
    h('div', { class: 'foot' }, sourceLine(), langSwitch()),
  );
}

type Kind = Mode | 'confini' | 'chi' | 'storia';
const kindLabel = (k: Kind) => T.mode[k]();

/** Interruttore IT / EN nel menu. */
function langSwitch() {
  const opt = (l: Lang, label: string) => h('button', {
    class: l === lang ? 'on' : '', role: 'radio', 'aria-checked': String(l === lang), lang: l,
    onclick: () => { if (l !== lang) { setLang(l); showHome(false); } },
  }, label);
  return h('div', { class: 'seg lang', role: 'radiogroup', 'aria-label': T.language() }, opt('it', 'IT'), opt('en', 'EN'));
}
const pastOk = () => pastPool(data, continente).length >= PAST_MIN;
const routesOk = () => makeRoutes(data, borders, continente).length >= ROUTE_ROUNDS;

function modeRow(mode: Kind, sub: string, disabled = false) {
  const best = progress.record[`${mode}:${continente ?? 'mondo'}`];
  return h('button', { class: `mode mode-${mode}`, disabled, onclick: () => startGame(mode) },
    icon(mode),
    h('span', { class: 'txt' }, h('span', { class: 'title' }, kindLabel(mode)), h('span', { class: 'sub' }, sub)),
    best != null ? h('span', { class: 'best' }, String(best)) : null,
    icon('chevron'));
}

// ---------- Partita ----------
/** Esito di un turno, per il riepilogo finale (vale per tutti i giochi). */
interface Result { country: Country; label: string; points: number }
interface Session {
  kind: Kind | 'giornaliera'; n: number; i: number; results: Result[]; turni: Turno[];
  questions: Question[]; answers: Answer[]; routes: Route[]; duels: Duel[]; past: PastQuestion[];
}
let session: Session;

function startGame(kind: Kind | 'giornaliera') {
  const base = { kind, i: 0, results: [], turni: [], questions: [], answers: [], routes: [], duels: [], past: [] };
  if (kind === 'confini') session = { ...base, routes: makeRoutes(data, borders, continente), n: ROUTE_ROUNDS };
  else if (kind === 'chi') session = { ...base, duels: makeDuels(data, stats, continente), n: DUEL_ROUNDS };
  else if (kind === 'storia') { const past = makePast(data, continente); session = { ...base, past, n: past.length }; }
  else {
    const questions = kind === 'giornaliera' ? dailyQuestions(data) : makeQuestions(data, kind, continente);
    session = { ...base, questions, n: questions.length };
  }
  session.n = Math.min(session.n, session.routes.length || session.duels.length || session.past.length || session.questions.length);
  setView('game');
  next();
}

function next() {
  if (session.kind === 'confini') askRoute(session.routes[session.i]);
  else if (session.kind === 'chi') askDuel(session.duels[session.i]);
  else if (session.kind === 'storia') askPast(session.past[session.i]);
  else ask();
}

/** Pulsante "Avanti" / "Vedi il risultato" in fondo alla scheda dell'esito. */
function nextButton() {
  const isLast = session.i >= session.n - 1;
  return h('button', { class: 'primary', onclick: () => { if (isLast) finish(); else { session.i++; next(); } } }, isLast ? T.seeResult() : T.next());
}

function showCard(card: HTMLElement) {
  panel.className = 'sheet answer';
  panel.replaceChildren(card);
  card.querySelector<HTMLButtonElement>('button.primary')?.focus({ preventScroll: true });
}

function updateHud() {
  const total = session.results.reduce((s, a) => s + a.points, 0);
  hud.hidden = false;
  hud.replaceChildren(
    h('button', { class: 'icon-btn', 'aria-label': T.back(), onclick: () => showHome() }, icon('close')),
    h('span', { class: 'round' }, `${Math.min(session.i + 1, session.n)}/${session.n}`),
    h('span', { class: 'dots-row' }, ...Array.from({ length: session.n }, (_, j) => h('i', { class: j < session.results.length ? 'done ' + cls(session.results[j]) : j === session.i ? 'now' : '' }))),
    h('span', { class: 'score' }, `${total}`),
  );
}

const cls = (a: { points: number }) => (a.points >= 80 ? 'good' : a.points >= 40 ? 'ok' : 'bad');
const inRegionGame = () => continente && session.kind !== 'giornaliera';

function frameGame() {
  map.highlight(inRegionGame() ? regionIds() : null);
  const r = inRegionGame() ? regionByName(continente) : null;
  if (r) map.focusBox(r.box);
  else map.focus(null);
}

function ask() {
  const q = session.questions[session.i];
  map.clearMarks();
  updateHud();
  panel.className = 'sheet prompt';
  if (q.mode === 'stato') {
    frameGame();
    const helps = mapHelps(q.country);
    panel.replaceChildren(
      h('div', { class: 'ask-row' }, flag(q.country, 'flag big'), h('p', { class: 'ask' }, T.find(), h('strong', {}, q.country.nome))),
      helps.value, helps.row);
    map.setTapHandler((p, c) => answer(scoreState(q, c, p, helps.penalita())));
  } else if (q.mode === 'capitale') {
    map.highlight(null);
    map.mark(q.country.id, 'target');
    map.focus([q.country.feature], 14);
    map.setTapHandler(null);
    askCapitalName(q);
  }
}

/** Aiuti per i giochi in cui si tocca uno stato: zona e 4 candidati. */
function mapHelps(target: Country) {
  let penalita = 0;
  const value = h('p', { class: 'hint' }, T.tapCountry());
  const used = () => (value.textContent = T.worthUpTo(100 - penalita));
  const zona = helpBtn(T.helpZone(), HELP.zona, () => {
    const ids = data.playable.filter((c) => c.regione === target.regione);
    map.highlight(new Set(ids.map((c) => c.id)));
    map.focusPoints(ids.map((c) => c.centroid), 10, true, 0.7);
    value.before(h('p', { class: 'clue' }, T.itIsIn(), h('strong', {}, target.regione)));
    penalita += HELP.zona;
    used();
  });
  const cand = helpBtn(T.helpCandidates(), HELP.candidati, () => {
    const cs = candidates(data, target);
    map.highlight(new Set(cs.map((c) => c.id)));
    map.focusPoints(cs.map((c) => c.centroid), 10, true, 0.6);
    zona.disabled = true;
    penalita += HELP.candidati;
    used();
  });
  return { value, row: h('div', { class: 'helps' }, zona, cand), penalita: () => penalita };
}

/** Riga "Lo sapevi?" con una chicca storica verificata. */
function dykLine(iso: string, skipOldName = false) {
  const f = didYouKnow(iso, skipOldName);
  return f ? h('p', { class: 'dyk' }, h('strong', {}, T.didYouKnow()), f) : null;
}

// ---------- Com'era il mondo ----------
function askPast(q: PastQuestion) {
  map.clearMarks();
  updateHud();
  panel.className = 'sheet prompt';
  frameGame();
  const helps = mapHelps(q.country);
  panel.replaceChildren(
    h('p', { class: 'ask past-q' }, T.past.ask(), '…', h('strong', { class: 'old-name' }, oldNameLabel(q.name)), h('span', { class: 'until' }, T.past.until(q.name.fino))),
    helps.value, helps.row);
  map.setTapHandler((p, c) => pastAnswer(q, scoreState({ mode: 'stato', country: q.country }, c, p, helps.penalita())));
}

function pastAnswer(q: PastQuestion, a: Answer) {
  map.setTapHandler(null);
  const c = q.country;
  session.results.push({ country: c, label: `${oldNameLabel(q.name)} → ${c.nome}`, points: a.points });
  session.turni.push({
    m: 'storia', id: c.id, p: a.points, ok: a.correct,
    tocco: a.tapped && a.tapped.id !== c.id ? a.tapped.id : undefined,
    km: a.km != null && Number.isFinite(a.km) ? Math.round(a.km) : undefined,
  });
  persist();
  vibrate(a.correct ? 15 : [30, 40, 30]);
  map.mark(c.id, 'right');
  if (a.tapped && a.tapped.id !== c.id) map.mark(a.tapped.id, 'wrong');
  if (!a.correct && a.tapPoint) map.pin(a.tapPoint, 'tap');
  map.focus(a.tapped && !a.correct ? [c.feature, a.tapped.feature] : [c.feature], 6);
  updateHud();
  const headline = a.correct ? T.exact() : a.tapped ? T.thatIs(a.tapped.nome) : T.offTarget();
  showCard(h('div', { class: 'card' },
    h('div', { class: `result ${cls(a)}` }, h('span', {}, headline), h('span', { class: 'pts' }, `+${a.points}`)),
    !a.correct && a.km != null ? h('p', { class: 'fact' }, T.kmFromBorder(formatKm(a.km))) : null,
    h('div', { class: 'country-line' }, flag(c), h('p', {}, h('strong', {}, c.nome), h('br'), T.past.was(oldNameLabel(q.name), q.name.fino))),
    dykLine(c.id, true),
    nextButton()));
}

/** Pulsante d'aiuto: si usa una volta, toglie punti. */
function helpBtn(label: string, cost: number, use: () => void) {
  const b = h('button', { class: 'help', onclick: () => { b.disabled = true; use(); } }, icon('bulb'), `${label} · −${cost}`);
  return b;
}

// Capitali, passo 1: indovinare il nome
function askCapitalName(q: Question) {
  const right = capitalPrimary(q.country);
  const head = h('div', { class: 'ask-row' }, flag(q.country, 'flag big'),
    h('p', { class: 'ask' }, T.whatCapital(), h('strong', {}, q.country.nome), '?'));
  let revealed = 0;
  const value = h('p', { class: 'hint' });
  const updValue = () => (value.textContent = T.nameWorth(puntiNome()));
  const puntiNome = () => Math.max(10, 50 - revealed * HELP.lettera);
  const done = (ok: boolean) => {
    vibrate(ok ? 15 : [30, 40, 30]);
    setTimeout(() => askCapitalPlace(q, ok, ok ? puntiNome() : 0), ok ? 600 : 1300);
  };

  // Anagramma: tocca le lettere nell'ordine giusto
  const { slots, tiles } = letterTiles(right);
  const target = [...right.toLocaleUpperCase('it-IT')];
  const filled: (number | null)[] = slots.map(() => null); // indice della tessera usata in ogni casella
  const locked = new Set<number>(); // caselle rivelate dall'aiuto
  const slotRow = h('div', { class: 'slots', 'aria-live': 'polite' });
  const tileRow = h('div', { class: 'tiles' });
  const open = () => slots.map((s, i) => i).filter((i) => slots[i] === null && !locked.has(i));
  // Le parole non si spezzano a metà riga; le caselle si stringono se la parola è lunga
  slotRow.style.setProperty('--n', String(Math.max(...right.split(' ').map((w) => [...w].length))));
  const render = () => {
    const words: HTMLElement[] = [h('span', { class: 'word' })];
    slots.forEach((fixed, i) => {
      if (fixed === ' ') { words.push(h('span', { class: 'word' })); return; }
      const t = filled[i];
      words.at(-1)!.append(fixed !== null ? h('span', { class: 'fixed' }, fixed)
        : locked.has(i) ? h('span', { class: 'fixed hinted' }, tiles[t!])
        : h('button', {
          class: 'slot' + (t != null ? ' full' : ''), 'aria-label': t != null ? T.removeLetter(tiles[t]) : T.emptySlot(),
          onclick: () => { if (t != null) { filled[i] = null; render(); } },
        }, t != null ? tiles[t] : ''));
    });
    slotRow.replaceChildren(...words);
    const used = new Set(filled.filter((x) => x != null));
    tileRow.replaceChildren(...tiles.map((ch, ti) => h('button', {
      class: 'tile', disabled: used.has(ti),
      onclick: () => {
        const i = filled.findIndex((x, k) => x == null && slots[k] === null);
        if (i < 0) return;
        filled[i] = ti;
        render();
        if (filled.every((x, k) => x != null || slots[k] !== null)) check();
      },
    }, ch)));
  };
  const check = () => {
    const guess = slots.map((s, i) => s ?? tiles[filled[i]!]).join('');
    const ok = guess === right.toLocaleUpperCase('it-IT');
    slotRow.classList.add(ok ? 'right' : 'wrong');
    panel.querySelectorAll('button').forEach((b) => ((b as HTMLButtonElement).disabled = true));
    if (!ok) panel.append(h('p', { class: 'reveal' }, T.itWas(), h('strong', {}, right)));
    done(ok);
  };
  // Aiuto: mette al suo posto la prossima lettera (libera prima le caselle non bloccate)
  const reveal = () => {
    for (const i of open()) filled[i] = null;
    const i = open()[0];
    const ti = tiles.findIndex((ch, k) => ch === target[i] && !filled.includes(k));
    filled[i] = ti;
    locked.add(i);
    revealed++;
    updValue();
    render();
    if (open().length > 1) letterBtn.disabled = false;
  };
  const letterBtn = helpBtn(T.revealLetter(), HELP.lettera, reveal);
  if (open().length <= 1) letterBtn.disabled = true;
  updValue();
  render();
  panel.replaceChildren(head, slotRow, tileRow, value,
    h('div', { class: 'helps' }, letterBtn),
    h('div', { class: 'row small' },
      h('button', { class: 'ghost', onclick: () => { for (const i of open()) filled[i] = null; render(); } }, T.clear()),
      h('button', { class: 'ghost', onclick: () => answer(skipped(q)) }, T.skipQuestion())));
}

// Capitali, passo 2: posizionarla sulla mappa
function askCapitalPlace(q: Question, nomeGiusto: boolean, puntiNome: number) {
  const name = capitalPrimary(q.country);
  let penalita = 0;
  const value = h('p', { class: 'hint' });
  const upd = () => (value.textContent = T.placeValue(nomeGiusto, puntiNome, 50 - penalita));
  upd();
  panel.className = 'sheet prompt';
  panel.replaceChildren(
    h('div', { class: 'ask-row' }, flag(q.country, 'flag big'),
      h('p', { class: 'ask' }, nomeGiusto ? T.right() : '', T.nowTapWhere(), h('strong', {}, name))),
    value,
    h('div', { class: 'helps' }, helpBtn(T.showArea(), HELP.area, () => {
      const c = q.country.capitale!.citta![0];
      const area = hintArea([c.lon, c.lat]);
      map.hintCircle(area.center, area.rKm);
      const r = area.rKm * 1.3;
      const dLat = r / 111, dLon = r / (111 * Math.max(0.2, Math.cos((area.center[1] * Math.PI) / 180)));
      map.focusPoints([[area.center[0] - dLon, area.center[1] - dLat], [area.center[0] + dLon, area.center[1] + dLat]], 30);
      penalita += HELP.area;
      upd();
    })),
    h('div', { class: 'row small' }, h('button', { class: 'ghost', onclick: () => answer({ ...skipped(q), nomeGiusto, points: nomeGiusto ? puntiNome : 0 }) }, T.skip())));
  map.setTapHandler((p) => answer(scoreCapital(q, p, nomeGiusto, puntiNome, penalita)));
}

function answer(a: Answer) {
  map.setTapHandler(null);
  session.answers.push(a);
  session.results.push({ country: a.question.country, label: a.question.country.nome, points: a.points });
  session.turni.push({
    m: a.question.mode, id: a.question.country.id, p: a.points, ok: a.correct,
    tocco: a.tapped && a.tapped.id !== a.question.country.id ? a.tapped.id : undefined,
    km: a.km != null && Number.isFinite(a.km) ? Math.round(a.km) : undefined, nome: a.nomeGiusto, saltata: a.saltata || undefined,
  });
  recordAnswer(progress, a);
  persist();
  vibrate(a.correct ? 15 : [30, 40, 30]);
  const q = a.question;
  const c = q.country;

  map.mark(c.id, 'target', false);
  map.mark(c.id, 'right');
  if (a.tapped && a.tapped.id !== c.id) map.mark(a.tapped.id, 'wrong');

  let headline: string;
  if (q.mode === 'stato') {
    headline = a.correct ? T.exact() : a.tapped ? T.thatIs(a.tapped.nome) : T.offTarget();
    if (!a.correct && a.tapPoint) map.pin(a.tapPoint, 'tap');
    map.focus(a.tapped && !a.correct ? [c.feature, a.tapped.feature] : [c.feature], 6);
  } else {
    headline = a.saltata ? T.skipped() : a.points >= 95 ? T.perfect() : a.correct ? T.veryGood() : a.nomeGiusto ? T.nameOkFar() : T.toReview();
    const cities = c.capitale!.citta!.map((x) => [x.lon, x.lat] as [number, number]);
    for (const city of c.capitale!.citta!) map.pin([city.lon, city.lat], 'capital', c.capitale!.citta!.length === 1 ? capitalName(c) : cityName(city));
    if (a.tapPoint) map.pin(a.tapPoint, 'tap', undefined, a.nearestCapital);
    map.focusPoints(a.tapPoint ? [a.tapPoint, ...cities] : cities);
  }
  updateHud();

  const facts: (string | Node)[] = [];
  if (q.mode === 'stato' && !a.correct && a.km != null) facts.push(T.kmFromBorder(formatKm(a.km)));
  if (q.mode === 'capitale' && a.km != null) facts.push(T.nameDistance(!!a.nomeGiusto, formatKm(a.km)));
  const capLine = c.capitale?.escludi ? T.capitalSeeNote() : T.capital(capitalName(c));

  const card = h('div', { class: 'card' },
    h('div', { class: `result ${cls(a)}` }, h('span', {}, headline), h('span', { class: 'pts' }, `+${a.points}`)),
    facts.length ? h('p', { class: 'fact' }, ...facts) : null,
    h('div', { class: 'country-line' }, flag(c), h('p', {}, h('strong', {}, c.nome), h('br'), `${c.regione} · ${capLine}`)),
    c.capitale?.nota && (q.mode === 'capitale' || c.capitale.escludi) ? h('p', { class: 'note' }, capitalNote(c)!) : null,
    dykLine(c.id),
    nextButton(),
  );
  showCard(card);
}

// ---------- Di confine in confine ----------
function askRoute(route: Route) {
  const { from, to } = route;
  const chain: string[] = []; // stati attraversati, in ordine
  let errori = 0, aiuti = 0;
  map.clearMarks();
  map.highlight(null);
  updateHud();
  map.mark(from.id, 'start');
  map.mark(to.id, 'goal');
  const best = shortestPath(borders, from.id, to.id)!;
  map.focus(best.map((id) => data.byId.get(id)!.feature), 8);

  const last = () => chain.at(-1) ?? from.id;
  const name = (id: string) => data.byId.get(id)!.nome;
  const msg = h('p', { class: 'hint', 'aria-live': 'polite' });
  const trail = h('div', { class: 'trail' });
  const value = () => scoreRoute(route.ottimo, Math.max(chain.length, route.ottimo), errori, aiuti);
  const render = (text?: string, bad = false) => {
    trail.replaceChildren(
      h('span', { class: 'step start' }, from.nome),
      ...chain.map((id) => h('span', { class: 'step' }, name(id))),
      h('span', { class: 'step goal' + (chain.length ? '' : ' far') }, to.nome));
    msg.className = bad ? 'hint bad' : 'hint';
    msg.textContent = text ?? T.routeHint(route.ottimo, value());
    undo.disabled = !chain.length;
  };
  const add = (id: string) => {
    if (id === to.id) return done(false);
    chain.push(id);
    map.mark(id, 'path');
    vibrate(10);
    render();
  };
  const tap = (c: Country | undefined) => {
    if (!c) return;
    const k = chain.indexOf(c.id);
    if (c.id === from.id || k >= 0) { // torna indietro fino a lì
      for (const id of chain.splice(k + 1)) map.mark(id, 'path', false);
      return render();
    }
    if (borderOf(borders, last(), c.id)) return add(c.id);
    errori++;
    vibrate([30, 40, 30]);
    map.mark(c.id, 'wrong');
    setTimeout(() => map.mark(c.id, 'wrong', false), 700);
    render(T.noBorder(c.nome, name(last()), ROUTE_COST.errore), true);
  };
  const undo = h('button', { class: 'ghost', onclick: () => { const id = chain.pop(); if (id) map.mark(id, 'path', false); render(); } }, T.undo());
  const helpNext = h('button', { class: 'help', onclick: () => {
    aiuti++;
    add(shortestPath(borders, last(), to.id)![1]);
  } }, icon('bulb'), `${T.nextStep()} · −${ROUTE_COST.aiuto}`);

  const done = (resa: boolean) => {
    map.setTapHandler(null);
    const points = resa ? 0 : scoreRoute(route.ottimo, chain.length, errori, aiuti);
    session.results.push({ country: from, label: `${from.nome} → ${to.nome}`, points });
    session.turni.push({ m: 'confini', id: from.id, a: to.id, p: points, ok: !resa, extra: resa ? undefined : chain.length - route.ottimo, errori, aiuti, resa: resa || undefined });
    vibrate(points >= 80 ? 15 : [30, 40, 30]);
    const mine = [from.id, ...chain, to.id];
    const optimal = !resa && chain.length === route.ottimo;
    const shown = optimal ? mine : best;
    for (const id of chain) map.mark(id, 'path', !optimal);
    for (const id of shown.slice(1, -1)) map.mark(id, 'right');
    map.focus([...new Set([...mine, ...shown])].map((id) => data.byId.get(id)!.feature), 8);
    updateHud();
    const line = (ids: string[]) => ids.map(name).join(' → ');
    showCard(h('div', { class: 'card' },
      h('div', { class: `result ${cls({ points })}` },
        h('span', {}, resa ? T.routeShown() : optimal ? T.routePerfect() : T.arrived()), h('span', { class: 'pts' }, `+${points}`)),
      !resa ? h('p', { class: 'fact' }, T.yourRoute(chain.length), h('strong', {}, line(mine))) : null,
      !optimal ? h('p', { class: 'fact' }, T.shortest(route.ottimo), h('strong', {}, line(best))) : null,
      errori || aiuti ? h('p', { class: 'hint' }, T.mistakes(errori, aiuti)) : null,
      h('p', { class: 'source' }, T.bordersSource()),
      nextButton()));
  };

  panel.className = 'sheet prompt';
  panel.replaceChildren(
    h('div', { class: 'ask-row route' }, flag(from, 'flag big'),
      h('p', { class: 'ask' }, T.routeAsk()[0], h('strong', {}, from.nome), T.routeAsk()[1], h('strong', {}, to.nome)), flag(to, 'flag big')),
    trail, msg,
    h('div', { class: 'helps' }, helpNext),
    h('div', { class: 'row small' }, undo, h('button', { class: 'ghost', onclick: () => done(true) }, T.showRoute())));
  render();
  map.setTapHandler((_, c) => tap(c));
}

// ---------- Chi ne ha di più? ----------
function askDuel(d: Duel) {
  map.clearMarks();
  map.highlight(null);
  map.setTapHandler(null);
  updateHud();
  map.mark(d.a.id, 'target');
  map.mark(d.b.id, 'target');
  map.focus([d.a.feature, d.b.feature], 10);
  const btn = (c: Country) => h('button', { class: 'duel-opt', onclick: () => pick(c) },
    flag(c, 'flag big'), h('span', { class: 'n' }, c.nome), h('span', { class: 'v' }));
  const ba = btn(d.a), bb = btn(d.b);
  const pick = (c: Country) => {
    const w = winner(d);
    const ok = c.id === w.id;
    const points = ok ? 100 : 0;
    session.results.push({ country: w, label: T.or(d.a.nome, d.b.nome), points });
    session.turni.push({ m: 'chi', id: w.id, a: (w.id === d.a.id ? d.b : d.a).id, p: points, ok, ind: d.ind.codice });
    vibrate(ok ? 15 : [30, 40, 30]);
    for (const [b, cc, v] of [[ba, d.a, d.va], [bb, d.b, d.vb]] as const) {
      b.disabled = true;
      b.classList.add(cc.id === w.id ? 'right' : cc.id === c.id ? 'wrong' : 'lose');
      b.querySelector('.v')!.textContent = d.ind.unita(v[0]);
    }
    map.mark(d.a.id, 'target', false); map.mark(d.b.id, 'target', false);
    map.mark(w.id, 'right');
    if (!ok) map.mark(c.id, 'wrong');
    updateHud();
    const [hi, lo] = d.va[0] > d.vb[0] ? [d.va[0], d.vb[0]] : [d.vb[0], d.va[0]];
    const volte = d.ind.multiplo && lo > 0 && hi / lo >= 2 ? T.times(w.nome, fmt(hi / lo, hi / lo < 10 ? 1 : 0)) : null;
    const anni = T.years(d.a.nome, d.va[1], d.b.nome, d.vb[1]);
    panel.append(h('div', { class: 'card duel-card' },
      h('div', { class: `result ${ok ? 'good' : 'bad'}` }, h('span', {}, ok ? T.exact() : T.noItIs(w.nome)), h('span', { class: 'pts' }, `+${points}`)),
      volte ? h('p', { class: 'fact' }, volte) : null,
      h('p', { class: 'source' }, T.statSource(d.ind.nome, anni, stats.fonte, stats.licenza)),
      nextButton()));
    panel.className = 'sheet answer';
    panel.querySelector<HTMLButtonElement>('button.primary')?.focus({ preventScroll: true });
  };
  panel.className = 'sheet prompt';
  panel.replaceChildren(h('p', { class: 'ask duel-q' }, d.ind.domanda), h('div', { class: 'duel' }, ba, bb));
}

function finish() {
  const total = session.results.reduce((s, a) => s + a.points, 0);
  const max = session.results.length * 100;
  const day = todayKey();
  let recordMsg = '';
  if (session.kind === 'giornaliera') {
    if (progress.giornaliere[day] == null) progress.giornaliere[day] = total;
  } else {
    const key = `${session.kind}:${continente ?? 'mondo'}`;
    if (total > (progress.record[key] ?? -1)) { progress.record[key] = total; recordMsg = T.newRecord(); }
  }
  addGame(progress, { t: new Date().toISOString(), gioco: session.kind, zona: session.kind === 'giornaliera' ? null : continente, punti: total, max, turni: session.turni });
  persist();
  map.clearMarks();
  map.highlight(null);
  for (const r of session.results) map.mark(r.country.id, r.points >= 40 ? 'right' : 'wrong');
  map.focus(session.results.map((r) => r.country.feature), 3);
  hud.hidden = true;

  const share = session.kind === 'giornaliera' ? shareText(day, session.answers) : null;
  panel.className = 'sheet end';
  panel.replaceChildren(
    h('p', { class: 'end-title' }, session.kind === 'giornaliera' ? T.daily() : kindLabel(session.kind)),
    h('p', { class: 'end-score' }, h('strong', {}, String(total)), ` / ${max}`),
    recordMsg ? h('p', { class: 'record' }, recordMsg) : '',
    h('p', { class: 'squares' }, session.results.map(square).join('')),
    h('ul', { class: 'recap' }, ...session.results.map((r) => h('li', {}, flag(r.country, 'flag tiny'), h('span', { class: 'n' }, r.label), h('span', { class: cls(r) }, `+${r.points}`)))),
    h('div', { class: 'row' },
      share ? h('button', { class: 'primary', onclick: async (e: Event) => {
        const btn = e.currentTarget as HTMLButtonElement;
        try {
          await navigator.share({ text: share });
        } catch (err) {
          if ((err as Error)?.name === 'AbortError') return; // condivisione annullata
          try { await navigator.clipboard.writeText(share); btn.textContent = T.copied(); } catch { btn.textContent = T.copyFailed(); }
        }
      } }, T.share()) : h('button', { class: 'primary', onclick: () => startGame(session.kind) }, T.playAgain()),
      h('button', { class: 'secondary', onclick: () => showHome() }, T.menu())),
    h('button', { class: 'ghost stats-link', onclick: () => showStats() }, icon('chi'), T.stats.title()),
  );
}



// ---------- Account ----------
function accountSection(): HTMLElement | null {
  if (!accountConfigured()) return null;
  const box = h('section', { id: 'account' }, h('h2', {}, T.account.title()));
  if (account.email) {
    const when = account.lastSync ? new Date(account.lastSync).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) : null;
    box.append(
      h('p', {}, T.account.signedIn(), h('strong', {}, account.email)),
      h('p', { class: 'hint' }, account.sync === 'error' ? T.account.syncError() : account.sync === 'saving' ? T.account.syncing() : when ? T.account.synced(when) : ''),
      h('button', { class: 'secondary', onclick: () => void signOut() }, T.account.signOut()));
    return box;
  }
  const email = h('input', { type: 'email', id: 'acc-email', autocomplete: 'email', placeholder: T.account.email(), required: true }) as HTMLInputElement;
  const pass = h('input', { type: 'password', id: 'acc-pass', autocomplete: 'current-password', placeholder: T.account.password(), minlength: '8', required: true }) as HTMLInputElement;
  const msg = h('p', { class: 'hint', 'aria-live': 'polite' }, T.account.why());
  const busy = (on: boolean) => box.querySelectorAll('button,input').forEach((x) => ((x as HTMLInputElement).disabled = on));
  const go = async (mode: 'in' | 'up') => {
    if (!email.reportValidity() || !pass.reportValidity()) return;
    busy(true);
    msg.className = 'hint';
    msg.textContent = '…';
    const r = mode === 'in' ? await signIn(email.value.trim(), pass.value) : await signUp(email.value.trim(), pass.value);
    busy(false);
    if (!r.ok) { msg.className = 'hint bad'; msg.textContent = T.account.error(r.message); return; }
    if (mode === 'up' && r.confirm) msg.textContent = T.account.checkEmail(email.value.trim());
  };
  const form = h('form', { class: 'acc-form', onsubmit: (e: Event) => { e.preventDefault(); void go('in'); } },
    email, pass,
    h('div', { class: 'row' },
      h('button', { class: 'primary', type: 'submit' }, T.account.signIn()),
      h('button', { class: 'secondary', type: 'button', onclick: () => void go('up') }, T.account.signUp())));
  box.append(msg, form);
  return box;
}

function onAccount(s: AccountState) {
  account = s;
  const old = document.getElementById('account');
  const fresh = accountSection();
  if (old && fresh) old.replaceWith(fresh);
  const tag = document.querySelector('.stats-entry .n');
  if (tag && account.email) tag.textContent = account.email;
}

// ---------- I tuoi risultati ----------
const percent = (x: number) => `${fmt(x * 100)}%`;
const gameLabel = (g: Kind | 'giornaliera') => (g === 'giornaliera' ? T.daily() : kindLabel(g));
const indName = (code: string) => INDICATORS.find((i) => i.codice === code)?.nome ?? code;

function showStats(note?: string) {
  setView('home');
  hud.hidden = true;
  map.setTapHandler(null);
  const st = computeStats(progress.partite);
  const known = data.playable.filter((c) => mastery(progress, c.id) > 0).length;
  const country = (id: string) => data.byId.get(id);
  const section = (title: string, ...body: (Node | null | false)[]) => h('section', {}, h('h2', {}, title), ...body);
  const tile = (value: string, label: string) => h('div', { class: 'kpi' }, h('strong', {}, value), h('span', {}, label));

  // andamento: una barra per partita, altezza = punteggio in % del massimo
  const trendInfo = h('p', { class: 'hint trend-info', 'aria-live': 'polite' }, T.stats.trendNote(st.andamento.length));
  const trend = () => {
    const w = 300, hgt = 90, n = st.andamento.length, gap = 2;
    const bw = Math.max(3, (w - gap * (n - 1)) / Math.max(n, 12));
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${w} ${hgt + 2}`);
    svg.setAttribute('class', 'trend');
    svg.setAttribute('preserveAspectRatio', 'xMinYMax meet');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', T.stats.trendAria(n));
    for (const y of [0.5, 1]) {
      const l = document.createElementNS(svgNS, 'line');
      l.setAttribute('x1', '0'); l.setAttribute('x2', String(w));
      l.setAttribute('y1', String(hgt - y * hgt + 1)); l.setAttribute('y2', String(hgt - y * hgt + 1));
      l.setAttribute('class', 'grid');
      svg.append(l);
    }
    st.andamento.forEach((g, i) => {
      const bh = Math.max(2, g.quota * hgt);
      const r = document.createElementNS(svgNS, 'rect');
      r.setAttribute('x', String(i * (bw + gap)));
      r.setAttribute('y', String(hgt - bh + 1));
      r.setAttribute('width', String(bw));
      r.setAttribute('height', String(bh));
      r.setAttribute('rx', String(Math.min(4, bw / 2)));
      r.setAttribute('class', 'bar');
      const t = document.createElementNS(svgNS, 'title');
      t.textContent = `${new Date(g.t).toLocaleDateString(locale())} · ${gameLabel(g.gioco)} · ${percent(g.quota)}`;
      r.append(t);
      const show = () => {
        svg.querySelectorAll('.bar.on').forEach((x) => x.classList.remove('on'));
        r.classList.add('on');
        trendInfo.textContent = t.textContent;
      };
      r.addEventListener('mouseenter', show);
      r.addEventListener('click', show);
      svg.append(r);
    });
    return svg;
  };

  const missList = (items: { id: string; errori: number; tentativi: number }[]) => h('ul', { class: 'miss' },
    ...items.slice(0, 6).map((e) => {
      const c = country(e.id);
      if (!c) return null;
      const rate = e.errori / e.tentativi;
      return h('li', {}, flag(c, 'flag tiny'), h('span', { class: 'n' }, c.nome),
        h('span', { class: 'meter', style: `--v:${rate}`, title: percent(rate) }),
        h('span', { class: 'v' }, T.stats.missOf(e.errori, e.tentativi)));
    }));

  const pg = st.perGioco;
  const body: (Node | null | false)[] = [];
  if (!st.partite) body.push(h('p', { class: 'empty' }, T.stats.empty()));
  else {
    body.push(
      h('div', { class: 'kpis' },
        tile(String(st.partite), T.stats.games()),
        tile(percent(st.precisione), T.stats.accuracy()),
        tile(String(st.serie), T.stats.streak()),
        tile(`${known}/${data.playable.length}`, T.stats.known())),
      st.andamento.length > 1 && section(T.stats.trend(), trend(), trendInfo),
      section(T.stats.byGame(), h('table', { class: 'by-game' },
        h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, T.stats.games()), h('th', {}, T.stats.avg()), h('th', {}, T.stats.best()))),
        h('tbody', {}, ...(['stato', 'capitale', 'confini', 'chi', 'storia', 'giornaliera'] as const).filter((g) => pg[g]).map((g) =>
          h('tr', {}, h('th', {}, gameLabel(g)), h('td', {}, String(pg[g]!.partite)), h('td', {}, percent(pg[g]!.media)), h('td', {}, percent(pg[g]!.migliore))))))),
      st.sbagliStati.length > 0 && section(T.stats.missCountries(), missList(st.sbagliStati)),
      st.confusioni.length > 0 && section(T.stats.confusions(), h('ul', { class: 'conf' },
        ...st.confusioni.slice(0, 5).map((c) => {
          const a = country(c.cercato), b = country(c.toccato);
          if (!a || !b) return null;
          return h('li', {}, T.stats.confusion(a.nome, b.nome), h('span', { class: 'v' }, `×${c.volte}`));
        }))),
      st.sbagliCapitali.length > 0 && section(T.stats.missCapitals(), missList(st.sbagliCapitali),
        st.kmCapitale != null ? h('p', { class: 'hint' }, T.stats.medianKm(formatKm(st.kmCapitale))) : null),
      st.confiniPerfetti != null && section(kindLabel('confini'), h('p', {}, T.stats.perfectRoutes(percent(st.confiniPerfetti)))),
      st.indicatori.length > 0 && section(T.stats.indicators(), h('ul', { class: 'miss' },
        ...st.indicatori.map((e) => h('li', {}, h('span', { class: 'n' }, indName(e.ind)),
          h('span', { class: 'meter good', style: `--v:${e.giusti / e.tentativi}` }),
          h('span', { class: 'v' }, `${e.giusti}/${e.tentativi}`))))),
      section(T.stats.recent(), h('ul', { class: 'recent' },
        ...progress.partite.slice(-10).reverse().map((g) => h('li', {},
          h('span', { class: 'd' }, new Date(g.t).toLocaleDateString(locale(), { day: 'numeric', month: 'short' })),
          h('span', { class: 'n' }, gameLabel(g.gioco), g.zona ? h('small', {}, ` · ${continentLabel(g.zona)}`) : null),
          h('span', { class: 'v ' + cls({ points: (g.punti / g.max) * 100 }) }, `${g.punti}/${g.max}`))))),
    );
  }

  // esporta / importa
  const fileIn = h('input', { type: 'file', accept: 'application/json,.json', hidden: true }) as HTMLInputElement;
  fileIn.addEventListener('change', async () => {
    const f = fileIn.files?.[0];
    if (!f) return;
    try {
      progress = importFile(await f.text(), progress);
      persist();
      showStats(T.stats.imported());
    } catch {
      showStats(T.stats.importFailed());
    }
  });
  const exportBtn = h('button', { class: 'secondary', onclick: async () => {
    const filename = `atlante-${todayKey()}.json`;
    // Dentro il link Claude i download diretti sono bloccati: si passa dalla funzione della piattaforma
    const dl = await (window as any).claude?.use?.('downloads').catch(() => null);
    if (dl) {
      try { await dl.save({ filename, data: exportFile(progress) }); } catch { /* annullato dall'utente */ }
      return;
    }
    const url = URL.createObjectURL(new Blob([exportFile(progress)], { type: 'application/json' }));
    const a = h('a', { href: url, download: filename });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } }, T.stats.export());

  panel.className = 'sheet stats';
  panel.replaceChildren(...[
    h('div', { class: 'stats-head' },
      h('button', { class: 'icon-btn', 'aria-label': T.back(), onclick: () => showHome() }, icon('back')),
      h('h1', {}, T.stats.title())),
    note ? h('p', { class: 'clue' }, note) : null,
    accountSection(),
    ...body,
    section(T.stats.saveTitle(), h('p', { class: 'hint' }, T.stats.saveNote()),
      h('div', { class: 'row' }, exportBtn, h('button', { class: 'secondary', onclick: () => fileIn.click() }, T.stats.import()), fileIn)),
  ].filter((x): x is Node => !!x));
  panel.scrollTop = 0;
}

// ---------- Avvio ----------
// Niente zoom della pagina intera (pizzico sul pannello, Ctrl/⌘ + rotella): si ingrandisce solo la mappa.
for (const ev of ['gesturestart', 'gesturechange']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
document.addEventListener('wheel', (e) => { if (e.ctrlKey && !(e.target as Element)?.closest?.('svg.map, canvas.globe')) e.preventDefault(); }, { passive: false });
(async () => {
  panel.className = 'sheet';
  setLang(lang, false);
  panel.textContent = T.loading();
  globe = new Globe(document.getElementById('globe')!);
  let storia: StoriaFile | null;
  [data, borders, stats, storia] = await Promise.all([
    loadData(),
    fetch('./data/borders.json').then((r) => r.json()),
    fetch('./data/stats.json').then((r) => r.json()),
    fetch('./data/storia.json').then((r) => (r.ok ? r.json() : null)).catch(() => null),
    globe.load('./data/globe.topo.json'),
  ]);
  setStoria(storia);
  readPalette();
  globe.fill = globeFill;
  map = new MapView(document.getElementById('map')!, data);
  const syncInsets = () => {
    const a = app.getBoundingClientRect();
    const p = panel.getBoundingClientRect();
    const top = hud.hidden ? 0 : hud.getBoundingClientRect().bottom - a.top;
    const side = a.width >= 900 && app.dataset.view === 'home';
    const bottom = side ? 0 : a.bottom - p.top;
    map.setInsets(Math.max(0, top), Math.max(0, bottom));
    globe.setInsets(0, side ? 0 : Math.max(0, bottom), side ? a.right - p.left : 0);
  };
  const ro = new ResizeObserver(syncInsets);
  ro.observe(panel);
  ro.observe(hud);
  ro.observe(app);
  new MutationObserver(syncInsets).observe(hud, { attributes: true, attributeFilter: ['hidden'] });
  new MutationObserver(syncInsets).observe(app, { attributes: true, attributeFilter: ['data-view'] });
  syncInsets();
  showHome();
  void initAccount(() => progress, (p) => { progress = p; saveProgress(progress); if (app.dataset.view === 'home' && panel.classList.contains('home')) showHome(false); }, onAccount);
})().catch((e) => {
  panel.textContent = T.loadError(e.message);
});
