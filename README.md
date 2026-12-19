# Atlante

Gioco di geografia per il browser: trova gli stati sulla mappa muta, tocca dove sta la capitale, riconosci le sagome. Ogni dato viene da fonti aperte, a versione fissa, e viene controllato prima di entrare nel gioco.

## Avvio

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # test su dati e logica di gioco
npm run build      # versione statica in dist/
```

## Modalità

- **Trova lo stato**: ti appare un nome, tocchi lo stato. Se sbagli conta quanto eri lontano.
- **Capitali**: lo stato è evidenziato, tocchi il punto della capitale. Punteggio in base ai km.
- **Sagome**: la forma dello stato, ruotata, e quattro nomi tra cui scegliere.
- **Sfida del giorno**: 5 domande miste, uguali per tutti, con risultato da condividere.
- **Il tuo atlante**: nella schermata iniziale gli stati si colorano man mano che li indovini (salvato nel browser).

## Dati e verifica

| Fonte | Uso | Licenza |
| --- | --- | --- |
| [Natural Earth](https://www.naturalearthdata.com/) v5.1.2, confini secondo il punto di vista italiano | Forme degli stati, nomi italiani, capitali | Pubblico dominio |
| [Wikidata](https://www.wikidata.org/) | Secondo parere su capitali e membri ONU | CC0 |

Flusso:

1. `npm run data:fetch` scarica Natural Earth a un tag fisso (`scripts/fetch-sources.sh`).
2. `npm run data:build` genera `public/data/` applicando le decisioni scritte in `data/`:
   - `data/un-members.json`: i 193 membri ONU + Vaticano e Palestina (osservatori).
   - `data/capitals-overrides.json`: correzioni a Natural Earth (per esempio Johannesburg e Yangon non sono capitali), stati con più capitali, stati esclusi dal quiz capitali con il motivo.
   - Gli stati sotto 30.000 km² restano a piena risoluzione, così isole e atolli non spariscono.
3. `npm run data:check-wikidata` confronta capitali e membri ONU con Wikidata e scrive `data/report-wikidata.md` con le discrepanze da rivedere a mano.
4. `npm test` verifica, tra l'altro, che ogni capitale cada dentro il suo stato.

Scelte sui casi delicati: i confini seguono la versione "Italia" di Natural Earth; Israele, Palestina e Nauru non compaiono nel quiz Capitali (capitale contesa o assente) e la nota lo spiega al giocatore.
