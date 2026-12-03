# Dhairya Foundation — Agent Instructions

This repository is a **pnpm + Turborepo** monorepo for the Dhairya Foundation NGO ambulance platform.

## Repository Architecture

- `apps/web`: Single Next.js App Router web app (`(public)` for public NGO pages, `(admin)` for operations). Uses `@workspace/ui` (shadcn/ui + Tailwind v4) and `@workspace/shared`.
- `apps/mobile`: Single Expo React Native + Expo Router app (`(auth)`, `(user)` for patients/citizens, `(rider)` for approved ambulance riders). Uses `@workspace/shared`.
- `packages/shared` (`@workspace/shared`): Framework-agnostic shared types, enums, constants, and Zod validation schemas.
- `packages/ui` (`@workspace/ui`): Shared shadcn/ui web components and Tailwind v4 styles.
- `supabase/`: Supabase CLI project root (`migrations/`, `functions/`, `seed.sql`, `config.toml`).

## Required Skills — Consult Before Coding

Read the relevant skill in `.agents/skills/` before making structural or technology-specific changes:

- **Architecture & placement**: `dhairya-repo-architecture` (`.agents/skills/dhairya-repo-architecture/SKILL.md`) — primary reference for all structural decisions.
- **Monorepo & tasks**: `turborepo`
- **Web (Next.js / React / SEO)**: `vercel-react-best-practices`, and **`seo` (mandatory when working on `(public)` pages)**
- **Mobile (Expo / React Native)**: `expo-project-structure`, `expo-router`, `vercel-react-native-skills`
- **Backend / Database**: `supabase`, `supabase-postgres-best-practices`

## Core Conventions

1. **Inspect before modifying**: Read existing configs, packages, and files before adding new ones.
2. **Reuse existing implementations**: Use `@workspace/shared` for shared contracts and `@workspace/ui` for web UI primitives.
3. **Maintain package boundaries**: `packages/shared` must stay framework-agnostic; `apps/web` and `apps/mobile` must never import from each other.
4. **Avoid unnecessary dependencies**: Do not add duplicate or speculative packages. Keep `pnpm-lock.yaml` clean.
5. **Keep changes minimal**: Scope edits strictly to the requested task.
6. **Public SEO**: Any work on `apps/web/app/(public)/` must maintain proper SEO (metadata, semantic HTML, structured data) per the `seo` skill.
7. **Icons**: Use only Tabler Icons (`@tabler/icons-react`) in web code. Follow `docs/icons.md`.
8. **Verify affected packages**: Run `typecheck`, `lint`, and `build` (via `pnpm` / `turbo`) for affected packages before finishing.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
