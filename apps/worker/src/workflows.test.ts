import { beforeEach, describe, expect, it, vi } from "vitest";

const executePlanInlineActivity = vi.fn();
const rollbackExecutionInlineActivity = vi.fn();
const prepareExecutionActivity = vi.fn();
const bindExecutionActivity = vi.fn();
const executeStepActivity = vi.fn();
const finishExecutionActivity = vi.fn();
const prepareRollbackActivity = vi.fn();
const rollbackStepActivity = vi.fn();
const finishRollbackActivity = vi.fn();
const sleep = vi.fn();
const workflowInfo = vi.fn();

vi.mock("@temporalio/workflow", () => ({
  proxyActivities: vi.fn(() => ({
    executePlanInlineActivity,
    rollbackExecutionInlineActivity,
    prepareExecutionActivity,
    bindExecutionActivity,
    executeStepActivity,
    finishExecutionActivity,
    prepareRollbackActivity,
    rollbackStepActivity,
    finishRollbackActivity,
  })),
  sleep,
  workflowInfo,
}));

describe("worker workflows", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    workflowInfo.mockReturnValue({
      workflowId: "workflow-123",
    });
    bindExecutionActivity.mockResolvedValue(undefined);
    finishExecutionActivity.mockResolvedValue(undefined);
    prepareRollbackActivity.mockResolvedValue({
      executionId: "execution-1",
      stepIds: ["step-2", "step-1"],
    });
    finishRollbackActivity.mockResolvedValue(undefined);
    sleep.mockResolvedValue(undefined);
  });

  it("retries a transient execution step and then succeeds", async () => {
    executeStepActivity
      .mockResolvedValueOnce({
        status: "failed",
        stepId: "step-1",
        attempt: 1,
        retryable: true,
        error: {
          message: "temporary network timeout",
        },
      })
      .mockResolvedValueOnce({
        status: "succeeded",
        stepId: "step-1",
        attempt: 2,
      })
      .mockResolvedValueOnce({
        status: "succeeded",
        stepId: "step-2",
        attempt: 1,
      });

    const { PlanExecutionWorkflow } = await import("./workflows.js");
    const result = await PlanExecutionWorkflow({
      executionId: "execution-1",
      stepIds: ["step-1", "step-2"],
    });

    expect(bindExecutionActivity).toHaveBeenCalledWith({
      executionId: "execution-1",
      workflowId: "workflow-123",
    });
    expect(executeStepActivity).toHaveBeenNthCalledWith(1, {
      executionId: "execution-1",
      stepId: "step-1",
      attempt: 1,
    });
    expect(executeStepActivity).toHaveBeenNthCalledWith(2, {
      executionId: "execution-1",
      stepId: "step-1",
      attempt: 2,
    });
    expect(sleep).toHaveBeenCalledWith(2_000);
    expect(finishExecutionActivity).toHaveBeenCalledWith({
      executionId: "execution-1",
      status: "succeeded",
    });
    expect(result).toEqual({
      executionId: "execution-1",
      status: "succeeded",
    });
  });

  it("fails execution immediately on a non-retryable step error", async () => {
    executeStepActivity.mockResolvedValue({
      status: "failed",
      stepId: "step-1",
      attempt: 1,
      retryable: false,
      error: {
        message: "policy denied provider action",
      },
    });

    const { PlanExecutionWorkflow } = await import("./workflows.js");
    const result = await PlanExecutionWorkflow({
      executionId: "execution-2",
      stepIds: ["step-1", "step-2"],
    });

    expect(executeStepActivity).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
    expect(finishExecutionActivity).toHaveBeenCalledWith({
      executionId: "execution-2",
      status: "failed",
      error: {
        message: "policy denied provider action",
      },
    });
    expect(result).toEqual({
      executionId: "execution-2",
      status: "failed",
      failedStepId: "step-1",
      failedAttempt: 1,
    });
  });

  it("stops after max retries when a step keeps failing transiently", async () => {
    executeStepActivity
      .mockResolvedValueOnce({
        status: "failed",
        stepId: "step-1",
        attempt: 1,
        retryable: true,
        error: { message: "timeout 1" },
      })
      .mockResolvedValueOnce({
        status: "failed",
        stepId: "step-1",
        attempt: 2,
        retryable: true,
        error: { message: "timeout 2" },
      })
      .mockResolvedValueOnce({
        status: "failed",
        stepId: "step-1",
        attempt: 3,
        retryable: true,
        error: { message: "timeout 3" },
      });

    const { PlanExecutionWorkflow } = await import("./workflows.js");
    const result = await PlanExecutionWorkflow({
      executionId: "execution-3",
      stepIds: ["step-1"],
    });

    expect(executeStepActivity).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(finishExecutionActivity).toHaveBeenCalledWith({
      executionId: "execution-3",
      status: "failed",
      error: { message: "timeout 3" },
    });
    expect(result).toEqual({
      executionId: "execution-3",
      status: "failed",
      failedStepId: "step-1",
      failedAttempt: 3,
    });
  });

  it("marks rollback as rolled_back after all compensations run", async () => {
    rollbackStepActivity
      .mockResolvedValueOnce({
        status: "rolled_back",
        stepId: "step-2",
      })
      .mockResolvedValueOnce({
        status: "skipped",
        stepId: "step-1",
      });

    const { PlanRollbackWorkflow } = await import("./workflows.js");
    const result = await PlanRollbackWorkflow({
      executionId: "execution-1",
    });

    expect(prepareRollbackActivity).toHaveBeenCalledWith({
      executionId: "execution-1",
    });
    expect(rollbackStepActivity).toHaveBeenNthCalledWith(1, {
      executionId: "execution-1",
      stepId: "step-2",
    });
    expect(rollbackStepActivity).toHaveBeenNthCalledWith(2, {
      executionId: "execution-1",
      stepId: "step-1",
    });
    expect(finishRollbackActivity).toHaveBeenCalledWith({
      executionId: "execution-1",
      status: "rolled_back",
    });
    expect(result).toEqual({
      executionId: "execution-1",
      status: "rolled_back",
    });
  });

  it("marks rollback_failed when a compensation throws", async () => {
    rollbackStepActivity.mockRejectedValue(new Error("compensation failed"));

    const { PlanRollbackWorkflow } = await import("./workflows.js");
    const result = await PlanRollbackWorkflow({
      executionId: "execution-4",
    });

    expect(finishRollbackActivity).toHaveBeenCalledWith({
      executionId: "execution-4",
      status: "rollback_failed",
    });
    expect(result).toEqual({
      executionId: "execution-4",
      status: "rollback_failed",
    });
  });
});
