import './style.css';
import { capitalName, loadData, type Country, type GameData } from './data';
import { formatKm } from './geo';
import { DAILY_ROUNDS, MODE_LABEL, dailyQuestions, makeQuestions, scoreCapital, scoreShape, scoreState, shareText, square, type Answer, type Mode, type Question } from './game';
import { MapView, shapeSvg } from './map';
import { loadProgress, mastery, recordAnswer, saveProgress } from './progress';
import { todayKey } from './rng';

const panel = document.getElementById('panel')!;
const hud = document.getElementById('hud')!;
const CONTINENTI = ['Europa', 'Africa', 'Asia', 'Nord America', 'Sud America', 'Oceania'];

let data: GameData;
let map: MapView;
let progress = loadProgress();
let continente: string | null = localStorage.getItem('atlante.continente') || null;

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

function sourceLine() {
  return h('p', { class: 'source' }, `Fonte: ${data.meta.fonte}, versione ${data.meta.versione.replace(/^v/, '')}`);
}

// ---------- Schermata iniziale: il tuo atlante ----------
function showHome() {
  hud.hidden = true;
  map.setTapHandler(null);
  map.clearMarks();
  for (const c of data.playable) {
    const m = mastery(progress, c.id);
    if (m) map.mark(c.id, `m${m}`);
  }
  map.focus(continente ? data.playable.filter((c) => c.continente === continente).map((c) => c.feature) : null, 4);

  const known = data.playable.filter((c) => mastery(progress, c.id) > 0).length;
  const day = todayKey();
  const doneToday = progress.giornaliere[day];

  panel.className = 'sheet home';
  panel.replaceChildren(
    h('div', { class: 'brand' }, h('h1', {}, 'Atlante'), h('p', { class: 'tagline' }, 'Geografia vera, sulla mappa.')),
    h('p', { class: 'atlas-progress' },
      h('strong', {}, `${known}`), ` stati su ${data.playable.length} nel tuo atlante`,
      h('span', { class: 'bar' }, h('span', { style: `width:${(known / data.playable.length) * 100}%` }))),
    h('button', { class: 'daily', onclick: () => startGame('giornaliera') },
      h('span', { class: 'daily-title' }, 'Sfida del giorno'),
      h('span', { class: 'daily-sub' }, doneToday != null ? `Fatta: ${doneToday}/${DAILY_ROUNDS * 100}. Rigiocala per allenarti` : `${DAILY_ROUNDS} domande, uguali per tutti`)),
    h('div', { class: 'modes' },
      modeButton('stato', 'Tocca lo stato giusto sulla mappa muta'),
      modeButton('capitale', 'Tocca dove si trova la capitale'),
      modeButton('sagoma', 'Riconosci lo stato dalla sua forma')),
    h('label', { class: 'filter' }, 'Zona ',
      (() => {
        const s = h('select', { onchange: (e: Event) => { continente = (e.target as HTMLSelectElement).value || null; localStorage.setItem('atlante.continente', continente ?? ''); showHome(); } },
          h('option', { value: '' }, 'Tutto il mondo'), ...CONTINENTI.map((c) => h('option', { value: c, selected: c === continente }, c)));
        return s;
      })()),
    sourceLine(),
  );
}

function modeButton(mode: Mode, sub: string) {
  const best = progress.record[`${mode}:${continente ?? 'mondo'}`];
  return h('button', { class: `mode mode-${mode}`, onclick: () => startGame(mode) },
    h('span', { class: 'mode-title' }, MODE_LABEL[mode]),
    h('span', { class: 'mode-sub' }, sub),
    best != null ? h('span', { class: 'mode-best' }, `Record ${best}`) : null);
}

// ---------- Partita ----------
interface Session { kind: Mode | 'giornaliera'; questions: Question[]; answers: Answer[]; i: number }
let session: Session;

function startGame(kind: Mode | 'giornaliera') {
  const questions = kind === 'giornaliera' ? dailyQuestions(data) : makeQuestions(data, kind, continente);
  session = { kind, questions, answers: [], i: 0 };
  ask();
}

function updateHud() {
  const total = session.answers.reduce((s, a) => s + a.points, 0);
  hud.hidden = false;
  hud.replaceChildren(
    h('button', { class: 'icon', 'aria-label': 'Esci', onclick: showHome }, '✕'),
    h('span', { class: 'round' }, `${session.i + 1}/${session.questions.length}`),
    h('span', { class: 'dots-row' }, ...session.questions.map((_, j) => h('i', { class: j < session.answers.length ? 'done ' + cls(session.answers[j]) : j === session.i ? 'now' : '' }))),
    h('span', { class: 'score' }, `${total}`),
  );
}

const cls = (a: Answer) => (a.points >= 80 ? 'good' : a.points >= 40 ? 'ok' : 'bad');

function ask() {
  const q = session.questions[session.i];
  map.clearMarks();
  updateHud();
  panel.className = 'sheet prompt';
  if (q.mode === 'stato') {
    map.focus(continente && session.kind !== 'giornaliera' ? data.playable.filter((c) => c.continente === continente).map((c) => c.feature) : null, 4);
    panel.replaceChildren(h('p', { class: 'ask' }, 'Trova ', h('strong', {}, q.country.nome)), h('p', { class: 'hint' }, 'Tocca lo stato. Puoi ingrandire con due dita.'));
    map.setTapHandler((p, c) => answer(scoreState(q, c, p)));
  } else if (q.mode === 'capitale') {
    map.mark(q.country.id, 'target');
    map.focus([q.country.feature], 14);
    panel.replaceChildren(h('p', { class: 'ask' }, 'Dov\'è la capitale di ', h('strong', {}, q.country.nome), '?'), h('p', { class: 'hint' }, 'Tocca il punto esatto: conta la distanza.'));
    map.setTapHandler((p) => answer(scoreCapital(q, p)));
  } else {
    map.setTapHandler(null);
    map.focus(null);
    panel.className = 'sheet prompt shape-q';
    panel.replaceChildren(
      h('p', { class: 'ask' }, 'Di quale stato è questa sagoma?'),
      shapeSvg(q.country, 220, q.rotation ?? 0),
      h('div', { class: 'options' }, ...q.options!.map((o) => h('button', { class: 'option', 'data-id': o.id, onclick: () => answer(scoreShape(q, o)) }, o.nome))),
    );
  }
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
    headline = a.points >= 95 ? 'Centrata!' : a.correct ? 'Molto vicino' : 'Lontano';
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
  if (q.mode === 'capitale') facts.push(`Distanza: ${formatKm(a.km!)}.`);
  const capLine = c.capitale?.escludi ? 'Capitale: vedi nota' : `Capitale: ${capitalName(c)}`;

  const isLast = session.i === session.questions.length - 1;
  const card = h('div', { class: 'card' },
    h('div', { class: `result ${cls(a)}` }, h('span', {}, headline), h('span', { class: 'pts' }, `+${a.points}`)),
    facts.length ? h('p', { class: 'fact' }, ...facts) : null,
    h('p', { class: 'fact' }, h('strong', {}, c.nome), ` · ${c.regione} · ${capLine}`),
    c.capitale?.nota && (q.mode === 'capitale' || c.capitale.escludi) ? h('p', { class: 'note' }, c.capitale.nota) : null,
    sourceLine(),
    h('button', { class: 'primary', onclick: () => { if (isLast) finish(); else { session.i++; ask(); } } }, isLast ? 'Risultato' : 'Avanti'),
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
    h('ul', { class: 'recap' }, ...session.answers.map((a) => h('li', {}, h('span', {}, a.question.country.nome), h('span', { class: cls(a) }, `+${a.points}`)))),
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
      h('button', { class: 'secondary', onclick: showHome }, 'Atlante')),
  );
}

// ---------- Avvio ----------
(async () => {
  panel.className = 'sheet';
  panel.textContent = 'Carico la mappa…';
  data = await loadData();
  map = new MapView(document.getElementById('map')!, data);
  const syncInsets = () => {
    const app = document.getElementById('app')!.getBoundingClientRect();
    const top = hud.hidden ? 0 : hud.getBoundingClientRect().bottom - app.top;
    const bottom = app.bottom - panel.getBoundingClientRect().top;
    map.setInsets(Math.max(0, top), Math.max(0, bottom));
  };
  const ro = new ResizeObserver(syncInsets);
  ro.observe(panel);
  ro.observe(hud);
  new MutationObserver(syncInsets).observe(hud, { attributes: true, attributeFilter: ['hidden'] });
  syncInsets();
  showHome();
})().catch((e) => {
  panel.textContent = 'Errore nel caricamento dei dati: ' + e.message;
});

export type { Country };
