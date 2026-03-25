"use client";

import { startAuthentication } from "@simplewebauthn/browser";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { approveApprovalAction, rejectApprovalAction } from "../actions";

export function ApprovalActions(props: {
  approvalId: string;
  stepUpRequired: boolean;
  stepUpVerified: boolean;
}) {
  const { approvalId, stepUpRequired, stepUpVerified } = props;
  const router = useRouter();
  const [status, setStatus] = useState<string | null>(null);

  async function runStepUp() {
    setStatus(null);

    try {
      const optionsResponse = await fetch(`/api/session/approvals/${approvalId}/step-up/options`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });

      const optionsPayload = (await optionsResponse.json()) as {
        data?: { options: Record<string, unknown> };
        error?: { message?: string };
      };
      if (!optionsResponse.ok || !optionsPayload.data) {
        throw new Error(optionsPayload.error?.message ?? "Unable to start step-up verification.");
      }

      const assertion = await startAuthentication({
        optionsJSON: optionsPayload.data.options as never,
      });

      const verifyResponse = await fetch(`/api/session/approvals/${approvalId}/step-up/verify`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ response: assertion }),
      });

      const verifyPayload = (await verifyResponse.json()) as {
        data?: { verified: boolean };
        error?: { message?: string };
      };

      if (!verifyResponse.ok || !verifyPayload.data?.verified) {
        throw new Error(verifyPayload.error?.message ?? "Unable to verify step-up assertion.");
      }

      setStatus("Step-up verification complete.");
      router.refresh();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Step-up verification failed.");
    }
  }

  return (
    <div className="stack">
      {!stepUpRequired || stepUpVerified ? null : (
        <button type="button" className="button secondary" onClick={runStepUp}>
          Verify Passkey Step-Up
        </button>
      )}
      <div className="actions-row">
        <form action={approveApprovalAction}>
          <input type="hidden" name="approvalId" value={approvalId} />
          <button className="button" type="submit" disabled={stepUpRequired && !stepUpVerified}>
            Approve
          </button>
        </form>
        <form action={rejectApprovalAction}>
          <input type="hidden" name="approvalId" value={approvalId} />
          <button className="button danger" type="submit">
            Reject
          </button>
        </form>
      </div>
      {status ? <div className="muted">{status}</div> : null}
    </div>
  );
}
