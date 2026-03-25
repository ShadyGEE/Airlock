"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { airlockRequest, clearSessionToken } from "./lib/airlock";

export async function approveApprovalAction(formData: FormData) {
  const approvalId = String(formData.get("approvalId") ?? "");
  const decisionNote = String(formData.get("decisionNote") ?? "");

  if (!approvalId) {
    return;
  }

  await airlockRequest(
    `/api/v1/approvals/${approvalId}/approve`,
    {
      method: "POST",
      body: JSON.stringify({
        ...(decisionNote ? { decisionNote } : {}),
      }),
    },
    { preferSession: true },
  );

  revalidatePath("/approvals");
}

export async function rejectApprovalAction(formData: FormData) {
  const approvalId = String(formData.get("approvalId") ?? "");
  const decisionNote = String(formData.get("decisionNote") ?? "");

  if (!approvalId) {
    return;
  }

  await airlockRequest(
    `/api/v1/approvals/${approvalId}/reject`,
    {
      method: "POST",
      body: JSON.stringify({
        ...(decisionNote ? { decisionNote } : {}),
      }),
    },
    { preferSession: true },
  );

  revalidatePath("/approvals");
}

export async function logoutAction() {
  try {
    await airlockRequest(
      "/api/v1/auth/logout",
      {
        method: "POST",
      },
      { preferSession: true },
    );
  } finally {
    await clearSessionToken();
  }

  redirect("/settings/security");
}

export async function createConnectorAction(formData: FormData) {
  const provider = String(formData.get("provider") ?? "");
  const displayName = String(formData.get("displayName") ?? "");

  if (!provider || !displayName) {
    return;
  }

  await airlockRequest(
    "/api/v1/connectors",
    {
      method: "POST",
      body: JSON.stringify({ provider, displayName }),
    },
    { preferSession: true },
  );

  revalidatePath("/connectors");
}

export async function startConnectorOAuthAction(formData: FormData) {
  const connectorId = String(formData.get("connectorId") ?? "");

  if (!connectorId) {
    return;
  }

  const result = await airlockRequest<{ authorizationUrl: string }>(
    `/api/v1/connectors/${connectorId}/oauth/start`,
    {
      method: "POST",
      body: JSON.stringify({}),
    },
    { preferSession: true },
  );

  redirect(result.authorizationUrl);
}

export async function rollbackExecutionAction(formData: FormData) {
  const executionId = String(formData.get("executionId") ?? "");

  if (!executionId) {
    return;
  }

  await airlockRequest(
    `/api/v1/executions/${executionId}/rollback`,
    {
      method: "POST",
      body: JSON.stringify({}),
    },
    { preferSession: true },
  );

  revalidatePath(`/executions/${executionId}`);
  revalidatePath(`/plans`);
}

export async function createPolicyAction(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();

  if (!name) {
    return;
  }

  await airlockRequest(
    "/api/v1/policies",
    {
      method: "POST",
      body: JSON.stringify({ name }),
    },
    { preferSession: true },
  );

  revalidatePath("/policies");
}

export async function createPolicyVersionAction(formData: FormData) {
  const policyId = String(formData.get("policyId") ?? "");
  const rego = String(formData.get("rego") ?? "").trim();

  if (!policyId || !rego) {
    return;
  }

  await airlockRequest(
    `/api/v1/policies/${policyId}/versions`,
    {
      method: "POST",
      body: JSON.stringify({ rego }),
    },
    { preferSession: true },
  );

  revalidatePath("/policies");
}

export async function activatePolicyVersionAction(formData: FormData) {
  const policyId = String(formData.get("policyId") ?? "");
  const versionId = String(formData.get("versionId") ?? "");

  if (!policyId || !versionId) {
    return;
  }

  await airlockRequest(
    `/api/v1/policies/${policyId}/activate`,
    {
      method: "POST",
      body: JSON.stringify({ versionId }),
    },
    { preferSession: true },
  );

  revalidatePath("/policies");
}
