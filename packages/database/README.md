# Database
The approved Mission 02.05 SQL is preserved unchanged. `0002_security_privacy.sql` remains planned and is not applied in this mission. Never rewrite migrations after applying them to shared environments. No customer data is seeded.

`0003_onboarding.sql` (Mission 03.02) adds `workspaces.team_size` and `workspaces.monthly_jobs`, and seeds `plan_features` and `trade_features`. The seeded entitlements and weights are proposals awaiting founder confirmation. The database still has 53 tables. Write 0002 so it does not depend on 0003 being absent: existing databases will apply it afterwards.
