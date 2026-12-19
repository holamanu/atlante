import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { buildData } from '../src/data';
import { didYouKnow, factsFor, makePast, pastPool, setStoria, type StoriaFile } from '../src/past';
import { REGIONS } from '../src/regions';
import { seeded } from '../src/rng';
import { setLang } from '../src/i18n';

setLang('it', false);

const read = (p: string) => JSON.parse(fs.readFileSync(new URL('../public/data/' + p, import.meta.url), 'utf8'));
const data = buildData(read('countries.topo.json'), read('capitals.json'), read('meta.json'));
const storia: StoriaFile = read('storia.json');
setStoria(storia);

describe('chicche storiche', () => {
  it('193 membri ONU con le date della lista ufficiale', () => {
    expect(Object.keys(storia.onu)).toHaveLength(193);
    expect(storia.onu.ITA).toBe('1955-12-14');
    expect(storia.onu.CHE).toBe('2002-09-10');
    expect(storia.onu.SSD).toBe('2011-07-14');
    expect(storia.onu.DNK).toBe('1945-10-24');
    expect(storia.onu.EGY).toBe('1945-10-24'); // Wikidata diceva 1971
  });
  it('nomi e capitali di un tempo sono stati giocabili, con IT, EN e Wikidata', () => {
    for (const x of [...storia.nomi, ...storia.capitali]) {
      expect(data.byId.has(x.iso), x.iso).toBe(true);
      expect(x.it && x.en, x.iso).toBeTruthy();
      expect(x.wikidata).toMatch(/^Q\d+$/);
    }
  });
  it('frasi in italiano e in inglese', () => {
    expect(didYouKnow('LKA')).toBe('Fino al 1972 si chiamava Ceylon.');
    expect(didYouKnow('ITA')).toBe('In passato le capitali furono Torino (1861–1865) e Firenze (1865–1871).');
    expect(didYouKnow('FRA')).toBe("È tra i membri fondatori dell'ONU (1945).");
    expect(didYouKnow('CHE')).toBe("È membro dell'ONU dal 2002.");
    expect(didYouKnow('LKA', true)).toBe("È membro dell'ONU dal 1955.");
    expect(didYouKnow('XXX')).toBeNull();
    setLang('en', false);
    expect(didYouKnow('BRA')).toBe('The capital used to be Rio de Janeiro (until 1960).');
    expect(factsFor('MMR')[0]).toBe('Until 1989 it was called Burma.');
    setLang('it', false);
  });
  it("Com'era il mondo: domande senza doppioni, giocabile in Africa e Asia", () => {
    const qs = makePast(data, null, seeded(1));
    expect(qs).toHaveLength(10);
    expect(new Set(qs.map((q) => q.country.id)).size).toBe(10);
    expect(pastPool(data, 'Africa').length).toBeGreaterThanOrEqual(10);
    expect(pastPool(data, 'Asia').length).toBeGreaterThanOrEqual(5);
    expect(REGIONS.length).toBeGreaterThan(0);
  });
});
