// "Di confine in confine": dallo stato A allo stato B passando solo per stati confinanti (via terra).
import type { Country, GameData } from './data';
import { shuffle } from './rng';

export type Borders = Record<string, string[]>;

export const borderOf = (b: Borders, a: string, c: string) => !!b[a]?.includes(c);

/** Distanze (numero di confini da attraversare) da `from` verso tutti gli stati raggiungibili. */
export function distances(b: Borders, from: string): Map<string, number> {
  const d = new Map([[from, 0]]);
  const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    const x = queue[i];
    for (const y of b[x] ?? []) if (!d.has(y)) { d.set(y, d.get(x)! + 1); queue.push(y); }
  }
  return d;
}

/** Un percorso più breve da `from` a `to` (stati inclusi agli estremi), o null se non c'è via terra. */
export function shortestPath(b: Borders, from: string, to: string, rnd = Math.random): string[] | null {
  const dTo = distances(b, to);
  if (!dTo.has(from)) return null;
  const path = [from];
  let x = from;
  while (x !== to) {
    const next = shuffle((b[x] ?? []).filter((y) => dTo.get(y) === dTo.get(x)! - 1), rnd);
    x = next[0];
    path.push(x);
  }
  return path;
}

/** Quanti stati intermedi servono, al minimo, per andare da `from` a `to`. */
export const minSteps = (b: Borders, from: string, to: string) => {
  const d = distances(b, from).get(to);
  return d == null ? null : d - 1;
};

export interface Route { from: Country; to: Country; ottimo: number }

export const ROUTE_ROUNDS = 5;
export const MIN_STEPS = 2;
export const MAX_STEPS = 4;

/** Percorsi da giocare: partenza e arrivo nella zona scelta, da 2 a 4 stati intermedi, tutti diversi. */
export function makeRoutes(data: GameData, b: Borders, continente: string | null, rnd = Math.random, n = ROUTE_ROUNDS): Route[] {
  const pool = data.playable.filter((c) => (!continente || c.continente === continente) && (b[c.id]?.length ?? 0) > 0);
  const routes: Route[] = [];
  const used = new Set<string>();
  const pairs = new Set<string>();
  const fresh = pool.length >= 4 * n; // nelle zone piccole uno stato può tornare, ma non lo stesso percorso
  for (const from of [...shuffle(pool, rnd), ...shuffle(pool, rnd)]) {
    if (routes.length >= n) break;
    if (fresh && used.has(from.id)) continue;
    const d = distances(b, from.id);
    const targets = shuffle(pool.filter((c) => {
      const k = d.get(c.id);
      return k != null && k - 1 >= MIN_STEPS && k - 1 <= MAX_STEPS && !(fresh && used.has(c.id)) && !pairs.has([from.id, c.id].sort().join());
    }), rnd);
    if (!targets.length) continue;
    const to = targets[0];
    used.add(from.id).add(to.id);
    pairs.add([from.id, to.id].sort().join());
    routes.push({ from, to, ottimo: d.get(to.id)! - 1 });
  }
  return routes;
}

/** Costi: ogni stato in più del necessario, ogni errore (stato non confinante), ogni aiuto. */
export const ROUTE_COST = { extra: 20, errore: 10, aiuto: 25 } as const;

export function scoreRoute(ottimo: number, usati: number, errori: number, aiuti: number) {
  const extra = Math.max(0, usati - ottimo);
  return Math.max(0, 100 - extra * ROUTE_COST.extra - errori * ROUTE_COST.errore - aiuti * ROUTE_COST.aiuto);
}
