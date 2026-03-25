import Link from "next/link";
import { airlockRequest } from "../../lib/airlock";

type PlanDetail = {
  plan: {
    id: string;
    goal: string;
    planHash: string;
    status: string;
    riskScore: number;
    riskLevel: string;
    policyDecision: string;
    approvalRequired: boolean;
    actor: { id: string; displayName: string; type: string };
    source: Record<string, unknown>;
    steps: Array<{
      id: string;
      index: number;
      kind: string;
      provider: string;
      reversible: string;
      status: string;
      connectorId: string;
      input: Record<string, unknown>;
    }>;
  };
  simulation?: {
    id: string;
    summary: string;
    warnings: string[];
    blastRadius: Record<string, unknown>;
    reversible: string;
    createdAt: string;
  };
  approvals: Array<{
    id: string;
    decision?: string;
    stepUpRequired: boolean;
    stepUpVerified: boolean;
  }>;
  executions: Array<{
    id: string;
    status: string;
    runNumber: number;
    workflowId: string;
  }>;
  audit: Array<{
    id: string;
    eventType: string;
    occurredAt: string;
  }>;
};

export default async function PlanDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const detail = await airlockRequest<PlanDetail>(`/api/v1/plans/${id}`);

  return (
    <main className="shell stack">
      <section className="shell-header">
        <div>
          <div className="eyebrow">Plan Detail</div>
          <h1>{detail.plan.goal}</h1>
          <p className="muted">
            Actor {detail.plan.actor.displayName} via {String(detail.plan.source["type"] ?? "unknown")} with{" "}
            {detail.plan.steps.length} typed steps.
          </p>
        </div>
        <span className={`status ${detail.plan.status}`}>{detail.plan.status.replaceAll("_", " ")}</span>
      </section>

      <section className="detail-grid">
        <article className="card">
          <div className="eyebrow">Risk</div>
          <div className="metric">{detail.plan.riskScore}</div>
          <p className="muted">
            {detail.plan.riskLevel} risk with policy decision {detail.plan.policyDecision}.
          </p>
        </article>
        <article className="card">
          <div className="eyebrow">Approval</div>
          <div className="metric">{detail.approvals.length}</div>
          <p className="muted">
            {detail.plan.approvalRequired ? "Approval required" : "Approval not required"} for this plan hash.
          </p>
        </article>
        <article className="card">
          <div className="eyebrow">Executions</div>
          <div className="metric">{detail.executions.length}</div>
          <p className="muted">Latest workflow state and rollback posture are tracked below.</p>
        </article>
      </section>

      <section className="card stack">
        <div className="eyebrow">Canonical Hash</div>
        <code className="code">{detail.plan.planHash}</code>
      </section>

      <section className="card stack">
        <div className="eyebrow">Simulation</div>
        {detail.simulation ? (
          <>
            <h2 style={{ margin: 0 }}>{detail.simulation.summary}</h2>
            <div className="meta">
              <span>{detail.simulation.reversible}</span>
              <span>{new Date(detail.simulation.createdAt).toLocaleString()}</span>
            </div>
            {detail.simulation.warnings.length > 0 ? (
              <div className="list">
                {detail.simulation.warnings.map((warning) => (
                  <div key={warning} className="list-row">
                    {warning}
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted">No simulation warnings recorded.</p>
            )}
          </>
        ) : (
          <p className="muted">No simulation has been recorded for this plan yet.</p>
        )}
      </section>

      <section className="card list">
        <div className="eyebrow">Steps</div>
        {detail.plan.steps.map((step) => (
          <article key={step.id} className="list-row">
            <div className="list-row-header">
              <strong>
                {step.index + 1}. {step.kind}
              </strong>
              <span className={`status ${step.status}`}>{step.status}</span>
            </div>
            <div className="meta">
              <span>{step.provider}</span>
              <span>{step.connectorId}</span>
              <span>{step.reversible}</span>
            </div>
            <code className="code">{JSON.stringify(step.input, null, 2)}</code>
          </article>
        ))}
      </section>

      <section className="detail-grid">
        <article className="card list">
          <div className="eyebrow">Approvals</div>
          {detail.approvals.length > 0 ? (
            detail.approvals.map((approval) => (
              <div key={approval.id} className="list-row">
                <div className="list-row-header">
                  <strong>{approval.id}</strong>
                  <span className={`status ${approval.decision ?? "pending"}`}>
                    {(approval.decision ?? "pending").replaceAll("_", " ")}
                  </span>
                </div>
                <div className="meta">
                  <span>{approval.stepUpRequired ? "step-up required" : "standard approval"}</span>
                  <span>{approval.stepUpVerified ? "verified" : "not verified"}</span>
                </div>
              </div>
            ))
          ) : (
            <p className="muted">No approvals have been recorded.</p>
          )}
        </article>
        <article className="card list">
          <div className="eyebrow">Timeline</div>
          {detail.audit.map((event) => (
            <div key={event.id} className="list-row">
              <strong>{event.eventType}</strong>
              <span className="muted">{new Date(event.occurredAt).toLocaleString()}</span>
            </div>
          ))}
        </article>
      </section>

      <Link className="button secondary" href="/plans">
        Back to Plans
      </Link>
    </main>
  );
}
