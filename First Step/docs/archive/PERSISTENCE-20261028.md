# Garden and mission persistence

Based on `main` commit `83585a3`.

## Deployment

In Supabase SQL Editor run `supabase/migrations/202610280002_garden_and_mission_methods.sql` once, after migrations 1–3. It runs in one transaction. Deploy the new client after the SQL succeeds. The old tables and existing completion rows remain intact. The new table is initialized lazily when an account with an acquired flower opens its garden.

This task does not execute SQL against a live Supabase project. No database credentials are needed for the included tests. Keep `.env.local` and API keys out of commits; existing ignore rules cover these files.

## Saved state and restoration

`user_gardens` stores one row per account: growth stage, supply counts, in-progress supply flags, remaining water/sun/air/soil balances, the current vessel's completed mission IDs, absolute growth start time, and the 700 ms stage-transition deadline. Required supply gauges continue to use the existing species/stage tables. Changing species does not reset this row or the acquisition metadata.

The garden mounts after a successful server restore or an owner-validated device cache restore. A failed lookup with no cache shows a retry screen; it never writes a default seed over unknown server progress. Owner-bound legacy growth timers are imported only when the server confirms that no garden row exists. The device-wide, unowned timer is not adopted. Values that older versions never stored (including already lost supply counts and balances) cannot be reconstructed. All-time/today mission history is deliberately not replayed as rewards, since those rewards may already have been spent.

Growth images are calculated from the stored absolute timestamp, using the existing immediate/3-hour/12-hour schedules. Completed timers remain saved so returning later cannot revert to a seed. A partially used vessel restores its remaining balance and can be resumed by the existing supply control. Active pointer input does not automatically restart after login. Rewards still moving through a filling animation are included in the durable balance; reloading settles the outstanding reward once.

## Synchronization and conflicts

The current account's local outbox is written after committed simulation updates and on page hiding. Server saves run every two seconds and on visibility/connection events. Requests are serialized; uncertain responses reuse the original mutation ID. Edits made during a save remain queued behind that request. Reloading resumes pending writes. Switching accounts unmounts all old garden/photo/history state; late responses cannot update the new account.

The RPC derives its owner from `auth.uid()`, rejects a mismatched expected account (including delayed requests after switching logins), locks the owner's flower row, and compares the expected revision before applying a snapshot. Authenticated clients have SELECT permission on their own garden through RLS, and no direct INSERT/UPDATE/DELETE grants. Anonymous callers cannot execute the RPC. Deleting an account cascades to its flower, garden, and mission metadata.

Concurrent offline snapshots cannot safely be merged by adding balances or choosing their maximum: that could recreate spent resources. If another device has already changed the server revision, the stale snapshot is blocked. The existing status area offers **최신 정원 불러오기**; selecting it keeps the losing outbox under `first-step:garden:v1:<userId>:conflict` in device storage, then restores the server winner. This recovery copy is diagnostic data and is not automatically replayed. A clean device refreshes newer server progress on focus/visibility. Simultaneous offline edits are not automatically combined.

If browser storage is unavailable, the app reports a save error and still attempts server persistence. Closing while both device storage and the network are unavailable cannot be made durable.

## Mission completion records

The database and app accept `photo`, `timer`, `manual`, `capture`, `photoOrCapture`, `beforeAfter`, `bracket`, `note`, `record`, and `steps`. New records preserve the mission's actual verification route instead of collapsing every image-bearing route to `photo`. Existing records retain their original values. Unknown methods fail explicitly.

The account's IndexedDB remains the durable completion retry queue. At reload, reconnect, focus, or manual retry, local record IDs absent from a successful server read are uploaded idempotently. Reads are paginated past PostgREST's default result limit. Only ID, owner, mission ID, resource kind, title, verification method, and completion time are transmitted. Photos, notes, recordings and acquisition images are excluded from garden/completion payloads. The first-flower acquisition flow B, assets, and privacy/consent documents are unchanged.

## Verification

```sh
npm ci
npm test
npm run build
npm run lint
npx playwright install chromium
npm run test:browser
```

For installed Chrome on Windows, use `$env:FIRST_STEP_BROWSER_CHANNEL='chrome'` before the browser command.

- `server/garden-state.test.js`: restoration, owner separation, legacy import, offline outbox, lost responses, request ordering, conflicts, read/write races, real-time growth, repository payloads.
- `server/mission-sync.test.js`: method coverage, content exclusion, durable retry reconciliation and pagination.
- `server/persistence-sql.test.js`: executes the actual migrations in PGlite PostgreSQL, with a minimal Supabase auth contract; tests SQL constraints, method coverage, preservation of old rows, RLS/grants, authenticated RPC ownership, idempotency, stale revisions, validation and cascading deletion.
- `scripts/check-garden-browser.mjs`: mounts the actual TabApp/App/hooks in Chrome/Chromium against a local mock transport; exercises partial supply, refresh, offline/reconnect, completion upload recovery, account switching, a clean second device, growth frames and the persisted transition deadline. It never uses real accounts, API keys or live Supabase data.

The PostgreSQL and browser checks do not replace a post-deployment smoke test against the target Supabase project's actual configuration.

### Verified results (2026-10-28)

- Full Node test suite: **66 passed, 0 failed**, including the actual PostgreSQL migration tests.
- Chrome browser checks: **8 checks passed**, including no runtime errors.
- Production build: passed.
- Lint: exit 0, no errors; seven pre-existing unused-variable warnings in `App.jsx` (`sunOpacity`, `moonOpacity`, `starsOpacity`, `sunX`, `sunY`, `moonX`, `moonY`). No new warnings.
- No changes to first-flower acquisition B, visual assets, stylesheets or consent/policy documents. Only the existing status area gains save/retry/conflict messages.
- Live Supabase migration: **not applied**. Manual application of migration 4 is required before deployment.

### Changed files

| Files | Purpose |
| --- | --- |
| `src/App.jsx`, `src/TabApp.jsx`, `src/useGarden.js` | Hydrate the garden before use; capture balances/timing; account-bound synchronization and recovery; preserve completed display for actual verification methods. |
| `shared/gardenState.js` | Validated state, elapsed-time frames, legacy import, repository and durable version-checked outbox. |
| `src/authService.js`, `src/useMissionHistory.js`, `shared/missionSync.js` | Exact verification methods, metadata-only payloads, paginated reads and persistent retry reconciliation. |
| `supabase/migrations/202610280002_garden_and_mission_methods.sql` | Account garden table, validation, RLS, serialized/idempotent RPC and expanded mission method constraint. |
| `server/garden-state.test.js`, `server/mission-sync.test.js`, `server/persistence-sql.test.js`, `server/photo-ui.test.js`, `scripts/check-garden-browser.mjs` | State, synchronization, PostgreSQL and real-browser regression tests. |
| `package.json`, `package-lock.json` | PostgreSQL/browser test tools as development dependencies and `test:browser` command. |
| `SUPABASE_SETUP.md`, `PERSISTENCE.md` | SQL application order, behavior, limitations and validation report. |
