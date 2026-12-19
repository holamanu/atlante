import type { Answer } from './game';
import type { Partita } from './history';

const KEY = 'atlante.progress.v1';
export interface CountryProgress { giuste: number; tentativi: number }
export interface Progress { paesi: Record<string, CountryProgress>; giornaliere: Record<string, number>; record: Record<string, number>; partite: Partita[] }

export function loadProgress(): Progress {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? '');
    return { paesi: p.paesi ?? {}, giornaliere: p.giornaliere ?? {}, record: p.record ?? {}, partite: Array.isArray(p.partite) ? p.partite : [] };
  } catch {
    return { paesi: {}, giornaliere: {}, record: {}, partite: [] };
  }
}

export function saveProgress(p: Progress) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* spazio pieno o archivio non disponibile */ }
}

export function recordAnswer(p: Progress, a: Answer) {
  const e = (p.paesi[a.question.country.id] ??= { giuste: 0, tentativi: 0 });
  e.tentativi++;
  if (a.correct) e.giuste++;
}

/** 0 = mai visto, 1..3 = livello di padronanza */
export function mastery(p: Progress, id: string): number {
  const e = p.paesi[id];
  if (!e || !e.giuste) return 0;
  return Math.min(3, e.giuste);
}
