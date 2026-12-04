# Ambienti: sviluppo e produzione

Due ambienti completamente separati. Lo sviluppo non può scrivere in produzione:
sono branch Git, servizi Render, progetti Vercel e database Supabase diversi.

| Componente | Produzione | Sviluppo |
| --- | --- | --- |
| Codice | `main` | `develop` |
| Database + Auth + Storage | Supabase `akmqoezpeeichwiukuwi` | Supabase `thshgvwujwxgmlngqfdr` (`evolvi-dev`) |
| API | Render `evolvi-api` → `https://evolvi.onrender.com` | Render `evolvi-dev` → `https://evolvi-dev.onrender.com` |
| PWA | Vercel `evolvi` → `https://evolvi.vercel.app` | Vercel `evolvi-dev` → `https://evolvi-dev.vercel.app` |
| Migrazioni DB | workflow manuale con approvazione | automatiche su push `develop` |

## Stato del setup

Già fatto nel repo / cloud:

- [x] Branch Git `develop` creato e pubblicato su GitHub.
- [x] Progetto Vercel `evolvi-dev` creato, collegato al repo, production branch `develop`.
- [x] `render.yaml` con il servizio `evolvi-dev` (branch `develop`, piano free).
- [x] Workflow `ci.yml`: type check backend + lint su ogni PR.
- [x] Workflow `migrate-dev.yml`: migrazioni automatiche sul DB dev.
- [x] Workflow `migrate-production.yml`: migrazioni produzione solo manuali + approvazione.
- [x] Build Android/iOS con scelta `development`/`production` (default development).
- [x] Progetto Supabase `evolvi-dev` creato (`thshgvwujwxgmlngqfdr`, eu-west-1).
- [x] Secret GitHub degli environment `development` e `Production` (passaggio 2).
- [x] Servizio Render `evolvi-dev` attivo, `/health` → `200 OK`.
- [x] Variabili Vercel `evolvi-dev` + deploy PWA su `https://evolvi-dev.vercel.app`.
- [ ] `Confirm email` OFF nel progetto Supabase dev (passaggio 1, punto 7).
- [ ] Protezione del branch `main` (passaggio 5, consigliato).

Protezioni già attive:

- Il progetto Vercel di produzione (`evolvi`) **ignora** i push da branch diversi
  da `main`: le preview vivono solo su `evolvi-dev`.
- Il progetto `evolvi-dev` salta la build finché mancano le chiavi Supabase dev,
  invece di pubblicare un deploy rotto.
- I workflow di migrazione e le build di produzione rifiutano branch diversi da
  `main`.

---

## 1. Creare il progetto Supabase di sviluppo

1. Dashboard Supabase → **New project**.
2. Nome `evolvi-dev`, stessa organizzazione, regione **eu-west-1 (Ireland)**,
   password del database forte e salvata nel gestore password.
3. Attendi che il progetto sia `Active`.
4. Da **Settings → API** annota:
   - **Project URL** → `https://<DEV_PROJECT_REF>.supabase.co`
   - **anon / publishable key**
   - **JWT Secret** (sezione JWT Settings)
   - **JWKS URL** → `https://<DEV_PROJECT_REF>.supabase.co/auth/v1/.well-known/jwks.json`
5. Da **Database → Connect** annota due connection string:
   - **Transaction pooler**, porta `6543` → è la `DATABASE_URL` di Render dev.
     Deve finire con `?pgbouncer=true`.
   - **Session pooler**, porta `5432` → è la `DEV_DIRECT_URL` per le migrazioni.
     GitHub Actions non supporta IPv6: **non** usare la connessione diretta
     `db.<ref>.supabase.co`.
6. Da **Authentication → URL Configuration** imposta:
   - **Site URL** → `https://evolvi-dev.vercel.app/email-verified`
   - **Redirect URLs** → `https://evolvi-dev.vercel.app/**`
7. Da **Authentication → Providers → Email** disattiva **Confirm email** in
   dev: le registrazioni di test entrano subito, senza SMTP configurato. In
   produzione resta attivo.

Il progetto dev parte **senza dati e senza utenti**: è isolato, non contiene
dati di produzione. Per i test E2E serve `Confirm email` OFF in dev (in
produzione va lasciato ON).

> I progetti Supabase free vanno in pausa dopo un periodo di inattività.
> Se il DB dev non risponde, riattivalo dal dashboard.

---

## 2. Configurare GitHub Environments e secret

GitHub → **Settings → Environments**:

> GitHub **non distingue maiuscole/minuscole** nei nomi degli environment: il
> `production` scritto nei workflow è lo stesso `Production` che vedi in UI.
> Usa quindi `Production` (quello già esistente, creato da Vercel) per i secret
> di produzione; `Preview` non è usato dai workflow. `development` è in
> minuscolo.

### Environment `development`

Crea l'environment e aggiungi questi secret:

| Secret | Valore |
| --- | --- |
| `DEV_DIRECT_URL` | session pooler del DB dev (porta 5432) |
| `DEV_EXPO_PUBLIC_API_URL` | `https://evolvi-dev.onrender.com/api` |
| `DEV_EXPO_PUBLIC_SUPABASE_URL` | `https://<DEV_PROJECT_REF>.supabase.co` |
| `DEV_EXPO_PUBLIC_SUPABASE_ANON_KEY` | anon key del progetto dev |

### Environment `Production`

Apri l'environment `Production` (esiste già), aggiungi `PROD_DIRECT_URL`
(session pooler del DB di produzione) e imposta **Required reviewers** con il
tuo utente. Così il workflow di migrazione produzione si ferma e aspetta
un'approvazione esplicita.

I secret storici `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SUPABASE_URL`,
`EXPO_PUBLIC_SUPABASE_ANON_KEY` restano a livello repository e valgono per la
produzione.

Da terminale, in alternativa al dashboard:

```bash
gh secret set DEV_DIRECT_URL --env development
gh secret set DEV_EXPO_PUBLIC_API_URL --env development --body "https://evolvi-dev.onrender.com/api"
gh secret set DEV_EXPO_PUBLIC_SUPABASE_URL --env development
gh secret set DEV_EXPO_PUBLIC_SUPABASE_ANON_KEY --env development
gh secret set PROD_DIRECT_URL --env Production
```

I secret dell'environment `Production` sono leggibili solo dai job che passano
dall'approvazione: un job su `develop` non può vederli.

---

## 3. Creare il servizio Render di sviluppo

Il servizio è già descritto in `render.yaml`, ma il blueprint viene letto dal
branch `main`: finché le modifiche non sono unite, crealo a mano.

Dashboard Render → **New → Web Service**:

- Repository: `mircoiolandaemattia-star/Evolvi`
- Branch: `develop`
- Root Directory: **lascia vuoto** (il progetto è nella radice del repo; non è un monorepo)
- Name: `evolvi-dev`
- Region: Frankfurt
- Runtime: Node
- Plan: **Free**
- Build command: `npm install && npx prisma generate && tsc -p tsconfig.server.json`
- Start command: `node dist-server/server/index.js`
- Health check path: `/health`

Environment variables:

| Variabile | Valore |
| --- | --- |
| `NODE_VERSION` | `26` |
| `DATABASE_URL` | transaction pooler dev, porta **6543**, con `?pgbouncer=true` |
| `SUPABASE_JWT_SECRET` | JWT secret del progetto Supabase **dev** |
| `SUPABASE_JWKS_URL` | `https://<DEV_PROJECT_REF>.supabase.co/auth/v1/.well-known/jwks.json` |
| `ALLOWED_ORIGIN` | `https://evolvi-dev.vercel.app,http://localhost:8081` |
| `GEMINI_API_KEY` | opzionale; senza, `/api/ai/*` risponde 503 |

Note importanti:

- `DATABASE_URL` **deve** avere `?pgbouncer=true`: senza, Prisma usa i prepared
  statement e il transaction pooler restituisce 500 intermittenti.
- `ALLOWED_ORIGIN` va senza slash finale e separato da virgole.
- Render free si addormenta dopo inattività: la prima richiesta può richiedere
  ~60 secondi. È accettabile per lo sviluppo; la produzione ha il suo servizio.

Se Render assegna un URL diverso da `https://evolvi-dev.onrender.com`,
aggiorna `EXPO_PUBLIC_API_URL` su Vercel/EAS e `ALLOWED_ORIGIN`.

---

## 4. Variabili del progetto Vercel `evolvi-dev`

Il progetto esiste già ed è collegato al repo con production branch `develop`.
Aggiungi in **Settings → Environment Variables** (ambiente **Production**):

| Variabile | Valore |
| --- | --- |
| `EXPO_PUBLIC_API_URL` | `https://evolvi-dev.onrender.com/api` |
| `EXPO_PUBLIC_SUPABASE_URL` | `https://<DEV_PROJECT_REF>.supabase.co` |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | anon key del progetto dev |

Da CLI, dalla directory del progetto:

```bash
cd /tmp && vercel link --yes --scope mircoiolandaemattia-stars-projects --project evolvi-dev
vercel env add EXPO_PUBLIC_SUPABASE_URL production
vercel env add EXPO_PUBLIC_SUPABASE_ANON_KEY production
```

`EXPO_PUBLIC_API_URL` è già impostata. Dopo ogni modifica alle env, rilancia un
deploy (push su `develop` o **Redeploy** dal dashboard).

Verifica che il dominio `evolvi-dev.vercel.app` sia assegnato al progetto; se
non lo è, aggiungilo in **Settings → Domains**.

---

## 5. Proteggere `main` (consigliato)

GitHub → **Settings → Branches → Add branch protection rule** per `main`:

- Require a pull request before merging.
- Require status checks: `checks` (workflow CI).
- Do not allow force pushes.
- Do not allow deletions.

Il repository è pubblico e il piano free di GitHub potrebbe non offrire tutte
le opzioni; in alternativa basta la regola "require a pull request". Come
admin puoi comunque fare bypass in caso di emergenza.

Flusso risultante: `develop` → PR → CI verde → merge in `main` → deploy
produzione. Nessuna modifica arriva in produzione senza passare da una PR.

---

## 6. Applicare le migrazioni al database dev

Al primo setup, dopo aver creato i secret, lancia il workflow:

GitHub → **Actions → Migrate dev database → Run workflow** (branch `develop`).

Da quel momento ogni push su `develop` che modifica `prisma/**` applica le
migrazioni al DB dev. Il workflow non può toccare la produzione.

Per creare una nuova migrazione lavorando **contro il DB cloud dev** (non serve
Supabase locale):

```bash
# .env.development (git-ignored) con DATABASE_URL e DIRECT_URL del DB dev
npx prisma migrate dev --name nome_migrazione
git add prisma/migrations
git commit -m "feat(db): ..."
git push origin develop
```

`prisma migrate dev` applica subito la migrazione al DB dev e genera il file
SQL; il push su `develop` la rende riproducibile per CI e per gli altri.

Se il DB Supabase non permette a Prisma di creare il database shadow, genera
solo l'SQL (sempre leggendo il DB cloud, nessun database locale):

```bash
npx prisma migrate diff \
  --from-url "$DATABASE_URL" \
  --to-schema-datamodel prisma/schema.prisma \
  --script > prisma/migrations/<timestamp>_nome_migrazione/migration.sql
git add prisma/migrations && git commit -m "feat(db): ..." && git push
```

Il workflow `migrate-dev` applica la migrazione al DB dev.

### Smoke test dell'ambiente dev

```bash
curl -sS https://evolvi-dev.onrender.com/health            # → OK
curl -sS -o /dev/null -w '%{http_code}\n' \
  "https://evolvi-dev.onrender.com/api/users/me"           # → 401 (auth richiesta)
curl -sS -o /dev/null -w '%{http_code}\n' \
  https://evolvi-dev.vercel.app                            # → 200
```

Poi accedi alla PWA `https://evolvi-dev.vercel.app` con un utente di test:
richiede `Confirm email` OFF nel progetto Supabase dev.

---

## 7. Applicare una migrazione in produzione

La produzione non si migra mai da un push. Il workflow rifiuta anche branch
diversi da `main`. Procedura:

1. La migrazione è già stata provata su `develop` e unita in `main` (o la PR è
   pronta).
2. GitHub → **Actions → Migrate production database → Run workflow**.
3. Scrivi `MIGRATE` e avvia.
4. Il job si ferma sull'environment `Production`: approva la run.
5. `prisma migrate deploy` applica solo le migrazioni mancanti.

Ordine consigliato per le modifiche distruttive: prima la migrazione
"expand" (colonne/tabelle nuove, compatibili col codice vecchio), poi il merge
del codice, poi in una release successiva la migrazione "contract" (rimozione
del vecchio). Così un deploy non trova mai uno schema incompatibile.

Mai modificare una migrazione già applicata: creane una nuova.

---

## 8. Flusso di lavoro quotidiano

```bash
git checkout develop
git pull origin develop
# ... modifiche ...
git add -A
git commit -m "feat: ..."
git push origin develop
```

Cosa succede:

1. GitHub Actions esegue CI e, se cambia `prisma/**`, migra il DB dev.
2. Render `evolvi-dev` rideploya dal branch `develop`.
3. Vercel `evolvi-dev` rideploya la PWA.
4. Test su `https://evolvi-dev.vercel.app` (o build Android/iOS con ambiente
   `development`).

Quando tutto funziona:

```bash
gh pr create --base main --head develop --title "Release ..." --body "..."
```

Dopo il merge, Vercel `evolvi` e Render `evolvi-api` deployano la produzione.
Le migrazioni produzione restano un passaggio manuale approvato.

### Testare l'app nativa contro il cloud dev

Crea `.env.development` (git-ignored) con i valori `EXPO_PUBLIC_*` del progetto
dev e avvia:

```bash
EXPO_PUBLIC_API_URL="https://evolvi-dev.onrender.com/api" npx expo start
```

Oppure usa le build GitHub Actions scegliendo `development`: usano i secret
`DEV_EXPO_PUBLIC_*` e non toccano la produzione. La scelta `production` è
accettata solo se lanciata dal branch `main`.

---

## 9. Diagnostica rapida

| Sintomo | Causa probabile |
| --- | --- |
| `401` su ogni chiamata dev | `SUPABASE_JWKS_URL` o `SUPABASE_JWT_SECRET` del progetto sbagliato (prod vs dev) |
| `500` intermittenti sull'API dev | `DATABASE_URL` senza `?pgbouncer=true` o porta diversa da 6543 |
| CORS error nel browser | `ALLOWED_ORIGIN` non contiene esattamente `https://evolvi-dev.vercel.app` (niente slash finale) |
| Build Vercel con `API_BASE=""` | manca `EXPO_PUBLIC_API_URL` nelle env del progetto `evolvi-dev` |
| Vercel salta la build con "Ambiente dev non ancora configurato" | mancano `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY`: aggiungile e rilancia il deploy |
| Migrazione GitHub fallisce con timeout IPv6 | usare la session pooler porta 5432, non `db.<ref>.supabase.co` |
| Prima richiesta lenta (~60 s) | Render free si è addormentato: è atteso |
| DB dev non risponde | progetto Supabase free in pausa: riattivalo dal dashboard |
| Login dev non funziona | stai usando le chiavi Supabase di produzione nell'app dev |

## Costi

- Supabase free: 0 € (2 progetti per organizzazione; il dev è il secondo).
- Render free: 0 € (il servizio si addormenta).
- Vercel: 0 € (piano hobby).
- GitHub Actions: minuti gratuiti per repo pubblici.

Nessun servizio a pagamento è richiesto da questa configurazione.
