---
name: dhairya-repo-architecture
description: Primary architectural reference for the Dhairya Foundation NGO ambulance platform Turborepo. Use before creating, moving, or refactoring modules, routes, packages, types, schemas, or Supabase artifacts across apps/web, apps/mobile, packages/shared, packages/ui, and supabase/.
---

# Dhairya Foundation Repository Architecture

This skill is the primary reference for all structural and architectural decisions in the Dhairya Foundation monorepo.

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
│   │       ├── types/            # Shared TypeScript interfaces, types, enums
│   │       ├── constants/        # Shared domain constants (roles, status codes, limits)
│   │       ├── schemas/          # Shared Zod validation schemas
│   │       └── index.ts          # Barrel re-exporting public contract
│   ├── ui/                       # @workspace/ui — shadcn/ui + Tailwind v4 web UI primitives
│   ├── eslint-config/            # @workspace/eslint-config — shared ESLint flat configs
│   └── typescript-config/        # @workspace/typescript-config — shared tsconfig presets
├── supabase/                     # Supabase CLI project root
│   ├── migrations/               # Timestamped SQL migrations (generated via Supabase CLI)
│   ├── functions/                # Supabase Edge Functions (Deno)
│   ├── seed.sql                  # Local development seed SQL
│   └── config.toml               # Supabase local dev & project configuration
├── AGENTS.md                     # Short root agent guide
├── package.json                  # Root pnpm scripts delegating to Turborepo
├── pnpm-workspace.yaml           # Workspace globs: apps/* and packages/*
└── turbo.json                    # Turborepo task pipeline
```

## 2. Where New Code Belongs

| Artifact | Location | Notes |
| --- | --- | --- |
| Public web page (NGO info, SEO) | `apps/web/app/(public)/<route>/page.tsx` | Maintain metadata, structured data, and semantic HTML per `seo` skill. |
| Admin web page | `apps/web/app/(admin)/<route>/page.tsx` | Keep admin-only UI isolated from `(public)`. |
| Web-only component / hook / util | `apps/web/components/`, `hooks/`, `lib/` | Use shadcn primitives from `@workspace/ui` first. |
| Reusable shadcn web UI primitive | `packages/ui/src/components/` | Add via shadcn CLI or follow `packages/ui/components.json`. |
| Mobile route file | `apps/mobile/src/app/(auth|user|rider)/...` | Routes only. Delegate complex UI to `src/features/` or `src/components/`. |
| Mobile domain feature | `apps/mobile/src/features/<feature>/` | Colocate feature-specific components, hooks, and state. |
| Mobile shared UI / hook / util / API | `apps/mobile/src/components|hooks|lib|services/` | Keep platform-specific variants as `*.web.tsx` / `*.ios.tsx` / `*.android.tsx`. |
| Shared types, enums, constants, Zod schemas | `packages/shared/src/{types,constants,schemas}/` | Must be 100% framework-agnostic (no React, Next.js, or React Native imports). |
| Database schema / RLS / Edge Functions | `supabase/migrations/`, `supabase/functions/` | Follow `supabase` and `supabase-postgres-best-practices` skills. |

## 3. Naming & Import Conventions

- **Files & Folders**: Use `kebab-case` for file and folder names (e.g., `booking-status.ts`, `ambulance-card.tsx`), except Next.js/Expo special files (`_layout.tsx`, `page.tsx`, `layout.tsx`, `+api.ts`) and route groups (`(public)`, `(admin)`, `(auth)`, `(user)`, `(rider)`).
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

## 4. Separation of Web, Mobile, and Shared Code

- **Web (`apps/web`)**: Next.js App Router, React DOM, Tailwind CSS v4, `@workspace/ui`. Never import `react-native` or `expo-*`.
- **Mobile (`apps/mobile`)**: Expo SDK, React Native, Expo Router. Never import `next/*` or `@workspace/ui`.
- **Shared (`packages/shared`)**: Pure TypeScript and `zod` only. Never import DOM APIs, `react`, `react-dom`, `react-native`, `next`, or `expo`.
- **Single App per Platform**:
  - Do NOT create a second Next.js app for admin — use `apps/web/app/(admin)/`.
  - Do NOT create a second Expo app for riders — use `apps/mobile/src/app/(rider)/`.

## 5. Package Boundaries & Dependency Direction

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

## 6. Avoiding Duplicated Logic & Unnecessary Abstractions

- **Single source of truth for contracts**: Define domain types, status enums, constants, and Zod validation schemas once in `packages/shared` and consume them in both `apps/web` and `apps/mobile`.
- **Rule of three / YAGNI**: Do not create wrapper classes, factories, event buses, or generic service abstractions prematurely. Add shared helpers only when two or more modules genuinely share non-trivial logic.
- **Reuse before creating**: Always search existing files in `packages/shared`, `packages/ui`, and the target app before adding new utilities or components.

## 7. Consistent TypeScript Types & Validation

- Define Zod schemas in `packages/shared/src/schemas/` and infer TypeScript types with `z.infer<typeof Schema>` where appropriate so runtime validation and static types cannot drift.
- Keep `strict: true` enabled across all `tsconfig.json` files.
- Re-export new types, constants, and schemas from their respective `index.ts` and `packages/shared/src/index.ts`.

## 8. Minimal, Deterministic, and Maintainable Changes

1. Inspect the target package, existing conventions, and relevant skills before editing.
2. Keep diffs scoped to the task — do not reformat or refactor unrelated files.
3. Preserve existing comments, shadcn `components.json` settings, and Next.js/Expo generated markers (`AGENTS.md` nextjs-agent-rules block).
4. Never commit secrets, `.env` files, or generated native `ios/` / `android/` directories.

## 9. Verifying Changes Without Breaking Unrelated Apps

Run checks scoped to affected packages (and across the workspace when modifying `packages/shared` or root config):

```sh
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

Whenever an architectural change is made (new workspace package, new route group, new shared contract domain, or dependency rule change):
1. Update `packages/shared/src/index.ts` exports and keep `packages/shared/package.json` `"exports"` in sync.
2. Update `.agents/skills/dhairya-repo-architecture/SKILL.md` if directory responsibilities or boundaries change.
3. Keep root `AGENTS.md` concise — point to this skill rather than duplicating details.
