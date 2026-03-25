import { getSessionToken } from "../../lib/airlock";
import { SecurityConsole } from "./security-console";

export default async function SecuritySettingsPage() {
  const sessionToken = await getSessionToken();

  return (
    <main className="shell stack">
      <section className="shell-header">
        <div>
          <div className="eyebrow">Security</div>
          <h1>Security settings</h1>
          <p className="muted">Passkeys, session posture, browser allowlists, and approval controls live here.</p>
        </div>
        <div className="pill">{sessionToken ? "Authenticated" : "Not authenticated"}</div>
      </section>

      <SecurityConsole isAuthenticated={Boolean(sessionToken)} />

      <section className="detail-grid">
        <article className="card">
          <div className="eyebrow">Approval Policy</div>
          <p className="muted">High-risk approvals require step-up verification, and approvals stay bound to exact plan hashes.</p>
        </article>
        <article className="card">
          <div className="eyebrow">Browser Guardrails</div>
          <p className="muted">Browser automation remains restricted to allowlisted domains and isolated runner contexts.</p>
        </article>
      </section>
    </main>
  );
}
