import { beforeEach, describe, expect, it, vi } from "vitest";

const getTemporalClient = vi.fn();
const getPasskeyByCredentialId = vi.fn();
const getUserById = vi.fn();
const listPasskeysForUser = vi.fn();
const updatePasskeyCounter = vi.fn();
const appendAuditEventRecord = vi.fn();
const updatePlanStatusRecord = vi.fn();
const createArtifacts = vi.fn();
const createApproval = vi.fn();
const createApprovalChallenge = vi.fn();
const createExecution = vi.fn();
const createExecutionStep = vi.fn();
const decideApproval = vi.fn();
const consumeApprovalChallenge = vi.fn();
const getApproval = vi.fn();
const getAuditEventsForEntity = vi.fn();
const getExecution = vi.fn();
const getLatestValidApproval = vi.fn();
const getPlanDetail = vi.fn();
const listApprovals = vi.fn();
const listAuditEvents = vi.fn();
const listArtifactsByExecution = vi.fn();
const markApprovalStepUpVerified = vi.fn();
const updateExecutionStatus = vi.fn();
const buildAdapterContext = vi.fn();
const getAdapterForStep = vi.fn();
const scorePlanRisk = vi.fn();
const evaluatePolicy = vi.fn();

vi.mock("../lib/temporal", () => ({
  getTemporalClient,
}));

vi.mock("../repositories/auth-repository", () => ({
  getPasskeyByCredentialId,
  getUserById,
  listPasskeysForUser,
  updatePasskeyCounter,
}));

vi.mock("../repositories/plan-repository", () => ({
  appendAuditEventRecord,
  updatePlanStatusRecord,
}));

vi.mock("../repositories/workflow-repository", () => ({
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
  updateExecutionStatus,
}));

vi.mock("./adapter-runtime-service", () => ({
  buildAdapterContext,
  getAdapterForStep,
}));

vi.mock("@airlock/policy", () => ({
  scorePlanRisk,
  evaluatePolicy,
}));

describe("workflow-service execution safety", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();

    process.env["NODE_ENV"] = "test";
    process.env["SESSION_SECRET"] = "test-session-secret-1234";
    process.env["ENCRYPTION_MASTER_KEY"] = "test-master-key";
    process.env["DATABASE_URL"] = "postgresql://postgres:postgres@localhost:5432/airlock";
    process.env["API_BASE_URL"] = "http://localhost:4000";
    process.env["BASE_URL"] = "http://localhost:3000";
    process.env["BROWSER_RUNNER_URL"] = "http://localhost:4010";
    process.env["WEBAUTHN_ORIGIN"] = "http://localhost:3000";
    process.env["AIRLOCK_INTERNAL_TOKEN"] = "test-internal-token-1234";
    process.env["TEMPORAL_TASK_QUEUE"] = "airlock-test-queue";

    getAuditEventsForEntity.mockResolvedValue([]);
    appendAuditEventRecord.mockResolvedValue(undefined);
    updatePlanStatusRecord.mockResolvedValue(undefined);
    createExecution.mockResolvedValue({
      id: "execution-1",
      planId: "plan-1",
    });
    updateExecutionStatus.mockResolvedValue({
      id: "execution-1",
      workflowId: "plan-execution-execution-1",
      status: "executing",
    });
    getTemporalClient.mockResolvedValue({
      workflow: {
        start: vi.fn().mockResolvedValue({
          workflowId: "plan-execution-execution-1",
          firstExecutionRunId: "run-1",
        }),
      },
    });
  });

  it("blocks execution when approval is still required but missing", async () => {
    getPlanDetail.mockResolvedValue({
      plan: {
        id: "plan-1",
        orgId: "org-1",
        planHash: "hash-1",
        status: "awaiting_approval",
        policyDecision: "require_approval",
        approvalRequired: true,
        goal: "Send external email",
        riskScore: 65,
        riskLevel: "high",
        actor: { type: "agent", id: "agent-1", displayName: "Agent" },
        steps: [
          {
            id: "step-1",
            index: 0,
            kind: "gmail.send_email",
            connectorId: "connector-1",
            reversible: "non_reversible",
          },
        ],
      },
      approvals: [],
      executions: [],
      audit: [],
    });
    getLatestValidApproval.mockResolvedValue(undefined);

    const service = await import("./workflow-service");

    await expect(service.executePlan("plan-1")).rejects.toThrow("Approval is required before execution.");
    expect(createExecution).not.toHaveBeenCalled();
    expect(getTemporalClient).not.toHaveBeenCalled();
  });

  it("blocks execution when policy has already decided to block the plan", async () => {
    getPlanDetail.mockResolvedValue({
      plan: {
        id: "plan-2",
        orgId: "org-1",
        planHash: "hash-2",
        status: "blocked",
        policyDecision: "block",
        approvalRequired: false,
        goal: "Submit an unsafe browser form",
        riskScore: 92,
        riskLevel: "critical",
        actor: { type: "agent", id: "agent-1", displayName: "Agent" },
        steps: [],
      },
      approvals: [],
      executions: [],
      audit: [],
    });

    const service = await import("./workflow-service");

    await expect(service.executePlan("plan-2")).rejects.toThrow("Blocked plans cannot be executed.");
    expect(createExecution).not.toHaveBeenCalled();
  });

  it("queues a Temporal workflow once approval requirements are satisfied", async () => {
    getPlanDetail.mockResolvedValue({
      plan: {
        id: "plan-3",
        orgId: "org-1",
        planHash: "hash-3",
        status: "ready",
        policyDecision: "require_approval",
        approvalRequired: true,
        goal: "Post an approved Slack update",
        riskScore: 44,
        riskLevel: "medium",
        actor: { type: "agent", id: "agent-1", displayName: "Agent" },
        steps: [
          {
            id: "step-1",
            index: 0,
            kind: "slack.post_message",
            connectorId: "connector-1",
            reversible: "reversible",
          },
        ],
      },
      approvals: [
        {
          id: "approval-1",
        },
      ],
      executions: [],
      audit: [],
    });
    getLatestValidApproval.mockResolvedValue({
      id: "approval-1",
      stepUpRequired: false,
      stepUpVerified: true,
    });

    const service = await import("./workflow-service");
    const queued = await service.executePlan("plan-3");

    expect(createExecution).toHaveBeenCalledWith({
      planId: "plan-3",
      workflowId: expect.stringMatching(/^plan-execution-pending-/),
      runNumber: 1,
    });
    expect(queued).toMatchObject({
      executionId: "execution-1",
      workflowId: "plan-execution-execution-1",
      runId: "run-1",
      status: "queued",
    });
    expect(updateExecutionStatus).toHaveBeenCalledWith({
      executionId: "execution-1",
      status: "executing",
      workflowId: "plan-execution-execution-1",
    });
  });

  it("blocks execution when a high-risk approval has not completed step-up verification", async () => {
    getPlanDetail.mockResolvedValue({
      plan: {
        id: "plan-4",
        orgId: "org-1",
        planHash: "hash-4",
        status: "awaiting_approval",
        policyDecision: "require_approval",
        approvalRequired: true,
        goal: "Send a high-risk external email",
        riskScore: 81,
        riskLevel: "critical",
        actor: { type: "agent", id: "agent-1", displayName: "Agent" },
        steps: [
          {
            id: "step-1",
            index: 0,
            kind: "gmail.send_email",
            connectorId: "connector-1",
            reversible: "non_reversible",
          },
        ],
      },
      approvals: [],
      executions: [],
      audit: [],
    });
    getLatestValidApproval.mockResolvedValue({
      id: "approval-2",
      stepUpRequired: true,
      stepUpVerified: false,
    });

    const service = await import("./workflow-service");

    await expect(service.executePlan("plan-4")).rejects.toThrow(
      "Step-up verification is required before execution.",
    );
    expect(createExecution).not.toHaveBeenCalled();
  });

  it("marks transient execution failures as retryable and persists failure artifacts", async () => {
    getExecution.mockResolvedValue({
      id: "execution-2",
      planId: "plan-5",
      steps: [],
    });
    getPlanDetail.mockResolvedValue({
      plan: {
        id: "plan-5",
        orgId: "org-1",
        planHash: "hash-5",
        status: "executing",
        policyDecision: "allow",
        approvalRequired: false,
        goal: "Archive inbox threads",
        riskScore: 18,
        riskLevel: "low",
        actor: { type: "agent", id: "agent-1", displayName: "Agent" },
        steps: [
          {
            id: "step-1",
            index: 0,
            kind: "gmail.archive_threads",
            connectorId: "connector-1",
            reversible: "reversible",
          },
        ],
      },
      approvals: [],
      executions: [],
      audit: [],
    });
    buildAdapterContext.mockResolvedValue({
      planId: "plan-5",
      stepId: "step-1",
    });
    getAdapterForStep.mockReturnValue({
      execute: vi.fn().mockRejectedValue(new Error("network timeout while reaching provider")),
    });

    const service = await import("./workflow-service");
    const result = await service.executeExecutionStep({
      executionId: "execution-2",
      stepId: "step-1",
      attempt: 2,
    });

    expect(result).toMatchObject({
      status: "failed",
      stepId: "step-1",
      attempt: 2,
      retryable: true,
      error: {
        message: "network timeout while reaching provider",
      },
    });
    expect(createExecutionStep).toHaveBeenCalledWith({
      executionId: "execution-2",
      actionStepId: "step-1",
      attempt: 2,
      status: "failed",
      error: {
        message: "network timeout while reaching provider",
      },
    });
    expect(createArtifacts).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          organizationId: "org-1",
          objectKey: "executions/execution-2/steps/step-1/attempt-2/summary.json",
        }),
        expect.objectContaining({
          organizationId: "org-1",
          objectKey: "executions/execution-2/steps/step-1/attempt-2/error.json",
        }),
      ]),
    );
  });

  it("compensates reversible steps during rollback when a prior execution result exists", async () => {
    const compensate = vi.fn().mockResolvedValue({
      ok: true,
      summary: "Restored prior labels.",
    });

    getExecution.mockResolvedValue({
      id: "execution-3",
      planId: "plan-6",
      steps: [
        {
          actionStepId: "step-1",
          providerResponseExcerpt: "Archived 1 thread",
          beforeSnapshot: { archived: false },
          afterSnapshot: { archived: true },
        },
      ],
    });
    getPlanDetail.mockResolvedValue({
      plan: {
        id: "plan-6",
        orgId: "org-1",
        planHash: "hash-6",
        status: "rollback_available",
        policyDecision: "allow",
        approvalRequired: false,
        goal: "Archive inbox threads",
        riskScore: 18,
        riskLevel: "low",
        actor: { type: "agent", id: "agent-1", displayName: "Agent" },
        steps: [
          {
            id: "step-1",
            index: 0,
            kind: "gmail.archive_threads",
            connectorId: "connector-1",
            reversible: "reversible",
          },
        ],
      },
      approvals: [],
      executions: [],
      audit: [],
    });
    buildAdapterContext.mockResolvedValue({
      planId: "plan-6",
      stepId: "step-1",
    });
    getAdapterForStep.mockReturnValue({
      compensate,
    });

    const service = await import("./workflow-service");
    const result = await service.rollbackExecutionStep({
      executionId: "execution-3",
      stepId: "step-1",
    });

    expect(result).toEqual({
      status: "rolled_back",
      stepId: "step-1",
    });
    expect(compensate).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "step-1",
      }),
      expect.objectContaining({
        summary: "Archived 1 thread",
        beforeSnapshot: { archived: false },
        afterSnapshot: { archived: true },
      }),
      expect.objectContaining({
        planId: "plan-6",
        stepId: "step-1",
      }),
    );
  });
});
