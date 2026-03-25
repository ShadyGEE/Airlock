import { ApprovalActions } from "./approval-actions";
import { airlockRequest } from "../lib/airlock";

type Approval = {
  id: string;
  planId: string;
  planHash: string;
  decision?: string;
  stepUpRequired: boolean;
  stepUpVerified: boolean;
  expiresAt: string;
  createdAt: string;
};

export default async function ApprovalsPage() {
  const approvals = await airlockRequest<Approval[]>("/api/v1/approvals");

  return (
    <main className="shell">
      <section className="shell-header">
        <div>
          <div className="eyebrow">Approvals</div>
          <h1>Approval inbox</h1>
          <p className="muted">High-risk and mutating plans queue here for approval and step-up review.</p>
        </div>
        <div className="pill">{approvals.filter((approval) => !approval.decision).length} pending</div>
      </section>

      <section className="card list">
        {approvals.map((approval) => (
          <article key={approval.id} className="list-row">
            <div className="list-row-header">
              <div>
                <strong>{approval.id}</strong>
                <div className="meta">
                  <span>Plan {approval.planId}</span>
                  <span>{new Date(approval.createdAt).toLocaleString()}</span>
                </div>
              </div>
              <span className={`status ${approval.decision ?? "pending"}`}>
                {(approval.decision ?? "pending").replaceAll("_", " ")}
              </span>
            </div>
            <div className="meta">
              <span>{approval.stepUpRequired ? "step-up required" : "standard review"}</span>
              <span>{approval.stepUpVerified ? "step-up satisfied" : "step-up pending"}</span>
              <span>expires {new Date(approval.expiresAt).toLocaleString()}</span>
            </div>
            <code className="code">{approval.planHash}</code>
            {!approval.decision ? (
              <ApprovalActions
                approvalId={approval.id}
                stepUpRequired={approval.stepUpRequired}
                stepUpVerified={approval.stepUpVerified}
              />
            ) : null}
          </article>
        ))}
      </section>
    </main>
  );
}
