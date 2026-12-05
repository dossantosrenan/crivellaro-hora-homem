# Free pilot deployment

The current free setup is a public Render Web Service plus Neon Free PostgreSQL. It provides an HTTPS `onrender.com` link reachable from phones and other networks, but it is a pilot tier, not production-grade availability.

As checked on 2026-12-05, Neon Free includes 1 GB of database storage, 100 compute-hours and 5 GB of egress per project. Compute scales to zero after inactivity and wakes on the next query. Render Free sleeps after 15 minutes without traffic and can take about one minute to wake. Both limits can suspend access when exceeded.

## Important data limits

Neon Free has no scheduled backups; it includes only one manual snapshot and a short history window. Render Free's filesystem is ephemeral. This deployment therefore does not meet the earlier requirement for scheduled backups and a verified restore, and should not be the sole record for production operations. For that, use paid database hosting with managed backups/PITR, then test a restore to a separate database.

## Provision the public link

1. Create a Neon Free project and copy its pooled PostgreSQL connection string.
2. In Render, create a Blueprint from the GitHub repository's `main` branch and select `render.yaml`.
3. Provide the Neon connection string for `DATABASE_URL` when Render prompts for the unsynced secret. Keep it private; do not put it in Git or chat.
4. Render generates `SESSION_SECRET` and `INITIAL_ADMIN_PASSWORD`. The first login name is `master`; reveal `INITIAL_ADMIN_PASSWORD` in the Render service's Environment settings for the initial sign-in, then change it in account management.
5. After deploy, open the service's public `onrender.com` URL. The API health check is `/health`, and schema migrations run before the service starts.

## Existing data

The SQLite importer is additive, read-only on the source file, and uses `skipDuplicates`. Put the private Neon connection string in the ignored `backend/.env`, make sure migrations have run, then execute:

```powershell
npm run migrate:sqlite --prefix backend
```

By default it reads `backend/prisma/dev.db` and imports `Rua`, `Maquina`, `Colaborador`, `Atividade`, `Apontamento`, `PausaApontamento`, and `AuditLog`. It does not erase the SQLite file.

Processes and sessions from browser `localStorage`, and photos from IndexedDB, are imported when the updated app opens them while connected to the database. Browser data is isolated by origin: migrate it from the existing `http://localhost:5173` browser before switching to the Render URL. Do not clear browser storage or remove the SQLite file until the central status is synchronized and report totals and photos have been compared. Data in other browser profiles/devices must be migrated separately.

## Local development

Create `backend/.env` from `.env.example` with a PostgreSQL URL and private secrets, then run in separate terminals:

```powershell
npm run dev --prefix backend
npm run dev --prefix frontend
```

The demonstration `prisma:seed` command clears and repopulates tables. Never run it against a database containing business data.
