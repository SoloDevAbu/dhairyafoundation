# Dhairya Foundation — Agent Instructions

This repository is a **pnpm + Turborepo** monorepo for the Dhairya Foundation NGO ambulance and blood donation platform (multi-city scheduled bookings, 100–1,000 DAU, unified Supabase backend).

**Before starting any work, read `docs/project-memory.md` if it exists**: shared working rules, scope decisions and open gaps for all agents. It is git-ignored and local only, so open it by path and never commit it.

## Repository Architecture

- `apps/web`: Single Next.js App Router web app (`(public)` for public NGO pages, `(admin)` for operations). Uses `@workspace/ui` (shadcn/ui + Tailwind v4) and `@workspace/shared`.
- `apps/mobile`: Single Expo React Native + Expo Router app (`(auth)`, `(user)` for patients/citizens, `(rider)` for approved ambulance riders). Uses `@workspace/shared`.
- `packages/shared` (`@workspace/shared`): Framework-agnostic shared types, generated Supabase DB types, enums, constants, and Zod validation schemas.
- `packages/ui` (`@workspace/ui`): Shared shadcn/ui web components and Tailwind v4 styles.
- `supabase/`: Supabase CLI project root (`migrations/`, `functions/`, `tests/`, `seed.sql`, `config.toml`).
- `docs/`: System source of truth (`architecture.md`, `database-design.md`, `api-contracts.md`, `environments.md`, `decisions/` ADRs).
- `specs/`: Phase-wise detailed specifications (`phase-01-*.md` … `phase-22-*.md`).
- `tasks/`: Actionable phase-wise task checklists and status trackers (`phase-01.md` … `phase-22.md`).

## Ambulance V2

Read [requirements](docs/product-requirements.md) and the [phase roadmap](docs/migration-roadmap.md). Phases 01–10 including 03b preserve history. Start V2 at Phase 11. The pickup city determines all eligible recipients. Multiple drivers may accept. Only the requesting user chooses a driver and confirms a free time. Follow V2 overrides in the database and API contracts. Backend work ends at 19, app work spans 20–21 and rollout is 22. Documentation-only edits never invoke hosted verification.

## Spec-Driven Workflow (Mandatory)

1. **Read source-of-truth docs before coding:** Always read `docs/architecture.md`, `docs/database-design.md`, `docs/api-contracts.md`, the active `specs/phase-XX-*.md`, and `tasks/phase-XX.md` before writing code.
2. **Execute one task at a time:** Follow task dependency order in `tasks/phase-XX.md`, run all listed verification checks after each task, and update task checkboxes only after checks pass.
3. **Never silently deviate:** If implementation uncovers a contradiction or flaw in a spec or architecture doc, document the decision in `docs/decisions/` and update the affected spec rather than inventing a different design.
4. **Backend-phase freeze rule:** When executing backend phases (`specs/phase-01` through `phase-19`), **do NOT modify `apps/web/**`, `apps/mobile/**`, or `packages/ui/**`**. Keep changes strictly inside `supabase/`, `packages/shared/`, `docs/`, `specs/`, `tasks/`, and backend scripts.

## Required Skills — Consult Before Coding

Read the relevant skill in `.agents/skills/` before making structural or technology-specific changes:

- **Architecture & placement**: `dhairya-repo-architecture` (`.agents/skills/dhairya-repo-architecture/SKILL.md`) — primary reference for all structural decisions.
- **Monorepo & tasks**: `turborepo`
- **Web (Next.js / React / SEO)**: `vercel-react-best-practices`, and **`seo` (mandatory when working on `(public)` pages)**
- **Mobile (Expo / React Native)**: `expo-project-structure`, `expo-router`, `vercel-react-native-skills`
- **Mobile UI**: `docs/mobile-ui.md` (mandatory before any `apps/mobile` screen work: website brand tokens, React Native Reusables + NativeWind, Lucide, mock data)
- **Backend / Database**: `supabase`, `supabase-postgres-best-practices`

## Architecture & Security Guardrails

- **Supabase-only backend:** Use PostgreSQL, PostGIS, Auth, Realtime, Storage, RLS, Edge Functions, and `pg_cron` (plus Razorpay Orders and FCM). Do **not** introduce Redis, Kafka, BullMQ, microservices, or separate Node/Express backend servers.
- **Database security:** Enable RLS on 100% of tables in `public`, enforce roles/approvals server-side (never via `user_metadata` or client routes), and keep rider documents in private Storage.
- **Zero client secret leakage:** Never expose `SUPABASE_SERVICE_ROLE_KEY`, Razorpay secrets, or FCM keys in client bundles, migrations, seeds, logs, or git-tracked files.
- **Transactional integrity:** Multi-table mutations and concurrency-sensitive flows (response quotes, user confirmation, schedule conflicts, state transitions, fare changes) belong in atomic PostgreSQL RPCs; external I/O (Razorpay, FCM, Turnstile) belongs in Edge Functions.

## Core Conventions

1. **Inspect before modifying**: Read existing configs, packages, and files before adding new ones.
2. **Reuse existing implementations**: Use `@workspace/shared` for shared contracts and `@workspace/ui` for web UI primitives.
3. **Maintain package boundaries**: `packages/shared` must stay framework-agnostic; `apps/web` and `apps/mobile` must never import from each other.
4. **Avoid unnecessary dependencies**: Do not add duplicate or speculative packages. Keep `pnpm-lock.yaml` clean.
5. **Keep changes minimal**: Scope edits strictly to the requested task.
6. **Public SEO**: Any work on `apps/web/app/(public)/` must maintain proper SEO (metadata, semantic HTML, structured data) per the `seo` skill.
7. **Icons**: Use only Tabler Icons (`@tabler/icons-react`) in web code. Follow `docs/icons.md`. In mobile code use only `lucide-react-native`.
8. **shadcn/ui first for web UI components**: Before building any new web UI component, check whether it exists in shadcn/ui (https://ui.shadcn.com/docs/components). If it does, install it with the shadcn CLI from `packages/ui` (`pnpm dlx shadcn@latest add <component>`), so it uses the configured `radix-nova` style and Tabler icons from `packages/ui/components.json`. Do not hand-write a copy of a shadcn component. Do not edit the generated file to fit one screen: compose or wrap it in `apps/web` instead. Hand-write a component only when shadcn has none.
9. **Verify before finishing**: Run `pnpm backend:verify` for backend tasks, and `typecheck`, `lint`, and `build` (via `pnpm` / `turbo`) for any affected JS/TS packages before reporting completion.
10. **Hosted Supabase Default**: This repo is linked to a **hosted Supabase** project (`supabase/.temp/project-ref`, with git-ignored `supabase/.env` and `supabase/.env.local`). `pnpm db:types`, `pnpm backend:test:integration`, and `pnpm backend:verify` automatically load those env files and run against the linked hosted project (`supabase db push --remote`, server-side `supabase functions deploy --use-api --import-map supabase/functions/deno.json`, and `--remote` typegen). **Never run `supabase db reset` on the hosted database.** Pass `--local` only when explicitly using local Docker.
11. **Temporary Razorpay Demo Mode (`staging`):** Until real Razorpay keys (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`) are provided, ignore missing Razorpay API keys in `staging` and run payment flows/tests in demo mode only (`RAZORPAY_DEMO_MODE=true`, with `RAZORPAY_WEBHOOK_SECRET` still enforced for HMAC webhook verification; `production` always requires real Razorpay credentials).

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
