import { describe, expect, it } from 'vitest';
import { addGame, computeStats, exportFile, importFile, streak, MAX_PARTITE, type Partita } from '../src/history';
import type { Progress } from '../src/progress';

const empty = (): Progress => ({ paesi: {}, giornaliere: {}, record: {}, partite: [] });
const game = (t: string, over: Partial<Partita> = {}): Partita => ({ t, gioco: 'stato', zona: null, punti: 100, max: 200, turni: [], ...over });

describe('storico', () => {
  it('serie di giorni consecutivi', () => {
    const now = new Date('2026-12-19T15:00:00');
    const g = (d: string) => game(`${d}T10:00:00`);
    expect(streak([g('2026-12-19'), g('2026-12-18'), g('2026-12-17'), g('2026-12-15')], now)).toBe(3);
    expect(streak([g('2026-12-18'), g('2026-12-17')], now)).toBe(2); // oggi non ancora giocato
    expect(streak([g('2026-12-16')], now)).toBe(0);
  });

  it('statistiche sugli errori e confusioni', () => {
    const s = computeStats([
      game('2026-12-18T10:00:00', { turni: [
        { m: 'stato', id: 'SVN', p: 0, ok: false, tocco: 'SVK' },
        { m: 'stato', id: 'SVN', p: 0, ok: false, tocco: 'SVK' },
        { m: 'stato', id: 'ITA', p: 100, ok: true },
        { m: 'capitale', id: 'AUS', p: 0, ok: false, nome: false },
        { m: 'capitale', id: 'FRA', p: 100, ok: true, nome: true, km: 4 },
        { m: 'capitale', id: 'DEU', p: 90, ok: true, nome: true, km: 40 },
      ] }),
      game('2026-12-19T10:00:00', { gioco: 'confini', punti: 200, max: 200, turni: [
        { m: 'confini', id: 'PRT', a: 'POL', p: 100, ok: true, extra: 0, errori: 0, aiuti: 0 },
        { m: 'confini', id: 'ESP', a: 'ITA', p: 0, ok: false, resa: true },
      ] }),
      game('2026-12-19T11:00:00', { gioco: 'chi', turni: [
        { m: 'chi', id: 'IND', a: 'CHN', p: 100, ok: true, ind: 'SP.POP.TOTL' },
        { m: 'chi', id: 'NOR', a: 'SWE', p: 0, ok: false, ind: 'NY.GDP.PCAP.CD' },
      ] }),
    ], new Date('2026-12-19T12:00:00'));
    expect(s.partite).toBe(3);
    expect(s.turni).toBe(10);
    expect(s.precisione).toBeCloseTo(5 / 10);
    expect(s.serie).toBe(2);
    expect(s.sbagliStati[0]).toEqual({ id: 'SVN', errori: 2, tentativi: 2 });
    expect(s.confusioni[0]).toEqual({ cercato: 'SVN', toccato: 'SVK', volte: 2 });
    expect(s.sbagliCapitali.map((x) => x.id)).toEqual(['AUS']);
    expect(s.kmCapitale).toBe(40);
    expect(s.confiniPerfetti).toBeCloseTo(0.5);
    expect(s.indicatori[0].ind).toBe('NY.GDP.PCAP.CD'); // il peggiore per primo
    expect(s.perGioco.confini!.media).toBe(1);
    expect(s.andamento.length).toBe(3);
  });

  it('lo storico ha un limite', () => {
    const p = empty();
    for (let i = 0; i < MAX_PARTITE + 5; i++) addGame(p, game(new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString()));
    expect(p.partite.length).toBe(MAX_PARTITE);
  });

  it('esporta e importa unendo senza duplicati', () => {
    const a = empty();
    a.record['stato:mondo'] = 700;
    a.paesi.ITA = { giuste: 2, tentativi: 3 };
    addGame(a, game('2026-12-18T10:00:00.000Z'));
    const b = empty();
    b.record['stato:mondo'] = 500;
    b.record['chi:mondo'] = 800;
    addGame(b, game('2026-12-17T10:00:00.000Z'));
    addGame(b, game('2026-12-18T10:00:00.000Z'));
    const merged = importFile(exportFile(a), b);
    expect(merged.record).toEqual({ 'stato:mondo': 700, 'chi:mondo': 800 });
    expect(merged.partite.map((g) => g.t)).toEqual(['2026-12-17T10:00:00.000Z', '2026-12-18T10:00:00.000Z']);
    expect(merged.paesi.ITA).toEqual({ giuste: 2, tentativi: 3 });
    expect(() => importFile('{"ciao":1}', b)).toThrow();
  });
});
