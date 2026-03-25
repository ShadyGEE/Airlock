import { workerEnv } from "./env.js";
import { withSpan } from "@airlock/observability";

async function internalPost<T>(path: string, body: Record<string, unknown>) {
  return withSpan(
    "worker.internal_post",
    {
      "airlock.internal.path": path,
    },
    async () => {
      const response = await fetch(`${workerEnv.API_INTERNAL_URL}${path}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${workerEnv.AIRLOCK_INTERNAL_TOKEN}`,
        },
        body: JSON.stringify(body),
      });

      const payload = (await response.json()) as { data?: T; error?: { message?: string } };
      if (!response.ok || payload.data === undefined) {
        throw new Error(payload.error?.message ?? `Worker activity failed for ${path}`);
      }

      return payload.data;
    },
  );
}

export async function executePlanInlineActivity(input: { planId: string }) {
  return internalPost("/internal/workflows/execute-plan", input);
}

export async function rollbackExecutionInlineActivity(input: { executionId: string }) {
  return internalPost("/internal/workflows/rollback-execution", input);
}

export async function prepareExecutionActivity(input: { planId: string }) {
  return internalPost<{
    executionId: string;
    planId: string;
    planHash: string;
    stepIds: string[];
  }>("/internal/workflows/prepare-execution", input);
}

export async function bindExecutionActivity(input: { executionId: string; workflowId: string }) {
  return internalPost("/internal/workflows/bind-execution", input);
}

export async function executeStepActivity(input: { executionId: string; stepId: string; attempt: number }) {
  return internalPost<{
    status: "succeeded" | "failed";
    stepId: string;
    attempt: number;
    error?: Record<string, unknown>;
    retryable?: boolean;
  }>("/internal/workflows/execute-step", input);
}

export async function finishExecutionActivity(input: {
  executionId: string;
  status: "succeeded" | "failed";
  error?: Record<string, unknown>;
}) {
  return internalPost("/internal/workflows/finish-execution", input);
}

export async function prepareRollbackActivity(input: { executionId: string }) {
  return internalPost<{
    executionId: string;
    stepIds: string[];
  }>("/internal/workflows/prepare-rollback", input);
}

export async function rollbackStepActivity(input: { executionId: string; stepId: string }) {
  return internalPost<{
    status: "rolled_back" | "skipped";
    stepId: string;
  }>("/internal/workflows/rollback-step", input);
}

export async function finishRollbackActivity(input: {
  executionId: string;
  status: "rolled_back" | "rollback_failed";
}) {
  return internalPost("/internal/workflows/finish-rollback", input);
}
