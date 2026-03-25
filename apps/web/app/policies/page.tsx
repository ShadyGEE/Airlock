import {
  activatePolicyVersionAction,
  createPolicyAction,
  createPolicyVersionAction,
} from "../actions";
import { airlockRequest } from "../lib/airlock";

type PolicyVersion = {
  id: string;
  version: number;
  rego: string;
  isActive: boolean;
  createdAt: string;
};

type Policy = {
  id: string;
  organizationId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  activeVersionId?: string;
  versions: PolicyVersion[];
};

export default async function PoliciesPage() {
  const policies = await airlockRequest<Policy[]>("/api/v1/policies", undefined, {
    preferSession: true,
  });

  return (
    <main className="shell">
      <section className="shell-header">
        <div>
          <div className="eyebrow">Policies</div>
          <h1>Policy control</h1>
          <p className="muted">Review active rego, stage a new version, and promote policy changes deliberately.</p>
        </div>
        <div className="pill">{policies.length} policies loaded</div>
      </section>

      <section className="card" style={{ marginBottom: 16 }}>
        <form action={createPolicyAction} className="stack">
          <div className="field">
            <label htmlFor="name">Policy name</label>
            <input id="name" name="name" placeholder="message-safety" />
          </div>
          <div className="actions-row">
            <button className="button" type="submit">
              Create policy
            </button>
          </div>
        </form>
      </section>

      <section className="list">
        {policies.map((policy) => {
          const activeVersion = policy.versions.find((version) => version.isActive);

          return (
            <article key={policy.id} className="card stack">
              <div className="list-row-header">
                <div>
                  <div className="eyebrow">Policy</div>
                  <h2 style={{ margin: "6px 0" }}>{policy.name}</h2>
                  <div className="meta">
                    <span>{policy.versions.length} versions</span>
                    <span>updated {new Date(policy.updatedAt).toLocaleString()}</span>
                    {activeVersion ? <span>active v{activeVersion.version}</span> : <span>inactive</span>}
                  </div>
                </div>
                <span className={`status ${activeVersion ? "ready" : "pending"}`}>
                  {activeVersion ? "active" : "draft"}
                </span>
              </div>

              <div className="grid cards">
                <div className="card">
                  <div className="eyebrow">Active Rego</div>
                  <code className="code">{activeVersion?.rego ?? "No active version yet."}</code>
                </div>
                <div className="card">
                  <div className="eyebrow">New Version</div>
                  <form action={createPolicyVersionAction} className="stack">
                    <input type="hidden" name="policyId" value={policy.id} />
                    <div className="field">
                      <label htmlFor={`rego-${policy.id}`}>Rego</label>
                      <textarea
                        id={`rego-${policy.id}`}
                        name="rego"
                        defaultValue={activeVersion?.rego ?? "package airlock\n\ndefault decision := \"require_approval\""}
                      />
                    </div>
                    <button className="button secondary" type="submit">
                      Stage version
                    </button>
                  </form>
                </div>
              </div>

              <div className="list">
                {policy.versions.map((version) => (
                  <div key={version.id} className="list-row">
                    <div className="list-row-header">
                      <div>
                        <strong>Version {version.version}</strong>
                        <div className="meta">
                          <span>{new Date(version.createdAt).toLocaleString()}</span>
                          <span>{version.isActive ? "currently active" : "inactive"}</span>
                        </div>
                      </div>
                      {!version.isActive ? (
                        <form action={activatePolicyVersionAction}>
                          <input type="hidden" name="policyId" value={policy.id} />
                          <input type="hidden" name="versionId" value={version.id} />
                          <button className="button secondary" type="submit">
                            Activate
                          </button>
                        </form>
                      ) : (
                        <span className="status ready">active</span>
                      )}
                    </div>
                    <code className="code">{version.rego}</code>
                  </div>
                ))}
              </div>
            </article>
          );
        })}
      </section>
    </main>
  );
}
