# Garden and mission persistence

## Authoritative state

The account garden uses a versioned JSON state and optimistic revision checks. Existing stages 0–5 are preserved. Growth images use absolute timestamps. Server lookups must succeed, or an owner-validated local cache must exist, before the garden mounts. Unknown server progress is never replaced with a default seed.

## Atomic mission completion

The garden controller first writes the new reward state and its metadata-only completion record in ONE account-scoped localStorage entry. If that write fails, the UI does not grant the reward and leaves the mission open for retry. The queue contains no photo, note or audio. The garden RPC inserts the completion metadata and updates the garden in ONE PostgreSQL transaction. A revision conflict rolls both back. Retries reuse the mutation ID, and newly completed missions remain queued behind any in-flight request.

IndexedDB stores photos separately and may fail independently if the device is full. A photo save failure is shown in the journal; the completion metadata remains recoverable from the garden queue or account server. Managed completion records are not independently replayed to the mission table. Legacy records still use the old reconciliation route.

## Offline and conflicts

Local state is retained across refresh and login. Network saves are serialized and run every two seconds, on reconnect and visibility changes. Reload resumes pending writes. Account switching unmounts prior state; foreign owner IDs are rejected by the server.

Concurrent offline edits are not added together because that can recreate spent resources. A stale revision is blocked. Explicitly accepting the server winner stores the losing queue in an account-scoped conflict backup; it is not automatically replayed. This deliberately does not promise automatic merging of two devices.

## Photos and notes

IndexedDB version 2 moves existing data-URL photos into Blob storage in the same upgrade transaction. Completion metadata has a hasPhoto flag and no image payload. Failed upgrades roll back rather than deleting the original rows. The page API orders by completion time and ID; the UI shows 40 records at a time. Only visible or nearby photos are read and their object URLs are released when the view closes.

Users can delete an individual photo or clear the current account's device photos and notes. Records and spent resources remain. New notes and in-progress bracket missions are account-scoped. Unowned notes from old releases are not assigned to whichever account logs in next; deleting all browser/app data removes those legacy keys.

## Consents and retention

The app stores the version actually accepted, checks the server's current versions after authentication and requests reacceptance when required. Existing acceptance rows cannot be updated by authenticated clients. See [policy operations](docs/POLICIES.md).

Verified withdrawal requests can be archived for six months using the admin-only function, followed by deletion of the active account. The purge schedule must be installed separately. See [deployment](docs/DEPLOYMENT.md).

## Verification

npm test covers state validation, real IndexedDB upgrade and pagination, retry durability, baseline SQL ownership checks and consent-version changes. Set FIRST_STEP_SQL_DIR to the separately supplied SQL folder to additionally verify atomic reward transactions, quotas and six-month retention; otherwise these three deployment SQL checks are explicitly skipped. npm run test:browser mounts the current App/TabApp/MissionVerify, exercises offline completion, reload, focus trapping, full bloom labels and responsive geometry. Tests use mock transport and PGlite, never real users or paid AI.

The earlier implementation report is kept in [the archive](docs/archive/PERSISTENCE-20261028.md).
