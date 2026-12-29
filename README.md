# TradeGrid | Mission 03.02
Manage. Connect. Grow.

Local-only foundation, no account or AI key required. Use Node 24 LTS and pnpm 10.

From this folder:

```powershell
pnpm install
pnpm db:migrate
pnpm db:check
pnpm dev
```

Open http://localhost:5173/app. API: http://localhost:8787/api/v1/health and /api/v1/catalog. Vite proxies /api to the Worker during local development. Stop with Ctrl+C. In a separate terminal: `pnpm typecheck`, `pnpm test`, `pnpm build`.

Sign-in runs in a localhost-only demo mode: choose **Create an account**, enter a made-up name and follow the steps. To use a managed provider instead, see [authentication](docs/architecture/authentication.md).

The D1 database ID is a local-only placeholder; do not deploy this configuration. Production needs a real D1 binding, a configured sign-in provider, and the web app and API on one origin. No real customers, payments, receptionist or Live Vision yet. Migration 0001 is unchanged and 0002 stays reserved for the planned security/privacy work. See [Mission 03.02](docs/missions/03.02.md) and the [API reference](docs/api/README.md).
