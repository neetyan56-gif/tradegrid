# TradeGrid
Manage. Connect. Grow.

Local-only foundation, no account or AI key required. Use Node 24 LTS and pnpm 10.

From this folder:

```powershell
pnpm install
pnpm db:migrate
pnpm db:check
pnpm dev
```

Open http://localhost:5173 for the public website and http://localhost:5173/app for the app. API: http://localhost:8787/api/v1/health and /api/v1/catalog. Vite proxies /api to the Worker during local development. To present TradeGrid, start at [docs/founder-sprint](docs/founder-sprint/README.md). Stop with Ctrl+C. In a separate terminal: `pnpm typecheck`, `pnpm test`, `pnpm build`. Browser tests: [tests/e2e](tests/e2e/README.md).

Sign-in runs in a localhost-only demo mode: open http://localhost:5173/login, choose **Create an account**, enter a made-up name and follow the steps. To use a managed provider instead, see [authentication](docs/architecture/authentication.md).

Staging and production have their own settings; see [staging deployment](docs/deployment/staging.md). No real customers, payments or AI yet: the receptionist, Live Vision, inbox, Marketplace and Network are labelled demonstrations. Migration 0001 is unchanged and 0002 is unused; the planned security/privacy migration takes the next free number. See [Mission 03.03](docs/missions/03.03.md), [Mission 03.05](docs/missions/03.05.md), [Mission 03.06](docs/missions/03.06.md), [Mission 03.07](docs/missions/03.07.md), [Mission 03.08](docs/missions/03.08.md), [Mission 03.09](docs/missions/03.09.md), [Mission 03.10](docs/missions/03.10.md), [Mission 03.12](docs/missions/03.12.md), [Mission 03.13](docs/missions/03.13.md), [Mission 03.14](docs/missions/03.14.md) and the [API reference](docs/api/README.md).
