import { capitalPrimary, type Country, type GameData } from './data';
import { EARTH_RADIUS_KM, kmBetween, kmToCountry, type LonLat } from './geo';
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

/** Costo in punti di ogni aiuto. */
export const HELP = { zona: 25, candidati: 25, lettera: 10, area: 20 } as const;

export function scoreState(q: Question, tapped: Country | undefined, tapPoint: LonLat, penalita = 0): Answer {
  if (tapped?.id === q.country.id) return { question: q, correct: true, points: Math.max(0, 100 - penalita), km: 0, tapped, tapPoint };
  const km = kmToCountry(tapPoint, q.country.feature);
  // Sbagliato: fino a 50 punti se sei vicino
  return { question: q, correct: false, points: Math.max(0, Math.round(50 * Math.exp(-km / 800)) - penalita), km, tapped, tapPoint };
}

/** Aiuto "candidati": lo stato giusto più 3 della stessa zona (o dello stesso continente). */
export function candidates(data: GameData, c: Country, rnd = Math.random): Country[] {
  const near = data.playable.filter((x) => x.id !== c.id && x.regione === c.regione);
  const pool = near.length >= 3 ? near : data.playable.filter((x) => x.id !== c.id && x.continente === c.continente);
  return shuffle([c, ...shuffle(pool, rnd).slice(0, 3)], rnd);
}

/** Aiuto "area": un cerchio di raggio r km che contiene la capitale, ma non centrato su di essa. */
export function hintArea(p: LonLat, rnd = Math.random, rKm = 300): { center: LonLat; rKm: number } {
  const d = (rKm * 0.6 * Math.sqrt(rnd())) / EARTH_RADIUS_KM; // distanza angolare dal punto vero
  const brg = rnd() * 2 * Math.PI;
  const [lon1, lat1] = [(p[0] * Math.PI) / 180, (p[1] * Math.PI) / 180];
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(brg));
  const lon2 = lon1 + Math.atan2(Math.sin(brg) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
  return { center: [(lon2 * 180) / Math.PI, (lat2 * 180) / Math.PI], rKm };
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
export function scoreCapital(q: Question, tapPoint: LonLat, nomeGiusto = true, puntiNome = 50, penalita = 0): Answer {
  const cities = q.country.capitale?.citta ?? [];
  let km = Infinity;
  let nearest: LonLat | undefined;
  for (const c of cities) {
    const d = kmBetween(tapPoint, [c.lon, c.lat]);
    if (d < km) { km = d; nearest = [c.lon, c.lat]; }
  }
  const pos = Math.max(0, (km <= 30 ? 50 : Math.round(50 * Math.exp(-(km - 30) / 400))) - penalita);
  const points = (nomeGiusto ? puntiNome : 0) + pos;
  return { question: q, correct: nomeGiusto && km <= 100, points, km, tapPoint, nearestCapital: nearest, nomeGiusto };
}

export function skipped(q: Question): Answer {
  return { question: q, correct: false, points: 0, saltata: true };
}

export const square = (a: { points: number }) => (a.points >= 80 ? '🟩' : a.points >= 40 ? '🟨' : '🟥');

export function shareText(day: string, answers: Answer[]): string {
  const total = answers.reduce((s, a) => s + a.points, 0);
  const d = new Date(day + 'T12:00:00');
  const date = d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });
  return `Atlante · ${date}\n${answers.map(square).join('')} ${total}/${answers.length * 100}`;
}
