# Dhairya Foundation — Environments, Secrets & Migration Workflow

This guide defines how the unified Supabase backend operates across **Hosted Development/Staging (Active Default)**, **Production**, and optional **Local Docker** environments.

---

## 1. Environment Matrix

| Concern | Hosted Dev/Staging (Active Default) | Production | Local Docker (Optional Fallback) |
| :--- | :--- | :--- | :--- |
| **Supabase Stack** | Linked Hosted Supabase project (`supabase/.temp/project-ref`) | Hosted Supabase Production project | Local Docker stack (`pnpm supabase:start`) |
| **`APP_ENV`** | `staging` | `production` | `local` |
| **Turnstile Anti-Bot** | Enforced (`1x0000000000000000000000000000000AA` test key during staging, or real Turnstile key) | Enforced (Real Cloudflare Turnstile secret key) | `TURNSTILE_BYPASS=true` permitted **only** here |
| **Razorpay Mode** | Demo mode while API keys are absent, otherwise test credentials | Razorpay **Live Mode** (`rzp_live_*`) | Test Mode / Mock payloads |
| **Firebase (FCM)** | Staging Firebase project | Production Firebase project | Local/dev project or mock |
| **Database Backups** | Automated Supabase backups | Daily backups + PITR | Ephemeral local Docker volume |

---

## 2. Managing Secrets & Credentials (Git-Ignored)

Never commit real secrets, access tokens, or `.env*` files to git (`.gitignore` already ignores `.env*`, `supabase/.env`, `supabase/.env.*`, and `supabase/.temp/`).

### A. Hosted Project Credentials (`supabase/.env` & `supabase/.env.local`)

1. **`supabase/.env`** (copied from `supabase/.env.example`, used by integration tests & `supabase secrets set`):
   - `APP_ENV=staging` (or `production`)
   - `SUPABASE_URL=https://<project-ref>.supabase.co`
   - `SUPABASE_ANON_KEY=<project-anon-key>`
   - `SUPABASE_SERVICE_ROLE_KEY=<project-service-role-key>`
   - `ALLOWED_ORIGINS=http://localhost:3000,http://127.0.0.1:3000,...`
   - `TURNSTILE_SECRET_KEY=<cloudflare-turnstile-secret-or-1x000...AA-test-key>`
2. **`supabase/.env.local`** (used by Supabase CLI & `supabase/scripts/*.mjs` for remote migrations, typegen, secrets, and function deploys):
   - `SUPABASE_ACCESS_TOKEN=<project-scoped-sbp-token>`
   - `SUPABASE_DB_PASSWORD=<project-database-password>`

> **Note:** Backend scripts (`pnpm db:types`, `pnpm backend:test:integration`, and `pnpm backend:verify`) automatically load both `supabase/.env` and `supabase/.env.local` via `supabase/scripts/_utils.mjs`.

### B. Pushing Edge Function Secrets to Hosted Supabase

`SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` are injected automatically by the hosted Supabase Edge Runtime. Push application secrets (`APP_ENV`, `ALLOWED_ORIGINS`, `TURNSTILE_SECRET_KEY`, and later Razorpay/FCM keys) with:

```sh
pnpm exec supabase secrets set --env-file supabase/.env --yes
```

### C. Zero-Leakage Rules

- Never expose `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, or `FCM_PRIVATE_KEY` in `NEXT_PUBLIC_*` / `EXPO_PUBLIC_*` client variables, migrations, seed files, logs, or git-tracked files.
- Prefer **project-scoped** Supabase Personal Access Tokens (`SUPABASE_ACCESS_TOKEN`) so CLI commands inside this repository can target only the linked project.

---

## 3. Forward-Only Database Migration & Verification Workflow

All schema changes flow strictly through timestamped forward-only SQL migrations in `supabase/migrations/`. Manual schema edits in the hosted Supabase Dashboard are **forbidden**.

### Never Run `db reset` on Hosted Supabase

- **Never** run `pnpm supabase:reset` (`supabase db reset`) against a hosted Supabase database.
- Use `pnpm exec supabase db push --remote --dry-run` followed by `pnpm exec supabase db push --remote --include-seed --yes` (note `supabase/seed.sql` is idempotent with `ON CONFLICT DO NOTHING`).

### Daily Hosted Workflow

```sh
# 1. Create a new forward-only migration file
pnpm exec supabase migration new <descriptive_snake_case_name>

# 2. Preview pending migrations against the linked hosted DB
pnpm exec supabase db push --remote --include-seed --dry-run

# 3. Apply migrations + idempotent seed, deploy Edge Functions, regenerate DB types,
#    and run lint + typecheck + unit tests + hosted integration tests
pnpm backend:verify
```

### Standalone Hosted Commands

```sh
# Push migrations + seed only
pnpm exec supabase db push --remote --include-seed --yes

# Regenerate @workspace/shared database.types.ts from the hosted schema
pnpm db:types

# Deploy an Edge Function server-side without Docker
pnpm exec supabase functions deploy <function-name> --use-api --no-verify-jwt --import-map supabase/functions/deno.json --yes

# Run integration tests directly against the hosted project (reads supabase/.env)
pnpm backend:test:integration
```

### Optional Local Docker Mode

If local Docker is running and you explicitly want to test against local containers instead of the linked hosted project, pass `--local` to the verification scripts:

```sh
pnpm supabase:start
pnpm supabase:reset
node supabase/scripts/gen-db-types.mjs --local
node supabase/scripts/verify-backend.mjs --local
```

## 4. V2 booking controls · proposed

Store these settings in the existing server-controlled service configuration. Only audited admins may modify them. Keep private configuration out of public projections. Production requires real payment credentials. Until staging has API credentials, use `RAZORPAY_DEMO_MODE=true` with `RAZORPAY_WEBHOOK_SECRET` enforced. Isolate notification test devices and use synthetic KYC assets.

| Control | Initial value and verification |
|---|---|
| Intake mode | `legacy` initially. `paused` blocks new creation. `v2` accepts only city requests. Verify direct and wrapped mutations before switching. |
| Response window | 15 minutes from request creation. Snapshot expiry. Reject late accepts and confirmations even when cron is delayed. |
| Calendar | 30 local dates, 30-minute grid, minimum 30-minute turnaround, 40 km/h planning speed and 60-minute pickup departure window. See [scheduling](driver-availability-and-scheduling.md). |
| Reminders | 24 hours and 1 hour before scheduled pickup. Skip past offsets. Invalidate prior revisions on reschedule. |
| Jobs | Every minute expire due requests and invoke the authenticated Edge delivery worker for committed notifications and reminders. Keep daily backend cleanup. Remove offer expiry only after legacy drain. |

These operational defaults require staging review. New values must not silently reprice or move existing bookings. See the [rollout sequence](migration-roadmap.md). Documentation checks must never invoke hosted deployment or type generation.
