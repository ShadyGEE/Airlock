import Link from "next/link";
import { rollbackExecutionAction } from "../../actions";
import { airlockRequest } from "../../lib/airlock";

interface ExecutionAttempt {
  id: string;
  actionStepId: string;
  attempt: number;
  status: string;
  beforeSnapshot?: Record<string, unknown>;
  afterSnapshot?: Record<string, unknown>;
  providerRequestId?: string;
  providerResponseExcerpt?: string;
  error?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

interface ExecutionDetailPayload {
  execution: {
    id: string;
    planId: string;
    workflowId: string;
    runNumber: number;
    status: string;
    startedAt?: string;
    finishedAt?: string;
    error?: Record<string, unknown>;
  };
  plan: {
    id: string;
    goal: string;
    planHash: string;
    status: string;
    riskScore: number;
    riskLevel: string;
    actor: { type: string; id: string; displayName: string };
    approvalRequired: boolean;
  };
  steps: Array<{
    actionStepId: string;
    stepIndex: number;
    kind: string;
    connectorId: string;
    reversible: string;
    attempts: ExecutionAttempt[];
  }>;
  artifacts: Array<{
    id: string;
    objectKey: string;
    mediaType: string;
    metadata?: Record<string, unknown>;
    createdAt: string;
  }>;
  rollback: {
    available: boolean;
    status: string;
    events: Array<{
      id: string;
      eventType: string;
      occurredAt: string;
      payload: Record<string, unknown>;
    }>;
  };
  audit: Array<{
    id: string;
    eventType: string;
    occurredAt: string;
    payload: Record<string, unknown>;
  }>;
}

function renderJson(value: Record<string, unknown> | undefined) {
  if (!value) {
    return "n/a";
  }

  return JSON.stringify(value, null, 2);
}

export default async function ExecutionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const detail = await airlockRequest<ExecutionDetailPayload>(`/api/v1/executions/${id}`, undefined, {
    preferSession: true,
  });

  const canRollback = detail.rollback.available && detail.execution.status === "succeeded";

  return (
    <main className="shell">
      <section className="shell-header">
        <div>
          <div className="eyebrow">Execution Control</div>
          <h1>Execution {detail.execution.id}</h1>
          <p className="muted">
            Workflow <code>{detail.execution.workflowId}</code> for plan{" "}
            <Link href={`/plans/${detail.plan.id}`}>{detail.plan.goal}</Link>.
          </p>
        </div>
        <div className="actions-row">
          <span className={`status ${detail.execution.status}`}>{detail.execution.status}</span>
          {canRollback ? (
            <form action={rollbackExecutionAction}>
              <input type="hidden" name="executionId" value={detail.execution.id} />
              <button type="submit" className="button danger">
                Request Rollback
              </button>
            </form>
          ) : null}
        </div>
      </section>

      <section className="detail-grid">
        <div className="card">
          <div className="eyebrow">Run</div>
          <div className="stack">
            <div className="meta">
              <span className="pill">Run #{detail.execution.runNumber}</span>
              <span className="pill">{detail.plan.riskLevel}</span>
              <span className="pill">Risk {detail.plan.riskScore}</span>
            </div>
            <p className="muted">Actor {detail.plan.actor.displayName} initiated this approved control-plane run.</p>
            <code className="code">{detail.plan.planHash}</code>
          </div>
        </div>

        <div className="card">
          <div className="eyebrow">Timing</div>
          <div className="stack">
            <p className="muted">Started {detail.execution.startedAt ?? "pending"}</p>
            <p className="muted">Finished {detail.execution.finishedAt ?? "in progress"}</p>
            <p className="muted">Plan status {detail.plan.status}</p>
            <p className="muted">Approval required {detail.plan.approvalRequired ? "yes" : "no"}</p>
          </div>
        </div>

        <div className="card">
          <div className="eyebrow">Rollback</div>
          <div className="stack">
            <p className="muted">Current state {detail.rollback.status}</p>
            <p className="muted">Rollback available {detail.rollback.available ? "yes" : "no"}</p>
            <div className="list">
              {detail.rollback.events.length > 0 ? (
                detail.rollback.events.map((event) => (
                  <div key={event.id} className="list-row">
                    <div className="list-row-header">
                      <strong>{event.eventType}</strong>
                      <span className="muted">{event.occurredAt}</span>
                    </div>
                    <code className="code">{JSON.stringify(event.payload, null, 2)}</code>
                  </div>
                ))
              ) : (
                <p className="muted">No rollback events recorded yet.</p>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="card">
        <div className="eyebrow">Per-Step Attempts</div>
        <div className="list">
          {detail.steps.map((step) => (
            <div key={step.actionStepId} className="list-row">
              <div className="list-row-header">
                <div>
                  <strong>
                    {step.stepIndex + 1}. {step.kind}
                  </strong>
                  <div className="meta">
                    <span>{step.connectorId}</span>
                    <span>{step.reversible}</span>
                    <span>{step.attempts.length} attempt(s)</span>
                  </div>
                </div>
              </div>

              {step.attempts.length > 0 ? (
                <div className="list">
                  {step.attempts.map((attempt) => (
                    <div key={attempt.id} className="card">
                      <div className="list-row-header">
                        <strong>Attempt {attempt.attempt}</strong>
                        <span className={`status ${attempt.status}`}>{attempt.status}</span>
                      </div>
                      <div className="meta">
                        <span>{attempt.createdAt}</span>
                        {attempt.providerRequestId ? <span>Provider request {attempt.providerRequestId}</span> : null}
                      </div>
                      <p className="muted">{attempt.providerResponseExcerpt ?? "No provider excerpt recorded."}</p>
                      <div className="detail-grid">
                        <div>
                          <div className="eyebrow">Before</div>
                          <code className="code">{renderJson(attempt.beforeSnapshot)}</code>
                        </div>
                        <div>
                          <div className="eyebrow">After</div>
                          <code className="code">{renderJson(attempt.afterSnapshot)}</code>
                        </div>
                      </div>
                      {attempt.error ? (
                        <div>
                          <div className="eyebrow">Error</div>
                          <code className="code">{renderJson(attempt.error)}</code>
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="muted">No attempt data has been recorded for this step yet.</p>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="detail-grid">
        <div className="card">
          <div className="eyebrow">Artifacts</div>
          <div className="list">
            {detail.artifacts.length > 0 ? (
              detail.artifacts.map((artifact) => (
                <div key={artifact.id} className="list-row">
                  <div className="list-row-header">
                    <strong>{artifact.mediaType}</strong>
                    <span className="muted">{artifact.createdAt}</span>
                  </div>
                  <code className="code">{artifact.objectKey}</code>
                  {artifact.metadata ? <code className="code">{JSON.stringify(artifact.metadata, null, 2)}</code> : null}
                </div>
              ))
            ) : (
              <p className="muted">No artifacts have been written for this execution yet.</p>
            )}
          </div>
        </div>

        <div className="card">
          <div className="eyebrow">Execution Audit</div>
          <div className="list">
            {detail.audit.length > 0 ? (
              detail.audit.map((event) => (
                <div key={event.id} className="list-row">
                  <div className="list-row-header">
                    <strong>{event.eventType}</strong>
                    <span className="muted">{event.occurredAt}</span>
                  </div>
                  <code className="code">{JSON.stringify(event.payload, null, 2)}</code>
                </div>
              ))
            ) : (
              <p className="muted">No execution-specific audit events recorded yet.</p>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
