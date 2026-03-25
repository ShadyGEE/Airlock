# AGENTS.md — Build Airlock

This repository is for **Airlock**, a control plane that sits between AI agents and real-world side effects. Build it as a **trust layer** for agent actions, not as another agent framework.

## Purpose

Airlock must make actions:

- typed
- validated
- simulated
- policy-checked
- approval-gated when risky
- durably executed
- audited
- rollback-capable when the provider allows it

Core rule:

> Never let free-form model text directly mutate third-party systems.

Every mutation must pass through typed schemas, policy checks, simulation, approval logic when required, and durable execution.

## Product scope

### MVP
Build:

- orgs, users, memberships, agent identities
- connector management
- typed action plans
- validation + canonical plan hashing
- risk scoring
- OPA-backed policy decisions
- simulation previews
- approvals with passkey step-up auth
- Temporal-based execution
- rollback / compensation
- append-only audit log with hash chaining
- web UI for plans, approvals, executions, audit, connectors, policies

### MVP connectors
- Gmail
- Google Calendar
- Slack
- Browser automation via Playwright on allowlisted domains only

### MVP actions

#### Gmail
- `gmail.search_threads`
- `gmail.get_thread`
- `gmail.create_draft`
- `gmail.send_email`
- `gmail.archive_threads`
- `gmail.add_labels`
- `gmail.remove_labels`
- `gmail.trash_threads`

#### Calendar
- `gcal.list_events`
- `gcal.get_event`
- `gcal.create_event`
- `gcal.update_event`
- `gcal.delete_event`

#### Slack
- `slack.post_message`
- `slack.update_message`
- `slack.delete_message`

#### Browser
- `browser.navigate`
- `browser.extract`
- `browser.click`
- `browser.fill`
- `browser.submit`
- `browser.download`
- `browser.capture`

### Non-goals for MVP
Do **not** build:

- natural-language execution as the core API
- financial transactions
- permanent delete for Gmail or any provider
- autonomous code deployment
- mobile apps
- full enterprise SSO/SCIM
- multi-region deployment
- broad RPA tooling
- workflow marketplace features

## Working rules for Codex

- Use `pnpm`.
- Use a TypeScript monorepo.
- Keep all trust-boundary validation in Zod.
- Never let raw LLM output hit provider SDKs directly.
- Keep provider code inside connector packages only.
- Do not use `any`.
- Do not disable tests to force progress.
- Do not build hidden approval bypasses.
- Do not store OAuth tokens unencrypted.
- Do not allow browser automation on non-allowlisted domains.

## Stack

### Apps
- `apps/web` → Next.js App Router
- `apps/api` → Fastify
- `apps/worker` → Temporal worker
- `apps/browser-runner` → isolated internal Playwright service

### Packages
- `packages/contracts` → Zod schemas + shared types
- `packages/db` → Prisma schema + migrations
- `packages/connectors` → provider adapters
- `packages/policy` → risk engine + OPA integration
- `packages/audit` → audit writer + hash chain
- `packages/crypto` → canonicalization + hashing + encryption helpers
- `packages/ui` → shared components
- `packages/testkits` → fixtures + mocks + contract tests

### Infra
- PostgreSQL
- Redis
- S3-compatible object storage
- Temporal
- OPA
- KMS or an envelope-encryption abstraction

### Auth
- web session auth
- passkeys / WebAuthn for high-risk approvals

## Repo layout

```text
/
  AGENTS.md
  README.md
  package.json
  pnpm-workspace.yaml
  turbo.json
  .env.example
  docker-compose.yml

  apps/
    web/
    api/
    worker/
    browser-runner/

  packages/
    contracts/
    db/
    connectors/
    policy/
    audit/
    crypto/
    ui/
    testkits/

  infra/
    opa/

  docs/
    architecture.md
    api.md
    threat-model.md
    rollout.md
```

## Core architecture

Airlock has these logical parts:

1. **Plan intake** → accepts typed plans from humans or agents.
2. **Validation** → enforces schemas and connector capabilities.
3. **Risk engine** → computes deterministic risk score and reasons.
4. **Policy service** → uses OPA to return `allow`, `require_approval`, or `block`.
5. **Simulation** → shows before/after previews, warnings, blast radius, reversibility.
6. **Approval service** → binds approval to the exact plan hash, with passkey step-up for risky plans.
7. **Execution service** → runs workflows durably through Temporal.
8. **Connector adapters** → validate / simulate / execute / compensate.
9. **Audit service** → append-only events with hash chaining.
10. **Rollback service** → inverse or compensating actions.
11. **Browser runner** → isolated Playwright execution with screenshots and traces.

## Action lifecycle

Every plan must move through explicit states:

`draft` → `validated` → `simulated` → (`ready` | `awaiting_approval` | `blocked`) → `executing` → (`succeeded` | `failed` | `partial_success`) → (`rollback_available` | `non_reversible`) → (`rolled_back` | `rollback_failed`)

Transitions are server-side only.

## Typed contracts

Use `packages/contracts` as the source of truth.

### Plan status / policy / risk
```ts
type PlanStatus =
  | "draft" | "validated" | "simulated" | "ready"
  | "awaiting_approval" | "blocked" | "executing"
  | "succeeded" | "failed" | "partial_success"
  | "rollback_available" | "rolled_back" | "rollback_failed";

type PolicyDecision = "allow" | "require_approval" | "block";
type RiskLevel = "low" | "medium" | "high" | "critical";
type ActorType = "user" | "agent" | "service";
```

### Step kinds
```ts
type StepKind =
  | "gmail.search_threads" | "gmail.get_thread" | "gmail.create_draft"
  | "gmail.send_email" | "gmail.archive_threads" | "gmail.add_labels"
  | "gmail.remove_labels" | "gmail.trash_threads"
  | "gcal.list_events" | "gcal.get_event" | "gcal.create_event"
  | "gcal.update_event" | "gcal.delete_event"
  | "slack.post_message" | "slack.update_message" | "slack.delete_message"
  | "browser.navigate" | "browser.extract" | "browser.click"
  | "browser.fill" | "browser.submit" | "browser.download"
  | "browser.capture";
```

### Plan input
```ts
interface ActionPlanInput {
  actor: { type: ActorType; id: string; displayName: string };
  source: { type: "api" | "web" | "agent_sdk" | "manual"; vendor?: string; model?: string; sessionId?: string; promptHash?: string };
  orgId: string;
  goal: string;
  steps: ActionStepInput[];
  metadata?: Record<string, unknown>;
}

interface ActionStepInput {
  clientStepId: string;
  kind: StepKind;
  connectorId: string;
  target?: Record<string, unknown>;
  input: Record<string, unknown>;
  preconditions?: Record<string, unknown>;
  expectedDiff?: Record<string, unknown>;
  labels?: string[];
}
```

### Internal normalized plan
- generate stable canonical JSON
- compute `plan_hash = sha256(canonical_plan_json)`
- invalidate approvals when the hash changes

Each step stores:
- provider
- index
- connector id
- input
- preconditions
- expected diff
- idempotency key
- `reversible`
- optional `compensator_kind`

## Risk engine

Implement deterministic risk scoring in `packages/policy`.

### Suggested baseline risk
- read/list/get: 5–10
- draft creation: 15
- label/archive updates: 15–20
- send email: 40
- calendar create/update: 25–30
- calendar delete: 45
- Slack post/update/delete: 20–40
- browser navigate/capture/extract: 10–15
- browser click/fill: 35–40
- browser submit: 50

### Risk modifiers
Add deltas such as:
- `+20` external recipients
- `+10` attachments
- `+15` >10 resources touched
- `+25` non-allowlisted browser domain
- `+20` non-reversible action
- `+15` destructive action
- `+15` missing before-snapshot
- `+10` first use of a connector by actor
- `+10` plan has >5 steps

### Thresholds
- `0–29` → low → auto if policy allows
- `30–69` → approval required
- `70–100` → approval + passkey step-up
- hard-block in MVP:
  - permanent delete
  - unsupported step kinds
  - browser submit on unknown or non-allowlisted domains
  - any action that would expand scopes during execution

### Risk output
Return:
- numeric score
- risk level
- reason list
- blast radius summary
- external domains
- destructive step count

## Policy engine

Use **OPA**.

Input should include:
- org
- actor
- roles/tags
- full plan summary
- steps
- risk assessment
- current time / contextual data

Output must be:
- `allow`
- `require_approval`
- `block`

Default rules:
- read-only low-risk plans can allow
- medium/high-risk mutations require approval
- critical plans block or require owner approval + step-up depending on rule
- browser actions only on allowlisted domains
- agents cannot bypass approval

Store default policies in `infra/opa/policies`, and org policy versions in Postgres.

## Simulation

Every connector adapter must implement:

```ts
interface ConnectorAdapter {
  validate(step: ActionStep, ctx: AdapterContext): Promise<ValidationResult>;
  simulate(step: ActionStep, ctx: AdapterContext): Promise<SimulationResult>;
  execute(step: ActionStep, ctx: AdapterContext): Promise<ExecutionResult>;
  compensate?(step: ActionStep, execution: ExecutionResult, ctx: AdapterContext): Promise<CompensationResult>;
}
```

### Simulation output
Return:
- summary
- warnings
- blast radius
- reversibility
- `beforeSnapshot`
- `predictedAfter`
- structured `diff`
- artifacts (html/json/screenshot/trace/text)
- freshness TTL

### Connector-specific simulation requirements

#### Gmail
- show recipients, subject, excerpt, attachment names, internal/external classification
- `send_email` must state that true rollback is not possible
- `archive_threads` and `trash_threads` must show thread count and sample subjects

#### Calendar
- show current event vs patched event diff
- show timezone and attendee changes
- `delete_event` must note that rollback recreates from snapshot and may get a new provider id

#### Slack
- show channel and message preview
- show old vs new content diff for updates
- delete is compensating only unless exact restoration is possible

#### Browser
For every step show:
- final URL
- allowlist check
- chosen locator
- screenshot
- DOM snippet
- whether action is read-only or mutating

Use locators in this order:
1. role
2. label
3. text
4. test id
5. CSS fallback only if necessary

## Rollback semantics

Use these labels:
- `reversible`
- `compensatable`
- `non_reversible`

### Capability guide
- Gmail draft creation → reversible
- Gmail send → non_reversible
- Gmail archive / labels → reversible
- Gmail trash → reversible if still restorable
- Calendar create/update → reversible
- Calendar delete → compensatable via recreate
- Slack post → reversible-ish if app can delete
- Slack update → reversible
- Slack delete → compensatable via repost
- Browser mutate actions → non_reversible by default

Never imply perfect undo when the provider does not support it.

## Execution engine

Use **Temporal** workflows.

Implement:
- `PlanExecutionWorkflow`
- `PlanRollbackWorkflow`

Execution flow:
1. load plan
2. verify current `plan_hash`
3. verify approval validity and expiration
4. execute steps sequentially for MVP
5. persist snapshots
6. emit audit events
7. stop on failure by default
8. mark rollback availability

### Idempotency
Each step must have an idempotency key. Use provider-native idempotency when available; otherwise use local idempotency tables and request fingerprints.

## Approvals

Approval objects must store:
- plan id
- plan hash
- approver id
- decision
- decision note
- requested/decided timestamps
- expiration
- step-up auth status

### Step-up auth
Use passkeys / WebAuthn for high-risk approval.

Flow:
1. create short-lived challenge tied to `plan_id`, `plan_hash`, `user_id`, `expires_at`
2. browser performs assertion
3. server verifies assertion
4. store approval proof metadata
5. worker checks approval before execute

Invalidate approval if:
- plan hash changes
- risk increases
- scopes change
- approval expires
- policy version change invalidates the decision

## Audit

Audit must be append-only.

Minimum events:
- `plan.created`
- `plan.validated`
- `plan.simulated`
- `plan.policy_decided`
- `approval.requested`
- `approval.granted`
- `approval.rejected`
- `execution.started`
- `step.started`
- `step.succeeded`
- `step.failed`
- `execution.finished`
- `rollback.requested`
- `rollback.started`
- `rollback.succeeded`
- `rollback.failed`

### Hash chaining
Each org’s audit stream should be tamper-evident:

```ts
hash = sha256(prev_hash + canonical_json(event_payload))
```

Store:
- `prev_hash`
- `hash`
- `sequence_no`

## Database schema

Use Prisma migrations.

### Required tables
- `organizations`
- `users`
- `memberships`
- `agents`
- `connectors`
- `connector_credentials`
- `policies`
- `policy_versions`
- `action_plans`
- `action_steps`
- `simulations`
- `approvals`
- `approval_challenges`
- `executions`
- `execution_steps`
- `rollback_jobs`
- `audit_events`
- `artifacts`
- `passkeys`

### Minimum table fields

#### `action_plans`
- `id`, `org_id`, `actor_type`, `actor_id`, `goal`, `source_json`
- `status`, `plan_hash`, `risk_score`, `risk_level`, `policy_decision`, `approval_required`
- timestamps

#### `action_steps`
- `id`, `plan_id`, `step_index`, `kind`, `connector_id`, `provider`
- `input_json`, `preconditions_json`, `expected_diff_json`
- `idempotency_key`, `reversible`, `compensator_kind`, `status`
- timestamps

#### `simulations`
- `id`, `plan_id`, `summary`, `warnings_json`, `blast_radius_json`
- `reversible`, `before_snapshot_json`, `predicted_after_json`, `diff_json`, `artifacts_json`
- `freshness_ttl_seconds`, `created_at`

#### `approvals`
- `id`, `plan_id`, `plan_hash`, `requested_by`, `decided_by`
- `decision`, `decision_note`
- `step_up_required`, `step_up_verified`
- `expires_at`, timestamps

#### `executions`
- `id`, `plan_id`, `workflow_id`, `run_number`, `status`
- `started_at`, `finished_at`, `error_json`

#### `execution_steps`
- `id`, `execution_id`, `action_step_id`, `attempt`, `status`
- `before_snapshot_json`, `after_snapshot_json`
- `provider_request_id`, `provider_response_excerpt`, `error_json`
- timestamps

#### `audit_events`
- `id`, `org_id`, `entity_type`, `entity_id`, `sequence_no`
- `event_type`, `payload_json`, `prev_hash`, `hash`, `occurred_at`

## API

Use REST for MVP and generate OpenAPI from Zod.

### Auth
- `POST /api/v1/auth/login`
- `POST /api/v1/auth/logout`
- `POST /api/v1/auth/passkeys/register/options`
- `POST /api/v1/auth/passkeys/register/verify`
- `POST /api/v1/auth/passkeys/authenticate/options`
- `POST /api/v1/auth/passkeys/authenticate/verify`

### Connectors
- `GET /api/v1/connectors`
- `POST /api/v1/connectors`
- `POST /api/v1/connectors/:id/oauth/start`
- `GET /api/v1/connectors/:provider/callback`
- `DELETE /api/v1/connectors/:id`

### Plans
- `POST /api/v1/plans`
- `GET /api/v1/plans`
- `GET /api/v1/plans/:id`
- `POST /api/v1/plans/:id/validate`
- `POST /api/v1/plans/:id/simulate`
- `POST /api/v1/plans/:id/submit`
- `POST /api/v1/plans/:id/execute`

### Approvals
- `GET /api/v1/approvals`
- `GET /api/v1/approvals/:id`
- `POST /api/v1/approvals/:id/approve`
- `POST /api/v1/approvals/:id/reject`

### Executions
- `GET /api/v1/executions`
- `GET /api/v1/executions/:id`
- `POST /api/v1/executions/:id/rollback`

### Policies
- `GET /api/v1/policies`
- `POST /api/v1/policies`
- `POST /api/v1/policies/:id/versions`
- `POST /api/v1/policies/:id/activate`

### Audit
- `GET /api/v1/audit/events`
- `GET /api/v1/audit/entities/:type/:id`

## Connector notes

### Gmail
Allowed:
- read threads
- create drafts
- send
- archive
- label
- trash

Disallowed in MVP:
- permanent delete
- settings / filters admin

### Calendar
Allowed:
- list/read/create/update/delete events

Constraints:
- snapshot before mutation
- preserve timezone explicitly
- show attendee diffs

### Slack
Allowed:
- post/update/delete messages

Constraints:
- only in authorized conversations
- cache prior message content before update/delete

### Browser runner
Constraints:
- separate internal service
- new isolated browser context per execution
- no persistent profile reuse
- screenshots before/after mutating actions
- no arbitrary JS from plans
- no file://
- no local network / cloud metadata targets
- only allowlisted domains
- strict timeout budgets

## Security requirements

Mandatory:
- envelope-encrypt provider tokens
- key versioning and rotation
- strict org scoping in every query
- redact or truncate sensitive logs
- approval tied to exact plan hash
- short-lived passkey challenges
- rate limits
- idempotency enforcement
- structured error responses
- structured audit logs
- browser safety guards

## Observability

Use OpenTelemetry.

Minimum instrumentation:
- API request traces
- workflow traces
- policy spans
- connector spans
- browser spans
- audit write spans
- metrics for latency, retries, failure rate, approval wait time, rollback success rate

## UI

Routes:
- `/`
- `/plans`
- `/plans/[id]`
- `/approvals`
- `/executions/[id]`
- `/audit`
- `/connectors`
- `/policies`
- `/settings/security`

Plan detail page must show:
- goal
- actor
- source
- plan hash
- risk score + reasons
- policy decision
- per-step preview
- before/after diff
- reversibility
- blast radius
- approval state
- execution timeline
- rollback availability
- audit timeline

The product should feel like a safety console, not a chatbot.

## Local dev

Provide:
- `docker-compose.yml`
- `.env.example`
- seed data
- working local bootstrap

### Docker services
- postgres
- redis
- temporal
- temporal-ui
- opa
- minio or equivalent
- optional mailhog

### `.env.example`
Include at least:
- `DATABASE_URL`
- `REDIS_URL`
- `TEMPORAL_ADDRESS`
- `OPA_URL`
- `OBJECT_STORAGE_ENDPOINT`
- `OBJECT_STORAGE_BUCKET`
- `OBJECT_STORAGE_ACCESS_KEY`
- `OBJECT_STORAGE_SECRET_KEY`
- `ENCRYPTION_MASTER_KEY`
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `SLACK_CLIENT_ID`
- `SLACK_CLIENT_SECRET`
- `BASE_URL`
- `BROWSER_ALLOWED_DOMAINS`

## Testing

Required test layers:

### Unit
- risk engine
- canonicalization and hashing
- approval invalidation
- OPA wrappers
- audit hash chain
- schema validation

### Integration
- plan create → validate → simulate
- policy decisions
- execution with mocked adapters
- rollback paths
- passkey challenge flow
- audit integrity

### E2E
Use Playwright to test:
- login
- connector stub flow
- plan submission
- approval
- execution status
- audit explorer

### Failure injection
Cover:
- connector timeout
- expired approval
- changed plan hash
- partial execution failure
- retryable network error
- OPA unavailable
- Temporal worker restart

## Implementation order

1. bootstrap monorepo, tooling, CI, docker compose
2. Prisma schema + org/users/agents
3. contracts package + validation
4. plan CRUD + hashing
5. risk engine + OPA
6. simulations + audit
7. approvals + passkeys
8. Temporal execution + rollback
9. Gmail + Calendar adapters
10. Slack adapter
11. browser runner
12. UI polish + docs + hardening

## Definition of done

Airlock MVP is done only when:

- connectors can be created and managed
- typed plans can be submitted
- plans are hashed deterministically
- risk scoring and OPA policy decisions work
- simulation previews render clearly
- high-risk approvals require passkey step-up
- Temporal executes approved plans durably
- audit events are written for all major state changes
- reversible actions can be rolled back or compensated correctly
- browser runner only works on allowlisted demo domains
- CI passes
- docs exist and are usable

## Docs to generate

Create:
- `README.md`
- `docs/architecture.md`
- `docs/api.md`
- `docs/threat-model.md`
- `docs/rollout.md`

## Final priorities

When tradeoffs arise, prefer:

1. safety over cleverness
2. explicitness over magic
3. deterministic typed contracts over prompt-driven behavior
4. reversibility over raw power
5. observability over abstraction

## Reference docs

Use current official docs when finalizing provider/auth details:

- OpenAI Codex AGENTS:
  - https://developers.openai.com/codex/guides/agents-md
  - https://developers.openai.com/codex/concepts/customization
- Google:
  - https://developers.google.com/workspace/gmail/api/auth/scopes
  - https://developers.google.com/workspace/calendar/api/auth
  - https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification
  - https://developers.google.com/identity/protocols/oauth2/scopes
- Microsoft Graph:
  - https://learn.microsoft.com/en-us/graph/permissions-reference
- Slack:
  - https://docs.slack.dev/reference/scopes/chat.write/
  - https://docs.slack.dev/reference/scopes/files.read/
- OPA:
  - https://www.openpolicyagent.org/docs
- Temporal:
  - https://docs.temporal.io/
- Playwright:
  - https://playwright.dev/docs/browser-contexts
  - https://playwright.dev/docs/actionability
  - https://playwright.dev/docs/locators
- Passkeys / WebAuthn:
  - https://www.w3.org/TR/webauthn-3/
  - https://fidoalliance.org/passkeys/
- OpenTelemetry:
  - https://opentelemetry.io/docs/specs/semconv/

If a detail is underspecified here, consult `Airlock_Full_Build_Spec.md` in the repo root.
