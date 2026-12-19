// "Chi ne ha di più?": confronta due stati su un dato della Banca Mondiale.
import type { Country, GameData } from './data';
import { shuffle } from './rng';

export interface StatsFile { fonte: string; licenza: string; aggiornato: string; valori: Record<string, Record<string, [number, number]>> }

export interface Indicator {
  codice: string;
  domanda: string; // chi ha di più?
  nome: string;    // per la riga della fonte
  unita: (v: number) => string;
  /** Due valori sono troppo vicini per una domanda giusta. */
  vicini: (a: number, b: number) => boolean;
  /** Dati più vecchi di così non si usano (anni prima dell'aggiornamento). */
  maxEta?: number;
}

const nf = (d = 0) => new Intl.NumberFormat('it-IT', { maximumFractionDigits: d, minimumFractionDigits: 0 });
const big = (v: number) =>
  v >= 1e9 ? `${nf(2).format(v / 1e9)} miliardi` : v >= 1e6 ? `${nf(1).format(v / 1e6)} milioni` : nf().format(Math.round(v));
const ratio = (min: number) => (a: number, b: number) => Math.max(a, b) < Math.min(a, b) * min;
const diff = (min: number) => (a: number, b: number) => Math.abs(a - b) < min;

export const INDICATORS: Indicator[] = [
  { codice: 'SP.POP.TOTL', domanda: 'Chi ha più abitanti?', nome: 'Popolazione', unita: (v) => `${big(v)}${v >= 1e6 ? ' di' : ''} abitanti`, vicini: ratio(1.15) },
  { codice: 'NY.GDP.PCAP.CD', domanda: 'Chi ha il PIL per abitante più alto?', nome: 'PIL per abitante (US$ correnti)', unita: (v) => `${nf().format(Math.round(v))} $ a testa`, vicini: ratio(1.2), maxEta: 5 },
  { codice: 'SP.DYN.LE00.IN', domanda: 'Dove si vive più a lungo?', nome: 'Speranza di vita alla nascita', unita: (v) => `${nf(1).format(v)} anni`, vicini: diff(2) },
  { codice: 'AG.SRF.TOTL.K2', domanda: 'Chi è più grande?', nome: 'Superficie totale', unita: (v) => `${big(v)}${v >= 1e6 ? ' di' : ''} km²`, vicini: ratio(1.15) },
  { codice: 'EN.POP.DNST', domanda: 'Chi è più densamente popolato?', nome: 'Densità di popolazione', unita: (v) => `${nf(v < 10 ? 1 : 0).format(v)} abitanti per km²`, vicini: ratio(1.2) },
  { codice: 'AG.LND.FRST.ZS', domanda: 'Chi ha più foreste, in proporzione al territorio?', nome: 'Foreste (% del territorio)', unita: (v) => `${nf(1).format(v)}% di foreste`, vicini: diff(6) },
  { codice: 'SP.URB.TOTL.IN.ZS', domanda: 'Chi ha più abitanti in città, in proporzione?', nome: 'Popolazione urbana (% del totale)', unita: (v) => `${nf(1).format(v)}% in città`, vicini: diff(6) },
];

export interface Duel { ind: Indicator; a: Country; b: Country; va: [number, number]; vb: [number, number] }

export const DUEL_ROUNDS = 10;

export function statOf(stats: StatsFile, ind: Indicator, c: Country): [number, number] | null {
  const v = stats.valori[c.id]?.[ind.codice];
  if (!v) return null;
  const anno = Number(stats.aggiornato.slice(0, 4));
  if (ind.maxEta != null && anno - v[1] > ind.maxEta) return null;
  return v;
}

/** Dieci sfide, un indicatore diverso a turno; metà delle coppie sono vicine di regione (più difficili). */
export function makeDuels(data: GameData, stats: StatsFile, continente: string | null, rnd = Math.random, n = DUEL_ROUNDS): Duel[] {
  const pool = data.playable.filter((c) => !continente || c.continente === continente);
  const inds = shuffle(INDICATORS, rnd);
  const duels: Duel[] = [];
  const used = new Set<string>();
  const pairs = new Set<string>();
  const fresh = pool.length >= 2 * n; // nelle zone piccole uno stato può tornare, ma non la stessa coppia
  for (let i = 0; duels.length < n && i < n * 10; i++) {
    const ind = inds[i % inds.length];
    const ok = shuffle(pool.filter((c) => !(fresh && used.has(c.id)) && statOf(stats, ind, c)), rnd);
    const a = ok[0];
    if (!a) continue;
    const near = i % 2 === 0;
    const va = statOf(stats, ind, a)!;
    const fair = (c: Country) => !pairs.has([a.id, c.id].sort().join()) && !ind.vicini(va[0], statOf(stats, ind, c)![0]);
    const b = ok.slice(1).find((c) => (!near || c.regione === a.regione) && fair(c)) ?? ok.slice(1).find(fair);
    if (!b) continue;
    used.add(a.id).add(b.id);
    pairs.add([a.id, b.id].sort().join());
    duels.push({ ind, a, b, va, vb: statOf(stats, ind, b)! });
  }
  return duels;
}

export const winner = (d: Duel) => (d.va[0] > d.vb[0] ? d.a : d.b);
