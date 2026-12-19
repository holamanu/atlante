import { capitalPrimary, type Country, type GameData } from './data';
import { kmBetween, kmToCountry, type LonLat } from './geo';
import { hashString, seeded, shuffle, todayKey } from './rng';

export type Mode = 'stato' | 'capitale' | 'sagoma';
export const MODE_LABEL: Record<Mode, string> = { stato: 'Trova lo stato', capitale: 'Capitali', sagoma: 'Sagome' };

export interface Question {
  mode: Mode;
  country: Country;
  options?: Country[]; // sagome; capitali: stati le cui capitali fanno da alternative
  rotation?: number;
}

export type CapitalGuess = 'opzioni' | 'lettere';
/** Oltre questo numero di lettere l'anagramma diventa frustrante: si usano le opzioni. */
export const MAX_LETTERS = 12;

export interface Answer {
  question: Question;
  correct: boolean;
  points: number; // 0..100
  km?: number;
  tapped?: Country;
  tapPoint?: LonLat;
  nearestCapital?: LonLat;
  nomeGiusto?: boolean; // capitali: il nome è stato indovinato
}

export const ROUNDS = 10;
export const DAILY_ROUNDS = 5;

export function pool(data: GameData, mode: Mode, continente: string | null): Country[] {
  return data.playable.filter(
    (c) => (!continente || c.continente === continente) && (mode !== 'capitale' || (!c.capitale?.escludi && c.capitale?.citta?.length)),
  );
}

export function makeQuestions(data: GameData, mode: Mode, continente: string | null, rnd = Math.random, n = ROUNDS): Question[] {
  const p = shuffle(pool(data, mode, continente), rnd).slice(0, n);
  return p.map((country) => makeQuestion(data, mode, country, rnd));
}

function makeQuestion(data: GameData, mode: Mode, country: Country, rnd: () => number): Question {
  if (mode === 'stato') return { mode, country };
  if (mode === 'capitale') {
    const right = capitalPrimary(country);
    const cands = (c: Country) => c.id !== country.id && !c.capitale?.escludi && !!c.capitale?.citta?.length && capitalPrimary(c) !== right;
    const same = data.playable.filter((c) => c.continente === country.continente && cands(c));
    const others = shuffle(same.length >= 3 ? same : data.playable.filter(cands), rnd).slice(0, 3);
    return { mode, country, options: shuffle([country, ...others], rnd) };
  }
  const same = data.playable.filter((c) => c.continente === country.continente && c.id !== country.id);
  const others = shuffle(same.length >= 3 ? same : data.playable.filter((c) => c.id !== country.id), rnd).slice(0, 3);
  return { mode, country, options: shuffle([country, ...others], rnd), rotation: Math.round((rnd() * 2 - 1) * 35) };
}

/** Sfida del giorno: 2 stati, 2 capitali, 1 sagoma, uguale per tutti nella stessa data. */
export function dailyQuestions(data: GameData, day = todayKey()): Question[] {
  const rnd = seeded(hashString('atlante:' + day));
  const used = new Set<string>();
  const pick = (mode: Mode) => {
    const p = shuffle(pool(data, mode, null), rnd).filter((c) => !used.has(c.id));
    const c = p[0];
    used.add(c.id);
    return makeQuestion(data, mode, c, rnd);
  };
  return shuffle([pick('stato'), pick('stato'), pick('capitale'), pick('capitale'), pick('sagoma')], rnd);
}

export function scoreState(q: Question, tapped: Country | undefined, tapPoint: LonLat): Answer {
  if (tapped?.id === q.country.id) return { question: q, correct: true, points: 100, km: 0, tapped, tapPoint };
  const km = kmToCountry(tapPoint, q.country.feature);
  // Sbagliato: fino a 50 punti se sei vicino
  return { question: q, correct: false, points: Math.round(50 * Math.exp(-km / 800)), km, tapped, tapPoint };
}

/** Lettere da riordinare: maiuscole, mescolate; spazi, trattini e apostrofi restano fissi. */
export function letterTiles(name: string, rnd = Math.random): { slots: (string | null)[]; tiles: string[] } {
  const up = name.toLocaleUpperCase('it-IT');
  const slots = [...up].map((ch) => (/[\s'’-]/.test(ch) ? ch : null));
  let tiles = [...up].filter((ch) => !/[\s'’-]/.test(ch));
  for (let i = 0; i < 5; i++) {
    tiles = shuffle(tiles, rnd);
    if (tiles.join('') !== [...up].filter((ch) => !/[\s'’-]/.test(ch)).join('') || tiles.length < 3) break;
  }
  return { slots, tiles };
}

export const lettersCount = (name: string) => [...name].filter((ch) => !/[\s'’-]/.test(ch)).length;

/** Capitali: metà punti per il nome, metà per la posizione. */
export function scoreCapital(q: Question, tapPoint: LonLat, nomeGiusto = true): Answer {
  const cities = q.country.capitale?.citta ?? [];
  let km = Infinity;
  let nearest: LonLat | undefined;
  for (const c of cities) {
    const d = kmBetween(tapPoint, [c.lon, c.lat]);
    if (d < km) { km = d; nearest = [c.lon, c.lat]; }
  }
  const pos = km <= 30 ? 50 : Math.round(50 * Math.exp(-(km - 30) / 400));
  const points = (nomeGiusto ? 50 : 0) + pos;
  return { question: q, correct: nomeGiusto && km <= 100, points, km, tapPoint, nearestCapital: nearest, nomeGiusto };
}

export function scoreShape(q: Question, chosen: Country): Answer {
  const ok = chosen.id === q.country.id;
  return { question: q, correct: ok, points: ok ? 100 : 0, tapped: chosen };
}

export const square = (a: Answer) => (a.points >= 80 ? '🟩' : a.points >= 40 ? '🟨' : '🟥');

export function shareText(day: string, answers: Answer[]): string {
  const total = answers.reduce((s, a) => s + a.points, 0);
  const d = new Date(day + 'T12:00:00');
  const date = d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });
  return `Atlante · ${date}\n${answers.map(square).join('')} ${total}/${answers.length * 100}`;
}
