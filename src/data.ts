import { feature } from 'topojson-client';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import { geoArea, geoCentroid } from 'd3-geo';

export interface City { nome: string; lon: number; lat: number; wikidata?: string }
export interface CapitalInfo { citta?: City[]; nome_mostrato?: string; nota?: string; escludi?: boolean }
export interface CountryProps { id: string; nome: string; continente: string; regione: string; gioca: number; wikidata?: string; iso2?: string }
export type CountryFeature = Feature<Geometry, CountryProps>;

export interface Country {
  id: string;
  iso2: string;
  nome: string;
  continente: string;
  regione: string;
  feature: CountryFeature;
  centroid: [number, number];
  area: number; // steradianti
  capitale?: CapitalInfo;
}

export interface Meta { fonte: string; versione: string; scaricato: string; generato: string; bandiere?: string }

export interface GameData {
  all: CountryFeature[];
  playable: Country[];
  byId: Map<string, Country>;
  meta: Meta;
}

const CONTINENTI: Record<string, string> = {
  Africa: 'Africa', Asia: 'Asia', Europe: 'Europa', 'North America': 'Nord America',
  'South America': 'Sud America', Oceania: 'Oceania', 'Seven seas (open ocean)': 'Oceani',
};

const REGIONI: Record<string, string> = {
  'Eastern Africa': 'Africa orientale', 'Middle Africa': 'Africa centrale', 'Northern Africa': 'Africa settentrionale',
  'Southern Africa': 'Africa meridionale', 'Western Africa': 'Africa occidentale', Caribbean: 'Caraibi',
  'Central America': 'America centrale', 'South America': 'America meridionale', 'Northern America': 'America settentrionale',
  'Central Asia': 'Asia centrale', 'Eastern Asia': 'Asia orientale', 'South-Eastern Asia': 'Sud-est asiatico',
  'Southern Asia': 'Asia meridionale', 'Western Asia': 'Asia occidentale', 'Eastern Europe': 'Europa orientale',
  'Northern Europe': 'Europa settentrionale', 'Southern Europe': 'Europa meridionale', 'Western Europe': 'Europa occidentale',
  'Australia and New Zealand': 'Australia e Nuova Zelanda', Melanesia: 'Melanesia', Micronesia: 'Micronesia',
  Polynesia: 'Polinesia', 'Seven seas (open ocean)': 'Oceani',
};

export const continenteIt = (c: string) => CONTINENTI[c] ?? c;
export const regioneIt = (r: string) => REGIONI[r] ?? r;

export async function loadData(base = './data/'): Promise<GameData> {
  const [topo, caps, meta] = await Promise.all([
    fetch(base + 'countries.topo.json').then((r) => r.json()),
    fetch(base + 'capitals.json').then((r) => r.json()),
    fetch(base + 'meta.json').then((r) => r.json()),
  ]);
  return buildData(topo, caps, meta);
}

export function buildData(topo: any, caps: any, meta: Meta): GameData {
  const key = Object.keys(topo.objects)[0];
  const fc = feature(topo, topo.objects[key]) as unknown as FeatureCollection<Geometry, CountryProps>;
  const playable: Country[] = [];
  const byId = new Map<string, Country>();
  for (const f of fc.features) {
    if (!f.properties.gioca) continue;
    const c: Country = {
      id: f.properties.id,
      iso2: f.properties.iso2 ?? '',
      nome: f.properties.nome,
      continente: continenteIt(f.properties.continente),
      regione: regioneIt(f.properties.regione),
      feature: f,
      centroid: geoCentroid(f) as [number, number],
      area: geoArea(f),
      capitale: caps.capitali[f.properties.id],
    };
    playable.push(c);
    byId.set(c.id, c);
  }
  return { all: fc.features, playable, byId, meta };
}

export const capitalName = (c: Country) =>
  c.capitale?.nome_mostrato ?? c.capitale?.citta?.map((x) => x.nome).join(', ') ?? '';

/** Nome principale della capitale (quello da indovinare). */
export const capitalPrimary = (c: Country) => c.capitale?.nome_mostrato ?? c.capitale?.citta?.[0]?.nome ?? '';
