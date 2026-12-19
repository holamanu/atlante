# Atlante

Gioco di geografia per il browser: trova gli stati sulla mappa muta, indovina e posiziona le capitali, attraversa i confini, confronta i dati veri degli stati. Ogni dato viene da fonti aperte, a versione fissa, e viene controllato prima di entrare nel gioco.

## Avvio

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # test su dati e logica di gioco
npm run build      # versione statica in dist/
```

## Lingue

Italiano e inglese, con l'interruttore IT / EN nel menu (la scelta resta salvata nel browser; la prima volta si usa la lingua del browser). I nomi inglesi di stati e capitali vengono da Natural Earth (`NAME_EN`), con pochi ritocchi in `scripts/build-data.mjs`; note e testi delle capitali hanno la versione `*_en` in `data/capitals-overrides.json`.

## Modalità

- **Trova lo stato**: ti appare un nome, tocchi lo stato. Se sbagli conta quanto eri lontano.
- **Capitali**: riordini le lettere del nome della capitale, poi tocchi dove si trova. Punteggio in base ai km.
- **Di confine in confine**: vai dallo stato A allo stato B toccando solo stati confinanti via terra, con meno passaggi possibile.
- **Chi ne ha di più?**: due stati e un dato della Banca Mondiale (abitanti, PIL per abitante, speranza di vita, superficie, densità, foreste, popolazione urbana). Dopo la risposta vedi i valori con anno e fonte.
- **Com'era il mondo**: un nome di un tempo (Ceylon, Zaire, Alto Volta, Siam…) e tocchi lo stato di oggi. Dopo ogni risposta, una riga "Lo sapevi?" con un fatto verificato (nome precedente, capitale precedente o anno di ingresso all'ONU).
- **Sfida del giorno**: 5 domande miste, uguali per tutti, con risultato da condividere.
- **Il tuo atlante**: nella schermata iniziale gli stati si colorano man mano che li indovini (salvato nel browser).
- **I tuoi risultati**: storico delle partite (ultime 1000), andamento, risposte giuste per gioco, stati e capitali che sbagli di più, stati che confondi, esito per tipo di dato. Si esporta e importa come file JSON (`src/history.ts`).

## Dati e verifica

| Fonte | Uso | Licenza |
| --- | --- | --- |
| [Natural Earth](https://www.naturalearthdata.com/) v5.1.2, confini secondo il punto di vista italiano | Forme degli stati, nomi italiani, capitali | Pubblico dominio |
| [Wikidata](https://www.wikidata.org/) | Secondo parere su capitali, membri ONU e confini | CC0 |
| [Banca Mondiale, World Development Indicators](https://data.worldbank.org/) | Statistiche di "Chi ne ha di più?" (valore più recente per stato) | CC BY 4.0 |
| [Nazioni Unite, Stati membri](https://www.un.org/en/about-us/member-states) e [Wikidata](https://www.wikidata.org/) | Anno di ingresso all'ONU, nomi e capitali di un tempo (`data/storia.json`, con le fonti) | dominio pubblico / CC0 |

Flusso:

1. `npm run data:fetch` scarica Natural Earth a un tag fisso (`scripts/fetch-sources.sh`); `npm run data:worldbank` aggiorna le statistiche della Banca Mondiale.
2. `npm run data:build` genera `public/data/` applicando le decisioni scritte in `data/`:
   - `data/un-members.json`: i 193 membri ONU + Vaticano e Palestina (osservatori).
   - `data/capitals-overrides.json`: correzioni a Natural Earth (per esempio Johannesburg e Yangon non sono capitali), stati con più capitali, stati esclusi dal quiz capitali con il motivo.
   - Gli stati sotto 30.000 km² restano a piena risoluzione, così isole e atolli non spariscono.
   - Confini terrestri (`borders.json`): due stati confinano se nei dati a piena risoluzione condividono un tratto di contorno. `data/borders-overrides.json` aggiunge i casi che la geometria non vede (Botswana–Zambia a Kazungula; Israele–Siria sulla linea del Golan).
   - Statistiche (`stats.json`) da `data/worldbank.csv`, generato da `scripts/fetch-worldbank.mjs`. Il PIL più vecchio di 5 anni non si usa; le coppie troppo vicine (per esempio meno del 15% di differenza di popolazione) non vengono proposte.
3. `npm run data:check-wikidata` confronta capitali, membri ONU e confini con Wikidata e scrive `data/report-wikidata.md` con le discrepanze da rivedere a mano.
4. `npm test` verifica, tra l'altro, che ogni capitale cada dentro il suo stato.

Scelte sui casi delicati: i confini seguono la versione "Italia" di Natural Earth; Israele, Palestina e Nauru non compaiono nel quiz Capitali (capitale contesa o assente) e la nota lo spiega al giocatore.
