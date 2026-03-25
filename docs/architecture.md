# Architecture

Airlock is organized around an explicit side-effect control pipeline:

1. `ActionPlanInput` enters via API or UI.
2. `packages/contracts` validates the payload and normalizes step metadata.
3. `packages/crypto` canonicalizes the plan and computes `planHash`.
4. `packages/policy` calculates deterministic risk and asks OPA for a decision.
5. `packages/connectors` simulates every step before execution.
6. `packages/audit` records lifecycle events in a hash-chained org stream.
7. `apps/worker` executes approved plans durably through Temporal workflows.
8. `apps/browser-runner` isolates Playwright execution behind a typed internal API.
9. `packages/observability` initializes OpenTelemetry tracing across API, worker, browser-runner, and provider HTTP calls.
