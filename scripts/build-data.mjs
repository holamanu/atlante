// Genera i dati del gioco da Natural Earth (versione fissa) + decisioni in data/.
// Uso: node scripts/build-data.mjs   (dopo scripts/fetch-sources.sh)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { geoArea } from 'd3-geo';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const src = (f) => path.join(root, 'sources', f);
const readJSON = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

const versions = readJSON(src('versions.json'));
const un = readJSON(path.join(root, 'data/un-members.json'));
const overrides = readJSON(path.join(root, 'data/capitals-overrides.json'));
const playable = new Set([...un.membri, ...un.osservatori]);
// Codici Natural Earth che differiscono da ISO 3166-1
const neToIso = { SDS: 'SSD', PSX: 'PSE' };
const isoOf = (p) => neToIso[p.ADM0_A3] ?? p.ADM0_A3;

const countries = readJSON(src('ne_10m_admin_0_countries_ita.geojson'));
const places = readJSON(src('ne_10m_populated_places.geojson'));

const report = { errori: [], avvisi: [] };
const features = [];
const seen = new Set();
for (const f of countries.features) {
  const p = f.properties;
  if (p.ADM0_A3 === 'ATA') continue; // Antartide fuori dalla mappa di gioco
  const iso = isoOf(p);
  const isPlayable = playable.has(iso) && !seen.has(iso);
  if (isPlayable) seen.add(iso);
  features.push({
    type: 'Feature',
    geometry: f.geometry,
    properties: {
      id: iso,
      nome: p.NAME_IT,
      continente: p.CONTINENT,
      regione: p.SUBREGION,
      gioca: isPlayable ? 1 : 0,
      wikidata: p.WIKIDATAID,
    },
  });
}
for (const iso of playable) if (!seen.has(iso)) report.errori.push(`Stato giocabile senza forma in Natural Earth: ${iso}`);

// Gli stati piccoli (isole, atolli) restano a piena risoluzione: la semplificazione li cancellerebbe.
const SMALL_KM2 = 30000;
const km2 = (f) => geoArea(f) * 6371 ** 2;
const big = features.filter((f) => km2(f) >= SMALL_KM2);
const small = features.filter((f) => km2(f) < SMALL_KM2);
const tmpBig = path.join(root, 'sources', '_big.geojson');
const tmpSmall = path.join(root, 'sources', '_small.geojson');
fs.writeFileSync(tmpBig, JSON.stringify({ type: 'FeatureCollection', features: big }));
fs.writeFileSync(tmpSmall, JSON.stringify({ type: 'FeatureCollection', features: small }));
const outDir = path.join(root, 'public', 'data');
fs.mkdirSync(outDir, { recursive: true });
const ms = (args) => execFileSync(path.join(root, 'node_modules/.bin/mapshaper'), args, { stdio: 'inherit' });
// Due passaggi separati: se i layer condividono gli archi, mapshaper semplifica anche quelli piccoli.
ms([tmpBig, '-simplify', 'interval=3000', 'keep-shapes', '-o', 'force', tmpBig]);
ms(['-i', tmpBig, tmpSmall, 'combine-files', '-merge-layers', 'force', 'name=paesi',
    '-o', 'format=topojson', 'quantization=1000000', path.join(outDir, 'countries.topo.json')]);
fs.unlinkSync(tmpBig);
fs.unlinkSync(tmpSmall);

// Capitali
const byCountry = {};
for (const f of places.features) {
  const p = f.properties;
  if (!['Admin-0 capital', 'Admin-0 capital alt'].includes(p.FEATURECLA)) continue;
  const iso = neToIso[p.ADM0_A3] ?? p.ADM0_A3;
  (byCountry[iso] ??= []).push({ nome: p.NAME_IT, lon: +p.LONGITUDE.toFixed(4), lat: +p.LATITUDE.toFixed(4), wikidata: p.WIKIDATAID });
}
const capitals = {};
for (const iso of [...playable].sort()) {
  const o = overrides[iso];
  if (o?.escludi) { capitals[iso] = { escludi: true, nota: o.nota }; continue; }
  const cands = byCountry[iso] ?? [];
  let chosen;
  if (o) {
    const all = [...cands, ...places.features.filter((f) => f.properties.ADM0_A3 === iso).map((f) => ({ nome: f.properties.NAME_IT, lon: +f.properties.LONGITUDE.toFixed(4), lat: +f.properties.LATITUDE.toFixed(4), wikidata: f.properties.WIKIDATAID }))];
    chosen = o.risposte.map((n) => all.find((c) => c.nome === n) ?? (report.errori.push(`${iso}: città "${n}" non trovata in Natural Earth`), null)).filter(Boolean);
    // Città assenti da Natural Earth (per esempio capitali nuove): coordinate con fonte dichiarata
    for (const x of o.citta_extra ?? []) chosen.push({ nome: x.nome, lon: x.lon, lat: x.lat, wikidata: x.wikidata });
  } else {
    const main = (places.features.filter((f) => f.properties.FEATURECLA === 'Admin-0 capital' && (neToIso[f.properties.ADM0_A3] ?? f.properties.ADM0_A3) === iso));
    if (main.length !== 1) { report.errori.push(`${iso}: ${main.length} capitali in Natural Earth e nessuna decisione in capitals-overrides.json`); continue; }
    chosen = cands.filter((c) => c.nome === main[0].properties.NAME_IT);
  }
  const entry = { citta: chosen };
  if (o?.nome_mostrato) entry.nome_mostrato = o.nome_mostrato;
  if (o?.nota) entry.nota = o.nota;
  capitals[iso] = entry;
}
const meta = { fonte: 'Natural Earth (punto di vista Italia)', versione: versions.natural_earth, scaricato: versions.downloaded, generato: new Date().toISOString().slice(0, 10) };
fs.writeFileSync(path.join(outDir, 'capitals.json'), JSON.stringify({ meta, capitali: capitals }, null, 1));
fs.writeFileSync(path.join(outDir, 'meta.json'), JSON.stringify(meta, null, 1));
fs.writeFileSync(path.join(root, 'data', 'report-build.json'), JSON.stringify(report, null, 2));
console.log(`Stati giocabili: ${seen.size}/${playable.size}. Errori: ${report.errori.length}`);
report.errori.forEach((e) => console.log('  ERRORE', e));
if (report.errori.length) process.exit(1);
