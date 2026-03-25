# Airlock

Airlock is a trust layer that sits between AI agents and real-world side effects. It accepts typed action plans, validates them, simulates outcomes, applies policy and approval controls, executes durably, and records a tamper-evident audit trail.

## Architecture

```mermaid
flowchart LR
  A["Agent / Human"] --> B["Typed Plan Intake"]
  B --> C["Validation + Canonical Hash"]
  C --> D["Risk Engine"]
  D --> E["OPA Policy"]
  E --> F["Simulation"]
  F --> G["Approval Service"]
  G --> H["Temporal Execution"]
  H --> I["Connector Adapters"]
  H --> J["Audit Hash Chain"]
  H --> K["Rollback / Compensation"]
```

## Monorepo

- `apps/web`: Next.js safety console
- `apps/api`: Fastify API
- `apps/worker`: Temporal worker entrypoint
- `apps/browser-runner`: internal browser service
- `packages/contracts`: Zod contracts and types
- `packages/db`: Prisma schema and seed helpers
- `packages/connectors`: typed connector adapters
- `packages/policy`: risk engine and policy client
- `packages/audit`: tamper-evident audit helpers
- `packages/crypto`: canonicalization, hashing, encryption helpers
- `packages/ui`: shared UI pieces
- `packages/testkits`: fixtures for tests

## Local Setup

1. Install Node 22+ and `pnpm`.
2. Copy `.env.example` to `.env`.
3. Start infra with `docker compose up -d`.
4. Install dependencies with `pnpm install`.
5. Generate Prisma client with `pnpm db:generate`.
6. Run migrations with `pnpm db:migrate`.
7. Seed local data with `pnpm db:seed`.
8. Start the workspace with `pnpm dev`.

You can also bootstrap the full local stack on Windows with [bootstrap.ps1](D:\Airlock\scripts\bootstrap.ps1).

```powershell
pwsh ./scripts/bootstrap.ps1
```

## Observability

- Set `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` to send traces from the API, worker, browser-runner, and connector HTTP clients.
- Temporal execution, browser runs, internal worker callbacks, and provider API calls now emit OpenTelemetry spans.
- The tracing endpoint is optional; services run without it in local development.

## CI

- GitHub Actions workflow: [ci.yml](D:\Airlock\.github\workflows\ci.yml)
- The main verification job installs dependencies, generates Prisma client code, then runs typecheck, tests, and build across the workspace.
- A dedicated E2E job installs Playwright Chromium and runs the safety-console browser flow suite with `pnpm test:e2e`.

## E2E

- List browser specs with `pnpm test:e2e:list`.
- Run the Playwright suite with `pnpm test:e2e`.
- The harness starts a mock Airlock API plus the Next.js console automatically, so no separate local server startup is required.
- E2E coverage currently exercises overview navigation, plan detail review, approval gating, security sign-in kickoff, execution rollback, and audit exploration.

## Key Rules

- Never let free-form model text directly mutate third-party systems.
- Every action goes through Zod validation, deterministic hashing, policy evaluation, simulation, and durable execution.
- Approvals bind to the exact `planHash`.
- Browser actions are allowlist-only and typed.
- OAuth tokens must be encrypted at rest.

## Current State

Airlock now includes real Google, Slack, and browser control paths, Temporal-backed execution kickoff, passkey step-up approvals, persisted audit and execution detail, policy version management, and baseline observability/CI scaffolding. The biggest remaining production gaps are deeper integration coverage, richer end-to-end tests, and full deployment/incident posture.
