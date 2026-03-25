"use client";

import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { useRouter } from "next/navigation";
import { useState } from "react";

type LoginResult = {
  userId: string;
  displayName: string;
  email: string;
  orgSlug: string;
  hasPasskeys: boolean;
};

export function SecurityConsole({ isAuthenticated }: { isAuthenticated: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("approver@airlock.local");
  const [orgSlug, setOrgSlug] = useState("demo-org");
  const [pendingUser, setPendingUser] = useState<LoginResult | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function post<T>(path: string, body?: Record<string, unknown>) {
    const response = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body ?? {}),
    });

    const payload = (await response.json()) as { data?: T; error?: { message?: string } };
    if (!response.ok || payload.data === undefined) {
      throw new Error(payload.error?.message ?? "Request failed");
    }

    return payload.data;
  }

  async function beginLogin() {
    setBusy(true);
    setStatus(null);

    try {
      const result = await post<LoginResult>("/api/session/login", { email, orgSlug });
      setPendingUser(result);
      setStatus(
        result.hasPasskeys
          ? `Ready to authenticate ${result.displayName} with an existing passkey.`
          : `No passkeys found for ${result.displayName}. Sign in another way and register one first.`,
      );
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Unable to start login.");
    } finally {
      setBusy(false);
    }
  }

  async function authenticateWithPasskey() {
    if (!pendingUser) {
      setStatus("Start login first so Airlock can issue a challenge.");
      return;
    }

    setBusy(true);
    setStatus(null);

    try {
      const optionsResult = await post<{ userId: string; options: Record<string, unknown> }>(
        "/api/session/passkeys/authenticate/options",
        {
          email: pendingUser.email,
          orgSlug: pendingUser.orgSlug,
        },
      );
      const response = await startAuthentication({
        optionsJSON: optionsResult.options as never,
      });
      await post("/api/session/passkeys/authenticate/verify", {
        userId: optionsResult.userId,
        response,
      });
      setStatus("Passkey authentication succeeded.");
      router.refresh();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Passkey authentication failed.");
    } finally {
      setBusy(false);
    }
  }

  async function registerPasskey() {
    setBusy(true);
    setStatus(null);

    try {
      const options = await post<Record<string, unknown>>("/api/session/passkeys/register/options");
      const response = await startRegistration({ optionsJSON: options as never });
      await post("/api/session/passkeys/register/verify", { response });
      setStatus("Passkey registered successfully.");
      router.refresh();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Passkey registration failed.");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    setStatus(null);

    try {
      await post("/api/session/logout");
      setPendingUser(null);
      setStatus("Session cleared.");
      router.refresh();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Logout failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card stack">
      <div>
        <div className="eyebrow">Passkeys</div>
        <h2 style={{ marginTop: 8 }}>WebAuthn control room</h2>
        <p className="muted">
          Sign in with a passkey-backed session, then register additional authenticators for high-risk approvals.
        </p>
      </div>

      <label className="field">
        <span>Email</span>
        <input value={email} onChange={(event) => setEmail(event.target.value)} disabled={busy || isAuthenticated} />
      </label>

      <label className="field">
        <span>Organization</span>
        <input value={orgSlug} onChange={(event) => setOrgSlug(event.target.value)} disabled={busy || isAuthenticated} />
      </label>

      <div className="actions-row">
        {!isAuthenticated ? (
          <>
            <button type="button" className="button" onClick={beginLogin} disabled={busy}>
              Start Sign-In
            </button>
            <button
              type="button"
              className="button secondary"
              onClick={authenticateWithPasskey}
              disabled={busy || !pendingUser?.hasPasskeys}
            >
              Use Passkey
            </button>
          </>
        ) : (
          <>
            <button type="button" className="button" onClick={registerPasskey} disabled={busy}>
              Register Passkey
            </button>
            <button type="button" className="button secondary" onClick={logout} disabled={busy}>
              Sign Out
            </button>
          </>
        )}
      </div>

      <div className="muted" style={{ minHeight: 24 }}>
        {status ?? (isAuthenticated ? "Authenticated session is available for approval actions." : "No active session.")}
      </div>
    </section>
  );
}
