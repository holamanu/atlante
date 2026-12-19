// Confronta i dati del gioco con Wikidata (fonte indipendente, licenza CC0).
// Uso: node scripts/check-wikidata.mjs   → scrive data/report-wikidata.md
// Segnala: capitali diverse o distanti più di 25 km, membri ONU mancanti o in più.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const caps = JSON.parse(fs.readFileSync(path.join(root, 'public/data/capitals.json'), 'utf8')).capitali;
const un = JSON.parse(fs.readFileSync(path.join(root, 'data/un-members.json'), 'utf8'));
const ENDPOINT = 'https://query.wikidata.org/sparql';
const UA = 'AtlanteGeoGame/0.1 (data verification script)';

async function sparql(query) {
  const res = await fetch(ENDPOINT + '?format=json&query=' + encodeURIComponent(query), { headers: { 'User-Agent': UA, Accept: 'application/sparql-results+json' } });
  if (!res.ok) throw new Error(`Wikidata ${res.status}: ${await res.text()}`);
  return (await res.json()).results.bindings;
}

const R = 6371;
const rad = (d) => (d * Math.PI) / 180;
function km(a, b) {
  const dLat = rad(b[1] - a[1]), dLon = rad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const point = (wkt) => { const m = /Point\(([-\d.eE]+) ([-\d.eE]+)\)/.exec(wkt); return m ? [+m[1], +m[2]] : null; };

// 1. Membri ONU secondo Wikidata
const members = await sparql(`
SELECT DISTINCT ?iso WHERE {
  ?s p:P463 ?st . ?st ps:P463 wd:Q1065 . FILTER NOT EXISTS { ?st pq:P582 ?end }
  ?s wdt:P298 ?iso .
}`);
const wdUn = new Set(members.map((b) => b.iso.value));
const ours = new Set(un.membri);
const missing = [...wdUn].filter((x) => !ours.has(x));
const extra = [...ours].filter((x) => !wdUn.has(x));

// 2. Capitali attuali (senza data di fine) per ogni stato, via codice ISO
const isoList = [...un.membri, ...un.osservatori].map((x) => `"${x}"`).join(' ');
const rows = await sparql(`
SELECT ?iso ?cap ?capLabel ?coord WHERE {
  VALUES ?iso { ${isoList} }
  ?s wdt:P298 ?iso .
  ?s p:P36 ?st . ?st ps:P36 ?cap . FILTER NOT EXISTS { ?st pq:P582 ?end }
  ?st wikibase:rank ?rank . FILTER(?rank != wikibase:DeprecatedRank)
  OPTIONAL { ?cap wdt:P625 ?coord }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "it,en". }
}`);
const wd = {};
for (const b of rows) (wd[b.iso.value] ??= []).push({ nome: b.capLabel.value, q: b.cap.value.split('/').pop(), p: b.coord ? point(b.coord.value) : null });

const lines = [];
let ok = 0;
for (const [iso, c] of Object.entries(caps).sort()) {
  const w = wd[iso] ?? [];
  if (c.escludi) { lines.push(`- **${iso}** escluso dal quiz. Wikidata dice: ${w.map((x) => x.nome).join(', ') || 'nessuna capitale'}`); continue; }
  const problems = [];
  for (const city of c.citta) {
    const match = w.find((x) => x.q === city.wikidata) ?? w.find((x) => x.p && km(x.p, [city.lon, city.lat]) < 25);
    if (!match) problems.push(`"${city.nome}" non è tra le capitali Wikidata`);
  }
  for (const x of w) {
    const found = c.citta.some((city) => city.wikidata === x.q || (x.p && km(x.p, [city.lon, city.lat]) < 25));
    if (!found) problems.push(`Wikidata indica anche "${x.nome}" (${x.q})`);
  }
  if (problems.length) lines.push(`- **${iso}**: ${problems.join('; ')}`);
  else ok++;
}

// 3. Confini: i nostri (terrestri, da Natural Earth) contro "confina con" (P47) di Wikidata.
// P47 include anche confini marittimi, quindi conta soprattutto il primo elenco.
const borders = JSON.parse(fs.readFileSync(path.join(root, 'public/data/borders.json'), 'utf8'));
const brows = await sparql(`
SELECT ?a ?b WHERE {
  VALUES ?a { ${isoList} }
  ?s wdt:P298 ?a . ?s p:P47 ?st . ?st ps:P47 ?n . FILTER NOT EXISTS { ?st pq:P582 ?end }
  ?n wdt:P298 ?b .
}`);
const wdB = new Set(brows.map((r) => `${r.a.value}-${r.b.value}`));
const notInWd = [];
for (const [a, list] of Object.entries(borders)) for (const b of list) if (a < b && !wdB.has(`${a}-${b}`) && !wdB.has(`${b}-${a}`)) notInWd.push(`${a}-${b}`);
const playable = new Set(Object.keys(borders));
const onlyWd = [...new Set([...wdB].map((k) => k.split('-').sort().join('-')))].filter((k) => {
  const [a, b] = k.split('-');
  return playable.has(a) && playable.has(b) && !borders[a].includes(b);
});

const today = new Date().toISOString().slice(0, 10);
const md = `# Controllo con Wikidata (${today})

Membri ONU su Wikidata: ${wdUn.size}. Nella nostra lista ma non su Wikidata: ${extra.join(', ') || 'nessuno'}. Su Wikidata ma non nella nostra lista: ${missing.join(', ') || 'nessuno'}.

Capitali concordi: ${ok}. Da rivedere a mano: ${lines.length}.

${lines.join('\n')}

## Confini

Confini terrestri nostri: ${Object.values(borders).reduce((n, l) => n + l.length, 0) / 2}.
Nostri ma assenti su Wikidata (da rivedere): ${notInWd.join(', ') || 'nessuno'}.
Su Wikidata ma non nostri (spesso confini marittimi): ${onlyWd.length}. ${onlyWd.join(', ')}
`;
fs.writeFileSync(path.join(root, 'data/report-wikidata.md'), md);
console.log(md);
