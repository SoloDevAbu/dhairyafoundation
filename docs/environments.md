# Dhairya Foundation — Environments, Secrets & Migration Workflow

This guide defines how the unified Supabase backend operates across **`local`**, **`staging`**, and **`production`**.

---

## 1. Environment Matrix

| Concern | `local` | `staging` | `production` |
| :--- | :--- | :--- | :--- |
| **Supabase Stack** | Local Docker stack (`pnpm supabase:start`) | Hosted Supabase Staging project | Hosted Supabase Production project |
| **`APP_ENV`** | `local` | `staging` | `production` |
| **Turnstile Anti-Bot** | `TURNSTILE_BYPASS=true` permitted **only** here | Enforced (`TURNSTILE_BYPASS` ignored/denied) | Enforced (`TURNSTILE_BYPASS` ignored/denied) |
| **Razorpay Mode** | Test Mode / Mock payloads | Razorpay **Test Mode** (`rzp_test_*`) | Razorpay **Live Mode** (`rzp_live_*`) |
| **Firebase (FCM)** | Local/dev project or mock | Staging Firebase project | Production Firebase project |
| **Database Backups** | Ephemeral local Docker volume | Automated Supabase backups | Daily backups + PITR |

---

## 2. Managing Secrets

1. **Local Development:**
   - Copy `supabase/.env.example` to `supabase/.env` (git-ignored) and populate values from `pnpm exec supabase status`.
   - `supabase/.env` is passed to Edge Functions during local serving (`supabase functions serve --env-file supabase/.env`).
2. **Staging & Production:**
   - Never store staging or production secrets in `.env` files committed to git.
   - Link the target project and push secrets via the Supabase CLI:
     ```sh
     supabase link --project-ref <staging-or-prod-ref>
     supabase secrets set --env-file /secure/path/to/.env.<env>
     ```
   - `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` are injected automatically by Supabase Edge Runtime in hosted environments.
3. **Zero-Leakage Rules:**
   - Never expose `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, or `FCM_PRIVATE_KEY` in `NEXT_PUBLIC_*` / `EXPO_PUBLIC_*` client variables, migrations, or seed files.

---

## 3. Forward-Only Database Migration Workflow

All schema changes flow strictly through timestamped SQL migrations in `supabase/migrations/`. Manual schema edits in the hosted Supabase Dashboard are **forbidden**.

### Creating a New Migration (Local)

```sh
pnpm exec supabase migration new <descriptive_snake_case_name>
```

### Applying & Resetting Locally

```sh
# Rebuild local DB from scratch (migrations + seed.sql)
pnpm supabase:reset

# Regenerate @workspace/shared database.types.ts immediately after schema changes
pnpm db:types
```

### Deploying to Staging / Production

```sh
# Link target environment
pnpm exec supabase link --project-ref <project-ref>

# Preview pending migrations before applying
pnpm exec supabase db push --dry-run

# Apply forward-only migrations
pnpm exec supabase db push

# Deploy Edge Functions
pnpm exec supabase functions deploy --project-ref <project-ref>
```
