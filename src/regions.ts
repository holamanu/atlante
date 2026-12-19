/** Inquadrature fisse per continente: i centroidi veri sono falsati dai territori d'oltremare (es. Guyana francese). */
export interface RegionView { nome: string; lon: number; lat: number; zoom: number; box: [[number, number], [number, number]] }

export const REGIONS: RegionView[] = [
  { nome: 'Europa', lon: 15, lat: 52, zoom: 2.6, box: [[-25, 34], [45, 71]] },
  { nome: 'Africa', lon: 18, lat: 2, zoom: 1.7, box: [[-20, -36], [53, 38]] },
  { nome: 'Asia', lon: 88, lat: 30, zoom: 1.4, box: [[25, -11], [150, 56]] },
  { nome: 'Nord America', lon: -90, lat: 35, zoom: 1.5, box: [[-170, 7], [-52, 72]] },
  { nome: 'Sud America', lon: -60, lat: -18, zoom: 1.8, box: [[-82, -56], [-34, 13]] },
  { nome: 'Oceania', lon: 155, lat: -15, zoom: 1.5, box: [[110, -48], [180, 20]] },
];

export const regionByName = (n: string | null) => REGIONS.find((r) => r.nome === n) ?? null;
