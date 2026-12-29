# InkFlow

Write. Think. Create.

An infinite whiteboard built around handwriting. This repository contains Phases 1 to 3: the editor; a workspace with folders, templates, frames, layers, images, PDF annotation and export; and a server with accounts, sync between devices, sharing with permissions and version history.

InkFlow is local-first. Everything is saved on the device and works offline. Signing in adds sync, and without an account or a server it stays a complete local app.

## Run it

You need Node.js 22.9 or later and the PostgreSQL programs (`initdb`, `postgres`).

```sh
npm install
npm run dev        # http://localhost:5173
```

This starts the web app, the API and a private database in `.data`. That database is only reachable through a local socket and never touches a PostgreSQL you already run. Set `DATABASE_URL` to use your own instead. Delete `.data` to start over.

| Command | What it does |
| --- | --- |
| `npm run dev:web` | Only the web app, without accounts |
| `npm run build` | Type check, then builds `dist` (web app) and `dist-server` |
| `npm start` | Runs the built server, configured by `.env` |
| `npm test` | Unit tests, plus API and sync tests against a real, temporary PostgreSQL |
| `npm run test:e2e` | Browser tests against the production build (uses installed Google Chrome) |
| `npm run bench` | 10,000-object rendering benchmark |
| `npm run handwriting-model` | Downloads the 90 MB model behind “Handwriting to text”. Run it once, before `npm run build` |
| `npm run db:generate` | Writes a migration after a change to `server/db/schema.ts` |

`/new` creates a board and opens it. Add `?debug` to the first URL of a tab to expose the engine as `window.inkflow`.

## Production

```sh
cp .env.example .env    # database, storage, port
npm run build
npm start
```

- One process serves the API and the web app. Database migrations run at start.
- Put it behind a reverse proxy with HTTPS that passes on the `Host` header. Sign-in cookies need HTTPS. Set `TRUST_PROXY=true`, or all visitors share one rate limit.
- Pictures go to a folder, or to S3-compatible storage if `S3_BUCKET` is set. Back up both the database and the pictures.

See [docs/architecture.md](docs/architecture.md) for design decisions, limitations and where later phases plug in.
# INK_BOARD
