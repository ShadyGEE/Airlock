import type {
  ActionPlan,
  AuditEventPayload,
  PlanStatus,
  PolicyDecision,
  Reversibility,
  RiskLevel,
} from "@airlock/contracts";
import type { Prisma } from "@airlock/db";
import {
  PlanActorType,
  PlanStatus as DbPlanStatus,
  PolicyDecision as DbPolicyDecision,
  RiskLevel as DbRiskLevel,
} from "@airlock/db";
import { prisma } from "../lib/prisma";

function fromDbActorType(value: PlanActorType): ActionPlan["actor"]["type"] {
  switch (value) {
    case PlanActorType.USER:
      return "user";
    case PlanActorType.AGENT:
      return "agent";
    case PlanActorType.SERVICE:
      return "service";
  }
}

function fromDbPlanStatus(value: DbPlanStatus): PlanStatus {
  return value.toLowerCase() as PlanStatus;
}

function fromDbPolicyDecision(value: DbPolicyDecision): PolicyDecision {
  switch (value) {
    case DbPolicyDecision.ALLOW:
      return "allow";
    case DbPolicyDecision.REQUIRE_APPROVAL:
      return "require_approval";
    case DbPolicyDecision.BLOCK:
      return "block";
  }
}

function fromDbRiskLevel(value: DbRiskLevel): RiskLevel {
  return value.toLowerCase() as RiskLevel;
}

function parseJsonRecord(value: Prisma.JsonValue | null | undefined): Record<string, unknown> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }

  return value as Record<string, unknown>;
}

export interface ApprovalRecord {
  id: string;
  planId: string;
  planHash: string;
  requestedBy: string;
  decidedBy?: string;
  decision?: "approved" | "rejected";
  decisionNote?: string;
  stepUpRequired: boolean;
  stepUpVerified: boolean;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface ApprovalChallengeRecord {
  id: string;
  planId: string;
  planHash: string;
  userId: string;
  challenge: string;
  expiresAt: string;
  createdAt: string;
}

export interface ExecutionStepRecord {
  id: string;
  actionStepId: string;
  attempt: number;
  status: string;
  beforeSnapshot?: Record<string, unknown>;
  afterSnapshot?: Record<string, unknown>;
  providerRequestId?: string;
  providerResponseExcerpt?: string;
  error?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface ArtifactRecordInput {
  organizationId: string;
  objectKey: string;
  mediaType: string;
  metadata?: Record<string, unknown>;
}

export interface ExecutionRecord {
  id: string;
  planId: string;
  workflowId: string;
  runNumber: number;
  status: string;
  startedAt?: string;
  finishedAt?: string;
  error?: Record<string, unknown>;
  steps: ExecutionStepRecord[];
  createdAt: string;
}

export interface ArtifactRecord {
  id: string;
  organizationId: string;
  objectKey: string;
  mediaType: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface PlanDetailRecord {
  plan: ActionPlan;
  simulation?: {
    id: string;
    summary: string;
    warnings: string[];
    blastRadius: Record<string, unknown>;
    reversible: Reversibility;
    artifacts: unknown[];
    freshnessTtlSeconds: number;
    createdAt: string;
  };
  approvals: ApprovalRecord[];
  executions: ExecutionRecord[];
  audit: AuditEventPayload[];
}

function mapPlan(row: Prisma.ActionPlanGetPayload<{ include: { steps: true } }>): ActionPlan {
  const source = parseJsonRecord(row.sourceJson) ?? {};
  const actorDisplayName =
    typeof source["actorDisplayName"] === "string" ? source["actorDisplayName"] : row.actorId;
  const { actorDisplayName: _actorDisplayName, ...restSource } = source;

  const plan: ActionPlan = {
    id: row.id,
    orgId: row.organizationId,
    actor: {
      type: fromDbActorType(row.actorType),
      id: row.actorId,
      displayName: actorDisplayName,
    },
    source: restSource as ActionPlan["source"],
    goal: row.goal,
    status: fromDbPlanStatus(row.status),
    planHash: row.planHash,
    riskScore: row.riskScore,
    riskLevel: fromDbRiskLevel(row.riskLevel),
    policyDecision: fromDbPolicyDecision(row.policyDecision),
    approvalRequired: row.approvalRequired,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    steps: row.steps
      .sort((left, right) => left.stepIndex - right.stepIndex)
      .map((step) => {
        const mapped: ActionPlan["steps"][number] = {
          id: step.id,
          planId: step.planId,
          index: step.stepIndex,
          kind: step.kind as ActionPlan["steps"][number]["kind"],
          connectorId: step.connectorId,
          provider: step.provider as ActionPlan["steps"][number]["provider"],
          input: (parseJsonRecord(step.inputJson) ?? {}) as Record<string, unknown>,
          preconditions: parseJsonRecord(step.preconditionsJson) ?? null,
          expectedDiff: parseJsonRecord(step.expectedDiffJson) ?? null,
          idempotencyKey: step.idempotencyKey,
          reversible: step.reversible as Reversibility,
          status: step.status as ActionPlan["steps"][number]["status"],
        };

        if (step.compensatorKind) {
          mapped.compensatorKind = step.compensatorKind;
        }

        return mapped;
      }),
  };

  const metadata = parseJsonRecord(row.metadataJson);
  if (metadata) {
    plan.metadata = metadata;
  }

  return plan;
}

function mapAudit(row: Prisma.AuditEventGetPayload<Record<string, never>>): AuditEventPayload {
  return {
    id: row.id,
    sequenceNo: row.sequenceNo,
    orgId: row.organizationId,
    entityType: row.entityType as AuditEventPayload["entityType"],
    entityId: row.entityId,
    eventType: row.eventType as AuditEventPayload["eventType"],
    payload: (parseJsonRecord(row.payloadJson) ?? {}) as Record<string, unknown>,
    occurredAt: row.occurredAt.toISOString(),
    prevHash: row.prevHash,
    hash: row.hash,
  };
}

function mapApproval(row: Prisma.ApprovalGetPayload<Record<string, never>>): ApprovalRecord {
  const approval: ApprovalRecord = {
    id: row.id,
    planId: row.planId,
    planHash: row.planHash,
    requestedBy: row.requestedBy,
    stepUpRequired: row.stepUpRequired,
    stepUpVerified: row.stepUpVerified,
    expiresAt: row.expiresAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };

  if (row.decidedBy) {
    approval.decidedBy = row.decidedBy;
  }
  if (row.decision === "approved" || row.decision === "rejected") {
    approval.decision = row.decision;
  }
  if (row.decisionNote) {
    approval.decisionNote = row.decisionNote;
  }

  return approval;
}

function mapApprovalChallenge(row: Prisma.ApprovalChallengeGetPayload<Record<string, never>>): ApprovalChallengeRecord {
  return {
    id: row.id,
    planId: row.planId,
    planHash: row.planHash,
    userId: row.userId,
    challenge: row.challenge,
    expiresAt: row.expiresAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

function mapExecution(row: Prisma.ExecutionGetPayload<{ include: { steps: true } }>): ExecutionRecord {
  const execution: ExecutionRecord = {
    id: row.id,
    planId: row.planId,
    workflowId: row.workflowId,
    runNumber: row.runNumber,
    status: row.status,
    steps: row.steps.map((step) => {
      const mapped: ExecutionStepRecord = {
        id: step.id,
        actionStepId: step.actionStepId,
        attempt: step.attempt,
        status: step.status,
        createdAt: step.createdAt.toISOString(),
        updatedAt: step.updatedAt.toISOString(),
      };

      const beforeSnapshot = parseJsonRecord(step.beforeSnapshotJson);
      const afterSnapshot = parseJsonRecord(step.afterSnapshotJson);
      const error = parseJsonRecord(step.errorJson);

      if (beforeSnapshot) mapped.beforeSnapshot = beforeSnapshot;
      if (afterSnapshot) mapped.afterSnapshot = afterSnapshot;
      if (step.providerRequestId) mapped.providerRequestId = step.providerRequestId;
      if (step.providerResponseExcerpt) mapped.providerResponseExcerpt = step.providerResponseExcerpt;
      if (error) mapped.error = error;

      return mapped;
    }),
    createdAt: row.createdAt.toISOString(),
  };

  if (row.startedAt) execution.startedAt = row.startedAt.toISOString();
  if (row.finishedAt) execution.finishedAt = row.finishedAt.toISOString();
  const error = parseJsonRecord(row.errorJson);
  if (error) execution.error = error;

  return execution;
}

function mapArtifact(row: Prisma.ArtifactGetPayload<Record<string, never>>): ArtifactRecord {
  const artifact: ArtifactRecord = {
    id: row.id,
    organizationId: row.organizationId,
    objectKey: row.objectKey,
    mediaType: row.mediaType,
    createdAt: row.createdAt.toISOString(),
  };

  const metadata = parseJsonRecord(row.metadataJson);
  if (metadata) {
    artifact.metadata = metadata;
  }

  return artifact;
}

export async function getPlanDetail(planId: string): Promise<PlanDetailRecord | undefined> {
  const row = await prisma.actionPlan.findUnique({
    where: { id: planId },
    include: {
      steps: true,
      simulations: { orderBy: { createdAt: "desc" }, take: 1 },
      approvals: { orderBy: { createdAt: "desc" } },
      executions: {
        include: { steps: true },
        orderBy: { createdAt: "desc" },
      },
    },
  });

  if (!row) {
    return undefined;
  }

  const audit = await prisma.auditEvent.findMany({
    where: {
      organizationId: row.organizationId,
      OR: [
        { entityType: "plan", entityId: row.id },
        { entityType: "approval", entityId: { in: row.approvals.map((approval) => approval.id) } },
        { entityType: "execution", entityId: { in: row.executions.map((execution) => execution.id) } },
      ],
    },
    orderBy: [{ occurredAt: "asc" }, { sequenceNo: "asc" }],
  });

  const detail: PlanDetailRecord = {
    plan: mapPlan(row),
    approvals: row.approvals.map((approval) => mapApproval(approval)),
    executions: row.executions.map((execution) => mapExecution(execution)),
    audit: audit.map((event) => mapAudit(event)),
  };

  const simulation = row.simulations[0];
  if (simulation) {
    detail.simulation = {
      id: simulation.id,
      summary: simulation.summary,
      warnings: Array.isArray(simulation.warningsJson) ? (simulation.warningsJson as string[]) : [],
      blastRadius: (parseJsonRecord(simulation.blastRadiusJson) ?? {}) as Record<string, unknown>,
      reversible: simulation.reversible as Reversibility,
      artifacts: Array.isArray(simulation.artifactsJson) ? (simulation.artifactsJson as unknown[]) : [],
      freshnessTtlSeconds: simulation.freshnessTtlSeconds,
      createdAt: simulation.createdAt.toISOString(),
    };
  }

  return detail;
}

export async function createApproval(input: {
  planId: string;
  planHash: string;
  requestedBy: string;
  expiresAt: Date;
  stepUpRequired: boolean;
}) {
  const row = await prisma.approval.create({
    data: {
      planId: input.planId,
      planHash: input.planHash,
      requestedBy: input.requestedBy,
      expiresAt: input.expiresAt,
      stepUpRequired: input.stepUpRequired,
      stepUpVerified: false,
    },
  });

  return mapApproval(row);
}

export async function listApprovals() {
  const rows = await prisma.approval.findMany({
    orderBy: { createdAt: "desc" },
  });

  return rows.map((row) => mapApproval(row));
}

export async function getApproval(approvalId: string) {
  const row = await prisma.approval.findUnique({
    where: { id: approvalId },
  });

  return row ? mapApproval(row) : undefined;
}

export async function decideApproval(input: {
  approvalId: string;
  decidedBy: string;
  decision: "approved" | "rejected";
  decisionNote?: string;
  stepUpVerified: boolean;
}) {
  const row = await prisma.approval.update({
    where: { id: input.approvalId },
    data: {
      decidedBy: input.decidedBy,
      decision: input.decision,
      stepUpVerified: input.stepUpVerified,
      ...(input.decisionNote ? { decisionNote: input.decisionNote } : {}),
    },
  });

  return mapApproval(row);
}

export async function markApprovalStepUpVerified(input: { approvalId: string }) {
  const row = await prisma.approval.update({
    where: { id: input.approvalId },
    data: {
      stepUpVerified: true,
    },
  });

  return mapApproval(row);
}

export async function createApprovalChallenge(input: {
  planId: string;
  planHash: string;
  userId: string;
  challenge: string;
  expiresAt: Date;
}) {
  const row = await prisma.approvalChallenge.create({
    data: {
      planId: input.planId,
      planHash: input.planHash,
      userId: input.userId,
      challenge: input.challenge,
      expiresAt: input.expiresAt,
    },
  });

  return mapApprovalChallenge(row);
}

export async function consumeApprovalChallenge(input: {
  planId: string;
  planHash: string;
  userId: string;
}) {
  const row = await prisma.approvalChallenge.findFirst({
    where: {
      planId: input.planId,
      planHash: input.planHash,
      userId: input.userId,
      usedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: "desc" },
  });

  if (!row) {
    return undefined;
  }

  await prisma.approvalChallenge.update({
    where: { id: row.id },
    data: { usedAt: new Date() },
  });

  return mapApprovalChallenge(row);
}

export async function getLatestValidApproval(planId: string, planHash: string) {
  const now = new Date();
  const row = await prisma.approval.findFirst({
    where: {
      planId,
      planHash,
      decision: "approved",
      expiresAt: { gt: now },
    },
    orderBy: { updatedAt: "desc" },
  });

  return row ? mapApproval(row) : undefined;
}

export async function createExecution(input: { planId: string; workflowId: string; runNumber: number }) {
  const row = await prisma.execution.create({
    data: {
      planId: input.planId,
      workflowId: input.workflowId,
      runNumber: input.runNumber,
      status: "executing",
      startedAt: new Date(),
    },
    include: { steps: true },
  });

  return mapExecution(row);
}

export async function updateExecutionStatus(input: {
  executionId: string;
  status: string;
  error?: Record<string, unknown>;
  finishedAt?: Date;
  workflowId?: string;
}) {
  const row = await prisma.execution.update({
    where: { id: input.executionId },
    data: {
      status: input.status,
      ...(input.workflowId ? { workflowId: input.workflowId } : {}),
      ...(input.error ? { errorJson: input.error as Prisma.InputJsonValue } : {}),
      ...(input.finishedAt ? { finishedAt: input.finishedAt } : {}),
    },
    include: { steps: true },
  });

  return mapExecution(row);
}

export async function createExecutionStep(input: {
  executionId: string;
  actionStepId: string;
  attempt: number;
  status: string;
  beforeSnapshot?: Record<string, unknown>;
  afterSnapshot?: Record<string, unknown>;
  providerRequestId?: string;
  providerResponseExcerpt?: string;
  error?: Record<string, unknown>;
}) {
  const row = await prisma.executionStep.create({
    data: {
      executionId: input.executionId,
      actionStepId: input.actionStepId,
      attempt: input.attempt,
      status: input.status,
      ...(input.beforeSnapshot ? { beforeSnapshotJson: input.beforeSnapshot as Prisma.InputJsonValue } : {}),
      ...(input.afterSnapshot ? { afterSnapshotJson: input.afterSnapshot as Prisma.InputJsonValue } : {}),
      ...(input.providerRequestId ? { providerRequestId: input.providerRequestId } : {}),
      ...(input.providerResponseExcerpt ? { providerResponseExcerpt: input.providerResponseExcerpt } : {}),
      ...(input.error ? { errorJson: input.error as Prisma.InputJsonValue } : {}),
    },
  });

  return {
    id: row.id,
    actionStepId: row.actionStepId,
    attempt: row.attempt,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getExecution(executionId: string) {
  const row = await prisma.execution.findUnique({
    where: { id: executionId },
    include: { steps: true },
  });

  return row ? mapExecution(row) : undefined;
}

export async function createArtifacts(input: ArtifactRecordInput[]) {
  if (input.length === 0) {
    return;
  }

  await prisma.artifact.createMany({
    data: input.map((artifact) => ({
      organizationId: artifact.organizationId,
      objectKey: artifact.objectKey,
      mediaType: artifact.mediaType,
      ...(artifact.metadata ? { metadataJson: artifact.metadata as Prisma.InputJsonValue } : {}),
    })),
  });
}

export async function listArtifactsByExecution(executionId: string) {
  const rows = await prisma.artifact.findMany({
    where: {
      objectKey: {
        startsWith: `executions/${executionId}/`,
      },
    },
    orderBy: { createdAt: "asc" },
  });

  return rows.map((row) => mapArtifact(row));
}

export async function listAuditEvents() {
  const rows = await prisma.auditEvent.findMany({
    orderBy: [{ occurredAt: "desc" }, { sequenceNo: "desc" }],
    take: 200,
  });

  return rows.map((row) => mapAudit(row));
}

export async function getAuditEventsForEntity(entityType: string, entityId: string) {
  const rows = await prisma.auditEvent.findMany({
    where: { entityType, entityId },
    orderBy: [{ occurredAt: "asc" }, { sequenceNo: "asc" }],
  });

  return rows.map((row) => mapAudit(row));
}
