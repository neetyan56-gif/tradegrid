# Database
The approved Mission 02.05 SQL is preserved unchanged. `0002_security_privacy.sql` remains planned and is not applied in this mission. Never rewrite migrations after applying them to shared environments. No customer data is seeded.

- `0003_onboarding.sql` adds `workspaces.team_size` and `workspaces.monthly_jobs`, and seeds `plan_features` and `trade_features`.
- `0004_approved_entitlements.sql` replaces the values 0003 seeded with the founder's decisions of 2026-12-29. For `trade_features`, `allocation_weight` is the approved Essential preset in credits.
- `0005_plan_credit_allocations.sql` adds `plan_trade_allocations`, the approved credit split for Starter, Essential and Business. The app reads splits from here, no longer from `trade_features.allocation_weight`.

The database has 54 tables.

## Migration order

**Number the security/privacy migration 0006, not 0002.** Wrangler applies any missing file in name order, so a late 0002 runs after 0005 on existing databases but before 0003 on new ones. An additive 0002 was tested both ways and gave the same schema. One that rebuilds `workspaces` or edits `plan_features` or `trade_features` could behave differently, or drop the 0003 columns.
