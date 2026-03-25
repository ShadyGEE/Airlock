import { randomUUID } from "node:crypto";
import {
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from "@simplewebauthn/server";
import type { AuditEventPayload } from "@airlock/contracts";
import { buildAuditEntry } from "@airlock/audit";
import { evaluatePolicy, scorePlanRisk } from "@airlock/policy";
import { ApiError } from "../lib/errors";
import { apiEnv } from "../lib/env";
import { getTemporalClient } from "../lib/temporal";
import {
  getPasskeyByCredentialId,
  getUserById,
  listPasskeysForUser,
  updatePasskeyCounter,
} from "../repositories/auth-repository";
import {
  appendAuditEventRecord,
  updatePlanStatusRecord,
} from "../repositories/plan-repository";
import {
  createArtifacts,
  createApproval,
  createApprovalChallenge,
  createExecution,
  createExecutionStep,
  decideApproval,
  consumeApprovalChallenge,
  getApproval,
  getAuditEventsForEntity,
  getExecution,
  getLatestValidApproval,
  getPlanDetail,
  listApprovals,
  listAuditEvents,
  listArtifactsByExecution,
  markApprovalStepUpVerified,
  getAuditEventsForEntity as getAuditByEntity,
  updateExecutionStatus,
} from "../repositories/workflow-repository";
import { buildAdapterContext, getAdapterForStep } from "./adapter-runtime-service";

const allowedBrowserDomains = ["demo.airlock.local", "example.com"];
const transientExecutionErrorPatterns = [/timeout/i, /tempor/i, /network/i, /429/, /\b5\d\d\b/, /rate limit/i];

function asRecord(value: unknown) {
  if (!value || typeof value !== "object") {
    throw new ApiError(400, "INVALID_WEBAUTHN_RESPONSE", "WebAuthn response payload is malformed.");
  }

  return value as Record<string, unknown>;
}

async function appendPlanAudit(
  detailPlanId: string,
  orgId: string,
  eventType: AuditEventPayload["eventType"],
  payload: Record<string, unknown>,
) {
  const previousAudit = await getAuditEventsForEntity("plan", detailPlanId);
  const previous = previousAudit.at(-1);
  const event = buildAuditEntry({
    orgId,
    entityType: "plan",
    entityId: detailPlanId,
    eventType,
    payload,
    ...(previous
      ? {
          previousHash: previous.hash,
          previousSequenceNo: previous.sequenceNo,
        }
      : {}),
  });
  await appendAuditEventRecord(event);
  return event;
}

function isRetryableExecutionError(error: unknown) {
  if (!(error instanceof Error)) {
    return false;
  }

  return transientExecutionErrorPatterns.some((pattern) => pattern.test(error.message));
}

async function persistExecutionArtifacts(input: {
  orgId: string;
  executionId: string;
  stepId: string;
  attempt: number;
  status: string;
  resultSummary: string;
  beforeSnapshot?: Record<string, unknown>;
  afterSnapshot?: Record<string, unknown>;
  adapterArtifacts?: Array<{
    objectKey: string;
    mediaType: string;
    metadata?: Record<string, unknown>;
  }>;
  error?: Record<string, unknown>;
}) {
  const artifacts = [
    {
      objectKey: `executions/${input.executionId}/steps/${input.stepId}/attempt-${input.attempt}/summary.json`,
      mediaType: "application/json",
      metadata: {
        status: input.status,
        summary: input.resultSummary,
      },
    },
    ...(input.beforeSnapshot
      ? [
          {
            objectKey: `executions/${input.executionId}/steps/${input.stepId}/attempt-${input.attempt}/before.json`,
            mediaType: "application/json",
            metadata: input.beforeSnapshot,
          },
        ]
      : []),
    ...(input.afterSnapshot
      ? [
          {
            objectKey: `executions/${input.executionId}/steps/${input.stepId}/attempt-${input.attempt}/after.json`,
            mediaType: "application/json",
            metadata: input.afterSnapshot,
          },
        ]
      : []),
    ...(input.error
      ? [
          {
            objectKey: `executions/${input.executionId}/steps/${input.stepId}/attempt-${input.attempt}/error.json`,
            mediaType: "application/json",
            metadata: input.error,
          },
        ]
      : []),
    ...(input.adapterArtifacts ?? []),
  ];

  await createArtifacts(
    artifacts.map((artifact) => ({
      organizationId: input.orgId,
      objectKey: artifact.objectKey,
      mediaType: artifact.mediaType,
      ...(artifact.metadata ? { metadata: artifact.metadata } : {}),
    })),
  );
}

export async function getPlanDetailById(planId: string) {
  return getPlanDetail(planId);
}

export async function submitPlanForReview(planId: string) {
  const detail = await getPlanDetail(planId);
  if (!detail) {
    return undefined;
  }

  if (detail.plan.policyDecision === "block") {
    return {
      status: "blocked" as const,
      reason: "Policy decision is block.",
    };
  }

  if (!detail.plan.approvalRequired) {
    const plan = await updatePlanStatusRecord(planId, "ready");
    await appendPlanAudit(planId, detail.plan.orgId, "plan.policy_decided", {
      decision: detail.plan.policyDecision,
      status: plan.status,
    });
    return {
      status: plan.status,
    };
  }

  const existingPending = detail.approvals.find(
    (approval) => !approval.decision || approval.decision === "approved",
  );
  if (existingPending) {
    return {
      status: detail.plan.status,
      approval: existingPending,
    };
  }

  const approval = await createApproval({
    planId,
    planHash: detail.plan.planHash,
    requestedBy: detail.plan.actor.id,
    expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    stepUpRequired: detail.plan.riskScore >= 70,
  });

  await updatePlanStatusRecord(planId, "awaiting_approval");
  await appendPlanAudit(planId, detail.plan.orgId, "approval.requested", {
    approvalId: approval.id,
    planHash: approval.planHash,
    expiresAt: approval.expiresAt,
  });

  return {
    status: "awaiting_approval" as const,
    approval,
  };
}

export async function listApprovalInbox() {
  return listApprovals();
}

export async function getApprovalById(approvalId: string) {
  return getApproval(approvalId);
}

async function assertPlanExecutable(planId: string) {
  const detail = await getPlanDetail(planId);
  if (!detail) {
    return undefined;
  }

  if (detail.plan.policyDecision === "block") {
    throw new Error("Blocked plans cannot be executed.");
  }

  if (detail.plan.approvalRequired) {
    const approval = await getLatestValidApproval(planId, detail.plan.planHash);
    if (!approval) {
      throw new Error("Approval is required before execution.");
    }
    if (approval.stepUpRequired && !approval.stepUpVerified) {
      throw new Error("Step-up verification is required before execution.");
    }
  }

  return detail;
}

export async function approvePlan(input: {
  approvalId: string;
  decidedBy: string;
  decisionNote?: string;
}) {
  const approval = await getApproval(input.approvalId);
  if (!approval) {
    return undefined;
  }

  if (approval.stepUpRequired && !approval.stepUpVerified) {
    throw new ApiError(409, "STEP_UP_REQUIRED", "High-risk approvals require a verified step-up assertion.");
  }

  const updated = await decideApproval({
    approvalId: input.approvalId,
    decidedBy: input.decidedBy,
    decision: "approved",
    stepUpVerified: approval.stepUpRequired ? approval.stepUpVerified : true,
    ...(input.decisionNote ? { decisionNote: input.decisionNote } : {}),
  });

  const detail = await getPlanDetail(approval.planId);
  if (detail) {
    await updatePlanStatusRecord(
      approval.planId,
      updated.stepUpRequired && !updated.stepUpVerified ? "awaiting_approval" : "ready",
    );
    await appendPlanAudit(approval.planId, detail.plan.orgId, "approval.granted", {
      approvalId: updated.id,
      decidedBy: updated.decidedBy,
      stepUpVerified: updated.stepUpVerified,
    });
  }

  return updated;
}

export async function createApprovalStepUpOptions(input: { approvalId: string; userId: string }) {
  const approval = await getApproval(input.approvalId);
  if (!approval) {
    return undefined;
  }

  if (!approval.stepUpRequired) {
    throw new ApiError(400, "STEP_UP_NOT_REQUIRED", "This approval does not require step-up verification.");
  }

  const detail = await getPlanDetail(approval.planId);
  const user = await getUserById(input.userId);
  if (!detail || !user || user.organizationId !== detail.plan.orgId) {
    throw new ApiError(403, "STEP_UP_FORBIDDEN", "The current user cannot verify this approval.");
  }

  const passkeys = await listPasskeysForUser(user.userId);
  if (passkeys.length === 0) {
    throw new ApiError(400, "NO_PASSKEYS_REGISTERED", "This user does not have any registered passkeys.");
  }

  const options = await generateAuthenticationOptions({
    rpID: apiEnv.WEBAUTHN_RP_ID,
    userVerification: "required",
    allowCredentials: passkeys.map((passkey) => ({
      id: passkey.credentialId,
      transports: passkey.transports,
    })),
  });

  await createApprovalChallenge({
    planId: approval.planId,
    planHash: approval.planHash,
    userId: user.userId,
    challenge: options.challenge,
    expiresAt: new Date(Date.now() + 5 * 60 * 1000),
  });

  return {
    approvalId: approval.id,
    options,
  };
}

export async function verifyApprovalStepUp(input: {
  approvalId: string;
  userId: string;
  response: unknown;
}) {
  const approval = await getApproval(input.approvalId);
  if (!approval) {
    return undefined;
  }

  if (!approval.stepUpRequired) {
    throw new ApiError(400, "STEP_UP_NOT_REQUIRED", "This approval does not require step-up verification.");
  }

  const user = await getUserById(input.userId);
  if (!user) {
    throw new ApiError(404, "USER_NOT_FOUND", "Authenticated user was not found.");
  }

  const challenge = await consumeApprovalChallenge({
    planId: approval.planId,
    planHash: approval.planHash,
    userId: user.userId,
  });

  if (!challenge) {
    throw new ApiError(400, "CHALLENGE_NOT_FOUND", "Approval challenge is missing or expired.");
  }

  const response = asRecord(input.response);
  const credentialId = response["id"];
  if (typeof credentialId !== "string") {
    throw new ApiError(400, "INVALID_WEBAUTHN_RESPONSE", "WebAuthn response is missing a credential ID.");
  }

  const passkey = await getPasskeyByCredentialId(credentialId);
  if (!passkey || passkey.userId !== user.userId) {
    throw new ApiError(404, "PASSKEY_NOT_FOUND", "Passkey could not be located for this user.");
  }

  const verification = await verifyAuthenticationResponse({
    response: response as never,
    expectedChallenge: challenge.challenge,
    expectedOrigin: apiEnv.WEBAUTHN_ORIGIN,
    expectedRPID: apiEnv.WEBAUTHN_RP_ID,
    credential: {
      id: passkey.credentialId,
      publicKey: Buffer.from(passkey.publicKey, "base64"),
      counter: passkey.counter,
      transports: passkey.transports,
    },
  });

  if (!verification.verified) {
    throw new ApiError(400, "PASSKEY_AUTH_FAILED", "Passkey step-up verification failed.");
  }

  await updatePasskeyCounter({
    credentialId: passkey.credentialId,
    counter: verification.authenticationInfo.newCounter,
  });

  const updated = await markApprovalStepUpVerified({
    approvalId: approval.id,
  });

  const detail = await getPlanDetail(approval.planId);
  if (detail) {
    await appendPlanAudit(approval.planId, detail.plan.orgId, "plan.policy_decided", {
      approvalId: approval.id,
      stepUpVerified: true,
      verifiedBy: user.userId,
    });
  }

  return {
    approval: updated,
    verified: true,
  };
}

export async function rejectPlan(input: {
  approvalId: string;
  decidedBy: string;
  decisionNote?: string;
}) {
  const approval = await getApproval(input.approvalId);
  if (!approval) {
    return undefined;
  }

  const updated = await decideApproval({
    approvalId: input.approvalId,
    decidedBy: input.decidedBy,
    decision: "rejected",
    stepUpVerified: false,
    ...(input.decisionNote ? { decisionNote: input.decisionNote } : {}),
  });

  const detail = await getPlanDetail(approval.planId);
  if (detail) {
    await updatePlanStatusRecord(approval.planId, "blocked");
    await appendPlanAudit(approval.planId, detail.plan.orgId, "approval.rejected", {
      approvalId: updated.id,
      decidedBy: updated.decidedBy,
      note: updated.decisionNote,
    });
  }

  return updated;
}

export async function executePlanInline(planId: string) {
  const detail = await assertPlanExecutable(planId);
  if (!detail) {
    return undefined;
  }

  await updatePlanStatusRecord(planId, "executing");
  await appendPlanAudit(planId, detail.plan.orgId, "execution.started", {
    planHash: detail.plan.planHash,
  });

  const execution = await createExecution({
    planId,
    workflowId: `plan-execution-${randomUUID()}`,
    runNumber: detail.executions.length + 1,
  });

  let finalStatus = "succeeded";
  let executionError: Record<string, unknown> | undefined;

  for (const step of detail.plan.steps) {
    await appendPlanAudit(planId, detail.plan.orgId, "step.started", {
      executionId: execution.id,
      stepId: step.id,
      kind: step.kind,
    });

    try {
      const adapter = getAdapterForStep(step);
      const result = await adapter.execute(step, await buildAdapterContext(detail.plan, step));

      await createExecutionStep({
        executionId: execution.id,
        actionStepId: step.id,
        attempt: 1,
        status: "succeeded",
        providerResponseExcerpt: result.summary,
        ...(result.beforeSnapshot ? { beforeSnapshot: result.beforeSnapshot } : {}),
        ...(result.afterSnapshot ? { afterSnapshot: result.afterSnapshot } : {}),
      });

      await appendPlanAudit(planId, detail.plan.orgId, "step.succeeded", {
        executionId: execution.id,
        stepId: step.id,
        summary: result.summary,
      });
    } catch (error) {
      finalStatus = "failed";
      executionError = {
        message: error instanceof Error ? error.message : "Unknown execution error",
      };

      await createExecutionStep({
        executionId: execution.id,
        actionStepId: step.id,
        attempt: 1,
        status: "failed",
        error: executionError,
      });

      await appendPlanAudit(planId, detail.plan.orgId, "step.failed", {
        executionId: execution.id,
        stepId: step.id,
        error: executionError,
      });
      break;
    }
  }

  const updatedExecution = await updateExecutionStatus({
    executionId: execution.id,
    status: finalStatus,
    finishedAt: new Date(),
    ...(executionError ? { error: executionError } : {}),
  });

  await updatePlanStatusRecord(
    planId,
    finalStatus === "succeeded"
      ? detail.plan.steps.some((step) => step.reversible !== "non_reversible")
        ? "rollback_available"
        : "succeeded"
      : "failed",
  );

  await appendPlanAudit(planId, detail.plan.orgId, "execution.finished", {
    executionId: execution.id,
    status: finalStatus,
  });

  return updatedExecution;
}

export async function prepareExecutionRun(planId: string) {
  const detail = await assertPlanExecutable(planId);
  if (!detail) {
    return undefined;
  }

  await updatePlanStatusRecord(planId, "executing");
  await appendPlanAudit(planId, detail.plan.orgId, "execution.started", {
    planHash: detail.plan.planHash,
    mode: "temporal_worker",
  });

  const execution = await createExecution({
    planId,
    workflowId: `plan-execution-pending-${randomUUID()}`,
    runNumber: detail.executions.length + 1,
  });

  return {
    executionId: execution.id,
    planId,
    planHash: detail.plan.planHash,
    stepIds: detail.plan.steps.map((step) => step.id),
  };
}

export async function bindExecutionWorkflow(input: {
  executionId: string;
  workflowId: string;
}) {
  return updateExecutionStatus({
    executionId: input.executionId,
    status: "executing",
    workflowId: input.workflowId,
  });
}

export async function executeExecutionStep(input: { executionId: string; stepId: string; attempt: number }) {
  const execution = await getExecution(input.executionId);
  if (!execution) {
    return undefined;
  }

  const detail = await getPlanDetail(execution.planId);
  if (!detail) {
    return undefined;
  }

  const step = detail.plan.steps.find((candidate) => candidate.id === input.stepId);
  if (!step) {
    return undefined;
  }

  await appendPlanAudit(detail.plan.id, detail.plan.orgId, "step.started", {
    executionId: execution.id,
    stepId: step.id,
    kind: step.kind,
    attempt: input.attempt,
  });

  try {
    const adapter = getAdapterForStep(step);
    const result = await adapter.execute(step, await buildAdapterContext(detail.plan, step));

    await createExecutionStep({
      executionId: execution.id,
      actionStepId: step.id,
      attempt: input.attempt,
      status: "succeeded",
      ...(result.providerRequestId ? { providerRequestId: result.providerRequestId } : {}),
      providerResponseExcerpt: result.summary,
      ...(result.beforeSnapshot ? { beforeSnapshot: result.beforeSnapshot } : {}),
      ...(result.afterSnapshot ? { afterSnapshot: result.afterSnapshot } : {}),
    });

    await persistExecutionArtifacts({
      orgId: detail.plan.orgId,
      executionId: execution.id,
      stepId: step.id,
      attempt: input.attempt,
      status: "succeeded",
      resultSummary: result.summary,
      ...(result.beforeSnapshot ? { beforeSnapshot: result.beforeSnapshot } : {}),
      ...(result.afterSnapshot ? { afterSnapshot: result.afterSnapshot } : {}),
      ...(result.artifacts ? { adapterArtifacts: result.artifacts } : {}),
    });

    await appendPlanAudit(detail.plan.id, detail.plan.orgId, "step.succeeded", {
      executionId: execution.id,
      stepId: step.id,
      summary: result.summary,
      attempt: input.attempt,
    });

    return {
      status: "succeeded" as const,
      stepId: step.id,
      attempt: input.attempt,
    };
  } catch (error) {
    const executionError = {
      message: error instanceof Error ? error.message : "Unknown execution error",
    };

    await createExecutionStep({
      executionId: execution.id,
      actionStepId: step.id,
      attempt: input.attempt,
      status: "failed",
      error: executionError,
    });

    await persistExecutionArtifacts({
      orgId: detail.plan.orgId,
      executionId: execution.id,
      stepId: step.id,
      attempt: input.attempt,
      status: "failed",
      resultSummary: executionError.message,
      error: executionError,
    });

    await appendPlanAudit(detail.plan.id, detail.plan.orgId, "step.failed", {
      executionId: execution.id,
      stepId: step.id,
      error: executionError,
      attempt: input.attempt,
    });

    return {
      status: "failed" as const,
      stepId: step.id,
      attempt: input.attempt,
      error: executionError,
      retryable: isRetryableExecutionError(error),
    };
  }
}

export async function finishExecutionRun(input: {
  executionId: string;
  status: "succeeded" | "failed";
  error?: Record<string, unknown>;
}) {
  const execution = await getExecution(input.executionId);
  if (!execution) {
    return undefined;
  }

  const detail = await getPlanDetail(execution.planId);
  if (!detail) {
    return undefined;
  }

  const updatedExecution = await updateExecutionStatus({
    executionId: input.executionId,
    status: input.status,
    finishedAt: new Date(),
    ...(input.error ? { error: input.error } : {}),
  });

  await updatePlanStatusRecord(
    detail.plan.id,
    input.status === "succeeded"
      ? detail.plan.steps.some((step) => step.reversible !== "non_reversible")
        ? "rollback_available"
        : "succeeded"
      : "failed",
  );

  await appendPlanAudit(detail.plan.id, detail.plan.orgId, "execution.finished", {
    executionId: input.executionId,
    status: input.status,
  });

  return updatedExecution;
}

export async function executePlan(planId: string) {
  const prepared = await prepareExecutionRun(planId);
  if (!prepared) {
    return undefined;
  }

  const client = await getTemporalClient();
  const workflowId = `plan-execution-${prepared.executionId}`;
  const handle = await client.workflow.start("PlanExecutionWorkflow", {
    args: [{ executionId: prepared.executionId, stepIds: prepared.stepIds }],
    taskQueue: apiEnv.TEMPORAL_TASK_QUEUE,
    workflowId,
  });

  await bindExecutionWorkflow({
    executionId: prepared.executionId,
    workflowId,
  });

  return {
    executionId: prepared.executionId,
    workflowId: handle.workflowId,
    runId: handle.firstExecutionRunId,
    status: "queued" as const,
  };
}

export async function rollbackExecutionInline(executionId: string) {
  const execution = await getExecution(executionId);
  if (!execution) {
    return undefined;
  }

  const detail = await getPlanDetail(execution.planId);
  if (!detail) {
    return undefined;
  }

  await appendPlanAudit(detail.plan.id, detail.plan.orgId, "rollback.requested", {
    executionId,
  });
  await appendPlanAudit(detail.plan.id, detail.plan.orgId, "rollback.started", {
    executionId,
  });

  for (const step of [...detail.plan.steps].reverse()) {
    if (step.reversible === "non_reversible") {
      continue;
    }

    const adapter = getAdapterForStep(step);
    const executionStep = execution.steps.find((candidate) => candidate.actionStepId === step.id);
    if (!adapter.compensate || !executionStep) {
      continue;
    }

    const executionResult = {
      ok: true as const,
      summary: executionStep.providerResponseExcerpt ?? "rollback",
      ...(executionStep.beforeSnapshot ? { beforeSnapshot: executionStep.beforeSnapshot } : {}),
      ...(executionStep.afterSnapshot ? { afterSnapshot: executionStep.afterSnapshot } : {}),
    };

    await adapter.compensate(step, executionResult, await buildAdapterContext(detail.plan, step));
  }

  await updatePlanStatusRecord(detail.plan.id, "rolled_back");
  await appendPlanAudit(detail.plan.id, detail.plan.orgId, "rollback.succeeded", {
    executionId,
  });

  return {
    executionId,
    status: "rolled_back",
  };
}

export async function prepareRollbackRun(executionId: string) {
  const execution = await getExecution(executionId);
  if (!execution) {
    return undefined;
  }

  const detail = await getPlanDetail(execution.planId);
  if (!detail) {
    return undefined;
  }

  await appendPlanAudit(detail.plan.id, detail.plan.orgId, "rollback.requested", {
    executionId,
    mode: "temporal_worker",
  });
  await appendPlanAudit(detail.plan.id, detail.plan.orgId, "rollback.started", {
    executionId,
  });

  return {
    executionId,
    stepIds: [...detail.plan.steps]
      .reverse()
      .filter((step) => step.reversible !== "non_reversible")
      .map((step) => step.id),
  };
}

export async function rollbackExecutionStep(input: { executionId: string; stepId: string }) {
  const execution = await getExecution(input.executionId);
  if (!execution) {
    return undefined;
  }

  const detail = await getPlanDetail(execution.planId);
  if (!detail) {
    return undefined;
  }

  const step = detail.plan.steps.find((candidate) => candidate.id === input.stepId);
  if (!step) {
    return undefined;
  }

  const adapter = getAdapterForStep(step);
  const executionStep = execution.steps.find((candidate) => candidate.actionStepId === step.id);
  if (!adapter.compensate || !executionStep) {
    return {
      status: "skipped" as const,
      stepId: step.id,
    };
  }

  const executionResult = {
    ok: true as const,
    summary: executionStep.providerResponseExcerpt ?? "rollback",
    ...(executionStep.beforeSnapshot ? { beforeSnapshot: executionStep.beforeSnapshot } : {}),
    ...(executionStep.afterSnapshot ? { afterSnapshot: executionStep.afterSnapshot } : {}),
  };

  await adapter.compensate(step, executionResult, await buildAdapterContext(detail.plan, step));

  return {
    status: "rolled_back" as const,
    stepId: step.id,
  };
}

export async function finishRollbackRun(input: { executionId: string; status: "rolled_back" | "rollback_failed" }) {
  const execution = await getExecution(input.executionId);
  if (!execution) {
    return undefined;
  }

  const detail = await getPlanDetail(execution.planId);
  if (!detail) {
    return undefined;
  }

  await updatePlanStatusRecord(detail.plan.id, input.status);
  await appendPlanAudit(
    detail.plan.id,
    detail.plan.orgId,
    input.status === "rolled_back" ? "rollback.succeeded" : "rollback.failed",
    {
      executionId: input.executionId,
    },
  );

  return {
    executionId: input.executionId,
    status: input.status,
  };
}

export async function rollbackExecution(executionId: string) {
  const execution = await getExecution(executionId);
  if (!execution) {
    return undefined;
  }

  const detail = await getPlanDetail(execution.planId);
  if (!detail) {
    return undefined;
  }

  const client = await getTemporalClient();
  const workflowId = `plan-rollback-${executionId}`;
  const handle = await client.workflow.start("PlanRollbackWorkflow", {
    args: [{ executionId }],
    taskQueue: apiEnv.TEMPORAL_TASK_QUEUE,
    workflowId,
  });

  return {
    workflowId: handle.workflowId,
    runId: handle.firstExecutionRunId,
    status: "queued" as const,
    executionId,
  };
}

export async function evaluatePlanPolicy(planId: string) {
  const detail = await getPlanDetail(planId);
  if (!detail) {
    return undefined;
  }

  const risk = scorePlanRisk(detail.plan, {
    allowedBrowserDomains,
    isFirstConnectorUse: false,
  });
  const policy = await evaluatePolicy(
    detail.plan,
    risk,
    { id: detail.plan.orgId, plan: "starter" },
    ["operator"],
    ["typed-plan"],
  );

  await appendPlanAudit(planId, detail.plan.orgId, "plan.policy_decided", {
    decision: policy.decision,
    reasons: policy.reasons,
    riskScore: risk.score,
  });

  return {
    risk,
    policy,
  };
}

export async function getExecutionById(executionId: string) {
  const execution = await getExecution(executionId);
  if (!execution) {
    return undefined;
  }

  const detail = await getPlanDetail(execution.planId);
  if (!detail) {
    return undefined;
  }

  const artifacts = await listArtifactsByExecution(executionId);
  const rollbackAudit = detail.audit.filter((event) => {
    const payloadExecutionId = typeof event.payload["executionId"] === "string" ? event.payload["executionId"] : undefined;
    return payloadExecutionId === executionId && event.eventType.startsWith("rollback.");
  });

  const steps = detail.plan.steps.map((step) => ({
    actionStepId: step.id,
    stepIndex: step.index,
    kind: step.kind,
    connectorId: step.connectorId,
    reversible: step.reversible,
    attempts: execution.steps
      .filter((candidate) => candidate.actionStepId === step.id)
      .sort((left, right) => left.attempt - right.attempt),
  }));

  return {
    execution,
    plan: {
      id: detail.plan.id,
      goal: detail.plan.goal,
      planHash: detail.plan.planHash,
      status: detail.plan.status,
      riskScore: detail.plan.riskScore,
      riskLevel: detail.plan.riskLevel,
      actor: detail.plan.actor,
      approvalRequired: detail.plan.approvalRequired,
    },
    steps,
    artifacts,
    rollback: {
      available: detail.plan.status === "rollback_available" || detail.plan.status === "rolled_back",
      status: detail.plan.status,
      events: rollbackAudit,
    },
    audit: detail.audit.filter((event) => {
      const payloadExecutionId = typeof event.payload["executionId"] === "string" ? event.payload["executionId"] : undefined;
      return payloadExecutionId === executionId || event.entityType === "execution";
    }),
  };
}

export async function getAuditFeed() {
  return listAuditEvents();
}

export async function getAuditForEntity(entityType: string, entityId: string) {
  return getAuditByEntity(entityType, entityId);
}
