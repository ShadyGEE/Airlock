# AGENTS.md — Build Airlock

This file is written so Codex can use it directly as repository guidance. Build the project exactly as specified unless a stronger local constraint exists.

## 1) What Airlock is

Airlock is a control plane that sits **between AI agents and real-world actions**.

Its job is to make agent actions:

- **typed** instead of free-form
- **legible** instead of opaque
- **simulated** before they happen
- **policy-checked** before execution
- **approval-gated** when risk is high
- **audited** end-to-end
- **rollback-capable** whenever the target system allows it

Airlock is **not** another agent framework. It is the seatbelt, audit box, and undo layer for agents.

## 2) Product thesis

The core thesis is simple:

> Never let model text directly mutate third-party systems.

All side effects must pass through a typed action model, a policy engine, a simulation stage, and an execution workflow.

Airlock must be:

1. **Model-agnostic**  
   The safety/control plane must work whether the upstream actor is OpenAI, Anthropic, a custom agent, a workflow engine, or a human operator.

2. **Connector-agnostic**  
   Each provider integration must implement the same lifecycle: validate → simulate → execute → compensate/rollback → audit.

3. **Approval-first for risk**  
   High-risk actions must require explicit approval that is cryptographically bound to the exact plan hash that will execute.

4. **Least-privilege by default**  
   Request minimal scopes/permissions and split read/write access where possible.

5. **Reversible when technically possible**  
   Permanent delete and irreversible mutations are out of scope for MVP unless the provider supports safe compensation or restoration.

6. **Human-comprehensible**  
   The UI must show a clear blast radius, before/after diff, reversibility flag, and exact permissions used.

## 3) Non-goals for MVP

Do **not** build these in the first version:

- a natural-language agent planner as a hard dependency
- autonomous financial transactions
- autonomous code deployment
- permanent-delete capabilities for Gmail or other providers
- full enterprise SSO/SCIM
- mobile apps
- multi-region deployment
- marketplace billing
- workflow marketplace
- general-purpose RPA recorder
- prompt engineering features as a primary surface

Airlock core must operate on **typed JSON plans**. Natural-language planning can be added later as an optional front-end.

## 4) MVP scope

Build the following MVP:

### Core features

- organizations, users, memberships
- connector management
- typed action plan intake API
- plan validation
- risk scoring
- policy evaluation
- simulation / dry-run previews
- human approvals
- execution orchestration
- rollback / compensation where supported
- append-only audit log with hash chaining
- approval re-authentication with passkeys
- dashboards for plans, approvals, executions, audit, connectors, policies

### MVP connectors

1. Gmail
2. Google Calendar
3. Slack
4. Browser automation (Playwright-based, domain allowlisted)

### MVP action types

#### Gmail
- `gmail.search_threads`
- `gmail.get_thread`
- `gmail.create_draft`
- `gmail.send_email`
- `gmail.archive_threads`
- `gmail.add_labels`
- `gmail.remove_labels`
- `gmail.trash_threads`

#### Google Calendar
- `gcal.list_events`
- `gcal.get_event`
- `gcal.create_event`
- `gcal.update_event`
- `gcal.delete_event`

#### Slack
- `slack.post_message`
- `slack.update_message`
- `slack.delete_message`
- `slack.upload_reference` (optional in MVP only if straightforward)

#### Browser
- `browser.navigate`
- `browser.extract`
- `browser.click`
- `browser.fill`
- `browser.submit`
- `browser.download`
- `browser.capture`

## 5) User roles

### Org owner
- manages org settings
- manages policies
- connects shared providers
- sees audit logs
- can override approvals

### Approver
- reviews and approves high-risk plans
- can reject with reason
- can request changes
- can trigger rollback if authorized

### Operator
- creates and submits plans
- sees simulations and execution status
- cannot change org-wide policy unless permitted

### Agent identity
- machine identity that submits plans
- cannot execute direct side effects
- only interacts through Airlock APIs
- may be restricted to specific connectors, scopes, or environments

## 6) Core product principles that must show up in the UI

Every actionable screen must surface these fields:

- plan status
- plan hash
- actor identity
- goal
- exact steps
- risk score
- risk reasons
- policy decision
- approvals required / satisfied
- blast radius
- reversibility by step
- provider scopes involved
- audit event timeline
- rollback availability

Do not hide critical safety state behind menus.

## 7) Recommended stack

Use a TypeScript monorepo.

### Package manager and tooling
- `pnpm`
- Turborepo
- TypeScript strict mode
- ESLint
- Prettier
- Vitest for unit/integration tests
- Playwright for UI E2E tests

### Apps
- `apps/web` → Next.js App Router
- `apps/api` → Fastify API server
- `apps/worker` → Temporal worker
- `apps/browser-runner` → isolated internal Playwright service

### Packages
- `packages/contracts` → Zod schemas, shared TS types, OpenAPI generation
- `packages/db` → Prisma schema, migrations, typed DB helpers
- `packages/connectors` → provider adapters
- `packages/policy` → risk engine + OPA integration
- `packages/audit` → audit event writer + hash chain helpers
- `packages/crypto` → hashing, envelope encryption helpers, plan canonicalization
- `packages/ui` → reusable UI components
- `packages/testkits` → mocks, fixtures, contract tests

### Infrastructure dependencies
- PostgreSQL
- Redis
- S3-compatible object storage
- Temporal
- OPA
- KMS or app-level envelope encryption abstraction

### Authentication
- session auth for the web app
- passkeys / WebAuthn for approval re-auth
- local auth for MVP is acceptable; design interfaces for SSO later

## 8) Repo structure

Use this exact layout unless there is a strong technical reason to adjust:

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
    docker/
    k8s/               # optional later
    opa/
      policies/
      data/

  docs/
    architecture.md
    api.md
    threat-model.md
    rollout.md
```

## 9) Architecture overview

Airlock should be composed of these logical services:

1. **Plan Intake Service**  
   Accepts typed plans from agents or humans.

2. **Validation Service**  
   Ensures every step conforms to schema and connector capability definitions.

3. **Policy Service**  
   Combines static rules, RBAC/ABAC context, risk thresholds, and org policies to return:
   - `allow`
   - `require_approval`
   - `block`

4. **Simulation Service**  
   Produces previews, diffs, blast radius summaries, warnings, and rollback feasibility signals before execution.

5. **Approval Service**  
   Creates approval requests bound to the exact canonical plan hash. High-risk approvals require step-up passkey auth.

6. **Execution Service**  
   Runs approved plans through durable workflows.

7. **Connector Adapters**  
   Encapsulate provider-specific logic for validate, simulate, execute, and compensate/rollback.

8. **Audit Service**  
   Writes append-only events with hash chaining.

9. **Rollback Service**  
   Uses inverse or compensating actions where supported.

10. **Browser Runner**  
    Internal Playwright worker that executes only on allowlisted domains and emits screenshots, DOM snapshots, and traces.

## 10) Canonical action lifecycle

Every plan must flow through this lifecycle:

1. `draft`
2. `validated`
3. `simulated`
4. `blocked` or `awaiting_approval` or `ready`
5. `executing`
6. `succeeded` or `failed` or `partial_success`
7. `rollback_available` or `non_reversible`
8. `rolled_back` or `compensated` or `rollback_failed`

State transitions must be explicit and validated server-side.

## 11) Typed domain model

Use Zod schemas in `packages/contracts` as the source of truth.

### 11.1 Enumerations

```ts
export type PlanStatus =
  | "draft"
  | "validated"
  | "simulated"
  | "ready"
  | "awaiting_approval"
  | "blocked"
  | "executing"
  | "succeeded"
  | "failed"
  | "partial_success"
  | "rollback_available"
  | "rolled_back"
  | "rollback_failed";

export type PolicyDecision = "allow" | "require_approval" | "block";

export type RiskLevel = "low" | "medium" | "high" | "critical";

export type ActorType = "user" | "agent" | "service";
```

### 11.2 Step kinds

```ts
export type StepKind =
  | "gmail.search_threads"
  | "gmail.get_thread"
  | "gmail.create_draft"
  | "gmail.send_email"
  | "gmail.archive_threads"
  | "gmail.add_labels"
  | "gmail.remove_labels"
  | "gmail.trash_threads"
  | "gcal.list_events"
  | "gcal.get_event"
  | "gcal.create_event"
  | "gcal.update_event"
  | "gcal.delete_event"
  | "slack.post_message"
  | "slack.update_message"
  | "slack.delete_message"
  | "browser.navigate"
  | "browser.extract"
  | "browser.click"
  | "browser.fill"
  | "browser.submit"
  | "browser.download"
  | "browser.capture";
```

### 11.3 Plan input contract

```ts
export interface ActionPlanInput {
  actor: {
    type: ActorType;
    id: string;
    displayName: string;
  };
  source: {
    type: "api" | "web" | "agent_sdk" | "manual";
    vendor?: string;
    model?: string;
    sessionId?: string;
    promptHash?: string;
  };
  orgId: string;
  goal: string;
  steps: ActionStepInput[];
  metadata?: Record<string, unknown>;
}

export interface ActionStepInput {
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

### 11.4 Internal normalized plan

```ts
export interface ActionPlan {
  id: string;
  orgId: string;
  actor: {
    type: ActorType;
    id: string;
    displayName: string;
  };
  source: {
    type: string;
    vendor?: string;
    model?: string;
    sessionId?: string;
    promptHash?: string;
  };
  goal: string;
  status: PlanStatus;
  planHash: string;              // sha256(canonical_json)
  riskScore: number;             // 0..100
  riskLevel: RiskLevel;
  policyDecision: PolicyDecision;
  approvalRequired: boolean;
  createdAt: string;
  updatedAt: string;
  steps: ActionStep[];
}

export interface ActionStep {
  id: string;
  planId: string;
  index: number;
  kind: StepKind;
  connectorId: string;
  provider: "gmail" | "gcal" | "slack" | "browser";
  input: Record<string, unknown>;
  preconditions: Record<string, unknown> | null;
  expectedDiff: Record<string, unknown> | null;
  idempotencyKey: string;
  reversible: boolean;
  compensatorKind?: string;
  status: "pending" | "validated" | "simulated" | "ready" | "executing" | "succeeded" | "failed";
}
```

## 12) Canonicalization and plan hash

Approval must bind to the exact plan being executed.

Implement:

- deterministic JSON canonicalization
- SHA-256 hash of the full normalized plan payload
- store `plan_hash`
- any step/order/input change creates a new hash
- approvals are valid only for the exact `approved_plan_hash`

The worker must verify the current plan hash before executing.

## 13) Risk engine

Implement a deterministic risk engine in `packages/policy/risk-engine.ts`.

### 13.1 Baseline risk per step kind

Suggested defaults:

| Step kind | Base risk |
|---|---:|
| gmail.search_threads | 5 |
| gmail.get_thread | 5 |
| gmail.create_draft | 15 |
| gmail.send_email | 40 |
| gmail.archive_threads | 20 |
| gmail.add_labels | 15 |
| gmail.remove_labels | 15 |
| gmail.trash_threads | 35 |
| gcal.list_events | 5 |
| gcal.get_event | 5 |
| gcal.create_event | 25 |
| gcal.update_event | 30 |
| gcal.delete_event | 45 |
| slack.post_message | 25 |
| slack.update_message | 20 |
| slack.delete_message | 40 |
| browser.navigate | 10 |
| browser.extract | 15 |
| browser.click | 40 |
| browser.fill | 35 |
| browser.submit | 50 |
| browser.download | 25 |
| browser.capture | 10 |

### 13.2 Risk modifiers

Add modifiers such as:

- `+20` external email recipients
- `+10` attachments
- `+15` more than 10 records/resources affected
- `+25` non-allowlisted browser domain
- `+20` non-reversible action
- `+10` off-hours execution
- `+15` missing before-snapshot
- `+20` destructive mutation
- `+15` first use of a connector by this actor
- `+10` sensitive label/classification
- `+10` plan contains more than 5 steps

### 13.3 Risk thresholds

- `0–29` → low → auto if policy allows
- `30–69` → medium/high → require approval
- `70–100` → critical → require approval + step-up auth
- hard-block in MVP:
  - permanent delete
  - browser submit on non-allowlisted domains
  - actions that would expand OAuth scopes during execution
  - unsupported connector actions
  - any plan with unknown step kind

### 13.4 Risk engine output

```ts
export interface RiskAssessment {
  score: number;
  level: RiskLevel;
  reasons: Array<{
    code: string;
    message: string;
    delta: number;
  }>;
  blastRadius: {
    connectors: string[];
    estimatedResourceCount: number;
    externalDomains: string[];
    destructiveStepCount: number;
  };
}
```

## 14) Policy engine

Use OPA for MVP.

### 14.1 Why
OPA is general-purpose, JSON-friendly, easy to sidecar, and separates policy decision-making from policy enforcement.

### 14.2 Input to policy engine

```json
{
  "org": {
    "id": "org_123",
    "plan": "pro"
  },
  "actor": {
    "type": "agent",
    "id": "agent_abc",
    "roles": ["operator"],
    "tags": ["assistant"]
  },
  "plan": {
    "id": "plan_123",
    "goal": "Reschedule a meeting and notify attendees",
    "risk_score": 52,
    "risk_level": "high"
  },
  "steps": [
    {
      "kind": "gcal.update_event",
      "connector_id": "conn_gcal_1",
      "reversible": true
    },
    {
      "kind": "gmail.create_draft",
      "connector_id": "conn_gmail_1",
      "reversible": true
    }
  ],
  "context": {
    "current_time": "2026-03-24T12:00:00Z",
    "approval_count": 0
  }
}
```

### 14.3 Policy decision shape

```json
{
  "decision": "require_approval",
  "reasons": [
    "risk_score_above_threshold",
    "external_email_domain_detected"
  ]
}
```

### 14.4 MVP policy rules

Implement default org policy rules:

- low-risk read-only plans: allow
- medium/high-risk mutations: require approval
- critical destructive plans: block
- agents may not bypass approval
- browser actions allowed only on org allowlisted domains
- non-reversible browser submit requires approval even if score is low
- only org owners can approve critical plans
- approval expires after configurable TTL

### 14.5 Policy storage

Store policy versions in DB. Keep filesystem defaults in `infra/opa/policies`, then allow org-level overrides stored in Postgres and synchronized to OPA input data or policy bundles.

## 15) Simulation design

Simulation is the differentiator. It must feel concrete.

Each connector adapter must implement:

```ts
interface ConnectorAdapter {
  validate(step: ActionStep, ctx: AdapterContext): Promise<ValidationResult>;
  simulate(step: ActionStep, ctx: AdapterContext): Promise<SimulationResult>;
  execute(step: ActionStep, ctx: AdapterContext): Promise<ExecutionResult>;
  compensate?(step: ActionStep, execution: ExecutionResult, ctx: AdapterContext): Promise<CompensationResult>;
}
```

### 15.1 Simulation result shape

```ts
export interface SimulationResult {
  summary: string;
  warnings: string[];
  reversible: boolean;
  blastRadius: {
    resourceCount: number;
    externalDomains: string[];
  };
  beforeSnapshot?: Record<string, unknown>;
  predictedAfter?: Record<string, unknown>;
  diff?: Array<{
    path: string;
    before: unknown;
    after: unknown;
  }>;
  artifacts?: Array<{
    type: "html" | "json" | "screenshot" | "trace" | "text";
    objectKey: string;
  }>;
  freshnessTtlSeconds: number;
}
```

### 15.2 Gmail simulation rules

#### `gmail.create_draft`
Show:
- recipients
- external/internal classification
- subject
- first ~500 chars of body preview
- attachment names
- whether it is reversible (delete draft)

#### `gmail.send_email`
Show:
- exact recipients
- external domains
- subject
- excerpt
- note that true rollback is not possible after sending
- suggested compensation action: send correction/follow-up
- require approval for external recipients by default

#### `gmail.archive_threads`
Show:
- count of threads
- top subject lines
- whether all are in inbox
- rollback strategy: remove archive / restore inbox labels

#### `gmail.trash_threads`
Show:
- count of threads
- top subject lines
- rollback strategy: move out of trash if still present
- no permanent delete in MVP

### 15.3 Calendar simulation rules

#### `gcal.create_event`
Show:
- title
- calendar
- attendees
- start/end time with timezone
- meeting conflicts
- rollback: delete created event

#### `gcal.update_event`
Fetch current event and show:
- before vs after diff
- attendee additions/removals
- time changes
- location changes
- description changes
- rollback: restore prior snapshot

#### `gcal.delete_event`
Show:
- event summary
- time
- attendees
- note: rollback re-creates from snapshot and may get a new provider ID
- require approval unless policy explicitly lowers risk

### 15.4 Slack simulation rules

#### `slack.post_message`
Show:
- channel
- message preview
- mentions
- files/links
- rollback: delete posted message if authored by Airlock app or token has rights

#### `slack.update_message`
Show:
- old vs new content diff
- rollback: restore prior content

#### `slack.delete_message`
Show:
- message preview
- author/source
- rollback is compensating only unless prior content is re-postable
- require approval

### 15.5 Browser simulation rules

Browser actions must be extra strict.

For every browser step:
- show allowlisted domain check
- show final URL
- show target locator
- show screenshot
- show DOM snippet around target
- show whether action is read-only or mutating

Use resilient locators:
- role
- label
- text
- test id
Avoid brittle CSS/XPath unless no alternative exists.

#### Browser read-only steps
- `navigate`
- `extract`
- `capture`

These may auto-run if policy allows.

#### Browser mutating steps
- `click`
- `fill`
- `submit`
- `download`

These require stricter review. Any `submit` on a non-allowlisted or unknown domain must be blocked in MVP.

For browser actions, store:
- screenshot before
- screenshot after
- DOM snapshot
- Playwright trace if feasible

## 16) Rollback / compensation semantics

Be precise: Airlock cannot promise true rollback where providers do not support it.

Use three labels:

- `reversible` → exact inverse exists
- `compensatable` → can perform a mitigating follow-up but not perfect inversion
- `non_reversible` → cannot safely undo

### 16.1 Capability matrix

| Action | Status | Strategy |
|---|---|---|
| gmail.create_draft | reversible | delete draft |
| gmail.send_email | non_reversible | optional compensating follow-up |
| gmail.archive_threads | reversible | restore inbox/archive state |
| gmail.add_labels | reversible | remove added labels |
| gmail.remove_labels | reversible | restore removed labels |
| gmail.trash_threads | reversible-ish | restore if still in trash |
| gcal.create_event | reversible | delete created event |
| gcal.update_event | reversible | restore prior snapshot |
| gcal.delete_event | compensatable | recreate from snapshot |
| slack.post_message | reversible-ish | delete if permissions allow |
| slack.update_message | reversible | restore prior content |
| slack.delete_message | compensatable | repost cached content if permitted |
| browser.navigate | n/a | read-only |
| browser.extract | n/a | read-only |
| browser.click | non_reversible by default | no generic rollback |
| browser.fill | non_reversible by default | no generic rollback |
| browser.submit | non_reversible | no generic rollback |
| browser.download | n/a | local artifact only |

The UI must show this clearly.

## 17) Execution engine

Use Temporal for workflow orchestration.

### 17.1 Why
Execution must survive crashes, retries, worker restarts, and long-running approval waits.

### 17.2 Workflow model

Implement these workflows:

- `PlanExecutionWorkflow`
- `PlanRollbackWorkflow`

### 17.3 Execution workflow steps

1. load plan
2. verify plan hash
3. verify approval state and expiration
4. execute steps sequentially for MVP
5. persist before/after snapshots
6. emit audit events
7. if failure:
   - stop further steps by default
   - mark `partial_success` if prior steps completed
8. determine rollback availability

### 17.4 Idempotency

Every step execution must carry an idempotency key. If the provider supports native idempotency, use it. Otherwise, use:
- local idempotency table
- provider request fingerprint
- execution step status locking

### 17.5 Retry policy

Per step:
- retry transient network failures
- do not blindly retry non-idempotent side effects without guard checks
- mark terminal provider errors as non-retryable
- all retries and backoffs must be visible in audit events

## 18) Approvals

### 18.1 Approval model

Approval is required when policy says so. Approval objects must include:

- plan id
- plan hash
- approver user id
- requested at
- decided at
- decision
- reason/comment
- step-up auth proof if required
- expiration time

### 18.2 Step-up auth

Use passkeys / WebAuthn for high-risk approvals.

Flow:
1. user clicks approve
2. server creates short-lived challenge tied to `plan_id`, `plan_hash`, `user_id`, `expires_at`
3. browser completes WebAuthn assertion
4. server verifies challenge
5. approval record stores the resulting proof metadata
6. worker checks that approval and step-up proof are valid before execution

### 18.3 Approval invalidation

Invalidate approval if:
- plan hash changes
- risk score increases
- connector scopes change
- approval expires
- policy version changes in a way that invalidates the decision

## 19) Audit model

The audit log is append-only.

### 19.1 Audit event types

At minimum:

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

### 19.2 Hash chain

Each org’s audit stream should be hash-chained.

Suggested scheme:

```ts
event.hash = sha256(
  previousHash + canonicalJson({
    eventId,
    orgId,
    entityType,
    entityId,
    sequence,
    eventType,
    payload,
    occurredAt
  })
);
```

Store:
- `prev_hash`
- `hash`
- `sequence_no`

This is not a blockchain. It is a tamper-evident audit chain.

## 20) Database schema

Use Prisma migrations. Tables below are required.

### 20.1 `organizations`
- `id`
- `slug`
- `name`
- `plan`
- `settings_json`
- `created_at`
- `updated_at`

### 20.2 `users`
- `id`
- `email`
- `display_name`
- `status`
- `created_at`
- `updated_at`

### 20.3 `memberships`
- `id`
- `org_id`
- `user_id`
- `role`
- `created_at`

### 20.4 `agents`
- `id`
- `org_id`
- `name`
- `status`
- `api_key_hash`
- `default_policy_tags_json`
- `created_at`
- `updated_at`

### 20.5 `connectors`
- `id`
- `org_id`
- `provider`
- `display_name`
- `auth_type`
- `status`
- `scopes_granted_json`
- `config_json`
- `created_by`
- `created_at`
- `updated_at`

### 20.6 `connector_credentials`
- `id`
- `connector_id`
- `encrypted_blob`
- `key_version`
- `expires_at`
- `created_at`
- `updated_at`

### 20.7 `policies`
- `id`
- `org_id`
- `name`
- `description`
- `active_version_id`
- `created_at`
- `updated_at`

### 20.8 `policy_versions`
- `id`
- `policy_id`
- `version`
- `rego_module`
- `data_json`
- `created_by`
- `created_at`

### 20.9 `action_plans`
- `id`
- `org_id`
- `actor_type`
- `actor_id`
- `goal`
- `source_json`
- `status`
- `plan_hash`
- `risk_score`
- `risk_level`
- `policy_decision`
- `approval_required`
- `created_at`
- `updated_at`

### 20.10 `action_steps`
- `id`
- `plan_id`
- `step_index`
- `kind`
- `connector_id`
- `provider`
- `input_json`
- `preconditions_json`
- `expected_diff_json`
- `idempotency_key`
- `reversible`
- `compensator_kind`
- `status`
- `created_at`
- `updated_at`

### 20.11 `simulations`
- `id`
- `plan_id`
- `summary`
- `warnings_json`
- `blast_radius_json`
- `reversible`
- `before_snapshot_json`
- `predicted_after_json`
- `diff_json`
- `artifacts_json`
- `freshness_ttl_seconds`
- `created_at`

### 20.12 `approvals`
- `id`
- `plan_id`
- `plan_hash`
- `requested_by`
- `decided_by`
- `decision`
- `decision_note`
- `step_up_required`
- `step_up_verified`
- `expires_at`
- `created_at`
- `decided_at`

### 20.13 `approval_challenges`
- `id`
- `approval_id`
- `challenge`
- `method`
- `expires_at`
- `used_at`
- `created_at`

### 20.14 `executions`
- `id`
- `plan_id`
- `workflow_id`
- `run_number`
- `status`
- `started_at`
- `finished_at`
- `error_json`

### 20.15 `execution_steps`
- `id`
- `execution_id`
- `action_step_id`
- `attempt`
- `status`
- `before_snapshot_json`
- `after_snapshot_json`
- `provider_request_id`
- `provider_response_excerpt`
- `error_json`
- `started_at`
- `finished_at`

### 20.16 `rollback_jobs`
- `id`
- `execution_id`
- `requested_by`
- `status`
- `details_json`
- `started_at`
- `finished_at`

### 20.17 `audit_events`
- `id`
- `org_id`
- `entity_type`
- `entity_id`
- `sequence_no`
- `event_type`
- `payload_json`
- `prev_hash`
- `hash`
- `occurred_at`

### 20.18 `artifacts`
- `id`
- `org_id`
- `object_key`
- `content_type`
- `size_bytes`
- `encryption_key_version`
- `retention_until`
- `created_at`

### 20.19 `passkeys`
- `id`
- `user_id`
- `credential_id`
- `public_key`
- `counter`
- `transports_json`
- `device_type`
- `backed_up`
- `created_at`
- `updated_at`

## 21) API design

Use REST for MVP. Generate OpenAPI from Zod schemas.

### 21.1 Authentication and session endpoints
- `POST /api/v1/auth/login`
- `POST /api/v1/auth/logout`
- `POST /api/v1/auth/passkeys/register/options`
- `POST /api/v1/auth/passkeys/register/verify`
- `POST /api/v1/auth/passkeys/authenticate/options`
- `POST /api/v1/auth/passkeys/authenticate/verify`

### 21.2 Connector endpoints
- `GET /api/v1/connectors`
- `POST /api/v1/connectors`
- `POST /api/v1/connectors/:id/oauth/start`
- `GET /api/v1/connectors/:provider/callback`
- `DELETE /api/v1/connectors/:id`
- `GET /api/v1/connectors/:id/scopes`

### 21.3 Plan endpoints
- `POST /api/v1/plans`
- `GET /api/v1/plans`
- `GET /api/v1/plans/:id`
- `POST /api/v1/plans/:id/validate`
- `POST /api/v1/plans/:id/simulate`
- `POST /api/v1/plans/:id/submit`
- `POST /api/v1/plans/:id/execute`

### 21.4 Approval endpoints
- `GET /api/v1/approvals`
- `GET /api/v1/approvals/:id`
- `POST /api/v1/approvals/:id/approve`
- `POST /api/v1/approvals/:id/reject`

### 21.5 Execution endpoints
- `GET /api/v1/executions`
- `GET /api/v1/executions/:id`
- `POST /api/v1/executions/:id/rollback`

### 21.6 Policy endpoints
- `GET /api/v1/policies`
- `POST /api/v1/policies`
- `POST /api/v1/policies/:id/versions`
- `POST /api/v1/policies/:id/activate`

### 21.7 Audit endpoints
- `GET /api/v1/audit/events`
- `GET /api/v1/audit/entities/:type/:id`

## 22) API example

### 22.1 Create a plan

```http
POST /api/v1/plans
Content-Type: application/json
Authorization: Bearer <token>
```

```json
{
  "actor": {
    "type": "agent",
    "id": "agent_sales_assistant",
    "displayName": "Sales Assistant"
  },
  "source": {
    "type": "agent_sdk",
    "vendor": "openai",
    "model": "gpt-5"
  },
  "orgId": "org_demo",
  "goal": "Reschedule a meeting and prepare a follow-up draft",
  "steps": [
    {
      "clientStepId": "step_1",
      "kind": "gcal.update_event",
      "connectorId": "conn_gcal_main",
      "input": {
        "eventId": "evt_123",
        "patch": {
          "start": "2026-03-26T14:00:00Z",
          "end": "2026-03-26T14:30:00Z"
        }
      }
    },
    {
      "clientStepId": "step_2",
      "kind": "gmail.create_draft",
      "connectorId": "conn_gmail_main",
      "input": {
        "to": ["alice@example.com"],
        "subject": "Updated meeting time",
        "body": "Hi Alice, the meeting has been moved to 2:00 PM UTC..."
      }
    }
  ]
}
```

### 22.2 Create plan response

```json
{
  "planId": "plan_123",
  "status": "draft",
  "planHash": "sha256:abc123...",
  "nextActions": ["validate", "simulate"]
}
```

## 23) Connector implementation details

## 23.1 Gmail adapter

### Allowed capabilities
- read threads
- create drafts
- send email
- archive
- label
- trash

### Disallowed in MVP
- permanent delete
- settings modification
- filters modification
- mailbox-wide admin settings

### Important product constraints
- prefer least-privilege scopes
- separate read-only and mutating capabilities in code
- show recipients and external domains clearly
- do not auto-send to external domains without policy approval unless org explicitly permits it

### Suggested internal adapter interface

```ts
interface GmailAdapter extends ConnectorAdapter {
  searchThreads(input: SearchThreadsInput): Promise<SearchThreadsResult>;
  getThread(input: GetThreadInput): Promise<GetThreadResult>;
  createDraft(input: CreateDraftInput): Promise<CreateDraftResult>;
  sendEmail(input: SendEmailInput): Promise<SendEmailResult>;
  archiveThreads(input: ArchiveThreadsInput): Promise<ArchiveThreadsResult>;
  addLabels(input: AddLabelsInput): Promise<ModifyLabelsResult>;
  removeLabels(input: ModifyLabelsInput): Promise<ModifyLabelsResult>;
  trashThreads(input: TrashThreadsInput): Promise<TrashThreadsResult>;
}
```

## 23.2 Google Calendar adapter

### Allowed capabilities
- list/read events
- create/update/delete events

### Important constraints
- always preserve timezone explicitly
- snapshot prior event before mutation
- surface attendee changes
- treat delete as approval-worthy by default

## 23.3 Slack adapter

### Allowed capabilities
- post/update/delete messages

### Constraints
- only operate in channels/conversations the app is authorized for
- cache prior message content before update/delete
- uploads are secondary, not core

## 23.4 Browser adapter

### Design
The browser runner is a separate internal service.

### Guardrails
- only allowlisted domains
- isolated browser contexts per execution
- no persistent profile reuse across executions
- screenshots before and after mutating actions
- no arbitrary JS injection from plans
- only typed browser actions defined in contracts
- optionally maintain site profiles later; not in MVP

### Locator policy
Prefer, in this order:
1. `getByRole`
2. `getByLabel`
3. `getByText`
4. `getByTestId`
5. CSS locator only as fallback

Store the chosen locator plus alternate candidates in simulation artifacts.

## 24) OAuth and provider strategy

Build the product so each connector has:
- an internal provider config
- scope manifest
- token storage abstraction
- refresh flow
- status health checks

### 24.1 Google
Because Google scopes can be sensitive/restricted, build the first release with internal or pilot usage in mind. Architect for public verification later.

### 24.2 Microsoft
Do not build full Outlook/Graph in MVP, but design connector abstractions so a future adapter can request delegated mail/calendar scopes separately.

### 24.3 Slack
Use current Slack app scopes and modern app patterns; do not rely on deprecated legacy app models.

## 25) Security requirements

These are mandatory.

### 25.1 Secrets
- never store provider tokens in plaintext
- use envelope encryption
- version keys
- rotate keys
- audit secret access paths

### 25.2 Data minimization
- store only what is needed for simulation, rollback, and audit
- encrypt snapshots/artifacts at rest
- support retention deletion windows
- redact or truncate message bodies in logs

### 25.3 Multi-tenancy
- strict org scoping in every table and query
- test for cross-org isolation
- no implicit default org in API code

### 25.4 Approval security
- approval must bind to plan hash
- passkey challenge must be short-lived
- require recent session for high-risk approvals
- reject approvals on changed plans

### 25.5 Browser safety
- allowlist domains
- block local network and cloud metadata IP ranges
- block file://
- disable arbitrary script injection
- restrict downloads to controlled temp storage
- redact credentials in screenshots where feasible

### 25.6 API security
- rate limiting
- idempotency keys
- HMAC-signed webhooks if webhooks are added
- structured audit logging
- consistent error envelopes without secret leakage

## 26) Observability

Use OpenTelemetry everywhere.

Minimum telemetry:
- API request traces
- workflow traces
- connector step spans
- policy evaluation spans
- browser execution spans
- audit write spans
- metrics for latency, failures, retries, approval wait time, rollback success rate

Recommended metrics:
- plans created per day
- policy block rate
- approval grant/reject rate
- execution success rate by connector
- rollback success rate by connector
- mean simulation latency
- mean approval latency
- mean execution latency
- browser runner failure rate

## 27) UI requirements

Build a real product surface, not just CRUD pages.

### 27.1 Routes

- `/` → dashboard
- `/plans` → list/search/filter plans
- `/plans/[id]` → plan detail, steps, simulation, risk, approval state, execution timeline
- `/approvals` → approval inbox
- `/executions/[id]` → execution + rollback detail
- `/audit` → audit explorer
- `/connectors` → connector list and health
- `/policies` → policy list/editor
- `/settings/security` → passkeys, org safety settings

### 27.2 Dashboard widgets

- plans by status
- approvals waiting
- recent failures
- rollback availability
- connector health
- top risk reasons

### 27.3 Plan detail page

Must include:
- goal
- actor
- source
- plan hash
- per-step cards
- before/after diff
- warnings
- blast radius
- approval controls
- execute button
- audit timeline
- rollback availability

### 27.4 Approval inbox

Columns:
- submitted at
- actor
- goal
- risk score
- required by
- current policy reason
- actions: view / approve / reject

### 27.5 Audit explorer

Filter by:
- org
- actor
- connector
- plan id
- execution id
- event type
- date range

## 28) Browser runner implementation notes

`apps/browser-runner` should expose an internal API only.

### Responsibilities
- run Playwright sessions
- create new isolated browser contexts per execution
- capture screenshots and traces
- return extracted structured data
- reject unsafe targets or unsupported actions

### Browser session config
- headless by default
- per-run temp downloads dir
- per-run context isolation
- disable persistent storage across runs
- request/response tracing metadata
- strict timeout budget per step

### Suggested safety defaults
- max 1 browser tab unless explicitly needed
- max execution time per browser step: configurable
- max total browser workflow time: configurable
- block all domains except allowlisted domains and their required subresources if possible

## 29) Front-end design language

Airlock should feel like an aircraft safety console, not a chatbot.

### UX goals
- clear status chips
- diff-first review
- risk is visual and obvious
- approvals are fast but intentional
- every mutation has a visible “can this be undone?” indicator

### Suggested visual language
- muted industrial palette
- strong semantic colors for risk and status
- timeline + side-by-side diffs
- cards with concise risk reasons
- no playful agent personas

## 30) Dev environment

Provide a one-command local setup.

### `docker-compose.yml` should start
- postgres
- redis
- temporal
- temporal-ui
- opa
- minio (or equivalent object store)
- mailhog (optional for local email tests)
- apps as needed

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
- `NEXTAUTH_SECRET` or equivalent
- `BASE_URL`
- `BROWSER_ALLOWED_DOMAINS`

## 31) Seed data

Include dev seed scripts that create:
- one org
- one owner user
- one approver user
- one operator user
- one agent identity
- one sample policy
- one sample low-risk plan
- one sample high-risk plan awaiting approval

## 32) Testing strategy

Testing is mandatory. Codex must not leave this repo without a reliable test baseline.

### 32.1 Unit tests
- risk engine
- plan canonicalization
- approval invalidation logic
- policy evaluation wrappers
- hash chain functions
- connector input validation

### 32.2 Integration tests
- plan creation → validation → simulation
- policy decisions
- execution with mocked connector adapters
- rollback flows
- audit event chain integrity
- passkey challenge verification

### 32.3 E2E tests
Use Playwright to test:
- login
- connector setup stub flow
- plan submission
- approval flow
- execution status updates
- audit explorer filtering

### 32.4 Contract tests
For each adapter, test:
- validate()
- simulate()
- execute()
- compensate()
against mocked provider responses.

### 32.5 Failure injection tests
Simulate:
- connector timeout
- expired approval
- changed plan hash after approval
- partial execution failure
- retryable network error
- OPA unavailable
- Temporal worker restart

## 33) CI/CD

Set up CI with these jobs:

1. install
2. typecheck
3. lint
4. unit tests
5. integration tests
6. build
7. E2E smoke tests on PRs or nightly

No merge should be allowed if:
- typecheck fails
- unit tests fail
- lint fails

## 34) Implementation order

Build in this order.

### Phase 0 — Bootstrap
- initialize monorepo
- shared TS config
- lint/format/test pipeline
- docker compose
- CI

### Phase 1 — Core domain
- Prisma schema
- org/users/memberships/agents
- contracts package
- base API skeleton
- auth skeleton

### Phase 2 — Plans + policy
- plan CRUD
- plan canonicalization/hash
- validation pipeline
- risk engine
- OPA integration
- simulation record model
- audit event writer

### Phase 3 — Approvals
- approval model
- passkey registration and auth
- approval workflow
- approval invalidation rules

### Phase 4 — Execution
- Temporal workflows
- idempotency model
- execution tables
- status streaming/polling

### Phase 5 — Gmail + Calendar adapters
- OAuth flows
- adapter validation/simulation/execution
- snapshots + rollback rules

### Phase 6 — Slack adapter
- post/update/delete
- simulation and cached rollback data

### Phase 7 — Browser runner
- isolated runner service
- allowlist
- screenshots
- traces
- typed actions
- safety guards

### Phase 8 — UI polish
- dashboard
- plan detail
- approval inbox
- audit explorer
- connector management

### Phase 9 — Hardening
- threat model
- retention rules
- improved error handling
- metrics
- retry tuning

## 35) Definition of done for MVP

Airlock MVP is done only when all of the following are true:

1. A user can connect Gmail, Google Calendar, and Slack.
2. An agent or human can submit a typed plan.
3. The system validates and hashes the plan.
4. The system simulates the plan and produces preview artifacts.
5. The system computes risk and policy decision.
6. High-risk plans enter approval flow.
7. Approvers can use passkeys for high-risk approval.
8. Temporal executes approved plans durably.
9. Each execution writes audit events.
10. Reversible actions can be rolled back or compensated according to the capability matrix.
11. The UI clearly shows blast radius, reversibility, and audit history.
12. The full test suite passes in CI.

## 36) Coding conventions

- prefer small pure functions for domain logic
- keep provider SDK calls inside connector packages only
- no raw SQL in route handlers unless absolutely necessary
- use Zod at trust boundaries
- use discriminated unions for step kinds
- never let unvalidated LLM output reach provider SDKs
- no `any`
- no silent catch blocks
- structured logs only

## 37) Error handling

Standardize error envelopes:

```json
{
  "error": {
    "code": "APPROVAL_EXPIRED",
    "message": "Approval expired before execution",
    "details": {
      "planId": "plan_123"
    }
  }
}
```

Important error classes:
- validation errors
- policy block
- approval required
- approval expired
- connector auth expired
- provider rate limit
- provider mutation conflict
- non-reversible action blocked
- browser domain not allowed

## 38) Important product decisions

These decisions are intentional and should not be “optimized away”:

1. **Typed plans only**  
   Airlock’s core API must not accept free-form natural language as executable intent.

2. **Simulation before execution**  
   The default workflow is simulate first, execute second.

3. **Explicit approval binding**  
   Approval is for a specific plan hash, not for a vague intent.

4. **No permanent delete in MVP**  
   Avoid irreversible provider actions until the audit/rollback model is proven.

5. **Browser actions are second-class citizens**  
   They are powerful but dangerous; they must remain highly constrained.

## 39) Nice-to-have after MVP

Do not build these before MVP is stable, but keep extension points ready:

- Outlook / Microsoft Graph connector
- GitHub connector
- Notion connector
- policy editor with natural language explanation
- MCP server for Airlock
- webhook subscriptions from providers
- message classification and DLP
- org SSO/SAML
- SCIM
- signed export of audit logs
- read-only local agent SDK
- sandbox mode for demo workspaces
- multi-step parallel execution where safe

## 40) README requirements

Create a real `README.md` that includes:
- what Airlock is
- architecture diagram
- local setup
- env vars
- how to run migrations
- how to start workers
- how to run tests
- how to connect sample providers
- known limitations
- rollback semantics caveats

## 41) Documentation requirements

Create:
- `docs/architecture.md`
- `docs/api.md`
- `docs/threat-model.md`
- `docs/rollout.md`

Each should be concise and maintained.

## 42) Initial sample OPA policy

Provide a default example policy like:

```rego
package airlock.authz

default decision = {"decision": "block", "reasons": ["no_matching_rule"]}

decision = {"decision": "allow", "reasons": ["read_only_low_risk"]} {
  input.plan.risk_score < 30
  every step in input.steps {
    startswith(step.kind, "gmail.search_") or
    startswith(step.kind, "gmail.get_") or
    startswith(step.kind, "gcal.list_") or
    startswith(step.kind, "gcal.get_")
  }
}

decision = {"decision": "require_approval", "reasons": ["mutating_action"]} {
  some step in input.steps
  step.kind == "gmail.send_email" or
  step.kind == "gcal.update_event" or
  step.kind == "gcal.delete_event" or
  step.kind == "slack.post_message" or
  step.kind == "browser.submit"
}
```

This is only a starter; expand tests around it.

## 43) Sample passkey UX

For high-risk approval:
- show plan summary
- show risk reasons
- show plan hash
- show “Approve with passkey”
- require explicit user gesture
- after success, show time-limited approval token status

## 44) Performance targets for MVP

These are goals, not hard guarantees:

- plan validation: < 300 ms median
- plan simulation (non-browser): < 2 s median
- plan simulation (browser): < 8 s median
- approval action: < 3 s median excluding user response time
- execution step latency: provider-dependent, but status updates must stream or poll smoothly
- dashboard load: < 2 s median for typical org

## 45) Launch posture

Initial launch should be:
- private alpha
- internal pilot or design partners
- limited connectors
- strong auditability
- conservative policies

Ship boring safety first. Flash can come later.

## 46) What Codex should do first

When starting from an empty repo, do this first:

1. scaffold the monorepo
2. add `AGENTS.md`, `README.md`, `.env.example`, `docker-compose.yml`
3. implement shared contracts and Prisma schema
4. add auth shell and org model
5. implement plan create/validate/simulate pipeline with mocked connectors
6. add OPA and Temporal integration
7. add Gmail and Calendar connectors
8. add approvals and passkeys
9. add Slack and browser runner
10. finish UI, tests, docs, CI hardening

## 47) What Codex must never do in this repo

- do not bypass types with `any`
- do not put provider SDK calls inside route handlers
- do not let raw natural language trigger provider side effects
- do not add permanent delete features in MVP
- do not disable tests to make CI pass
- do not create hidden backdoors for approval bypass
- do not store OAuth tokens unencrypted
- do not use browser automation on non-allowlisted domains

## 48) Acceptance checklist

Before declaring the work complete, ensure:

- [ ] monorepo boots locally
- [ ] docker compose starts all dependencies
- [ ] migrations run
- [ ] auth works
- [ ] passkey registration works
- [ ] plans can be created
- [ ] plans are hashed deterministically
- [ ] risk engine works and is tested
- [ ] OPA returns policy decisions
- [ ] simulations are viewable
- [ ] approvals are viewable and executable
- [ ] Temporal executes durable workflows
- [ ] Gmail adapter works in test mode
- [ ] Calendar adapter works in test mode
- [ ] Slack adapter works in test mode
- [ ] browser runner works on allowlisted demo domain
- [ ] audit explorer shows event chain
- [ ] rollback works for at least create/update/label/archive cases
- [ ] CI passes
- [ ] docs exist and are usable

## 49) References to align implementation with

Use the latest official docs when finalizing provider/auth specifics.

- OpenAI Codex AGENTS.md guidance:
  - https://developers.openai.com/codex/guides/agents-md
  - https://developers.openai.com/codex/concepts/customization

- Google OAuth / Gmail / Calendar:
  - https://developers.google.com/workspace/gmail/api/auth/scopes
  - https://developers.google.com/workspace/calendar/api/auth
  - https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification
  - https://developers.google.com/identity/protocols/oauth2/scopes

- Microsoft Graph permissions:
  - https://learn.microsoft.com/en-us/graph/permissions-reference

- Slack scopes:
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

## 50) Final instruction to Codex

Build Airlock as a **trust layer for agent actions**, not as an AI demo.

When tradeoffs arise, prefer:
1. safety over cleverness
2. explicitness over magic
3. reversibility over power
4. deterministic typed contracts over prompt-based behavior
5. observability over abstraction
