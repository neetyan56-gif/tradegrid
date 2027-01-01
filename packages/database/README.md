# Database
The approved Mission 02.05 SQL is preserved unchanged. `0002_security_privacy.sql` remains planned and is not applied in this mission. Never rewrite migrations after applying them to shared environments. No customer data is seeded.

- `0003_onboarding.sql` adds `workspaces.team_size` and `workspaces.monthly_jobs`, and seeds `plan_features` and `trade_features`.
- `0004_approved_entitlements.sql` replaces the values 0003 seeded with the founder's decisions of 2026-12-29. For `trade_features`, `allocation_weight` is the approved Essential preset in credits.
- `0005_plan_credit_allocations.sql` adds `plan_trade_allocations`, the approved credit split for Starter, Essential and Business. The app reads splits from here, no longer from `trade_features.allocation_weight`.
- `0006_operations.sql` (Mission 03.03) adds columns and indexes for jobs, customers, addresses and job costs. No table is created, dropped or rebuilt, and existing rows keep their values; existing jobs only gain a number.
- `0007_read_indexes.sql` adds four indexes and nothing else, so the dashboard, job pages and customer list read fewer rows. The app works the same before it is applied.
- `0008_photos.sql` (Mission 03.05) adds photo details to `job_files`, and the tables `photo_device_keys` and `job_reports`. Photos do not work before it is applied.
- `0009_team.sql` (Mission 03.06) adds a job title and phone to `memberships`, and a name, job title and phone to `invitations`. Team pages, invitations and sample data do not work before it is applied.
- `0010_finance.sql` (Mission 03.07) adds the table `billing_settings`, new columns on `invoices`, `invoice_items`, `payments` and `job_costs`, and four indexes. The dashboard, jobs, invoices, expenses and sample data do not work before it is applied.
- `0011_intelligence.sql` (Mission 03.08) adds detail columns to `requests`, `receptionist_settings`, `call_sessions`, `vision_sessions` and `inbox_messages`, and three indexes. The AI pages and sample data do not work before it is applied.

`jobs.status` cannot store "new request" or "on hold" without rebuilding a table that eight others point to, so `jobs.hold_state` carries those two. Always read the status with `STATUS` and write it with `statusColumns` in `apps/api/src`.

`job_costs.category` has the same limit, so `job_costs.kind` carries the newer categories (equipment, fuel, travel, subcontractor). `invoices.status` keeps the names from 0001: `issued` is shown as Sent and `void` as Cancelled, and Overdue is worked out from the due date.

The database has 57 tables.

## Migration order

**Number the security/privacy migration 0012, not 0002.** (0006 to 0011 are taken.) Wrangler applies any missing file in name order, so a late 0002 runs after 0005 on existing databases but before 0003 on new ones. An additive 0002 was tested both ways and gave the same schema. One that rebuilds `workspaces` or edits `plan_features` or `trade_features` could behave differently, or drop the 0003 columns.
