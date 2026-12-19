import { geoContains, geoDistance } from 'd3-geo';
import type { CountryFeature } from './data';

export const EARTH_RADIUS_KM = 6371;
export type LonLat = [number, number];

export const kmBetween = (a: LonLat, b: LonLat) => geoDistance(a, b) * EARTH_RADIUS_KM;

/** Distanza in km da un punto al confine più vicino di uno stato (0 se il punto è dentro). */
export function kmToCountry(p: LonLat, f: CountryFeature): number {
  if (geoContains(f, p)) return 0;
  let best = Infinity;
  const g = f.geometry;
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  for (const poly of polys) {
    for (const ring of poly) {
      for (let i = 0; i < ring.length - 1; i++) {
        best = Math.min(best, kmToSegment(p, ring[i] as LonLat, ring[i + 1] as LonLat));
      }
    }
  }
  return best;
}

/** Distanza approssimata punto-segmento: campiona il segmento (i segmenti semplificati sono corti). */
function kmToSegment(p: LonLat, a: LonLat, b: LonLat): number {
  const d = kmBetween(a, b);
  const steps = Math.max(1, Math.ceil(d / 25));
  let best = Infinity;
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const q: LonLat = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    best = Math.min(best, kmBetween(p, q));
  }
  return best;
}

export const formatKm = (km: number) =>
  km < 1 ? 'meno di 1 km' : `${Math.round(km).toLocaleString('it-IT')} km`;
