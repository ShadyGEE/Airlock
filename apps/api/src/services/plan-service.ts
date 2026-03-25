import {
  ActionPlanInputSchema,
  buildNormalizedPlan,
  createPlanSimulationRecord,
  type ActionPlan,
  type AuditEventPayload,
  type PlanSimulationRecord,
} from "@airlock/contracts";
import { buildAuditEntry } from "@airlock/audit";
import { createPlanHash } from "@airlock/crypto";
import { evaluatePolicy, scorePlanRisk } from "@airlock/policy";
import {
  appendAuditEventRecord,
  createPlanRecord,
  getPlanRecord,
  listPlanRecords,
  saveSimulationRecord,
  updatePlanStatusRecord,
} from "../repositories/plan-repository";
import { buildAdapterContext, getAdapterForStep } from "./adapter-runtime-service";

const allowedBrowserDomains = ["demo.airlock.local", "example.com"];

export async function createPlan(input: unknown) {
  const parsed = ActionPlanInputSchema.parse(input);
  const normalized = buildNormalizedPlan(parsed);
  const planHash = createPlanHash(normalized);
  const risk = scorePlanRisk(normalized, {
    allowedBrowserDomains,
    isFirstConnectorUse: true,
  });
  const policy = await evaluatePolicy(
    normalized,
    risk,
    { id: normalized.orgId, plan: "starter" },
    ["operator"],
    ["typed-plan"],
  );

  const plan: ActionPlan = {
    ...normalized,
    planHash,
    riskScore: risk.score,
    riskLevel: risk.level,
    policyDecision: policy.decision,
    approvalRequired: policy.decision === "require_approval",
    status:
      policy.decision === "block"
        ? "blocked"
        : policy.decision === "require_approval"
          ? "awaiting_approval"
          : "ready",
  };

  const createdAudit = buildAuditEntry({
    orgId: plan.orgId,
    entityType: "plan",
    entityId: plan.id,
    eventType: "plan.created",
    payload: {
      planHash: plan.planHash,
      riskScore: plan.riskScore,
      status: plan.status,
    },
  });

  await createPlanRecord(plan, createdAudit);

  return { plan, audit: createdAudit };
}

export async function getPlanById(planId: string): Promise<ActionPlan | undefined> {
  return (await getPlanRecord(planId))?.plan;
}

export async function getPlans(): Promise<ActionPlan[]> {
  return (await listPlanRecords()).map((record) => record.plan);
}

export async function validatePlan(planId: string): Promise<ActionPlan | undefined> {
  const record = await getPlanRecord(planId);
  if (!record) return undefined;

  for (const step of record.plan.steps) {
    const adapter = getAdapterForStep(step);
    await adapter.validate(step, await buildAdapterContext(record.plan, step));
  }

  return updatePlanStatusRecord(planId, "validated");
}

export async function simulatePlan(planId: string): Promise<PlanSimulationRecord | undefined> {
  const record = await getPlanRecord(planId);
  if (!record) return undefined;

  const stepResults = await Promise.all(
    record.plan.steps.map(async (step) => {
      const adapter = getAdapterForStep(step);
      return adapter.simulate(step, await buildAdapterContext(record.plan, step));
    }),
  );

  const simulation = createPlanSimulationRecord(planId, stepResults);
  await saveSimulationRecord(simulation);
  await updatePlanStatusRecord(planId, "simulated");
  return simulation;
}

export async function appendAuditForPlan(
  planId: string,
  eventType: AuditEventPayload["eventType"],
  payload: Record<string, unknown>,
) {
  const record = await getPlanRecord(planId);
  if (!record) return undefined;

  const previous = record.audit.at(-1);
  const next = buildAuditEntry({
    orgId: record.plan.orgId,
    entityType: "plan",
    entityId: planId,
    eventType,
    payload,
    ...(previous
      ? {
          previousHash: previous.hash,
          previousSequenceNo: previous.sequenceNo,
        }
      : {}),
  });

  await appendAuditEventRecord(next);
  return [...record.audit, next];
}
