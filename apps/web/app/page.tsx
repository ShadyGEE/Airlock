import Link from "next/link";
import { airlockRequest } from "./lib/airlock";

export default async function HomePage() {
  const [plans, approvals, auditEvents] = await Promise.all([
    airlockRequest<Array<{ id: string; status: string; riskScore: number }>>("/api/v1/plans"),
    airlockRequest<Array<{ id: string; decision?: string }>>("/api/v1/approvals"),
    airlockRequest<Array<{ id: string }>>("/api/v1/audit/events"),
  ]);

  const cards = [
    {
      label: "Awaiting Approval",
      value: String(plans.filter((plan) => plan.status === "awaiting_approval").length).padStart(2, "0"),
    },
    {
      label: "High Risk Plans",
      value: String(plans.filter((plan) => plan.riskScore >= 70).length).padStart(2, "0"),
    },
    {
      label: "Approval Inbox",
      value: String(approvals.filter((approval) => !approval.decision).length).padStart(2, "0"),
    },
    {
      label: "Audit Events",
      value: String(auditEvents.length).padStart(2, "0"),
    },
  ];

  return (
    <main className="shell">
      <section className="shell-header">
        <div className="card" style={{ flex: 1 }}>
          <div className="eyebrow">Overview</div>
          <h1 style={{ marginBottom: 8 }}>Safety Console for Agent Actions</h1>
          <p className="muted" style={{ maxWidth: 720 }}>
            Typed plans, deterministic policy, simulation-first review, passkey approvals, durable execution,
            and rollback-aware auditability.
          </p>
        </div>
        <div className="card" style={{ minWidth: 240 }}>
          <div className="eyebrow">Focus</div>
          <div className="metric">Live</div>
          <p className="muted">This dashboard is backed by the running API instead of placeholder metrics.</p>
        </div>
      </section>

      <section className="grid cards">
        {cards.map((card) => (
          <article className="card" key={card.label}>
            <div className="eyebrow">{card.label}</div>
            <div className="metric">{card.value}</div>
          </article>
        ))}
      </section>

      <section className="grid cards" style={{ marginTop: 16 }}>
        <article className="card stack">
          <div className="eyebrow">Next Action</div>
          <h2 style={{ margin: 0 }}>Review pending approvals</h2>
          <p className="muted">Policy-gated plans move here when they need human sign-off before execution.</p>
          <Link className="button" href="/approvals">
            Open Approval Inbox
          </Link>
        </article>
        <article className="card stack">
          <div className="eyebrow">Security</div>
          <h2 style={{ margin: 0 }}>Passkey posture</h2>
          <p className="muted">Register authenticators and verify the console has a real session for step-up review.</p>
          <Link className="button secondary" href="/settings/security">
            Open Security Console
          </Link>
        </article>
      </section>
    </main>
  );
}
