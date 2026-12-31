# Browser tests

`pnpm test:e2e` runs the staging build in Chromium with the real gateway, API Worker and a throwaway database. A stand-in for Auth0 (`provider.mjs`) enforces the same rules. Nothing leaves this computer: the staging names point at the local copy and all other addresses are blocked. Passing here does not prove the live Auth0 settings; `pnpm staging:check` and a real login do.

The first time, install the browser:

```bash
pnpm --filter @tradegrid/e2e exec playwright install chromium
```
