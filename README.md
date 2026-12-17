# Dhairya Foundation

NGO ambulance transport, blood donation and public giving. One Supabase backend supports an Expo app for families and drivers and a Next.js site for public pages and operations. Use pnpm and Turborepo from the repository root.

## Ambulance V2 · design ready for implementation

One request reaches all eligible drivers serving the pickup city. Families compare positive responses, select an ambulance and book a free time. The existing implementation still uses dispatch. The V2 roadmap begins at Phase 11.

- [Product requirements](docs/product-requirements.md) · [Example journey](docs/user-booking-flow.md) · [Driver guide](docs/driver-registration-and-booking-flow.md) · [Admin operations](docs/admin-operations.md)
- [Architecture](docs/architecture.md) · [Database](docs/database-design.md) · [API contracts](docs/api-contracts.md) · [Environments](docs/environments.md)
- [Roadmap and phase index](docs/migration-roadmap.md) · [Acceptance matrix](docs/requirements-traceability.md) · [First task list](tasks/phase-11.md) · [Agent rules](AGENTS.md)

Read the matching spec and task list before implementation. Hosted backend verification can push migrations and deploy functions. Use the [release runbook](docs/production-readiness.md) before rollout.

This is a Next.js monorepo template with shadcn/ui.

## Adding components

To add components to your app, run the following command at the root of your `web` app:

```bash
pnpm dlx shadcn@latest add button -c apps/web
```

This will place the ui components in the `packages/ui/src/components` directory.

## Using components

To use the components in your app, import them from the `ui` package.

```tsx
import { Button } from "@workspace/ui/components/button";
```
