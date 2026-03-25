import Link from "next/link";
import { airlockRequest } from "../lib/airlock";

type PlanListItem = {
  id: string;
  goal: string;
  status: string;
  riskScore: number;
  riskLevel: string;
  policyDecision: string;
  planHash: string;
  approvalRequired: boolean;
  actor: { displayName: string; type: string };
  steps: Array<{ id: string }>;
};

export default async function PlansPage() {
  const plans = await airlockRequest<PlanListItem[]>("/api/v1/plans");

  return (
    <main className="shell">
      <section className="shell-header">
        <div>
          <div className="eyebrow">Plans</div>
          <h1>Typed plan intake</h1>
          <p className="muted">Review hashes, risk decisions, approvals, execution state, and rollback posture.</p>
        </div>
        <div className="pill">{plans.length} plans tracked</div>
      </section>

      <section className="card list">
        {plans.map((plan) => (
          <article key={plan.id} className="list-row">
            <div className="list-row-header">
              <div>
                <h2 style={{ margin: "0 0 6px" }}>{plan.goal}</h2>
                <div className="meta">
                  <span>{plan.actor.displayName}</span>
                  <span>{plan.actor.type}</span>
                  <span>{plan.steps.length} steps</span>
                  <span>{plan.policyDecision}</span>
                </div>
              </div>
              <span className={`status ${plan.status}`}>{plan.status.replaceAll("_", " ")}</span>
            </div>
            <div className="meta">
              <span>Risk {plan.riskScore}</span>
              <span>{plan.riskLevel}</span>
              <span>{plan.approvalRequired ? "approval required" : "auto-eligible"}</span>
            </div>
            <code className="code">{plan.planHash}</code>
            <Link className="button secondary" href={`/plans/${plan.id}`}>
              Open Plan Detail
            </Link>
          </article>
        ))}
      </section>
    </main>
  );
}
