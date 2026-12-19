// Genera i dati del gioco da Natural Earth (versione fissa) + decisioni in data/.
// Uso: node scripts/build-data.mjs   (dopo scripts/fetch-sources.sh)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { geoArea } from 'd3-geo';
import { neighbors } from 'topojson-client';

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
// Nome inglese: NAME_EN di Natural Earth, con il nome corrente più comune dove NE usa una forma lunga o vecchia
const nameEn = { CHN: 'China', USA: 'United States', CZE: 'Czechia', FSM: 'Micronesia', TLS: 'Timor-Leste' };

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
      nome_en: nameEn[iso] ?? p.NAME_EN,
      continente: p.CONTINENT,
      regione: p.SUBREGION,
      gioca: isPlayable ? 1 : 0,
      iso2: isPlayable ? p.ISO_A2_EH.toLowerCase() : undefined,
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
// Versione leggera per il globo del menu (ridisegnato a ogni rotazione)
const tmpAll = path.join(root, 'sources', '_all.geojson');
fs.writeFileSync(tmpAll, JSON.stringify({ type: 'FeatureCollection', features }));
ms([tmpAll, '-simplify', 'interval=15000', 'keep-shapes', '-o', 'format=topojson', 'quantization=100000', path.join(outDir, 'globe.topo.json')]);

// Confini terrestri: due stati confinano se nei dati a piena risoluzione condividono un tratto di contorno
const tmpTopo = path.join(root, 'sources', '_all.topo.json');
ms([tmpAll, 'snap', '-o', 'format=topojson', tmpTopo]);
const topoAll = readJSON(tmpTopo);
const geoms = topoAll.objects[Object.keys(topoAll.objects)[0]].geometries;
const nb = neighbors(geoms);
const borders = {};
geoms.forEach((g, i) => {
  if (!g.properties.gioca) return;
  borders[g.properties.id] = [...new Set(nb[i].map((j) => geoms[j]).filter((x) => x.properties.gioca).map((x) => x.properties.id))].sort();
});
for (const { tra: [a, b] } of readJSON(path.join(root, 'data/borders-overrides.json')).aggiungi) {
  if (!borders[a] || !borders[b]) { report.errori.push(`Confine ${a}-${b}: stato sconosciuto`); continue; }
  if (!borders[a].includes(b)) borders[a] = [...borders[a], b].sort();
  if (!borders[b].includes(a)) borders[b] = [...borders[b], a].sort();
}
fs.writeFileSync(path.join(outDir, 'borders.json'), JSON.stringify(borders));
fs.unlinkSync(tmpTopo);
fs.unlinkSync(tmpAll);
fs.unlinkSync(tmpBig);
fs.unlinkSync(tmpSmall);

// Capitali
const byCountry = {};
for (const f of places.features) {
  const p = f.properties;
  if (!['Admin-0 capital', 'Admin-0 capital alt'].includes(p.FEATURECLA)) continue;
  const iso = neToIso[p.ADM0_A3] ?? p.ADM0_A3;
  (byCountry[iso] ??= []).push({ nome: p.NAME_IT, nome_en: p.NAME_EN, lon: +p.LONGITUDE.toFixed(4), lat: +p.LATITUDE.toFixed(4), wikidata: p.WIKIDATAID });
}
const capitals = {};
for (const iso of [...playable].sort()) {
  const o = overrides[iso];
  if (o?.escludi) { capitals[iso] = { escludi: true, nota: o.nota, nota_en: o.nota_en }; continue; }
  const cands = byCountry[iso] ?? [];
  let chosen;
  if (o) {
    const all = [...cands, ...places.features.filter((f) => f.properties.ADM0_A3 === iso).map((f) => ({ nome: f.properties.NAME_IT, nome_en: f.properties.NAME_EN, lon: +f.properties.LONGITUDE.toFixed(4), lat: +f.properties.LATITUDE.toFixed(4), wikidata: f.properties.WIKIDATAID }))];
    chosen = o.risposte.map((n) => all.find((c) => c.nome === n) ?? (report.errori.push(`${iso}: città "${n}" non trovata in Natural Earth`), null)).filter(Boolean);
    // Città assenti da Natural Earth (per esempio capitali nuove): coordinate con fonte dichiarata
    for (const x of o.citta_extra ?? []) chosen.push({ nome: x.nome, nome_en: x.nome_en, lon: x.lon, lat: x.lat, wikidata: x.wikidata });
  } else {
    const main = (places.features.filter((f) => f.properties.FEATURECLA === 'Admin-0 capital' && (neToIso[f.properties.ADM0_A3] ?? f.properties.ADM0_A3) === iso));
    if (main.length !== 1) { report.errori.push(`${iso}: ${main.length} capitali in Natural Earth e nessuna decisione in capitals-overrides.json`); continue; }
    chosen = cands.filter((c) => c.nome === main[0].properties.NAME_IT);
  }
  const entry = { citta: chosen };
  if (o?.nome_mostrato) entry.nome_mostrato = o.nome_mostrato;
  if (o?.nome_mostrato_en) entry.nome_mostrato_en = o.nome_mostrato_en;
  if (o?.nota) entry.nota = o.nota;
  if (o?.nota_en) entry.nota_en = o.nota_en;
  if (o?.nota && !o.nota_en) report.errori.push(`${iso}: nota senza versione inglese`);
  for (const c of chosen) if (!c.nome_en) report.errori.push(`${iso}: ${c.nome} senza nome inglese`);
  capitals[iso] = entry;
}
// Bandiere: SVG dal pacchetto flag-icons (MIT), solo per gli stati giocabili
const flagSrc = path.join(root, 'node_modules/flag-icons/flags/4x3');
const flagOut = path.join(root, 'public/flags');
fs.rmSync(flagOut, { recursive: true, force: true });
fs.mkdirSync(flagOut, { recursive: true });
for (const f of features) {
  const { iso2, gioca, id } = f.properties;
  if (!gioca) continue;
  const file = path.join(flagSrc, `${iso2}.svg`);
  if (!iso2 || !fs.existsSync(file)) { report.errori.push(`${id}: bandiera mancante (${iso2})`); continue; }
  fs.copyFileSync(file, path.join(flagOut, `${iso2}.svg`));
}
const flagVersion = JSON.parse(fs.readFileSync(path.join(root, 'node_modules/flag-icons/package.json'), 'utf8')).version;

// Statistiche della Banca Mondiale (data/worldbank.csv, da scripts/fetch-worldbank.mjs)
const wbLines = fs.readFileSync(path.join(root, 'data/worldbank.csv'), 'utf8').trim().split('\n');
const wbUpdated = wbLines[0].match(/aggiornamento (\d{4}-\d{2}-\d{2})/)?.[1];
if (!wbUpdated) report.errori.push('worldbank.csv: data di aggiornamento mancante');
const wbCodes = wbLines[1].split(',').slice(1).filter((_, i) => i % 2 === 0);
const statValues = {};
for (const line of wbLines.slice(2)) {
  const [iso, ...cells] = line.split(',');
  if (!playable.has(iso)) { report.errori.push(`worldbank.csv: ${iso} non è uno stato giocabile`); continue; }
  const row = {};
  wbCodes.forEach((code, i) => {
    const v = cells[2 * i], y = cells[2 * i + 1];
    if (v !== '' && v != null) row[code] = [Number(v), Number(y)];
  });
  statValues[iso] = row;
}
for (const iso of playable) if (!statValues[iso]) report.errori.push(`worldbank.csv: manca ${iso}`);
fs.writeFileSync(path.join(outDir, 'stats.json'), JSON.stringify({
  fonte: 'Banca Mondiale, World Development Indicators', licenza: 'CC BY 4.0', aggiornato: wbUpdated, valori: statValues,
}));

// Chicche storiche (data/storia.json): ingresso ONU, nomi e capitali di un tempo
const storia = JSON.parse(fs.readFileSync(path.join(root, 'data/storia.json'), 'utf8'));
for (const iso of Object.keys(storia.onu)) if (!playable.has(iso)) report.errori.push(`storia.json: ONU ${iso} non è uno stato giocabile`);
for (const [k, list] of [['nomi', storia.nomi], ['capitali', storia.capitali]]) {
  for (const x of list) {
    if (!playable.has(x.iso)) report.errori.push(`storia.json: ${k} ${x.iso} non è uno stato giocabile`);
    if (!x.it || !x.en || !/^Q\d+$/.test(x.wikidata ?? '')) report.errori.push(`storia.json: ${k} ${x.iso} senza nome IT/EN o Wikidata`);
    if (k === 'nomi' && !Number.isInteger(x.fino)) report.errori.push(`storia.json: nome ${x.it} senza anno`);
    if (k === 'capitali' && !Number.isInteger(x.al)) report.errori.push(`storia.json: capitale ${x.it} senza anno di fine`);
  }
}
const { _fonti, ...storiaOut } = storia;
fs.writeFileSync(path.join(outDir, 'storia.json'), JSON.stringify(storiaOut));

const meta = { fonte: 'Natural Earth (punto di vista Italia)', versione: versions.natural_earth, scaricato: versions.downloaded, generato: new Date().toISOString().slice(0, 10), bandiere: `flag-icons ${flagVersion} (MIT)` };
fs.writeFileSync(path.join(outDir, 'capitals.json'), JSON.stringify({ meta, capitali: capitals }, null, 1));
fs.writeFileSync(path.join(outDir, 'meta.json'), JSON.stringify(meta, null, 1));
fs.writeFileSync(path.join(root, 'data', 'report-build.json'), JSON.stringify(report, null, 2));
console.log(`Stati giocabili: ${seen.size}/${playable.size}. Errori: ${report.errori.length}`);
report.errori.forEach((e) => console.log('  ERRORE', e));
if (report.errori.length) process.exit(1);
