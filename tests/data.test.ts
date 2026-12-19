import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { buildData } from '../src/data';
import { kmBetween, kmToCountry } from '../src/geo';
import { candidates, dailyQuestions, hintArea, letterTiles, pool, scoreCapital, scoreState } from '../src/game';
import { seeded } from '../src/rng';
import { setLang } from '../src/i18n';

setLang('it', false);

const read = (p: string) => JSON.parse(fs.readFileSync(new URL('../public/data/' + p, import.meta.url), 'utf8'));
const caps = read('capitals.json');
const data = buildData(read('countries.topo.json'), caps, read('meta.json'));
const un = JSON.parse(fs.readFileSync(new URL('../data/un-members.json', import.meta.url), 'utf8'));

describe('dati', () => {
  it('ha tutti i 193 membri ONU + 2 osservatori', () => {
    expect(un.membri.length).toBe(193);
    expect(data.playable.length).toBe(195);
    for (const iso of [...un.membri, ...un.osservatori]) expect(data.byId.has(iso), iso).toBe(true);
  });

  it('ogni stato ha un nome italiano', () => {
    for (const c of data.playable) expect(c.nome?.trim().length, c.id).toBeGreaterThan(1);
  });

  it('ogni stato ha almeno una capitale oppure una nota che spiega perché è escluso', () => {
    for (const c of data.playable) {
      const k = c.capitale;
      expect(k, c.id).toBeTruthy();
      if (k!.escludi) expect(k!.nota, c.id).toBeTruthy();
      else expect(k!.citta!.length, c.id).toBeGreaterThan(0);
    }
  });

  it('ogni capitale cade dentro il suo stato (tolleranza 15 km per i contorni semplificati)', () => {
    const fuori: string[] = [];
    for (const c of data.playable) {
      for (const city of c.capitale?.citta ?? []) {
        const km = kmToCountry([city.lon, city.lat], c.feature);
        if (km > 15) fuori.push(`${c.id} ${city.nome} ${km.toFixed(1)} km`);
      }
    }
    expect(fuori).toEqual([]);
  });

  it('corregge gli errori noti di Natural Earth', () => {
    const names = (id: string) => data.byId.get(id)!.capitale!.citta!.map((x) => x.nome);
    expect(names('ZAF')).not.toContain('Johannesburg');
    expect(names('MMR')).toEqual(['Naypyidaw']);
    expect(names('TZA')).toEqual(['Dodoma']);
    expect(data.byId.get('PLW')!.capitale!.nome_mostrato).toBe('Ngerulmud');
  });
});

describe('gioco', () => {
  it('trova lo stato: toccare dentro lo stato giusto vale 100', () => {
    const ita = data.byId.get('ITA')!;
    const a = scoreState({ mode: 'stato', country: ita }, ita, [12.5, 42.0]);
    expect(a.points).toBe(100);
  });

  it('trova lo stato: sbagliare di poco vale più che sbagliare di molto', () => {
    const ita = data.byId.get('ITA')!;
    const near = scoreState({ mode: 'stato', country: ita }, data.byId.get('FRA'), [6.0, 45.0]);
    const far = scoreState({ mode: 'stato', country: ita }, data.byId.get('BRA'), [-50, -10]);
    expect(near.points).toBeGreaterThan(far.points);
    expect(far.points).toBeLessThan(5);
  });

  it('capitali: con più capitali vale la più vicina', () => {
    const bol = data.byId.get('BOL')!;
    const a = scoreCapital({ mode: 'capitale', country: bol }, [-68.15, -16.5]); // La Paz
    expect(a.points).toBe(100);
  });

  it('capitali: nome sbagliato vale al massimo 50', () => {
    const fra = data.byId.get('FRA')!;
    const a = scoreCapital({ mode: 'capitale', country: fra }, [2.35, 48.86], false);
    expect(a.points).toBe(50);
    expect(a.correct).toBe(false);
  });

  it('lettere: le tessere sono una permutazione del nome senza spazi', () => {
    const { slots, tiles } = letterTiles("Città del Capo", seeded(3), false);
    expect(slots.filter((x) => x === null).length).toBe(tiles.length);
    expect([...tiles].sort().join('')).toBe([..."CITTÀDELCAPO"].sort().join(''));
    expect(slots[5]).toBe(' ');
  });

  it('lettere: nei nomi lunghi l\'iniziale di ogni parola è già al suo posto', () => {
    const { slots } = letterTiles('Sri Jayawardenapura Kotte', seeded(3));
    expect(slots[0]).toBe('S');
    expect(slots[4]).toBe('J');
    expect(slots[20]).toBe('K');
    expect(slots[1]).toBe(null);
  });

  it('la sfida del giorno ha 3 stati e 2 capitali', () => {
    const modes = dailyQuestions(data, '2026-12-19').map((q) => q.mode).sort();
    expect(modes).toEqual(['capitale', 'capitale', 'stato', 'stato', 'stato']);
  });

  it('ogni stato giocabile ha la sua bandiera', () => {
    for (const c of data.playable) expect(fs.existsSync(new URL(`../public/flags/${c.iso2}.svg`, import.meta.url)), c.id).toBe(true);
  });

  it('capitali: gli stati esclusi non vengono chiesti', () => {
    const ids = pool(data, 'capitale', null).map((c) => c.id);
    for (const id of ['ISR', 'PSE', 'NRU']) expect(ids).not.toContain(id);
  });

  it('la sfida del giorno è uguale per tutti nella stessa data', () => {
    const a = dailyQuestions(data, '2026-12-19').map((q) => q.mode + q.country.id);
    const b = dailyQuestions(data, '2026-12-19').map((q) => q.mode + q.country.id);
    const c = dailyQuestions(data, '2026-12-20').map((q) => q.mode + q.country.id);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
    expect(new Set(a.map((x) => x.slice(-3))).size).toBe(5);
  });

  it('aiuti: tolgono punti e restano onesti', () => {
    const ita = data.byId.get('ITA')!;
    expect(scoreState({ mode: 'stato', country: ita }, ita, [12.5, 42], 50).points).toBe(50);
    const fra = data.byId.get('FRA')!;
    expect(scoreCapital({ mode: 'capitale', country: fra }, [2.35, 48.86], true, 30, 20).points).toBe(60);
    const cs = candidates(data, ita, seeded(2));
    expect(cs.length).toBe(4);
    expect(new Set(cs.map((c) => c.id)).size).toBe(4);
    expect(cs.some((c) => c.id === 'ITA')).toBe(true);
    for (let i = 0; i < 50; i++) {
      const a = hintArea([2.35, 48.86], seeded(i));
      expect(kmBetween(a.center, [2.35, 48.86])).toBeLessThanOrEqual(a.rKm * 0.6 + 0.01);
    }
  });
});
