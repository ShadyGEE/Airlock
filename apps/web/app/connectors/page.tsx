import { createConnectorAction, startConnectorOAuthAction } from "../actions";
import { airlockRequest } from "../lib/airlock";

type Connector = {
  id: string;
  provider: "gmail" | "gcal" | "slack" | "browser";
  displayName: string;
  status: "active" | "disconnected" | "error";
  scopes: string[];
  hasCredentials: boolean;
  keyVersion?: string;
  credentialUpdatedAt?: string;
  createdAt: string;
};

const starterConnectors = [
  { provider: "gmail", displayName: "Google Mail Workspace" },
  { provider: "gcal", displayName: "Google Calendar Workspace" },
  { provider: "slack", displayName: "Slack Workspace" },
];

export default async function ConnectorsPage() {
  const connectors = await airlockRequest<Connector[]>("/api/v1/connectors");

  return (
    <main className="shell">
      <section className="shell-header">
        <div>
          <div className="eyebrow">Connectors</div>
          <h1>Connector health</h1>
          <p className="muted">Create provider registrations, start OAuth, and review stored scope posture.</p>
        </div>
        <div className="pill">{connectors.length} connectors tracked</div>
      </section>

      <section className="grid cards" style={{ marginBottom: 16 }}>
        {starterConnectors.map((connector) => (
          <article className="card stack" key={connector.provider}>
            <div className="eyebrow">{connector.provider}</div>
            <h2 style={{ margin: 0 }}>{connector.displayName}</h2>
            <form action={createConnectorAction} className="stack">
              <input type="hidden" name="provider" value={connector.provider} />
              <input type="hidden" name="displayName" value={connector.displayName} />
              <button className="button" type="submit">
                Create Connector
              </button>
            </form>
          </article>
        ))}
      </section>

      <section className="card list">
        {connectors.map((connector) => (
          <article key={connector.id} className="list-row">
            <div className="list-row-header">
              <div>
                <strong>{connector.displayName}</strong>
                <div className="meta">
                  <span>{connector.provider}</span>
                  <span>{new Date(connector.createdAt).toLocaleString()}</span>
                </div>
              </div>
              <span className={`status ${connector.status}`}>{connector.status}</span>
            </div>
            <div className="meta">
              <span>{connector.hasCredentials ? "credentials stored" : "not connected"}</span>
              <span>{connector.scopes.length} scopes</span>
              {connector.keyVersion ? <span>key {connector.keyVersion}</span> : null}
              {connector.credentialUpdatedAt ? (
                <span>credentials rotated {new Date(connector.credentialUpdatedAt).toLocaleString()}</span>
              ) : null}
            </div>
            <code className="code">{connector.scopes.join("\n") || "No scopes requested."}</code>
            {(connector.provider === "gmail" || connector.provider === "gcal" || connector.provider === "slack") &&
            !connector.hasCredentials ? (
              <form action={startConnectorOAuthAction}>
                <input type="hidden" name="connectorId" value={connector.id} />
                <button className="button secondary" type="submit">
                  {connector.provider === "slack" ? "Connect with Slack" : "Connect with Google"}
                </button>
              </form>
            ) : null}
          </article>
        ))}
      </section>
    </main>
  );
}
