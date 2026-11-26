# Advent calendar date simulation (local only)

This temporary helper runs the local app with a simulated Rome date. It does not change a database, apply a migration, or write any shared environment variable. The API keeps account, subject, schedule permission, team membership, published campaign, and server-side date validation. In this dev-only simulation branch, it uses the privileged client for the already-authorized card lookup and idempotent opening record because Postgres RLS/RPC continue to use the real database clock.

The privileged path is accepted only outside production and only with a valid December 1–31, 2026 date. It exists to exercise the athlete UI and opening flow locally; it does not simulate the database's own RLS date cutoff. Remove this helper and the `NEXT_PUBLIC_ADVENT_TEST_DATE` code branches after staging verification.

## Run a simulated day

Stop any existing local Next.js process, then run from the repository root:

```sh
./scripts/dev-only/advent-calendar-date/simulate.sh 2026-12-01
```

The simulator starts `npm run dev` with the date set. Sign in with an athlete assigned to PVA1/PVA2, or a family account with `view_schedule`, and open `/dashboard` or `/avvento`.

- December 1: day 1 is available; days 2–24 are locked.
- Open day 1, refresh: day 1 is marked open and can be viewed again.
- Stop the server with Ctrl+C and run `./scripts/dev-only/advent-calendar-date/simulate.sh 2026-12-02`: day 1 remains open; day 2 is available.
- Repeat with `2026-12-24` to check the final day.
- Run with `2026-12-27` to confirm the “Oggi” banner is hidden and all registered cards remain available after the Advent window.

The calendar displays a “Simulazione locale” label. Stop the simulated server and run ordinary `npm run dev` to return to the real date. The opening records created during testing remain in the local database; they do not affect staging or production.
