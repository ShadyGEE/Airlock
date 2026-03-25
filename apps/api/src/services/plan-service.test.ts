import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ActionPlan,
  ActionPlanInput,
  AuditEventPayload,
  PlanSimulationRecord,
  SimulationResult,
} from "@airlock/contracts";

const scorePlanRisk = vi.fn();
const evaluatePolicy = vi.fn();
const createPlanRecord = vi.fn();
const getPlanRecord = vi.fn();
const listPlanRecords = vi.fn();
const saveSimulationRecord = vi.fn();
const updatePlanStatusRecord = vi.fn();
const appendAuditEventRecord = vi.fn();
const buildAdapterContext = vi.fn();
const getAdapterForStep = vi.fn();

vi.mock("@airlock/policy", () => ({
  scorePlanRisk,
  evaluatePolicy,
}));

vi.mock("../repositories/plan-repository", () => ({
  createPlanRecord,
  getPlanRecord,
  listPlanRecords,
  saveSimulationRecord,
  updatePlanStatusRecord,
  appendAuditEventRecord,
}));

vi.mock("./adapter-runtime-service", () => ({
  buildAdapterContext,
  getAdapterForStep,
}));

describe("plan-service", () => {
  let storedPlan: ActionPlan | undefined;
  let storedAudit: AuditEventPayload[] = [];
  let storedSimulation: PlanSimulationRecord | undefined;
  let lowRiskPlanFixture: ActionPlanInput;

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();

    storedPlan = undefined;
    storedAudit = [];
    storedSimulation = undefined;
    lowRiskPlanFixture = {
      actor: {
        type: "agent",
        id: "agent-demo-1",
        displayName: "Demo Agent",
      },
      source: {
        type: "agent_sdk",
        vendor: "openai",
        model: "gpt-5.4",
      },
      orgId: "org_demo",
      goal: "Create a draft follow-up email",
      steps: [
        {
          clientStepId: "step-1",
          kind: "gmail.create_draft",
          connectorId: "conn_gmail_demo",
          input: {
            recipients: ["teammate@example.internal"],
            subject: "Follow-up",
            body: "Checking in on the status of the review.",
          },
        },
      ],
    };

    scorePlanRisk.mockReturnValue({
      score: 18,
      level: "low",
      reasons: [{ code: "draft_create", message: "Draft creation is low risk", delta: 18 }],
      blastRadius: {
        connectors: ["conn_gmail_demo"],
        estimatedResourceCount: 1,
        externalDomains: [],
        destructiveStepCount: 0,
      },
    });
    evaluatePolicy.mockResolvedValue({
      decision: "allow",
      reasons: ["low-risk typed draft creation"],
      requiresStepUp: false,
    });

    createPlanRecord.mockImplementation(async (plan: ActionPlan, audit: AuditEventPayload) => {
      storedPlan = plan;
      storedAudit = [audit];
      return { plan, audit: [audit] };
    });
    getPlanRecord.mockImplementation(async () =>
      storedPlan
        ? {
            plan: storedPlan,
            audit: storedAudit,
            ...(storedSimulation ? { simulation: storedSimulation } : {}),
          }
        : undefined,
    );
    listPlanRecords.mockImplementation(async () =>
      storedPlan
        ? [
            {
              plan: storedPlan,
              audit: storedAudit,
            },
          ]
        : [],
    );
    updatePlanStatusRecord.mockImplementation(async (_planId: string, status: ActionPlan["status"]) => {
      if (!storedPlan) {
        throw new Error("Plan not found");
      }

      storedPlan = {
        ...storedPlan,
        status,
      };

      return storedPlan;
    });
    saveSimulationRecord.mockImplementation(async (simulation: PlanSimulationRecord) => {
      storedSimulation = simulation;
      return simulation;
    });

    buildAdapterContext.mockImplementation(async (plan: ActionPlan, step: ActionPlan["steps"][number]) => ({
      planId: plan.id,
      stepId: step.id,
    }));

    const adapter = {
      validate: vi.fn().mockResolvedValue({
        ok: true,
        warnings: [],
      }),
      simulate: vi.fn().mockImplementation(async (): Promise<SimulationResult> => ({
        summary: "Draft would be created for one internal recipient.",
        warnings: [],
        reversible: "reversible",
        blastRadius: {
          resourceCount: 1,
          externalDomains: [],
        },
        beforeSnapshot: {
          draftCount: 0,
        },
        predictedAfter: {
          draftCount: 1,
        },
        diff: [
          {
            path: "draftCount",
            before: 0,
            after: 1,
          },
        ],
        artifacts: [
          {
            type: "json",
            objectKey: "simulations/draft-preview.json",
          },
        ],
        freshnessTtlSeconds: 300,
      })),
    };

    getAdapterForStep.mockReturnValue(adapter);
  });

  it("creates, validates, and simulates a low-risk plan through the real service lifecycle", async () => {
    const service = await import("./plan-service");

    const created = await service.createPlan(lowRiskPlanFixture);
    expect(created.plan.status).toBe("ready");
    expect(created.plan.approvalRequired).toBe(false);
    expect(created.plan.planHash).toMatch(/^sha256:[a-f0-9]{64}$/);
    expect(createPlanRecord).toHaveBeenCalledTimes(1);

    const validated = await service.validatePlan(created.plan.id);
    expect(validated?.status).toBe("validated");
    expect(getAdapterForStep).toHaveBeenCalledTimes(created.plan.steps.length);
    expect(buildAdapterContext).toHaveBeenCalledTimes(created.plan.steps.length);

    const simulation = await service.simulatePlan(created.plan.id);
    expect(simulation?.summary).toContain("Draft would be created");
    expect(simulation?.reversible).toBe("reversible");
    expect(simulation?.steps).toHaveLength(1);
    expect(updatePlanStatusRecord).toHaveBeenLastCalledWith(created.plan.id, "simulated");
    expect(saveSimulationRecord).toHaveBeenCalledTimes(1);
  });

  it("marks high-risk plans as awaiting approval when policy requires review", async () => {
    scorePlanRisk.mockReturnValue({
      score: 72,
      level: "critical",
      reasons: [{ code: "send_external", message: "External send requires review", delta: 72 }],
      blastRadius: {
        connectors: ["conn_gmail_demo"],
        estimatedResourceCount: 1,
        externalDomains: ["example.com"],
        destructiveStepCount: 0,
      },
    });
    evaluatePolicy.mockResolvedValue({
      decision: "require_approval",
      reasons: ["external send requires approval"],
      requiresStepUp: true,
    });

    const service = await import("./plan-service");
    const created = await service.createPlan({
      ...lowRiskPlanFixture,
      goal: "Send an external status email",
      steps: [
        {
          ...lowRiskPlanFixture.steps[0],
          kind: "gmail.send_email",
          input: {
            recipients: ["outside@example.com"],
            subject: "Status",
            body: "Sent externally.",
          },
        },
      ],
    });

    expect(created.plan.status).toBe("awaiting_approval");
    expect(created.plan.approvalRequired).toBe(true);
    expect(created.plan.riskLevel).toBe("critical");
  });
});
