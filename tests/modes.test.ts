import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { buildData } from '../src/data';
import { borderOf, makeRoutes, minSteps, scoreRoute, shortestPath, type Borders } from '../src/borders';
import { INDICATORS, makeDuels, statOf, winner, type StatsFile } from '../src/stats';
import { REGIONS } from '../src/regions';
import { seeded } from '../src/rng';
import { setLang } from '../src/i18n';

setLang('it', false);

const read = (p: string) => JSON.parse(fs.readFileSync(new URL('../public/data/' + p, import.meta.url), 'utf8'));
const data = buildData(read('countries.topo.json'), read('capitals.json'), read('meta.json'));
const borders: Borders = read('borders.json');
const stats: StatsFile = read('stats.json');

describe('confini', () => {
  it('sono simmetrici e solo tra stati giocabili', () => {
    for (const [a, list] of Object.entries(borders)) for (const b of list) {
      expect(data.byId.has(b), b).toBe(true);
      expect(borderOf(borders, b, a), `${a}-${b}`).toBe(true);
    }
  });
  it('confini noti', () => {
    expect(borders.ITA).toEqual(['AUT', 'CHE', 'FRA', 'SMR', 'SVN', 'VAT']);
    for (const isola of ['AUS', 'JPN', 'ISL', 'CUB', 'NZL', 'MDG', 'CYP']) expect(borders[isola], isola).toEqual([]);
    expect(borderOf(borders, 'ESP', 'MAR')).toBe(true); // Ceuta e Melilla
    expect(borderOf(borders, 'FRA', 'BRA')).toBe(true); // Guyana francese
  });
  it('percorso più breve', () => {
    expect(minSteps(borders, 'ESP', 'DEU')).toBe(1);
    expect(minSteps(borders, 'PRT', 'POL')).toBe(3);
    expect(minSteps(borders, 'ITA', 'AUS')).toBeNull();
    const p = shortestPath(borders, 'PRT', 'POL', seeded(1))!;
    expect(p[0]).toBe('PRT');
    expect(p.at(-1)).toBe('POL');
    expect(p.length).toBe(5);
    for (let i = 1; i < p.length; i++) expect(borderOf(borders, p[i - 1], p[i])).toBe(true);
  });
  it('genera 5 percorsi validi in ogni zona con abbastanza confini', () => {
    for (const zona of [null, ...REGIONS.map((r) => r.nome).filter((n) => n !== 'Oceania')]) {
      const routes = makeRoutes(data, borders, zona, seeded(7));
      expect(routes.length, zona ?? 'mondo').toBe(5);
      for (const r of routes) {
        expect(r.ottimo).toBeGreaterThanOrEqual(2);
        expect(r.ottimo).toBeLessThanOrEqual(4);
        expect(minSteps(borders, r.from.id, r.to.id)).toBe(r.ottimo);
        if (zona) expect([r.from.continente, r.to.continente]).toEqual([zona, zona]);
      }
    }
  });
  it('punteggio', () => {
    expect(scoreRoute(3, 3, 0, 0)).toBe(100);
    expect(scoreRoute(3, 5, 1, 0)).toBe(50);
    expect(scoreRoute(2, 9, 0, 0)).toBe(0);
  });
});

describe('statistiche della Banca Mondiale', () => {
  it('ci sono per tutti gli stati tranne la Città del Vaticano', () => {
    expect(stats.aggiornato).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    for (const c of data.playable) {
      if (c.id === 'VAT') continue;
      expect(stats.valori[c.id]['SP.POP.TOTL'], c.id).toBeTruthy();
      expect(stats.valori[c.id]['AG.SRF.TOTL.K2'], c.id).toBeTruthy();
    }
  });
  it('valori plausibili', () => {
    const v = (id: string, k: string) => stats.valori[id][k][0];
    expect(v('ITA', 'SP.POP.TOTL')).toBeGreaterThan(55e6);
    expect(v('ITA', 'SP.POP.TOTL')).toBeLessThan(62e6);
    expect(v('RUS', 'AG.SRF.TOTL.K2')).toBeGreaterThan(17e6);
    expect(v('IND', 'SP.POP.TOTL')).toBeGreaterThan(v('CHN', 'SP.POP.TOTL'));
  });
  it('le sfide non hanno quasi-pareggi né dati vecchi', () => {
    for (const zona of [null, ...REGIONS.map((r) => r.nome)]) {
      const duels = makeDuels(data, stats, zona, seeded(3));
      expect(duels.length, zona ?? 'mondo').toBe(10);
      expect(new Set(duels.map((d) => d.ind.codice)).size).toBe(INDICATORS.length);
      for (const d of duels) {
        expect(d.a.id).not.toBe(d.b.id);
        expect(d.ind.vicini(d.va[0], d.vb[0])).toBe(false);
        expect(statOf(stats, d.ind, d.a)).toEqual(d.va);
        expect(winner(d).id).toBe(d.va[0] > d.vb[0] ? d.a.id : d.b.id);
      }
    }
  });
  it('il PIL di più di 5 anni prima non si usa', () => {
    const pil = INDICATORS.find((i) => i.codice === 'NY.GDP.PCAP.CD')!;
    expect(statOf(stats, pil, data.byId.get('ERI')!)).toBeNull(); // dato del 2011
    expect(statOf(stats, pil, data.byId.get('ITA')!)).not.toBeNull();
  });
  it('formati in italiano', () => {
    const f = (k: string, v: number) => INDICATORS.find((i) => i.codice === k)!.unita(v);
    expect(f('SP.POP.TOTL', 58943146)).toBe('58,9 milioni di abitanti');
    expect(f('SP.POP.TOTL', 34109)).toBe('34.109 abitanti');
    expect(f('AG.SRF.TOTL.K2', 302070)).toBe('302.070 km²');
    expect(f('SP.DYN.LE00.IN', 84)).toBe('84 anni');
  });
});

describe('inglese', () => {
  it('ogni stato e ogni capitale ha il nome inglese', async () => {
    const { capitalPrimary, capitalNote } = await import('../src/data');
    setLang('en', false);
    try {
      for (const c of data.playable) {
        expect(c.feature.properties.nome_en, c.id).toBeTruthy();
        if (!c.capitale?.escludi) expect(capitalPrimary(c), c.id).toMatch(/\S/);
        if (c.capitale?.nota) expect(c.capitale.nota_en, c.id).toBeTruthy();
      }
      const by = (id: string) => data.byId.get(id)!;
      expect(by('ITA').nome).toBe('Italy');
      expect(capitalPrimary(by('ITA'))).toBe('Rome');
      expect(capitalPrimary(by('KAZ'))).toBe('Astana');
      expect(by('DEU').regione).toBe('Western Europe');
      expect(capitalNote(by('NRU'))).toMatch(/Nauru has no official capital/);
      expect(INDICATORS[0].unita(58943146)).toBe('58.9 million people');
      expect(INDICATORS[0].domanda).toBe('Which has more people?');
    } finally {
      setLang('it', false);
    }
    expect(data.byId.get('ITA')!.nome).toBe('Italia');
    expect(capitalPrimary(data.byId.get('KAZ')!)).toBe('Astana');
  });
});
