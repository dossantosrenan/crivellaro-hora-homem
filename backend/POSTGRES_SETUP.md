# PostgreSQL production setup

The Render blueprint declares a private managed PostgreSQL database on the `0.5c-1g` plan and an always-on `0.5c-512mb` web service. Render's pricing page checked on 2026-12-05 lists these at about US$19/month and US$7/month respectively (about US$26/month total), before usage-based bandwidth, storage overages, or taxes. Confirm the price in Render before syncing the Blueprint. The Hobby workspace tier itself is listed at US$0/month.

Render's current pricing lists a 3-day point-in-time recovery window for Hobby workspaces and logical exports for paid Postgres instances. After provisioning, verify that PITR is enabled in the database dashboard and perform a restore to a separate database before production use. This restore test cannot be performed until the Render database exists. Keep the SQLite and browser copies until the restored/central data has been compared.

## Render secrets

The Blueprint connects `DATABASE_URL` to the private Postgres service and asks Render to generate both secrets automatically:

- `SESSION_SECRET`: generated automatically by Render as a random secret.
- `INITIAL_ADMIN_PASSWORD`: generated automatically by Render. The backend hashes this value before storing the first Master account. The login name is `master`; reveal the generated environment value in the Render Dashboard for the initial sign-in, then change the password in account management.

Set `CORS_ORIGIN` only to the exact trusted origins that need browser access. Never put real passwords, tokens, or database URLs in this repository. Local values belong in `backend/.env`, which is ignored by Git; start from `backend/.env.example`.

## Deployment order

1. Review the estimated US$26/month base compute cost and create/sync the Blueprint. The web service runs `prisma migrate deploy` before starting the API.
2. Render generates the two secret values during the initial Blueprint setup. Do not paste them into GitHub, source files, or chat. Without them the API intentionally refuses to start.
3. Confirm `/health`, sign in as `master`, and verify that the application status says it is synchronized with the central database.
4. Use account management to create individual accounts. Passwords must be at least 12 characters; password hashes are never returned to the browser.
5. Export a report and verify its process, date, street, collaborator-hour, productivity, and evidence totals before relying on it for management decisions.

## Import existing data

The import is additive and uses `skipDuplicates`. It never deletes or edits the original SQLite file. First make sure the PostgreSQL schema has been deployed. Then place a private PostgreSQL `DATABASE_URL` in the ignored `backend/.env` file and run:

```powershell
npm run migrate:sqlite --prefix backend
```

By default, the script reads `backend/prisma/dev.db` in read-only mode and imports `Rua`, `Maquina`, `Colaborador`, `Atividade`, `Apontamento`, `PausaApontamento`, and `AuditLog`. Change `LEGACY_SQLITE_PATH` in the local environment if the source file is elsewhere. Review the printed imported row counts and compare them with the source before removing or archiving any file.

Operational processes and worker sessions previously stored in browser `localStorage` are merged into PostgreSQL when the updated app next runs at that same browser origin and the API is available. Evidence images in IndexedDB are uploaded when their street/process is opened. Do not clear browser storage until the central status is synchronized and the expected records and photos have been verified. Data in a different browser profile or device must be opened and migrated separately.

## Local development

Create `backend/.env` from the example, use a PostgreSQL database, and set a private `SESSION_SECRET` and `INITIAL_ADMIN_PASSWORD`. Start the API and frontend in separate terminals:

```powershell
npm run dev --prefix backend
npm run dev --prefix frontend
```

The local API requires the PostgreSQL schema to exist first. Apply checked-in Prisma migrations with `npx prisma migrate deploy --schema backend/prisma/schema.prisma`.

The demonstration `prisma:seed` command clears and repopulates tables. Do not run it against production or any database containing business data.
