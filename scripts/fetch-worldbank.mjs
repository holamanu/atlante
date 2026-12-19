// Scarica gli indicatori della Banca Mondiale (World Development Indicators, CC BY 4.0)
// e li salva in data/worldbank.csv: per ogni stato giocabile, valore più recente e anno.
// Uso: node scripts/fetch-worldbank.mjs   (serve accesso a api.worldbank.org)
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
export const INDICATORS = ['SP.POP.TOTL', 'NY.GDP.PCAP.CD', 'SP.DYN.LE00.IN', 'AG.SRF.TOTL.K2', 'EN.POP.DNST', 'AG.LND.FRST.ZS', 'SP.URB.TOTL.IN.ZS'];

const un = JSON.parse(fs.readFileSync(path.join(root, 'data/un-members.json'), 'utf8'));
const ids = [...un.membri, ...un.osservatori];
const res = {};
let updated = '';
for (const ind of INDICATORS) {
  const url = `https://api.worldbank.org/v2/country/all/indicator/${ind}?format=json&mrnev=1&per_page=400`;
  const r = await fetch(url).then((x) => { if (!x.ok) throw new Error(`${url}: ${x.status}`); return x.json(); });
  updated = r[0].lastupdated;
  const m = {};
  for (const d of r[1]) if (d.value != null) m[d.countryiso3code] = [Math.round(d.value * 10) / 10, d.date];
  res[ind] = m;
}
const lines = [
  `# Banca Mondiale, World Development Indicators (api.worldbank.org, mrnev=1), aggiornamento ${updated}. Licenza CC BY 4.0. Generato da scripts/fetch-worldbank.mjs`,
  ['iso3', ...INDICATORS.flatMap((i) => [i, 'anno'])].join(','),
  ...ids.map((id) => id + ',' + INDICATORS.map((i) => (res[i][id] ? res[i][id].join(',') : ',')).join(',')),
];
fs.writeFileSync(path.join(root, 'data/worldbank.csv'), lines.join('\n') + '\n');
console.log(`data/worldbank.csv: ${ids.length} stati, aggiornamento ${updated}`);
