import './style.css';
import { capitalName, capitalPrimary, loadData, type Country, type CountryFeature, type GameData } from './data';
import { formatKm } from './geo';
import {
  DAILY_ROUNDS, MAX_LETTERS, MODE_LABEL, dailyQuestions, letterTiles, lettersCount, makeQuestions,
  scoreCapital, scoreShape, scoreState, shareText, square, type Answer, type CapitalGuess, type Mode, type Question,
} from './game';
import { Globe } from './globe';
import { icon } from './icons';
import { MapView, shapeSvg } from './map';
import { loadProgress, mastery, recordAnswer, saveProgress } from './progress';
import { REGIONS, regionByName } from './regions';
import { todayKey } from './rng';

const app = document.getElementById('app')!;
const panel = document.getElementById('panel')!;
const hud = document.getElementById('hud')!;

let data: GameData;
let map: MapView;
let globe: Globe;
let progress = loadProgress();
const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* niente salvataggio */ } },
};
let continente: string | null = regionByName(store.get('atlante.continente'))?.nome ?? null;
let capMode: CapitalGuess = store.get('atlante.capMode') === 'lettere' ? 'lettere' : 'opzioni';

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
const flag = (c: Country, cls = 'flag') => h('img', { class: cls, src: `./flags/${c.iso2}.svg`, alt: `Bandiera: ${c.nome}`, loading: 'lazy', draggable: 'false' });
const regionIds = () => (continente ? new Set(data.playable.filter((c) => c.continente === continente).map((c) => c.id)) : null);

function sourceLine() {
  return h('p', { class: 'source' }, `Dati: ${data.meta.fonte} ${data.meta.versione.replace(/^v/, '')}, verificati con Wikidata. Bandiere: ${data.meta.bandiere ?? 'flag-icons'}.`);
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
      h('div', {}, h('h1', {}, 'Atlante'), h('p', { class: 'tagline' }, 'Geografia vera. Gira il globo e scegli dove giocare.')),
      h('div', { class: 'ring', style: `--p:${pct}`, title: 'Stati che hai già indovinato' },
        h('strong', {}, String(known)), h('span', {}, `/${pool.length}`))),
    h('div', { class: 'chips', role: 'radiogroup', 'aria-label': 'Zona' },
      ...[null, ...REGIONS.map((r) => r.nome)].map((n) => h('button', {
        class: 'chip' + (n === continente ? ' on' : ''), role: 'radio', 'aria-checked': String(n === continente),
        onclick: () => selectContinent(n),
      }, n ?? 'Mondo'))),
    h('button', { class: 'daily', onclick: () => startGame('giornaliera') },
      icon('daily'),
      h('span', { class: 'txt' },
        h('span', { class: 'title' }, 'Sfida del giorno'),
        h('span', { class: 'sub' }, doneToday != null ? `Fatta: ${doneToday}/${DAILY_ROUNDS * 100} · rigioca per allenarti` : `${DAILY_ROUNDS} domande, uguali per tutti`)),
      icon('chevron')),
    h('div', { class: 'modes' },
      modeRow('stato', 'Tocca lo stato giusto sulla mappa'),
      modeRow('capitale', capMode === 'opzioni' ? 'Indovina il nome tra 4, poi posizionala' : 'Riordina le lettere, poi posizionala'),
      modeRow('sagoma', 'Riconosci lo stato dalla forma')),
    h('div', { class: 'setting' },
      h('span', {}, 'Nome della capitale'),
      h('div', { class: 'seg', role: 'radiogroup' },
        ...(['opzioni', 'lettere'] as CapitalGuess[]).map((m) => h('button', {
          class: m === capMode ? 'on' : '', role: 'radio', 'aria-checked': String(m === capMode),
          onclick: () => { capMode = m; store.set('atlante.capMode', m); showHome(false); },
        }, m === 'opzioni' ? 'Opzioni' : 'Lettere')))),
    sourceLine(),
  );
}

function modeRow(mode: Mode, sub: string) {
  const best = progress.record[`${mode}:${continente ?? 'mondo'}`];
  return h('button', { class: `mode mode-${mode}`, onclick: () => startGame(mode) },
    icon(mode),
    h('span', { class: 'txt' }, h('span', { class: 'title' }, MODE_LABEL[mode]), h('span', { class: 'sub' }, sub)),
    best != null ? h('span', { class: 'best' }, String(best)) : null,
    icon('chevron'));
}

// ---------- Partita ----------
interface Session { kind: Mode | 'giornaliera'; questions: Question[]; answers: Answer[]; i: number }
let session: Session;

function startGame(kind: Mode | 'giornaliera') {
  const questions = kind === 'giornaliera' ? dailyQuestions(data) : makeQuestions(data, kind, continente);
  session = { kind, questions, answers: [], i: 0 };
  setView('game');
  ask();
}

function updateHud() {
  const total = session.answers.reduce((s, a) => s + a.points, 0);
  hud.hidden = false;
  hud.replaceChildren(
    h('button', { class: 'icon-btn', 'aria-label': 'Torna al menu', onclick: () => showHome() }, icon('close')),
    h('span', { class: 'round' }, `${Math.min(session.i + 1, session.questions.length)}/${session.questions.length}`),
    h('span', { class: 'dots-row' }, ...session.questions.map((_, j) => h('i', { class: j < session.answers.length ? 'done ' + cls(session.answers[j]) : j === session.i ? 'now' : '' }))),
    h('span', { class: 'score' }, `${total}`),
  );
}

const cls = (a: Answer) => (a.points >= 80 ? 'good' : a.points >= 40 ? 'ok' : 'bad');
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
    panel.replaceChildren(
      h('div', { class: 'ask-row' }, flag(q.country, 'flag big'), h('p', { class: 'ask' }, 'Trova ', h('strong', {}, q.country.nome))),
      h('p', { class: 'hint' }, 'Tocca lo stato sulla mappa. Puoi ingrandire con due dita.'));
    map.setTapHandler((p, c) => answer(scoreState(q, c, p)));
  } else if (q.mode === 'capitale') {
    map.highlight(null);
    map.mark(q.country.id, 'target');
    map.focus([q.country.feature], 14);
    map.setTapHandler(null);
    askCapitalName(q);
  } else {
    map.setTapHandler(null);
    map.highlight(null);
    map.focus(null);
    panel.className = 'sheet prompt shape-q';
    panel.replaceChildren(
      h('p', { class: 'ask' }, 'Di quale stato è questa sagoma?'),
      shapeSvg(q.country, 220, q.rotation ?? 0),
      h('div', { class: 'options' }, ...q.options!.map((o) => h('button', { class: 'option', 'data-id': o.id, onclick: () => answer(scoreShape(q, o)) }, o.nome))),
    );
  }
}

// Capitali, passo 1: indovinare il nome
function askCapitalName(q: Question) {
  const right = capitalPrimary(q.country);
  const head = h('div', { class: 'ask-row' }, flag(q.country, 'flag big'),
    h('p', { class: 'ask' }, 'Qual è la capitale di ', h('strong', {}, q.country.nome), '?'));
  const useLetters = capMode === 'lettere' && lettersCount(right) <= MAX_LETTERS;
  const done = (ok: boolean) => {
    vibrate(ok ? 15 : [30, 40, 30]);
    setTimeout(() => askCapitalPlace(q, ok), ok ? 600 : 1300);
  };

  if (!useLetters) {
    const opts = h('div', { class: 'options' }, ...q.options!.map((o) => h('button', {
      class: 'option', 'data-id': o.id,
      onclick: () => {
        const ok = o.id === q.country.id;
        opts.querySelectorAll<HTMLButtonElement>('.option').forEach((b) => {
          b.disabled = true;
          if (b.dataset.id === q.country.id) b.classList.add('right');
          else if (b === document.activeElement || b.dataset.id === o.id) b.classList.add('wrong');
        });
        done(ok);
      },
    }, capitalPrimary(o))));
    panel.replaceChildren(head, opts,
      capMode === 'lettere' ? h('p', { class: 'hint' }, 'Nome troppo lungo per le lettere: scegli tra le opzioni.') : '');
    return;
  }

  // Anagramma: tocca le lettere nell'ordine giusto
  const { slots, tiles } = letterTiles(right);
  const filled: (number | null)[] = slots.map(() => null); // indice della tessera usata in ogni casella
  const slotRow = h('div', { class: 'slots', 'aria-live': 'polite' });
  const tileRow = h('div', { class: 'tiles' });
  const render = () => {
    slotRow.replaceChildren(...slots.map((fixed, i) => {
      if (fixed !== null) return h('span', { class: fixed === ' ' ? 'gap' : 'fixed' }, fixed === ' ' ? '' : fixed);
      const t = filled[i];
      return h('button', {
        class: 'slot' + (t != null ? ' full' : ''), 'aria-label': t != null ? `Togli ${tiles[t]}` : 'Casella vuota',
        onclick: () => { if (t != null) { filled[i] = null; render(); } },
      }, t != null ? tiles[t] : '');
    }));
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
    tileRow.querySelectorAll('button').forEach((b) => ((b as HTMLButtonElement).disabled = true));
    if (!ok) panel.append(h('p', { class: 'reveal' }, 'Era ', h('strong', {}, right)));
    done(ok);
  };
  render();
  panel.replaceChildren(head, slotRow, tileRow,
    h('div', { class: 'row small' },
      h('button', { class: 'ghost', onclick: () => { filled.fill(null); render(); } }, 'Cancella'),
      h('button', { class: 'ghost', onclick: () => { slotRow.classList.add('wrong'); panel.append(h('p', { class: 'reveal' }, 'Era ', h('strong', {}, right))); tileRow.querySelectorAll('button').forEach((b) => ((b as HTMLButtonElement).disabled = true)); done(false); } }, 'Non lo so')));
}

// Capitali, passo 2: posizionarla sulla mappa
function askCapitalPlace(q: Question, nomeGiusto: boolean) {
  const name = capitalPrimary(q.country);
  panel.className = 'sheet prompt';
  panel.replaceChildren(
    h('div', { class: 'ask-row' }, flag(q.country, 'flag big'),
      h('p', { class: 'ask' }, nomeGiusto ? 'Giusto! ' : '', 'Ora tocca dove si trova ', h('strong', {}, name))),
    h('p', { class: 'hint' }, nomeGiusto ? '50 punti per il nome. Altri 50 se la posizioni con precisione.' : 'Il nome era sbagliato, ma puoi ancora prendere fino a 50 punti.'));
  map.setTapHandler((p) => answer(scoreCapital(q, p, nomeGiusto)));
}

function answer(a: Answer) {
  map.setTapHandler(null);
  session.answers.push(a);
  recordAnswer(progress, a);
  saveProgress(progress);
  vibrate(a.correct ? 15 : [30, 40, 30]);
  const q = a.question;
  const c = q.country;

  map.mark(c.id, 'target', false);
  map.mark(c.id, 'right');
  if (a.tapped && a.tapped.id !== c.id && q.mode !== 'sagoma') map.mark(a.tapped.id, 'wrong');

  let headline: string;
  if (q.mode === 'stato') {
    headline = a.correct ? 'Esatto!' : a.tapped ? `Quello è ${a.tapped.nome}` : 'Non è uno stato';
    if (!a.correct && a.tapPoint) map.pin(a.tapPoint, 'tap');
    map.focus(a.tapped && !a.correct ? [c.feature, a.tapped.feature] : [c.feature], 6);
  } else if (q.mode === 'capitale') {
    headline = a.points >= 95 ? 'Perfetto!' : a.correct ? 'Molto bene' : a.nomeGiusto ? 'Nome giusto, posizione lontana' : 'Da ripassare';
    for (const city of c.capitale!.citta!) map.pin([city.lon, city.lat], 'capital', c.capitale!.nome_mostrato ?? city.nome);
    map.pin(a.tapPoint!, 'tap', undefined, a.nearestCapital);
    map.focusPoints([a.tapPoint!, ...c.capitale!.citta!.map((x) => [x.lon, x.lat] as [number, number])]);
  } else {
    headline = a.correct ? 'Esatto!' : `Era ${c.nome}`;
    panel.querySelectorAll<HTMLButtonElement>('.option').forEach((b) => {
      b.disabled = true;
      if (b.dataset.id === c.id) b.classList.add('right');
      else if (b.dataset.id === a.tapped?.id) b.classList.add('wrong');
    });
    map.focus([c.feature], 5);
  }
  updateHud();

  const facts: (string | Node)[] = [];
  if (q.mode === 'stato' && !a.correct && a.km != null) facts.push(`Eri a ${formatKm(a.km)} dal confine.`);
  if (q.mode === 'capitale') facts.push(`Nome ${a.nomeGiusto ? 'giusto' : 'sbagliato'} · distanza ${formatKm(a.km!)}.`);
  const capLine = c.capitale?.escludi ? 'Capitale: vedi nota' : `Capitale: ${capitalName(c)}`;

  const isLast = session.i === session.questions.length - 1;
  const card = h('div', { class: 'card' },
    h('div', { class: `result ${cls(a)}` }, h('span', {}, headline), h('span', { class: 'pts' }, `+${a.points}`)),
    facts.length ? h('p', { class: 'fact' }, ...facts) : null,
    h('div', { class: 'country-line' }, flag(c), h('p', {}, h('strong', {}, c.nome), h('br'), `${c.regione} · ${capLine}`)),
    c.capitale?.nota && (q.mode === 'capitale' || c.capitale.escludi) ? h('p', { class: 'note' }, c.capitale.nota) : null,
    h('button', { class: 'primary', onclick: () => { if (isLast) finish(); else { session.i++; ask(); } } }, isLast ? 'Vedi il risultato' : 'Avanti'),
  );
  if (q.mode === 'sagoma') panel.append(card);
  else { panel.className = 'sheet answer'; panel.replaceChildren(card); }
  card.querySelector<HTMLButtonElement>('button.primary')?.focus({ preventScroll: true });
}

function finish() {
  const total = session.answers.reduce((s, a) => s + a.points, 0);
  const max = session.answers.length * 100;
  const day = todayKey();
  let recordMsg = '';
  if (session.kind === 'giornaliera') {
    if (progress.giornaliere[day] == null) progress.giornaliere[day] = total;
  } else {
    const key = `${session.kind}:${continente ?? 'mondo'}`;
    if (total > (progress.record[key] ?? -1)) { progress.record[key] = total; recordMsg = 'Nuovo record!'; }
  }
  saveProgress(progress);
  map.clearMarks();
  for (const a of session.answers) map.mark(a.question.country.id, a.correct ? 'right' : 'wrong');
  map.focus(session.answers.map((a) => a.question.country.feature), 3);
  hud.hidden = true;

  const share = session.kind === 'giornaliera' ? shareText(day, session.answers) : null;
  panel.className = 'sheet end';
  panel.replaceChildren(
    h('p', { class: 'end-title' }, session.kind === 'giornaliera' ? 'Sfida del giorno' : MODE_LABEL[session.kind]),
    h('p', { class: 'end-score' }, h('strong', {}, String(total)), ` / ${max}`),
    recordMsg ? h('p', { class: 'record' }, recordMsg) : '',
    h('p', { class: 'squares' }, session.answers.map(square).join('')),
    h('ul', { class: 'recap' }, ...session.answers.map((a) => h('li', {}, flag(a.question.country, 'flag tiny'), h('span', { class: 'n' }, a.question.country.nome), h('span', { class: cls(a) }, `+${a.points}`)))),
    h('div', { class: 'row' },
      share ? h('button', { class: 'primary', onclick: async (e: Event) => {
        const btn = e.currentTarget as HTMLButtonElement;
        try {
          await navigator.share({ text: share });
        } catch (err) {
          if ((err as Error)?.name === 'AbortError') return; // condivisione annullata
          try { await navigator.clipboard.writeText(share); btn.textContent = 'Copiato!'; } catch { btn.textContent = 'Copia non riuscita'; }
        }
      } }, 'Condividi') : h('button', { class: 'primary', onclick: () => startGame(session.kind) }, 'Gioca ancora'),
      h('button', { class: 'secondary', onclick: () => showHome() }, 'Menu')),
  );
}

// ---------- Avvio ----------
(async () => {
  panel.className = 'sheet';
  panel.textContent = 'Carico la mappa…';
  globe = new Globe(document.getElementById('globe')!);
  [data] = await Promise.all([loadData(), globe.load('./data/globe.topo.json')]);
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
})().catch((e) => {
  panel.textContent = 'Errore nel caricamento dei dati: ' + e.message;
});
