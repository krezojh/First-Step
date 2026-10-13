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

This creates the user-owned `profiles`, `user_consents`, and `mission_completions` tables and enables Row Level Security.

Mission completion metadata is synchronized to the account. Verification photos remain only in the current browser until the privacy and AI-processing policy is finalized.

## 3. Email authentication

In Authentication settings:

- Keep Email provider enabled.
- Keep Confirm email enabled for production.
- Add the local development URL to Redirect URLs: `http://localhost:5173/**`.
- Before production, configure custom SMTP and the deployed app URL.

## 4. Consent version

Do not set `VITE_CONSENT_VERSION` while the legal documents are drafts. After all three documents are finalized, set one immutable version string and deploy it with the matching text.
