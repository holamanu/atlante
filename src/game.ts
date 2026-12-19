import { capitalPrimary, type Country, type GameData } from './data';
import { kmBetween, kmToCountry, type LonLat } from './geo';
import { hashString, seeded, shuffle, todayKey } from './rng';

export type Mode = 'stato' | 'capitale';
export const MODE_LABEL: Record<Mode, string> = { stato: 'Trova lo stato', capitale: 'Capitali' };

export interface Question {
  mode: Mode;
  country: Country;
}

/** Oltre questo numero di lettere si regala l'iniziale di ogni parola. */
export const HINT_OVER = 10;

export interface Answer {
  question: Question;
  correct: boolean;
  points: number; // 0..100
  km?: number;
  tapped?: Country;
  tapPoint?: LonLat;
  nearestCapital?: LonLat;
  nomeGiusto?: boolean; // capitali: il nome è stato indovinato
  saltata?: boolean;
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

function makeQuestion(_data: GameData, mode: Mode, country: Country, _rnd: () => number): Question {
  return { mode, country };
}

/** Sfida del giorno: 3 stati e 2 capitali, uguale per tutti nella stessa data. */
export function dailyQuestions(data: GameData, day = todayKey()): Question[] {
  const rnd = seeded(hashString('atlante:' + day));
  const used = new Set<string>();
  const pick = (mode: Mode) => {
    const p = shuffle(pool(data, mode, null), rnd).filter((c) => !used.has(c.id));
    const c = p[0];
    used.add(c.id);
    return makeQuestion(data, mode, c, rnd);
  };
  return shuffle([pick('stato'), pick('stato'), pick('stato'), pick('capitale'), pick('capitale')], rnd);
}

export function scoreState(q: Question, tapped: Country | undefined, tapPoint: LonLat): Answer {
  if (tapped?.id === q.country.id) return { question: q, correct: true, points: 100, km: 0, tapped, tapPoint };
  const km = kmToCountry(tapPoint, q.country.feature);
  // Sbagliato: fino a 50 punti se sei vicino
  return { question: q, correct: false, points: Math.round(50 * Math.exp(-km / 800)), km, tapped, tapPoint };
}

const FIXED = /[\s'’.-]/;

/**
 * Lettere da riordinare: maiuscole, mescolate. Spazi, trattini e apostrofi restano fissi.
 * Con hint, l'iniziale di ogni parola è già al suo posto.
 */
export function letterTiles(name: string, rnd = Math.random, hint = lettersCount(name) > HINT_OVER): { slots: (string | null)[]; tiles: string[] } {
  const chars = [...name.toLocaleUpperCase('it-IT')];
  const slots = chars.map((ch, i) => (FIXED.test(ch) || (hint && (i === 0 || FIXED.test(chars[i - 1]))) ? ch : null));
  const target = chars.filter((_, i) => slots[i] === null);
  let tiles = target;
  for (let i = 0; i < 5; i++) {
    tiles = shuffle(target, rnd);
    if (tiles.join('') !== target.join('') || tiles.length < 3) break;
  }
  return { slots, tiles };
}

export const lettersCount = (name: string) => [...name].filter((ch) => !FIXED.test(ch)).length;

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

export function skipped(q: Question): Answer {
  return { question: q, correct: false, points: 0, saltata: true };
}

export const square = (a: Answer) => (a.points >= 80 ? '🟩' : a.points >= 40 ? '🟨' : '🟥');

export function shareText(day: string, answers: Answer[]): string {
  const total = answers.reduce((s, a) => s + a.points, 0);
  const d = new Date(day + 'T12:00:00');
  const date = d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });
  return `Atlante · ${date}\n${answers.map(square).join('')} ${total}/${answers.length * 100}`;
}
