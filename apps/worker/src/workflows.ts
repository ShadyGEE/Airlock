import { proxyActivities, sleep, workflowInfo } from "@temporalio/workflow";

const maxStepAttempts = 3;
const retryDelayMs = 2_000;

const activities = proxyActivities<{
  executePlanInlineActivity(input: { planId: string }): Promise<unknown>;
  rollbackExecutionInlineActivity(input: { executionId: string }): Promise<unknown>;
  prepareExecutionActivity(input: {
    planId: string;
  }): Promise<{ executionId: string; planId: string; planHash: string; stepIds: string[] }>;
  bindExecutionActivity(input: { executionId: string; workflowId: string }): Promise<unknown>;
  executeStepActivity(input: {
    executionId: string;
    stepId: string;
    attempt: number;
  }): Promise<{
    status: "succeeded" | "failed";
    stepId: string;
    attempt: number;
    error?: Record<string, unknown>;
    retryable?: boolean;
  }>;
  finishExecutionActivity(input: {
    executionId: string;
    status: "succeeded" | "failed";
    error?: Record<string, unknown>;
  }): Promise<unknown>;
  prepareRollbackActivity(input: {
    executionId: string;
  }): Promise<{ executionId: string; stepIds: string[] }>;
  rollbackStepActivity(input: {
    executionId: string;
    stepId: string;
  }): Promise<{ status: "rolled_back" | "skipped"; stepId: string }>;
  finishRollbackActivity(input: {
    executionId: string;
    status: "rolled_back" | "rollback_failed";
  }): Promise<unknown>;
}>({
  startToCloseTimeout: "10 minutes",
});

export async function PlanExecutionWorkflow(input: { executionId: string; stepIds: string[] }) {
  await activities.bindExecutionActivity({
    executionId: input.executionId,
    workflowId: workflowInfo().workflowId,
  });

  for (const stepId of input.stepIds) {
    let lastError: Record<string, unknown> | undefined;

    for (let attempt = 1; attempt <= maxStepAttempts; attempt += 1) {
      const result = await activities.executeStepActivity({
        executionId: input.executionId,
        stepId,
        attempt,
      });

      if (result.status === "succeeded") {
        lastError = undefined;
        break;
      }

      lastError = result.error;

      if (!result.retryable || attempt === maxStepAttempts) {
        await activities.finishExecutionActivity({
          executionId: input.executionId,
          status: "failed",
          ...(result.error ? { error: result.error } : {}),
        });

        return {
          executionId: input.executionId,
          status: "failed" as const,
          failedStepId: stepId,
          failedAttempt: attempt,
        };
      }

      await sleep(retryDelayMs);
    }

    if (lastError) {
      await activities.finishExecutionActivity({
        executionId: input.executionId,
        status: "failed",
        error: lastError,
      });

      return {
        executionId: input.executionId,
        status: "failed" as const,
        failedStepId: stepId,
      };
    }
  }

  await activities.finishExecutionActivity({
    executionId: input.executionId,
    status: "succeeded",
  });

  return {
    executionId: input.executionId,
    status: "succeeded" as const,
  };
}

export async function PlanRollbackWorkflow(input: { executionId: string }) {
  const prepared = await activities.prepareRollbackActivity({
    executionId: input.executionId,
  });

  try {
    for (const stepId of prepared.stepIds) {
      await activities.rollbackStepActivity({
        executionId: input.executionId,
        stepId,
      });
    }

    await activities.finishRollbackActivity({
      executionId: input.executionId,
      status: "rolled_back",
    });

    return {
      executionId: input.executionId,
      status: "rolled_back" as const,
    };
  } catch {
    await activities.finishRollbackActivity({
      executionId: input.executionId,
      status: "rollback_failed",
    });

    return {
      executionId: input.executionId,
      status: "rollback_failed" as const,
    };
  }
}
