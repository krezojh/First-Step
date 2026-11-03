> Current deployment: also apply the separately supplied SQL files 01–04 before deploying the updated app. These additional SQL files are intentionally not stored in main. See [deployment instructions](docs/DEPLOYMENT.md). Consent versions now come from shared/consents.js; VITE_CONSENT_VERSION is no longer used.

# Supabase setup

## 1. Local environment

Copy `.env.example` to `.env.local` and fill in the project values.

```env
VITE_SUPABASE_URL=https://PROJECT_ID.supabase.co
VITE_SUPABASE_ANON_KEY=sb_publishable_...
```

Never put a secret key or `service_role` key in a `VITE_` variable.

## 2. Database

In the Supabase SQL Editor, run every file in numeric order:

1. `supabase/migrations/202610130001_onboarding.sql`
2. `supabase/migrations/202610130002_mission_completions.sql`
3. `supabase/migrations/202610280001_first_flower.sql`
4. `supabase/migrations/202610280002_garden_and_mission_methods.sql`

This creates the user-owned `profiles`, `user_consents`, and `mission_completions` tables and enables Row Level Security.

The third migration adds `user_flowers` and the idempotent `claim_first_flower` function. Apply it before using the new color discovery flow. Only seed metadata (species, detected color, initial seed stage, acquisition time) is sent to Supabase; discovery photos stay in device memory and are released on exit. Existing flower choices are migrated only for their known local account owner.

The fourth migration adds account-owned `user_gardens` and the version-checked, idempotent `save_user_garden` RPC, and expands the mission verification method constraint. Apply it **before deploying the updated app**. If migrations 1–3 have already been applied, run only migration 4 in the Supabase SQL Editor (or apply pending migrations with your normal Supabase migration workflow). Do not re-run the earlier migrations: their policies/functions are already present. No service-role key or extra client environment variable is required. See [PERSISTENCE.md](./PERSISTENCE.md) for restoration, conflict handling, and verification details.

Mission completion metadata is synchronized to the account. Verification photos remain only in the current browser until the privacy and AI-processing policy is finalized.

## 3. Email authentication

In Authentication settings:

- Keep Email provider enabled.
- Keep Confirm email enabled for production.
- Add the local development URL to Redirect URLs: `http://localhost:5173/**`.
- Before production, configure custom SMTP and the deployed app URL.

## 4. Consent version

Do not set `VITE_CONSENT_VERSION` while the legal documents are drafts. After all three documents are finalized, set one immutable version string and deploy it with the matching text.
