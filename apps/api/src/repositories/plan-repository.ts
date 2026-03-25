import type {
  ActionPlan,
  AuditEventPayload,
  PlanSimulationRecord,
  PlanStatus,
  PolicyDecision,
  Reversibility,
  RiskLevel,
} from "@airlock/contracts";
import type { Prisma } from "@airlock/db";
import {
  ConnectorProvider,
  PlanActorType,
  PlanStatus as DbPlanStatus,
  PolicyDecision as DbPolicyDecision,
  RiskLevel as DbRiskLevel,
} from "@airlock/db";
import { prisma } from "../lib/prisma";

type PlanWithRelations = Prisma.ActionPlanGetPayload<{
  include: {
    steps: true;
    simulations: {
      orderBy: {
        createdAt: "desc";
      };
      take: 1;
    };
  };
}>;

type AuditEventRow = Prisma.AuditEventGetPayload<Record<string, never>>;

function toDbActorType(value: ActionPlan["actor"]["type"]): PlanActorType {
  switch (value) {
    case "user":
      return PlanActorType.USER;
    case "agent":
      return PlanActorType.AGENT;
    case "service":
      return PlanActorType.SERVICE;
  }
}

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

function toDbPlanStatus(value: PlanStatus): DbPlanStatus {
  return value.toUpperCase() as DbPlanStatus;
}

function fromDbPlanStatus(value: DbPlanStatus): PlanStatus {
  return value.toLowerCase() as PlanStatus;
}

function toDbPolicyDecision(value: PolicyDecision): DbPolicyDecision {
  switch (value) {
    case "allow":
      return DbPolicyDecision.ALLOW;
    case "require_approval":
      return DbPolicyDecision.REQUIRE_APPROVAL;
    case "block":
      return DbPolicyDecision.BLOCK;
  }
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

function toDbRiskLevel(value: RiskLevel): DbRiskLevel {
  return value.toUpperCase() as DbRiskLevel;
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

function parseJsonArray<T>(value: Prisma.JsonValue | null | undefined): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function toInputJsonValue(value: unknown): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}

function toConnectorProvider(provider: ActionPlan["steps"][number]["provider"]): ConnectorProvider {
  switch (provider) {
    case "gmail":
      return ConnectorProvider.GMAIL;
    case "gcal":
      return ConnectorProvider.GCAL;
    case "slack":
      return ConnectorProvider.SLACK;
    case "browser":
      return ConnectorProvider.BROWSER;
  }
}

function rowToDomainPlan(row: PlanWithRelations): ActionPlan {
  const metadata = parseJsonRecord(row.metadataJson);
  const source = parseJsonRecord(row.sourceJson) ?? {};
  const actorDisplayName =
    typeof source["actorDisplayName"] === "string" ? source["actorDisplayName"] : row.actorId;
  const { actorDisplayName: _actorDisplayName, ...sourceWithoutDisplayName } = source;

  const plan: ActionPlan = {
    id: row.id,
    orgId: row.organizationId,
    actor: {
      type: fromDbActorType(row.actorType),
      id: row.actorId,
      displayName: actorDisplayName,
    },
    source: {
      ...(sourceWithoutDisplayName as ActionPlan["source"]),
    },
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
        const domainStep: ActionPlan["steps"][number] = {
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
          domainStep.compensatorKind = step.compensatorKind;
        }

        return domainStep;
      }),
  };

  if (metadata) {
    plan.metadata = metadata;
  }

  return plan;
}

function rowToSimulationRecord(row: PlanWithRelations["simulations"][number]): PlanSimulationRecord {
  const record: PlanSimulationRecord = {
    id: row.id,
    planId: row.planId,
    summary: row.summary,
    warnings: parseJsonArray<string>(row.warningsJson),
    blastRadius: (parseJsonRecord(row.blastRadiusJson) ?? {
      resourceCount: 0,
      externalDomains: [],
    }) as PlanSimulationRecord["blastRadius"],
    reversible: row.reversible as Reversibility,
    artifacts: parseJsonArray<PlanSimulationRecord["artifacts"][number]>(row.artifactsJson),
    freshnessTtlSeconds: row.freshnessTtlSeconds,
    steps: [],
    createdAt: row.createdAt.toISOString(),
  };

  return record;
}

function rowToAuditEvent(row: AuditEventRow): AuditEventPayload {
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

export interface PersistedPlanRecord {
  plan: ActionPlan;
  simulation?: PlanSimulationRecord;
  audit: AuditEventPayload[];
}

function buildPersistedPlanRecord(input: {
  plan: ActionPlan;
  simulation?: PlanSimulationRecord;
  audit: AuditEventPayload[];
}): PersistedPlanRecord {
  const record: PersistedPlanRecord = {
    plan: input.plan,
    audit: input.audit,
  };

  if (input.simulation) {
    record.simulation = input.simulation;
  }

  return record;
}

export async function createPlanRecord(plan: ActionPlan, auditEvent: AuditEventPayload) {
  await prisma.organization.upsert({
    where: { id: plan.orgId },
    update: {},
    create: {
      id: plan.orgId,
      name: `Org ${plan.orgId}`,
      slug: `org-${plan.orgId}`.slice(0, 64),
    },
  });

  await Promise.all(
    plan.steps.map(async (step) =>
      prisma.connector.upsert({
        where: {
          organizationId_provider_displayName: {
            organizationId: plan.orgId,
            provider: toConnectorProvider(step.provider),
            displayName: step.connectorId,
          },
        },
        update: {},
        create: {
          id: step.connectorId,
          organizationId: plan.orgId,
          provider: toConnectorProvider(step.provider),
          displayName: step.connectorId,
          scopesJson: [],
        },
      }),
    ),
  );

  await prisma.actionPlan.create({
    data: {
      id: plan.id,
      organizationId: plan.orgId,
      actorType: toDbActorType(plan.actor.type),
      actorId: plan.actor.id,
      goal: plan.goal,
      sourceJson: toInputJsonValue({
        ...plan.source,
        actorDisplayName: plan.actor.displayName,
      }),
      ...(plan.metadata ? { metadataJson: toInputJsonValue(plan.metadata) } : {}),
      status: toDbPlanStatus(plan.status),
      planHash: plan.planHash,
      riskScore: plan.riskScore,
      riskLevel: toDbRiskLevel(plan.riskLevel),
      policyDecision: toDbPolicyDecision(plan.policyDecision),
      approvalRequired: plan.approvalRequired,
    },
  });

  await prisma.actionStep.createMany({
    data: plan.steps.map((step) => ({
      id: step.id,
      planId: plan.id,
      stepIndex: step.index,
      kind: step.kind,
      connectorId: step.connectorId,
      provider: step.provider,
      inputJson: toInputJsonValue(step.input),
      ...(step.preconditions ? { preconditionsJson: toInputJsonValue(step.preconditions) } : {}),
      ...(step.expectedDiff ? { expectedDiffJson: toInputJsonValue(step.expectedDiff) } : {}),
      idempotencyKey: step.idempotencyKey,
      reversible: step.reversible,
      ...(step.compensatorKind ? { compensatorKind: step.compensatorKind } : {}),
      status: step.status,
    })),
  });

  await prisma.auditEvent.create({
    data: {
      id: auditEvent.id,
      organizationId: auditEvent.orgId,
      entityType: auditEvent.entityType,
      entityId: auditEvent.entityId,
      sequenceNo: auditEvent.sequenceNo,
      eventType: auditEvent.eventType,
      payloadJson: toInputJsonValue(auditEvent.payload),
      prevHash: auditEvent.prevHash,
      hash: auditEvent.hash,
      occurredAt: new Date(auditEvent.occurredAt),
    },
  });
}

export async function getPlanRecord(planId: string): Promise<PersistedPlanRecord | undefined> {
  const row = await prisma.actionPlan.findUnique({
    where: { id: planId },
    include: {
      steps: true,
      simulations: {
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
  });

  if (!row) {
    return undefined;
  }

  const auditRows = await prisma.auditEvent.findMany({
    where: {
      entityType: "plan",
      entityId: planId,
      organizationId: row.organizationId,
    },
    orderBy: { sequenceNo: "asc" },
  });

  const simulation = row.simulations[0] ? rowToSimulationRecord(row.simulations[0]) : undefined;
  return buildPersistedPlanRecord(
    simulation
      ? {
          plan: rowToDomainPlan(row),
          simulation,
          audit: auditRows.map((auditRow) => rowToAuditEvent(auditRow)),
        }
      : {
          plan: rowToDomainPlan(row),
          audit: auditRows.map((auditRow) => rowToAuditEvent(auditRow)),
        },
  );
}

export async function listPlanRecords(): Promise<PersistedPlanRecord[]> {
  const rows = await prisma.actionPlan.findMany({
    include: {
      steps: true,
      simulations: {
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
    orderBy: { createdAt: "asc" },
  });

  return Promise.all(
    rows.map(async (row) => {
      const auditRows = await prisma.auditEvent.findMany({
        where: {
          entityType: "plan",
          entityId: row.id,
          organizationId: row.organizationId,
        },
        orderBy: { sequenceNo: "asc" },
      });

      const simulation = row.simulations[0] ? rowToSimulationRecord(row.simulations[0]) : undefined;
      return buildPersistedPlanRecord(
        simulation
          ? {
              plan: rowToDomainPlan(row),
              simulation,
              audit: auditRows.map((auditRow) => rowToAuditEvent(auditRow)),
            }
          : {
              plan: rowToDomainPlan(row),
              audit: auditRows.map((auditRow) => rowToAuditEvent(auditRow)),
            },
      );
    }),
  );
}

export async function updatePlanStatusRecord(planId: string, status: PlanStatus) {
  const row = await prisma.actionPlan.update({
    where: { id: planId },
    data: { status: toDbPlanStatus(status) },
    include: {
      steps: true,
      simulations: {
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
  });

  return rowToDomainPlan(row);
}

export async function saveSimulationRecord(simulation: PlanSimulationRecord) {
  await prisma.simulation.create({
    data: {
      id: simulation.id,
      planId: simulation.planId,
      summary: simulation.summary,
      warningsJson: toInputJsonValue(simulation.warnings),
      blastRadiusJson: toInputJsonValue(simulation.blastRadius),
      reversible: simulation.reversible,
      artifactsJson: toInputJsonValue(simulation.artifacts),
      freshnessTtlSeconds: simulation.freshnessTtlSeconds,
    },
  });

  return simulation;
}

export async function appendAuditEventRecord(event: AuditEventPayload) {
  await prisma.auditEvent.create({
    data: {
      id: event.id,
      organizationId: event.orgId,
      entityType: event.entityType,
      entityId: event.entityId,
      sequenceNo: event.sequenceNo,
      eventType: event.eventType,
      payloadJson: toInputJsonValue(event.payload),
      prevHash: event.prevHash,
      hash: event.hash,
      occurredAt: new Date(event.occurredAt),
    },
  });

  return event;
}
