import type { Country, GameData } from './data';
import { kmBetween, kmToCountry, type LonLat } from './geo';
import { hashString, seeded, shuffle, todayKey } from './rng';

export type Mode = 'stato' | 'capitale' | 'sagoma';
export const MODE_LABEL: Record<Mode, string> = { stato: 'Trova lo stato', capitale: 'Capitali', sagoma: 'Sagome' };

export interface Question {
  mode: Mode;
  country: Country;
  options?: Country[]; // solo per le sagome
  rotation?: number;
}

export interface Answer {
  question: Question;
  correct: boolean;
  points: number; // 0..100
  km?: number;
  tapped?: Country;
  tapPoint?: LonLat;
  nearestCapital?: LonLat;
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
  if (mode !== 'sagoma') return { mode, country };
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

export function scoreCapital(q: Question, tapPoint: LonLat): Answer {
  const cities = q.country.capitale?.citta ?? [];
  let km = Infinity;
  let nearest: LonLat | undefined;
  for (const c of cities) {
    const d = kmBetween(tapPoint, [c.lon, c.lat]);
    if (d < km) { km = d; nearest = [c.lon, c.lat]; }
  }
  const points = km <= 30 ? 100 : Math.round(100 * Math.exp(-(km - 30) / 400));
  return { question: q, correct: km <= 100, points, km, tapPoint, nearestCapital: nearest };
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
