---
name: dhairya-repo-architecture
description: Primary architectural reference for the Dhairya Foundation NGO ambulance and blood donation platform Turborepo. Use before creating, moving, or refactoring modules, routes, packages, types, schemas, or Supabase artifacts across apps/web, apps/mobile, packages/shared, packages/ui, and supabase/.
---

# Dhairya Foundation Repository Architecture

This skill is the primary reference for all structural and architectural decisions in the Dhairya Foundation monorepo (multi-city NGO ambulance and blood donation platform, 100–1,000 DAU, unified Supabase backend).

## Ambulance V2

Use docs/migration-roadmap.md for phase order and docs/requirements-traceability.md for acceptance. Phases 01–10 and 03b record the baseline. Start new work at Phase 11. Multiple drivers may accept a request. Only the user confirms one driver and an available time. Keep private verification material separate from approved comparison photos. Backend phases end at 19, mobile and admin work spans 20–21, and 22 covers rollout.

## 1. Repository Structure & Directory Responsibilities

```text
.
├── apps/
│   ├── web/                      # Single Next.js App Router application (public + admin)
│   │   ├── app/
│   │   │   ├── (public)/         # Public NGO pages, SEO-critical routes
│   │   │   ├── (admin)/          # Admin/operations portal routes
│   │   │   └── layout.tsx        # Root HTML, fonts, and ThemeProvider
│   │   ├── components/           # Web-specific components (non-shared)
│   │   ├── hooks/                # Web-specific React hooks
│   │   └── lib/                  # Web-specific utilities and clients
│   └── mobile/                   # Single Expo React Native + Expo Router app (user + rider)
│       ├── src/
│       │   ├── app/              # Expo Router routes ONLY (never place non-route files here)
│       │   │   ├── (auth)/       # Authentication & onboarding routes
│       │   │   ├── (user)/       # Citizen/patient ambulance request routes
│       │   │   └── (rider)/      # Approved ambulance rider/driver routes
│       │   ├── components/       # Mobile-specific reusable UI components
│       │   ├── features/         # Domain feature modules (screens, feature hooks, feature UI)
│       │   ├── hooks/            # Cross-feature mobile hooks
│       │   ├── lib/              # Mobile platform utilities & SDK wrappers
│       │   └── services/         # Mobile API/Supabase client service adapters
│       ├── assets/               # App icons, splash images, static mobile assets
│       ├── app.json              # Expo config (Continuous Native Generation; do not commit ios/android)
│       └── metro.config.js       # Metro bundler config (expo/metro-config)
├── packages/
│   ├── shared/                   # @workspace/shared — framework-agnostic types, constants, schemas
│   │   └── src/
│   │       ├── types/            # Shared TypeScript interfaces, types, enums, generated DB types
│   │       ├── constants/        # Shared domain constants (roles, status codes, error codes, limits)
│   │       ├── schemas/          # Shared Zod validation schemas
│   │       └── index.ts          # Barrel re-exporting public contract
│   ├── ui/                       # @workspace/ui — shadcn/ui + Tailwind v4 web UI primitives
│   ├── eslint-config/            # @workspace/eslint-config — shared ESLint flat configs
│   └── typescript-config/        # @workspace/typescript-config — shared tsconfig presets
├── supabase/                     # Supabase CLI project root (unified backend)
│   ├── migrations/               # Forward-only timestamped SQL migrations (via Supabase CLI)
│   ├── functions/                # Supabase Edge Functions (Deno TypeScript)
│   │   ├── _shared/              # Shared Edge Function runtime (auth, validation, errors, responses, logger)
│   │   └── <function-name>/      # Domain Edge Functions
│   ├── tests/                    # Automated backend unit, RLS, RPC & integration tests
│   ├── seed.sql                  # Idempotent local development seed SQL
│   └── config.toml               # Supabase local dev & project configuration
├── docs/                         # System source of truth
│   ├── architecture.md           # Overall system architecture & layer rules
│   ├── database-design.md        # Schema, constraints, indexes, RLS, storage & ownership
│   ├── api-contracts.md          # Standard response/error envelopes, error codes & RPC/EF catalog
│   ├── environments.md           # Local, staging, and production configuration & migration workflow
│   └── decisions/                # Architecture Decision Records (ADRs)
├── specs/                        # Phase-wise detailed specifications (phase-01-*.md … phase-22-*.md)
├── tasks/                        # Actionable phase-wise task checklists (phase-01.md … phase-22.md)
├── AGENTS.md                     # Concise root agent guide
├── package.json                  # Root pnpm scripts delegating to Turborepo & backend verification
├── pnpm-workspace.yaml           # Workspace globs: apps/* and packages/*
└── turbo.json                    # Turborepo task pipeline
```

## 2. Where New Code Belongs

| Artifact                                    | Location                                                    | Notes                                                                                                    |
| ------------------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Public web page (NGO info, SEO)             | `apps/web/app/(public)/<route>/page.tsx`                    | Maintain metadata, structured data, and semantic HTML per `seo` skill.                                   |
| Admin web page                              | `apps/web/app/(admin)/<route>/page.tsx`                     | Keep admin-only UI isolated from `(public)`.                                                             |
| Web-only component / hook / util            | `apps/web/components/`, `hooks/`, `lib/`                    | Use shadcn primitives from `@workspace/ui` first.                                                        |
| Reusable shadcn web UI primitive            | `packages/ui/src/components/`                               | Add via shadcn CLI or follow `packages/ui/components.json`.                                              |
| Mobile route file                           | `apps/mobile/src/app/(auth\|user\|rider)/...`               | Routes only. Delegate complex UI to `src/features/` or `src/components/`.                                |
| Mobile domain feature                       | `apps/mobile/src/features/<feature>/`                       | Colocate feature-specific components, hooks, and state.                                                  |
| Mobile shared UI / hook / util / API        | `apps/mobile/src/components\|hooks\|lib\|services/`         | Keep platform-specific variants as `*.web.tsx` / `*.ios.tsx` / `*.android.tsx`.                          |
| Shared types, enums, constants, Zod schemas | `packages/shared/src/{types,constants,schemas}/`            | Must be 100% framework-agnostic (no React, Next.js, or React Native imports).                            |
| Database schema, constraints, RPCs, RLS     | `supabase/migrations/`                                      | Forward-only migrations via Supabase CLI; follow `supabase` & `supabase-postgres-best-practices` skills. |
| Edge Functions & Deno shared utilities      | `supabase/functions/<name>/`, `supabase/functions/_shared/` | Pin Deno imports in `supabase/functions/deno.json`.                                                      |
| Backend unit, RLS & integration tests       | `supabase/tests/`, `packages/shared/src/**/__tests__/`      | Executed automatically via `pnpm backend:verify`.                                                        |
| Architecture, specs, tasks & ADRs           | `docs/`, `specs/`, `tasks/`                                 | Source of truth for spec-driven development.                                                             |

## 3. Naming & Import Conventions

- **Files & Folders**: Use `kebab-case` for file and folder names (e.g., `booking-status.ts`, `error-codes.ts`, `ambulance-card.tsx`), except Next.js/Expo special files (`_layout.tsx`, `page.tsx`, `layout.tsx`, `+api.ts`), route groups (`(public)`, `(admin)`, `(auth)`, `(user)`, `(rider)`), Edge Function `_shared/`, and Supabase generated `database.types.ts`.
- **Path Aliases**:
  - `apps/web`: `@/*` maps to `./*`; `@workspace/ui/*` maps to `packages/ui/src/*`; `@workspace/shared` imports from `packages/shared`.
  - `apps/mobile`: `@/*` maps to `./src/*`; `@workspace/shared` imports from `packages/shared`.
- **Workspace Imports**: Always import internal packages by their package name (`@workspace/shared`, `@workspace/ui/components/...`), never by relative `../../packages/...` paths in TypeScript/TSX source files.
- **No Deep Internal Imports**: Import from documented package `exports` only (e.g., `@workspace/shared`, `@workspace/shared/schemas`, `@workspace/shared/types`, `@workspace/shared/constants`).

```ts
// Good
import { z } from "zod"
import { ... } from "@workspace/shared/schemas"
import { Button } from "@workspace/ui/components/button"

// Bad — bypasses package boundary
import { ... } from "../../../packages/shared/src/schemas/booking"
```

## 4. Separation of Web, Mobile, Shared & Backend Code

- **Web (`apps/web`)**: Next.js App Router, React DOM, Tailwind CSS v4, `@workspace/ui`. Never import `react-native` or `expo-*`.
- **Mobile (`apps/mobile`)**: Expo SDK, React Native, Expo Router. Never import `next/*` or `@workspace/ui`.
- **Shared (`packages/shared`)**: Pure TypeScript and `zod` only. Never import DOM APIs, `react`, `react-dom`, `react-native`, `next`, `expo`, or Node-only built-ins.
- **Backend (`supabase/`)**: Supabase-only modular monolith (PostgreSQL + PostGIS + Auth + Realtime + Storage + RLS + Edge Functions + `pg_cron`), plus Razorpay Orders and FCM. Do **not** introduce Redis, Kafka, BullMQ, microservices, or separate Node/Express servers.
  - **PostgREST + RLS**: Simple authenticated reads and strictly scoped self-service profile updates.
  - **PostgreSQL RPCs (`plpgsql`)**: All multi-table mutations, atomic user confirmation and schedule exclusion, state transitions, pickup-city broadcast eligibility, and audited admin mutations.
  - **Edge Functions (Deno TS)**: External HTTP integrations (Razorpay API & webhooks, FCM push, Turnstile), unauthenticated public form submissions, and orchestrating RPCs + async notifications.
- **Single App per Platform**:
  - Do NOT create a second Next.js app for admin — use `apps/web/app/(admin)/`.
  - Do NOT create a second Expo app for riders — use `apps/mobile/src/app/(rider)/`.

## 5. Package Boundaries, Dependency Direction & Backend Freeze Rule

Allowed dependency direction (strictly acyclic):

```text
apps/web    ──▶ @workspace/ui     ──▶ (external: react, zod, ...)
apps/web    ──▶ @workspace/shared ──▶ (external: zod)
apps/mobile ──▶ @workspace/shared ──▶ (external: zod)
```

Rules:

- `packages/shared` MUST NOT depend on `packages/ui`, `apps/web`, or `apps/mobile`.
- `packages/ui` MUST NOT depend on `apps/web` or `apps/mobile`.
- `apps/web` and `apps/mobile` MUST NOT depend on each other.
- Do not introduce duplicate dependency versions across packages (e.g., keep `zod` aligned across `packages/shared` and `packages/ui`).
- Use `pnpm` (`workspace:*`) for internal dependencies. In `apps/mobile`, prefer `npx expo install <pkg>` for Expo/React Native packages so SDK-compatible versions are resolved, then verify `pnpm-lock.yaml` at the root.
- **Backend-Phase Freeze Rule**: During backend phases (`specs/phase-01` through `phase-19`), **do NOT create, edit, or delete files in `apps/web/**`, `apps/mobile/**`, `packages/ui/**`, `packages/eslint-config/**`, or `packages/typescript-config/**`**.

## 6. Avoiding Duplicated Logic & Unnecessary Abstractions

- **Single source of truth for contracts**: Define domain types, status enums, constants, and Zod validation schemas once in `packages/shared` and consume them across clients (and mirror error codes in `supabase/functions/_shared/error-codes.ts` verified by automated parity tests).
- **Rule of three / YAGNI**: Do not create wrapper classes, factories, event buses, or generic service abstractions prematurely. Add shared helpers only when two or more modules genuinely share non-trivial logic.
- **Reuse before creating**: Always search existing files in `packages/shared`, `packages/ui`, `supabase/`, and the target app before adding new utilities or components.

## 7. Consistent TypeScript Types & Validation

- Define Zod schemas in `packages/shared/src/schemas/` and infer TypeScript types with `z.infer<typeof Schema>` where appropriate so runtime validation and static types cannot drift.
- Generate PostgreSQL types automatically into `packages/shared/src/types/database.types.ts` via `pnpm db:types` (auto-targets the linked hosted schema, or `--local` when using Docker) — never hand-edit generated DB types.
- Keep `strict: true` enabled across all `tsconfig.json` files.
- Re-export new types, constants, and schemas from their respective `packages/shared/src/{types,constants,schemas}/index.ts` and `packages/shared/src/index.ts`.

## 8. Minimal, Deterministic, and Maintainable Changes

1. Inspect the target package, existing conventions, and relevant skills before editing.
2. Follow the spec-driven workflow (`docs/` -> `specs/phase-XX-*.md` -> `tasks/phase-XX.md`). Never silently deviate from an approved spec or architecture doc; record architectural changes in `docs/decisions/`.
3. Keep diffs scoped to the task — do not reformat or refactor unrelated files.
4. Preserve existing comments, shadcn `components.json` settings, and Next.js/Expo generated markers (`AGENTS.md` nextjs-agent-rules block).
5. Never commit secrets, `.env` files, or generated native `ios/` / `android/` directories.

## 9. Verifying Changes Without Breaking Unrelated Apps

Run checks scoped to affected packages (and `pnpm backend:verify` for all backend phases):

```sh
# Backend verification pipeline:
# - Hosted mode (default when linked via supabase/.temp/project-ref & supabase/.env):
#   db push --remote, functions deploy (--use-api), db:types (--remote), lint, typecheck, unit & hosted integration tests
# - Local Docker mode: pass `-- --local` (`node supabase/scripts/verify-backend.mjs --local`)
pnpm backend:verify

# Workspace-wide via Turborepo (or pnpm -r if turbo is unavailable in environment)
pnpm typecheck
pnpm lint
pnpm build

# Package-scoped
pnpm --filter web typecheck
pnpm --filter web lint
pnpm --filter web build
pnpm --filter mobile typecheck
pnpm --filter mobile lint
pnpm --filter @workspace/shared typecheck
pnpm --filter @workspace/shared lint
```

## 10. Updating Documentation & Shared Contracts

Whenever an architectural change is made (new workspace package, new route group, new shared contract domain, schema decision, or dependency rule change):

1. Update `packages/shared/src/{types,constants,schemas}/index.ts`, `packages/shared/src/index.ts`, and keep `packages/shared/package.json` `"exports"` in sync.
2. Update `tasks/phase-XX.md` completion status as tasks are verified, and record any architectural deviations in `docs/decisions/`.
3. Update `.agents/skills/dhairya-repo-architecture/SKILL.md` if directory responsibilities or boundaries change.
4. Keep root `AGENTS.md` concise — point to this skill and `docs/` rather than duplicating details.
