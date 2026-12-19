// Storico delle partite e statistiche sugli errori. Tutto resta nel browser (localStorage),
// e si può esportare o importare come file JSON.
import type { Progress } from './progress';

export type Gioco = 'stato' | 'capitale' | 'confini' | 'chi' | 'storia' | 'giornaliera';

/** Un turno di una partita. I campi dipendono dal gioco. */
export interface Turno {
  m: 'stato' | 'capitale' | 'confini' | 'chi' | 'storia';
  id: string;        // stato chiesto (confini: partenza; chi: stato vincente)
  p: number;         // punti 0..100
  ok: boolean;
  tocco?: string;    // stato: lo stato toccato per sbaglio
  km?: number;       // stato/capitale: distanza
  nome?: boolean;    // capitale: nome indovinato
  saltata?: boolean;
  a?: string;        // confini: arrivo; chi: l'altro stato
  extra?: number;    // confini: stati in più del minimo
  errori?: number;   // confini: stati toccati senza confine
  aiuti?: number;
  resa?: boolean;
  ind?: string;      // chi: codice indicatore
}

export interface Partita { t: string; gioco: Gioco; zona: string | null; punti: number; max: number; turni: Turno[] }

export const MAX_PARTITE = 1000;

export function addGame(p: Progress, g: Partita) {
  p.partite.push(g);
  if (p.partite.length > MAX_PARTITE) p.partite.splice(0, p.partite.length - MAX_PARTITE);
}

const pct = (a: number, b: number) => (b ? a / b : 0);
const dayOf = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Giorni consecutivi con almeno una partita, fino a oggi (o ieri, se oggi non si è ancora giocato). */
export function streak(games: Partita[], now = new Date()): number {
  const days = new Set(games.map((g) => dayOf(g.t)));
  const d = new Date(now);
  if (!days.has(dayOf(d.toISOString()))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days.has(dayOf(d.toISOString()))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

export interface ModeStats { partite: number; media: number; migliore: number; turni: number; giusti: number }
export interface CountryMiss { id: string; errori: number; tentativi: number }
export interface Confusion { cercato: string; toccato: string; volte: number }
export interface IndicatorStats { ind: string; giusti: number; tentativi: number }

export interface Stats {
  partite: number;
  turni: number;
  precisione: number;      // quota di risposte giuste
  serie: number;           // giorni di fila
  perGioco: Partial<Record<Gioco, ModeStats>>;
  andamento: { t: string; gioco: Gioco; quota: number }[]; // ultime partite, punteggio in quota del massimo
  sbagliStati: CountryMiss[];
  sbagliCapitali: CountryMiss[];
  confusioni: Confusion[];
  kmCapitale: number | null; // distanza mediana quando il nome era giusto
  confiniPerfetti: number | null;
  indicatori: IndicatorStats[];
}

export function computeStats(games: Partita[], now = new Date()): Stats {
  const turni = games.flatMap((g) => g.turni);
  const perGioco: Stats['perGioco'] = {};
  for (const g of games) {
    const s = (perGioco[g.gioco] ??= { partite: 0, media: 0, migliore: 0, turni: 0, giusti: 0 });
    s.partite++;
    s.media += pct(g.punti, g.max);
    s.migliore = Math.max(s.migliore, pct(g.punti, g.max));
    s.turni += g.turni.length;
    s.giusti += g.turni.filter((x) => x.ok).length;
  }
  for (const s of Object.values(perGioco)) s!.media /= s!.partite;

  const misses = (m: Turno['m']) => {
    const by = new Map<string, CountryMiss>();
    for (const x of turni) {
      if (x.m !== m) continue;
      const e = by.get(x.id) ?? { id: x.id, errori: 0, tentativi: 0 };
      e.tentativi++;
      if (!x.ok) e.errori++;
      by.set(x.id, e);
    }
    return [...by.values()].filter((e) => e.errori > 0)
      .sort((a, b) => b.errori - a.errori || pct(b.errori, b.tentativi) - pct(a.errori, a.tentativi) || a.id.localeCompare(b.id));
  };

  const conf = new Map<string, Confusion>();
  for (const x of turni) {
    if (x.m !== 'stato' || x.ok || !x.tocco) continue;
    const k = `${x.id}>${x.tocco}`;
    const e = conf.get(k) ?? { cercato: x.id, toccato: x.tocco, volte: 0 };
    e.volte++;
    conf.set(k, e);
  }

  const kms = turni.filter((x) => x.m === 'capitale' && x.nome && x.km != null).map((x) => x.km!).sort((a, b) => a - b);
  const routes = turni.filter((x) => x.m === 'confini' && !x.resa);
  const allRoutes = turni.filter((x) => x.m === 'confini');
  const inds = new Map<string, IndicatorStats>();
  for (const x of turni) {
    if (x.m !== 'chi' || !x.ind) continue;
    const e = inds.get(x.ind) ?? { ind: x.ind, giusti: 0, tentativi: 0 };
    e.tentativi++;
    if (x.ok) e.giusti++;
    inds.set(x.ind, e);
  }

  return {
    partite: games.length,
    turni: turni.length,
    precisione: pct(turni.filter((x) => x.ok).length, turni.length),
    serie: streak(games, now),
    perGioco,
    andamento: games.slice(-30).map((g) => ({ t: g.t, gioco: g.gioco, quota: pct(g.punti, g.max) })),
    sbagliStati: misses('stato'),
    sbagliCapitali: misses('capitale'),
    confusioni: [...conf.values()].filter((c) => c.volte > 0).sort((a, b) => b.volte - a.volte),
    kmCapitale: kms.length ? kms[Math.floor(kms.length / 2)] : null,
    confiniPerfetti: allRoutes.length ? pct(routes.filter((x) => x.extra === 0).length, allRoutes.length) : null,
    indicatori: [...inds.values()].sort((a, b) => pct(a.giusti, a.tentativi) - pct(b.giusti, b.tentativi)),
  };
}

/** File di esportazione: tutti i progressi, con un'intestazione per riconoscerlo. */
export function exportFile(p: Progress): string {
  return JSON.stringify({ app: 'atlante', versione: 1, esportato: new Date().toISOString(), progressi: p }, null, 1);
}

/** Legge un file esportato; unisce i progressi a quelli presenti senza perdere nulla. */
export function importFile(text: string, current: Progress): Progress {
  const f = JSON.parse(text);
  if (f?.app !== 'atlante' || !f.progressi) throw new Error('not an Atlante file');
  return mergeProgress(current, f.progressi as Partial<Progress>);
}

/** Unisce due salvataggi (per esempio questo browser e l'account) senza perdere nulla. */
export function mergeProgress(current: Progress, inc: Partial<Progress>): Progress {
  const out: Progress = structuredClone(current);
  for (const [id, e] of Object.entries(inc.paesi ?? {})) {
    const c = (out.paesi[id] ??= { giuste: 0, tentativi: 0 });
    c.giuste = Math.max(c.giuste, e.giuste ?? 0);
    c.tentativi = Math.max(c.tentativi, e.tentativi ?? 0);
  }
  for (const [d, v] of Object.entries(inc.giornaliere ?? {})) if (out.giornaliere[d] == null) out.giornaliere[d] = v;
  for (const [k, v] of Object.entries(inc.record ?? {})) out.record[k] = Math.max(out.record[k] ?? -1, v);
  const seen = new Set(out.partite.map((g) => g.t + g.gioco));
  for (const g of inc.partite ?? []) if (g?.t && !seen.has(g.t + g.gioco)) out.partite.push(g);
  out.partite.sort((a, b) => a.t.localeCompare(b.t));
  if (out.partite.length > MAX_PARTITE) out.partite.splice(0, out.partite.length - MAX_PARTITE);
  return out;
}
