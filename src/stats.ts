// "Chi ne ha di più?": confronta due stati su un dato della Banca Mondiale.
import type { Country, GameData } from './data';
import { shuffle } from './rng';
import { L, fmt } from './i18n';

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
  /** Ha senso dire "N volte tanto" (non per percentuali e anni). */
  multiplo?: boolean;
}

const big = (v: number) =>
  v >= 1e9 ? `${fmt(v / 1e9, 2)} ${L('miliardi', 'billion')}` : v >= 1e6 ? `${fmt(v / 1e6, 1)} ${L('milioni', 'million')}` : fmt(Math.round(v));
const ratio = (min: number) => (a: number, b: number) => Math.max(a, b) < Math.min(a, b) * min;
const diff = (min: number) => (a: number, b: number) => Math.abs(a - b) < min;
const di = (v: number) => (v >= 1e6 ? L(' di', '') : '');

export const INDICATORS: Indicator[] = [
  { codice: 'SP.POP.TOTL', get domanda() { return L('Chi ha più abitanti?', 'Which has more people?'); }, get nome() { return L('Popolazione', 'Population'); },
    unita: (v) => `${big(v)}${di(v)} ${L('abitanti', 'people')}`, vicini: ratio(1.15), multiplo: true },
  { codice: 'NY.GDP.PCAP.CD', get domanda() { return L('Chi ha il PIL per abitante più alto?', 'Which has the higher GDP per person?'); }, get nome() { return L('PIL per abitante (US$ correnti)', 'GDP per person (current US$)'); },
    unita: (v) => L(`${fmt(Math.round(v))} $ a testa`, `$${fmt(Math.round(v))} per person`), vicini: ratio(1.2), maxEta: 5, multiplo: true },
  { codice: 'SP.DYN.LE00.IN', get domanda() { return L('Dove si vive più a lungo?', 'Where do people live longer?'); }, get nome() { return L('Speranza di vita alla nascita', 'Life expectancy at birth'); },
    unita: (v) => `${fmt(v, 1)} ${L('anni', 'years')}`, vicini: diff(2) },
  { codice: 'AG.SRF.TOTL.K2', get domanda() { return L('Chi è più grande?', 'Which is bigger?'); }, get nome() { return L('Superficie totale', 'Total area'); },
    unita: (v) => `${big(v)}${di(v)} km²`, vicini: ratio(1.15), multiplo: true },
  { codice: 'EN.POP.DNST', get domanda() { return L('Chi è più densamente popolato?', 'Which is more densely populated?'); }, get nome() { return L('Densità di popolazione', 'Population density'); },
    unita: (v) => `${fmt(v, v < 10 ? 1 : 0)} ${L('abitanti per km²', 'people per km²')}`, vicini: ratio(1.2), multiplo: true },
  { codice: 'AG.LND.FRST.ZS', get domanda() { return L('Chi ha più foreste, in proporzione al territorio?', 'Which has more forest, as a share of its land?'); }, get nome() { return L('Foreste (% del territorio)', 'Forest (% of land area)'); },
    unita: (v) => `${fmt(v, 1)}% ${L('di foreste', 'forest')}`, vicini: diff(6) },
  { codice: 'SP.URB.TOTL.IN.ZS', get domanda() { return L('Chi ha più abitanti in città, in proporzione?', 'Which has more of its people living in cities?'); }, get nome() { return L('Popolazione urbana (% del totale)', 'Urban population (% of total)'); },
    unita: (v) => `${fmt(v, 1)}% ${L('in città', 'in cities')}`, vicini: diff(6) },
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
