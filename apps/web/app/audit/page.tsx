import { airlockRequest } from "../lib/airlock";

type AuditEvent = {
  id: string;
  entityType: string;
  entityId: string;
  eventType: string;
  sequenceNo: number;
  occurredAt: string;
  hash: string;
};

export default async function AuditPage() {
  const events = await airlockRequest<AuditEvent[]>("/api/v1/audit/events");

  return (
    <main className="shell">
      <section className="shell-header">
        <div>
          <div className="eyebrow">Audit</div>
          <h1>Audit explorer</h1>
          <p className="muted">Inspect append-only events, plan transitions, approvals, executions, and rollback history.</p>
        </div>
        <div className="pill">{events.length} recent events</div>
      </section>

      <section className="card list">
        {events.map((event) => (
          <article key={event.id} className="list-row">
            <div className="list-row-header">
              <strong>{event.eventType}</strong>
              <span className="muted">#{event.sequenceNo}</span>
            </div>
            <div className="meta">
              <span>{event.entityType}</span>
              <span>{event.entityId}</span>
              <span>{new Date(event.occurredAt).toLocaleString()}</span>
            </div>
            <code className="code">{event.hash}</code>
          </article>
        ))}
      </section>
    </main>
  );
}
