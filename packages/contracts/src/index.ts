import { randomUUID } from "node:crypto";
import { z } from "zod";

export const PlanStatusSchema = z.enum([
  "draft",
  "validated",
  "simulated",
  "ready",
  "awaiting_approval",
  "blocked",
  "executing",
  "succeeded",
  "failed",
  "partial_success",
  "rollback_available",
  "rolled_back",
  "rollback_failed",
]);

export const PolicyDecisionSchema = z.enum(["allow", "require_approval", "block"]);
export const RiskLevelSchema = z.enum(["low", "medium", "high", "critical"]);
export const ActorTypeSchema = z.enum(["user", "agent", "service"]);

export const StepKindSchema = z.enum([
  "gmail.search_threads",
  "gmail.get_thread",
  "gmail.create_draft",
  "gmail.send_email",
  "gmail.archive_threads",
  "gmail.add_labels",
  "gmail.remove_labels",
  "gmail.trash_threads",
  "gcal.list_events",
  "gcal.get_event",
  "gcal.create_event",
  "gcal.update_event",
  "gcal.delete_event",
  "slack.post_message",
  "slack.update_message",
  "slack.delete_message",
  "browser.navigate",
  "browser.extract",
  "browser.click",
  "browser.fill",
  "browser.submit",
  "browser.download",
  "browser.capture",
]);

export type PlanStatus = z.infer<typeof PlanStatusSchema>;
export type PolicyDecision = z.infer<typeof PolicyDecisionSchema>;
export type RiskLevel = z.infer<typeof RiskLevelSchema>;
export type ActorType = z.infer<typeof ActorTypeSchema>;
export type StepKind = z.infer<typeof StepKindSchema>;

export const JsonRecordSchema = z.record(z.string(), z.unknown());

export const ActorSchema = z.object({
  type: ActorTypeSchema,
  id: z.string().min(1),
  displayName: z.string().min(1),
});

export const SourceSchema = z.object({
  type: z.enum(["api", "web", "agent_sdk", "manual"]),
  vendor: z.string().min(1).optional(),
  model: z.string().min(1).optional(),
  sessionId: z.string().min(1).optional(),
  promptHash: z.string().min(1).optional(),
});

export const ActionStepInputSchema = z.object({
  clientStepId: z.string().min(1),
  kind: StepKindSchema,
  connectorId: z.string().min(1),
  target: JsonRecordSchema.optional(),
  input: JsonRecordSchema,
  preconditions: JsonRecordSchema.optional(),
  expectedDiff: JsonRecordSchema.optional(),
  labels: z.array(z.string().min(1)).optional(),
});

export const ActionPlanInputSchema = z.object({
  actor: ActorSchema,
  source: SourceSchema,
  orgId: z.string().min(1),
  goal: z.string().min(1),
  steps: z.array(ActionStepInputSchema).min(1),
  metadata: JsonRecordSchema.optional(),
});

export const StepStatusSchema = z.enum([
  "pending",
  "validated",
  "simulated",
  "ready",
  "executing",
  "succeeded",
  "failed",
]);

export const ReversibilitySchema = z.enum(["reversible", "compensatable", "non_reversible"]);

export type ActionPlanInput = z.infer<typeof ActionPlanInputSchema>;
export type StepStatus = z.infer<typeof StepStatusSchema>;
export type Reversibility = z.infer<typeof ReversibilitySchema>;

export interface ActionStep {
  id: string;
  planId: string;
  index: number;
  kind: StepKind;
  connectorId: string;
  provider: "gmail" | "gcal" | "slack" | "browser";
  input: Record<string, unknown>;
  preconditions: Record<string, unknown> | null;
  expectedDiff: Record<string, unknown> | null;
  idempotencyKey: string;
  reversible: Reversibility;
  compensatorKind?: string;
  status: StepStatus;
  labels?: string[];
}

export interface ActionPlan {
  id: string;
  orgId: string;
  actor: z.infer<typeof ActorSchema>;
  source: z.infer<typeof SourceSchema>;
  goal: string;
  status: PlanStatus;
  planHash: string;
  riskScore: number;
  riskLevel: RiskLevel;
  policyDecision: PolicyDecision;
  approvalRequired: boolean;
  createdAt: string;
  updatedAt: string;
  steps: ActionStep[];
  metadata?: Record<string, unknown>;
}

export interface RiskReason {
  code: string;
  message: string;
  delta: number;
}

export interface RiskAssessment {
  score: number;
  level: RiskLevel;
  reasons: RiskReason[];
  blastRadius: {
    connectors: string[];
    estimatedResourceCount: number;
    externalDomains: string[];
    destructiveStepCount: number;
  };
}

export interface PolicyEvaluationResult {
  decision: PolicyDecision;
  reasons: string[];
  requiresStepUp: boolean;
}

export interface SimulationArtifact {
  type: "html" | "json" | "screenshot" | "trace" | "text";
  objectKey: string;
}

export interface SimulationResult {
  summary: string;
  warnings: string[];
  reversible: Reversibility;
  blastRadius: {
    resourceCount: number;
    externalDomains: string[];
  };
  beforeSnapshot?: Record<string, unknown>;
  predictedAfter?: Record<string, unknown>;
  diff?: Array<{
    path: string;
    before: unknown;
    after: unknown;
  }>;
  artifacts?: SimulationArtifact[];
  freshnessTtlSeconds: number;
}

export interface PlanSimulationRecord {
  id: string;
  planId: string;
  summary: string;
  warnings: string[];
  blastRadius: {
    resourceCount: number;
    externalDomains: string[];
  };
  reversible: Reversibility;
  artifacts: SimulationArtifact[];
  freshnessTtlSeconds: number;
  steps: SimulationResult[];
  createdAt: string;
}

export interface AuditEventPayload {
  id: string;
  sequenceNo: number;
  orgId: string;
  entityType: "plan" | "approval" | "execution" | "connector";
  entityId: string;
  eventType:
    | "plan.created"
    | "plan.validated"
    | "plan.simulated"
    | "plan.policy_decided"
    | "approval.requested"
    | "approval.granted"
    | "approval.rejected"
    | "execution.started"
    | "step.started"
    | "step.succeeded"
    | "step.failed"
    | "execution.finished"
    | "rollback.requested"
    | "rollback.started"
    | "rollback.succeeded"
    | "rollback.failed";
  payload: Record<string, unknown>;
  occurredAt: string;
  prevHash: string | null;
  hash: string;
}

export const BrowserRunnerRequestSchema = z.object({
  stepKind: StepKindSchema.refine((value) => value.startsWith("browser.")),
  targetUrl: z.string().url(),
  locator: z
    .object({
      strategy: z.enum(["role", "label", "text", "test_id", "css"]),
      value: z.string().min(1),
    })
    .optional(),
  input: JsonRecordSchema,
});

export function inferProvider(kind: StepKind): ActionStep["provider"] {
  if (kind.startsWith("gmail.")) return "gmail";
  if (kind.startsWith("gcal.")) return "gcal";
  if (kind.startsWith("slack.")) return "slack";
  return "browser";
}

export function inferReversibility(kind: StepKind): Reversibility {
  switch (kind) {
    case "gmail.create_draft":
    case "gmail.archive_threads":
    case "gmail.add_labels":
    case "gmail.remove_labels":
    case "gcal.create_event":
    case "gcal.update_event":
    case "slack.update_message":
      return "reversible";
    case "gcal.delete_event":
    case "slack.delete_message":
    case "slack.post_message":
      return "compensatable";
    default:
      return kind === "gmail.send_email" || kind.startsWith("browser.")
        ? "non_reversible"
        : "reversible";
  }
}

export function buildNormalizedPlan(input: ActionPlanInput): ActionPlan {
  const planId = randomUUID();
  const now = new Date().toISOString();
  const plan: ActionPlan = {
    id: planId,
    orgId: input.orgId,
    actor: input.actor,
    source: input.source,
    goal: input.goal,
    status: "draft",
    planHash: "",
    riskScore: 0,
    riskLevel: "low",
    policyDecision: "allow",
    approvalRequired: false,
    createdAt: now,
    updatedAt: now,
    steps: input.steps.map((step, index) => {
      const normalizedStep: ActionStep = {
        id: randomUUID(),
        planId,
        index,
        kind: step.kind,
        connectorId: step.connectorId,
        provider: inferProvider(step.kind),
        input: step.input,
        preconditions: step.preconditions ?? null,
        expectedDiff: step.expectedDiff ?? null,
        idempotencyKey: `${planId}:${index}:${step.clientStepId}`,
        reversible: inferReversibility(step.kind),
        status: "pending",
      };

      if (step.labels) {
        normalizedStep.labels = step.labels;
      }

      return normalizedStep;
    }),
  };

  if (input.metadata) {
    plan.metadata = input.metadata;
  }

  return plan;
}

export function createPlanSimulationRecord(
  planId: string,
  stepResults: SimulationResult[],
): PlanSimulationRecord {
  const externalDomains = Array.from(
    new Set(stepResults.flatMap((step) => step.blastRadius.externalDomains)),
  );
  const overallReversible = stepResults.some((step) => step.reversible === "non_reversible")
    ? "non_reversible"
    : stepResults.some((step) => step.reversible === "compensatable")
      ? "compensatable"
      : "reversible";

  return {
    id: randomUUID(),
    planId,
    summary: stepResults.map((step) => step.summary).join(" "),
    warnings: stepResults.flatMap((step) => step.warnings),
    blastRadius: {
      resourceCount: stepResults.reduce((sum, step) => sum + step.blastRadius.resourceCount, 0),
      externalDomains,
    },
    reversible: overallReversible,
    artifacts: stepResults.flatMap((step) => step.artifacts ?? []),
    freshnessTtlSeconds: Math.min(...stepResults.map((step) => step.freshnessTtlSeconds)),
    steps: stepResults,
    createdAt: new Date().toISOString(),
  };
}
