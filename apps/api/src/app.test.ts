import { beforeEach, describe, expect, it, vi } from "vitest";

const validateSessionToken = vi.fn();
const queryRaw = vi.fn();

const createPlan = vi.fn();
const getPlans = vi.fn();
const validatePlan = vi.fn();
const simulatePlan = vi.fn();
const appendAuditForPlan = vi.fn();

const evaluatePlanPolicy = vi.fn();
const executePlan = vi.fn();
const getPlanDetailById = vi.fn();
const submitPlanForReview = vi.fn();
const approvePlan = vi.fn();
const createApprovalStepUpOptions = vi.fn();
const getApprovalById = vi.fn();
const listApprovalInbox = vi.fn();
const rejectPlan = vi.fn();
const verifyApprovalStepUp = vi.fn();
const getExecutionById = vi.fn();
const rollbackExecution = vi.fn();
const bindExecutionWorkflow = vi.fn();
const executeExecutionStep = vi.fn();
const executePlanInline = vi.fn();
const finishExecutionRun = vi.fn();
const finishRollbackRun = vi.fn();
const prepareExecutionRun = vi.fn();
const prepareRollbackRun = vi.fn();
const rollbackExecutionInline = vi.fn();
const rollbackExecutionStep = vi.fn();
const getAuditFeed = vi.fn();
const getAuditForEntity = vi.fn();
const beginLogin = vi.fn();
const logoutSession = vi.fn();
const generatePasskeyRegistrationOptions = vi.fn();
const verifyPasskeyRegistration = vi.fn();
const generatePasskeyAuthenticationOptions = vi.fn();
const verifyPasskeyAuthentication = vi.fn();
const beginConnectorOAuth = vi.fn();
const completeGoogleOAuth = vi.fn();
const completeSlackOAuth = vi.fn();
const createConnectorRecord = vi.fn();
const removeConnector = vi.fn();
const listConnectorInventory = vi.fn();
const activatePolicyVersionRecord = vi.fn();
const createPolicyRecord = vi.fn();
const createPolicyVersionRecord = vi.fn();
const listPolicyInventory = vi.fn();

vi.mock("./lib/prisma", () => ({
  prisma: {
    $queryRaw: queryRaw,
  },
}));

vi.mock("./services/auth-service", () => ({
  validateSessionToken,
  beginLogin,
  logoutSession,
  generatePasskeyRegistrationOptions,
  verifyPasskeyRegistration,
  generatePasskeyAuthenticationOptions,
  verifyPasskeyAuthentication,
}));

vi.mock("./services/plan-service", () => ({
  appendAuditForPlan,
  createPlan,
  getPlans,
  simulatePlan,
  validatePlan,
}));

vi.mock("./services/workflow-service", () => ({
  approvePlan,
  createApprovalStepUpOptions,
  evaluatePlanPolicy,
  executeExecutionStep,
  executePlan,
  executePlanInline,
  finishExecutionRun,
  finishRollbackRun,
  getApprovalById,
  getAuditFeed,
  getAuditForEntity,
  getExecutionById,
  getPlanDetailById,
  listApprovalInbox,
  prepareExecutionRun,
  prepareRollbackRun,
  rejectPlan,
  rollbackExecution,
  rollbackExecutionInline,
  rollbackExecutionStep,
  submitPlanForReview,
  bindExecutionWorkflow,
  verifyApprovalStepUp,
}));

vi.mock("./services/connectors-service", () => ({
  beginConnectorOAuth,
  completeGoogleOAuth,
  completeSlackOAuth,
  createConnectorRecord,
  listConnectorInventory,
  removeConnector,
}));

vi.mock("./services/policies-service", () => ({
  activatePolicyVersionRecord,
  createPolicyRecord,
  createPolicyVersionRecord,
  listPolicyInventory,
}));

describe("api app integration", () => {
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
    process.env["TEMPORAL_TASK_QUEUE"] = "airlock-test-queue";
    process.env["AIRLOCK_ADMIN_API_KEY"] = "admin-api-key-123456";
    process.env["AIRLOCK_OPERATOR_API_KEY"] = "operator-api-key-123456";
    process.env["AIRLOCK_APPROVER_API_KEY"] = "approver-api-key-123456";
    process.env["AIRLOCK_INTERNAL_TOKEN"] = "internal-token-123456";

    validateSessionToken.mockResolvedValue(null);
    queryRaw.mockResolvedValue([{ "?column?": 1 }]);
    getPlans.mockResolvedValue([]);
    listApprovalInbox.mockResolvedValue([]);
    listConnectorInventory.mockResolvedValue([]);
    listPolicyInventory.mockResolvedValue([]);
    getAuditFeed.mockResolvedValue([]);
  });

  it("submits a plan for review through the authenticated operator route", async () => {
    submitPlanForReview.mockResolvedValue({
      status: "awaiting_approval",
      approval: {
        id: "approval-1",
      },
    });

    const { createApp } = await import("./app.js");
    const app = createApp();

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/plans/plan-1/submit",
      headers: {
        authorization: "Bearer operator-api-key-123456",
        "x-airlock-org-id": "org-1",
      },
    });

    expect(response.statusCode).toBe(200);
    expect(submitPlanForReview).toHaveBeenCalledWith("plan-1");
    expect(response.json()).toEqual({
      data: {
        status: "awaiting_approval",
        approval: {
          id: "approval-1",
        },
      },
    });

    await app.close();
  });

  it("binds approval decisions to the authenticated approver instead of trusting request body identity", async () => {
    approvePlan.mockResolvedValue({
      id: "approval-1",
      decidedBy: "approver_api_key",
      decision: "approved",
    });

    const { createApp } = await import("./app.js");
    const app = createApp();

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/approvals/approval-1/approve",
      headers: {
        authorization: "Bearer approver-api-key-123456",
        "x-airlock-org-id": "org-1",
      },
      payload: {
        decidedBy: "spoofed-user",
        decisionNote: "Reviewed and approved.",
      },
    });

    expect(response.statusCode).toBe(200);
    expect(approvePlan).toHaveBeenCalledWith({
      approvalId: "approval-1",
      decidedBy: "approver_api_key",
      decisionNote: "Reviewed and approved.",
    });

    await app.close();
  });

  it("returns the structured execution-blocked envelope when execution cannot start", async () => {
    executePlan.mockRejectedValue(new Error("Approval is required before execution."));

    const { createApp } = await import("./app.js");
    const app = createApp();

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/plans/plan-1/execute",
      headers: {
        authorization: "Bearer operator-api-key-123456",
        "x-airlock-org-id": "org-1",
      },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({
      error: {
        code: "EXECUTION_BLOCKED",
        message: "Approval is required before execution.",
      },
    });

    await app.close();
  });

  it("starts rollback from the authenticated approver route", async () => {
    rollbackExecution.mockResolvedValue({
      executionId: "execution-1",
      workflowId: "plan-rollback-execution-1",
      runId: "run-rollback-1",
      status: "queued",
    });

    const { createApp } = await import("./app.js");
    const app = createApp();

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/executions/execution-1/rollback",
      headers: {
        authorization: "Bearer approver-api-key-123456",
        "x-airlock-org-id": "org-1",
      },
    });

    expect(response.statusCode).toBe(200);
    expect(rollbackExecution).toHaveBeenCalledWith("execution-1");
    expect(response.json()).toEqual({
      data: {
        executionId: "execution-1",
        workflowId: "plan-rollback-execution-1",
        runId: "run-rollback-1",
        status: "queued",
      },
    });

    await app.close();
  });

  it("rejects protected routes when no auth is provided", async () => {
    const { createApp } = await import("./app.js");
    const app = createApp();

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/plans",
    });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({
      error: {
        code: "UNAUTHORIZED",
        message: "Authentication is required for this route.",
      },
    });

    await app.close();
  });
});
