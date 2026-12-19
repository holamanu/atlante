// Chicche storiche verificate: nomi di un tempo, capitali precedenti, ingresso all'ONU.
// Dati in public/data/storia.json (fonti in data/storia.json).
import { L } from './i18n';
import type { Country, GameData } from './data';
import { shuffle } from './rng';

export interface OldName { iso: string; it: string; en: string; fino: number; wikidata: string }
export interface OldCapital { iso: string; it: string; en: string; dal: number | null; al: number; wikidata: string; testo?: { it: string; en: string } }
export interface StoriaFile {
  onu: Record<string, string>;
  onu_note: Record<string, { it: string; en: string }>;
  nomi: OldName[];
  capitali: OldCapital[];
}

const EMPTY: StoriaFile = { onu: {}, onu_note: {}, nomi: [], capitali: [] };
let storia: StoriaFile = EMPTY;
export const setStoria = (s: StoriaFile | null) => { storia = s ?? EMPTY; };

export const oldNameLabel = (n: OldName) => L(n.it, n.en);
const span = (c: OldCapital) => (c.dal ? `${c.dal}–${c.al}` : L(`fino al ${c.al}`, `until ${c.al}`));
const andList = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${L('e', 'and')} ${xs.at(-1)}`);

/** Le chicche disponibili per uno stato, dalla più curiosa alla più comune. */
export function factsFor(iso: string, skipOldName = false): string[] {
  const out: string[] = [];
  const nomi = storia.nomi.filter((n) => n.iso === iso);
  if (!skipOldName && nomi.length) {
    out.push(andList(nomi.map((n) => L(`fino al ${n.fino} si chiamava ${n.it}`, `until ${n.fino} it was called ${n.en}`)))
      .replace(/^./, (ch) => ch.toUpperCase()) + '.');
  }
  const caps = storia.capitali.filter((c) => c.iso === iso);
  const own = caps.find((c) => c.testo);
  if (own) out.push(L(own.testo!.it, own.testo!.en));
  else if (caps.length) {
    const list = andList(caps.map((c) => `${L(c.it, c.en)} (${span(c)})`));
    out.push(caps.length > 1 ? L(`In passato le capitali furono ${list}.`, `Former capitals: ${list}.`)
      : L(`In passato la capitale era ${list}.`, `The capital used to be ${list}.`));
  }
  const note = storia.onu_note[iso];
  const d = storia.onu[iso];
  if (note) out.push(L(note.it, note.en));
  else if (d) {
    const y = d.slice(0, 4);
    out.push(y === '1945' ? L("È tra i membri fondatori dell'ONU (1945).", 'It is a founding member of the UN (1945).')
      : L(`È membro dell'ONU dal ${y}.`, `It has been a UN member since ${y}.`));
  }
  return out;
}

/** La chicca da mostrare nella scheda della risposta (la prima, la più curiosa). */
export const didYouKnow = (iso: string, skipOldName = false) => factsFor(iso, skipOldName)[0] ?? null;

// ---------- Com'era il mondo ----------
export interface PastQuestion { name: OldName; country: Country }
export const PAST_ROUNDS = 10;
export const PAST_MIN = 5;

export function pastPool(data: GameData, continente: string | null): PastQuestion[] {
  return storia.nomi
    .map((name) => ({ name, country: data.byId.get(name.iso)! }))
    .filter((q) => q.country && (!continente || q.country.continente === continente));
}

/** Un nome per stato (se uno stato ne ha più d'uno se ne sceglie uno a caso). */
export function makePast(data: GameData, continente: string | null, rnd = Math.random, n = PAST_ROUNDS): PastQuestion[] {
  const seen = new Set<string>();
  return shuffle(pastPool(data, continente), rnd).filter((q) => !seen.has(q.country.id) && seen.add(q.country.id)).slice(0, n);
}
