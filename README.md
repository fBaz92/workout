# Workout Tracker

App Flask per pianificare e tracciare gli allenamenti con UI responsive e statistiche. Il progetto è pensato per crescere nel tempo con componenti riutilizzabili e containerizzazione semplice.

## Caratteristiche principali

- **Backend Flask modulare** con blueprint `auth`, `main`, `api`, servizi riutilizzabili e modelli SQLAlchemy.
- **Gestione utenti** con Flask-Login e separazione totale dei dati.
- **Piani di allenamento** con giornate ed esercizi di tipo stamina, corpo libero o con pesi. Puoi annotare coach, data d'inizio, note generali e visualizzare l'intero blueprint per ciascuna giornata; la dashboard mostra suggerimenti automatici basati sulle ultime sessioni e la pagina dettaglio piano offre modifica delle giornate + statistiche (sessioni per giornata, volumi migliori, giorni attivi). Il gestore esercizi/piani/sessioni sfrutta metadati avanzati (video demo, muscoli target, equipment, serie/ripetizioni consigliate e recuperi suggeriti).
- **Sessioni riprendibili**: gli allenamenti in corso restano salvati per 6 ore (configurabile) e ogni modifica aggiorna subito il database.
- **Statistiche e grafici** (peso corporeo, massimali, volume) più report HTML scaricabile.
- **Single container** pronto al deploy (`Dockerfile` + `docker-compose.yml`) che legge le variabili da `.env`.

## Requisiti

- Python 3.11+
- (opzionale) Docker 24+

## Configurazione ambiente

1. Copia il file `.env.example` in `.env` e personalizza:
   ```bash
   cp .env.example .env
   ```
   Imposta `DATABASE_URL` con il database che preferisci. Il `docker-compose.yml` usa già PostgreSQL (`postgresql+psycopg2://workout:workout@db:5432/workout`), ma puoi passare a SQLite per test locali standalone.

2. Installa le dipendenze e inizializza l'app:
   ```bash
   python -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   flask --app wsgi run  # oppure `python wsgi.py`
   ```

## Esecuzione con Docker

L'app gira in un unico container. Costruisci e avvia con:

```bash
docker compose up --build
```

Il container carica automaticamente le variabili presenti nel file `.env`. L'app sarà disponibile sulla porta `5000`.

## Struttura del progetto

- `app/__init__.py`: factory Flask e registrazione blueprint.
- `app/models.py`: modelli SQLAlchemy (utenti, piani, giornate, esercizi, sessioni, log peso).
- `app/services/`: logica riutilizzabile per workout e statistiche.
- `app/api/routes.py`: API JSON per piani, sessioni, pesi e reportistica.
- `app/main/routes.py`: dashboard, download report.
- `app/templates/`, `app/static/`: frontend responsive con CSS modulare e JS suddiviso (`app.js`, `dashboard.js`).
- `Dockerfile`, `docker-compose.yml`: container unico pronto per il deploy con PostgreSQL abbinato per testing locale.

## Test rapidi

- Registrati e accedi via UI.
- Configura un piano tramite il builder grafico.
- Avvia una sessione e aggiungi serie in tempo reale.
- Registra il peso corporeo e osserva l'aggiornamento dei grafici.
- Scarica il report HTML da _Scarica report_.

## Note

- La finestra per riprendere una sessione è configurata con `SESSION_RECOVERY_HOURS` (default 6h).
- Per usare un database gestito, basta aggiornare `DATABASE_URL` nel `.env` (es. `postgresql+psycopg2://user:pass@host:5432/workout`).
- Flask-Migrate è incluso e può essere inizializzato in futuro (`flask db init/migrate/upgrade`) se servono migrazioni avanzate.
