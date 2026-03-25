import {
  ConnectorProvider,
  ConnectorStatus,
  MembershipRole,
  PlanActorType,
  PlanStatus,
  PolicyDecision,
  Prisma,
  PrismaClient,
  RiskLevel,
} from "@prisma/client";

const prisma = new PrismaClient();

async function upsertAuditEvent(input: {
  id: string;
  organizationId: string;
  entityType: string;
  entityId: string;
  sequenceNo: number;
  eventType: string;
  payloadJson: Record<string, unknown>;
  occurredAt: Date;
  hash: string;
  prevHash?: string | null;
}) {
  await prisma.auditEvent.upsert({
    where: { id: input.id },
    update: {
      sequenceNo: input.sequenceNo,
      eventType: input.eventType,
      payloadJson: input.payloadJson as Prisma.InputJsonValue,
      occurredAt: input.occurredAt,
      hash: input.hash,
      prevHash: input.prevHash ?? null,
    },
    create: {
      ...input,
      payloadJson: input.payloadJson as Prisma.InputJsonValue,
      prevHash: input.prevHash ?? null,
    },
  });
}

async function main() {
  const organization = await prisma.organization.upsert({
    where: { slug: "demo-org" },
    update: {},
    create: { name: "Demo Org", slug: "demo-org" },
  });

  const owner = await prisma.user.upsert({
    where: { email: "owner@airlock.local" },
    update: {},
    create: { email: "owner@airlock.local", displayName: "Owner User" },
  });

  const approver = await prisma.user.upsert({
    where: { email: "approver@airlock.local" },
    update: {},
    create: { email: "approver@airlock.local", displayName: "Approver User" },
  });

  const operator = await prisma.user.upsert({
    where: { email: "operator@airlock.local" },
    update: {},
    create: { email: "operator@airlock.local", displayName: "Operator User" },
  });

  await prisma.membership.createMany({
    data: [
      { organizationId: organization.id, userId: owner.id, role: MembershipRole.OWNER },
      { organizationId: organization.id, userId: approver.id, role: MembershipRole.APPROVER },
      { organizationId: organization.id, userId: operator.id, role: MembershipRole.OPERATOR },
    ],
    skipDuplicates: true,
  });

  await prisma.agent.upsert({
    where: { externalId: "agent-demo-1" },
    update: {},
    create: {
      organizationId: organization.id,
      name: "Demo Agent",
      externalId: "agent-demo-1",
    },
  });

  const gmailConnector = await prisma.connector.upsert({
    where: {
      organizationId_provider_displayName: {
        organizationId: organization.id,
        provider: ConnectorProvider.GMAIL,
        displayName: "Demo Gmail",
      },
    },
    update: {
      status: ConnectorStatus.ACTIVE,
      scopesJson: ["gmail.readonly", "gmail.modify", "gmail.send"],
    },
    create: {
      organizationId: organization.id,
      provider: ConnectorProvider.GMAIL,
      displayName: "Demo Gmail",
      status: ConnectorStatus.ACTIVE,
      scopesJson: ["gmail.readonly", "gmail.modify", "gmail.send"],
    },
  });

  const calendarConnector = await prisma.connector.upsert({
    where: {
      organizationId_provider_displayName: {
        organizationId: organization.id,
        provider: ConnectorProvider.GCAL,
        displayName: "Demo Calendar",
      },
    },
    update: {
      status: ConnectorStatus.ACTIVE,
      scopesJson: ["calendar.events"],
    },
    create: {
      organizationId: organization.id,
      provider: ConnectorProvider.GCAL,
      displayName: "Demo Calendar",
      status: ConnectorStatus.ACTIVE,
      scopesJson: ["calendar.events"],
    },
  });

  const policy = await prisma.policy.upsert({
    where: {
      organizationId_name: {
        organizationId: organization.id,
        name: "Default Policy",
      },
    },
    update: {},
    create: { organizationId: organization.id, name: "Default Policy" },
  });

  await prisma.policyVersion.createMany({
    data: [
      {
        policyId: policy.id,
        version: 1,
        rego: "package airlock.authz",
        isActive: true,
      },
    ],
    skipDuplicates: true,
  });

  const lowRiskPlan = await prisma.actionPlan.upsert({
    where: { id: "plan_demo_ready" },
    update: {
      status: PlanStatus.ROLLBACK_AVAILABLE,
      planHash: "sha256:seed-low-risk",
      riskScore: 20,
      riskLevel: RiskLevel.LOW,
      policyDecision: PolicyDecision.ALLOW,
      approvalRequired: false,
    },
    create: {
      id: "plan_demo_ready",
      organizationId: organization.id,
      actorType: PlanActorType.AGENT,
      actorId: "agent-demo-1",
      goal: "Create a low-risk Gmail draft for internal review",
      sourceJson: { type: "agent_sdk", vendor: "OpenAI", model: "gpt-5.4" },
      status: PlanStatus.ROLLBACK_AVAILABLE,
      planHash: "sha256:seed-low-risk",
      riskScore: 20,
      riskLevel: RiskLevel.LOW,
      policyDecision: PolicyDecision.ALLOW,
      approvalRequired: false,
    },
  });

  await prisma.actionStep.upsert({
    where: { id: "step_demo_ready_1" },
    update: {
      status: "succeeded",
      inputJson: {
        to: ["team@airlock.local"],
        subject: "Daily control-plane summary",
        body: "Draft summary for review.",
      },
    },
    create: {
      id: "step_demo_ready_1",
      planId: lowRiskPlan.id,
      stepIndex: 0,
      kind: "gmail.create_draft",
      connectorId: gmailConnector.id,
      provider: "gmail",
      inputJson: {
        to: ["team@airlock.local"],
        subject: "Daily control-plane summary",
        body: "Draft summary for review.",
      },
      idempotencyKey: "seed-step-demo-ready-1",
      reversible: "reversible",
      status: "succeeded",
    },
  });

  await prisma.simulation.upsert({
    where: { id: "sim_demo_ready" },
    update: {
      summary: "Draft will be created in the sender mailbox without sending.",
      warningsJson: [],
      blastRadiusJson: { resourceCount: 1, externalDomains: [] },
      reversible: "reversible",
      artifactsJson: [{ type: "text", label: "preview", value: "Draft summary for review." }],
      freshnessTtlSeconds: 900,
    },
    create: {
      id: "sim_demo_ready",
      planId: lowRiskPlan.id,
      summary: "Draft will be created in the sender mailbox without sending.",
      warningsJson: [],
      blastRadiusJson: { resourceCount: 1, externalDomains: [] },
      reversible: "reversible",
      artifactsJson: [{ type: "text", label: "preview", value: "Draft summary for review." }],
      freshnessTtlSeconds: 900,
    },
  });

  const readyExecution = await prisma.execution.upsert({
    where: { id: "exec_demo_ready_1" },
    update: {
      status: "succeeded",
      workflowId: "plan-execution-seed-ready",
      runNumber: 1,
      startedAt: new Date("2026-03-24T10:00:00.000Z"),
      finishedAt: new Date("2026-03-24T10:00:30.000Z"),
    },
    create: {
      id: "exec_demo_ready_1",
      planId: lowRiskPlan.id,
      workflowId: "plan-execution-seed-ready",
      runNumber: 1,
      status: "succeeded",
      startedAt: new Date("2026-03-24T10:00:00.000Z"),
      finishedAt: new Date("2026-03-24T10:00:30.000Z"),
    },
  });

  await prisma.executionStep.upsert({
    where: { id: "exec_step_demo_ready_1" },
    update: {
      status: "succeeded",
      providerResponseExcerpt: "Draft created",
      beforeSnapshotJson: { draftExists: false },
      afterSnapshotJson: { draftExists: true },
    },
    create: {
      id: "exec_step_demo_ready_1",
      executionId: readyExecution.id,
      actionStepId: "step_demo_ready_1",
      attempt: 1,
      status: "succeeded",
      providerResponseExcerpt: "Draft created",
      beforeSnapshotJson: { draftExists: false },
      afterSnapshotJson: { draftExists: true },
    },
  });

  const approvalPlan = await prisma.actionPlan.upsert({
    where: { id: "plan_demo_pending_approval" },
    update: {
      status: PlanStatus.AWAITING_APPROVAL,
      planHash: "sha256:seed-high-risk",
      riskScore: 78,
      riskLevel: RiskLevel.CRITICAL,
      policyDecision: PolicyDecision.REQUIRE_APPROVAL,
      approvalRequired: true,
    },
    create: {
      id: "plan_demo_pending_approval",
      organizationId: organization.id,
      actorType: PlanActorType.USER,
      actorId: approver.id,
      goal: "Send an external customer follow-up email",
      sourceJson: { type: "web", actorDisplayName: approver.displayName },
      status: PlanStatus.AWAITING_APPROVAL,
      planHash: "sha256:seed-high-risk",
      riskScore: 78,
      riskLevel: RiskLevel.CRITICAL,
      policyDecision: PolicyDecision.REQUIRE_APPROVAL,
      approvalRequired: true,
    },
  });

  await prisma.actionStep.upsert({
    where: { id: "step_demo_pending_1" },
    update: {
      status: "pending",
      inputJson: {
        to: ["customer@example.com"],
        subject: "Follow-up from Airlock",
        body: "This is a demo external email requiring approval.",
      },
    },
    create: {
      id: "step_demo_pending_1",
      planId: approvalPlan.id,
      stepIndex: 0,
      kind: "gmail.send_email",
      connectorId: gmailConnector.id,
      provider: "gmail",
      inputJson: {
        to: ["customer@example.com"],
        subject: "Follow-up from Airlock",
        body: "This is a demo external email requiring approval.",
      },
      idempotencyKey: "seed-step-demo-pending-1",
      reversible: "non_reversible",
      status: "pending",
    },
  });

  await prisma.simulation.upsert({
    where: { id: "sim_demo_pending" },
    update: {
      summary: "Email will be sent to an external recipient and cannot be fully rolled back.",
      warningsJson: ["External recipient detected", "Provider does not support undo for sent email"],
      blastRadiusJson: { resourceCount: 1, externalDomains: ["example.com"] },
      reversible: "non_reversible",
      artifactsJson: [{ type: "text", label: "subject", value: "Follow-up from Airlock" }],
      freshnessTtlSeconds: 600,
    },
    create: {
      id: "sim_demo_pending",
      planId: approvalPlan.id,
      summary: "Email will be sent to an external recipient and cannot be fully rolled back.",
      warningsJson: ["External recipient detected", "Provider does not support undo for sent email"],
      blastRadiusJson: { resourceCount: 1, externalDomains: ["example.com"] },
      reversible: "non_reversible",
      artifactsJson: [{ type: "text", label: "subject", value: "Follow-up from Airlock" }],
      freshnessTtlSeconds: 600,
    },
  });

  await prisma.approval.upsert({
    where: { id: "approval_demo_pending_1" },
    update: {
      planHash: approvalPlan.planHash,
      requestedBy: operator.id,
      stepUpRequired: true,
      stepUpVerified: false,
      decision: null,
      decidedBy: null,
      decisionNote: null,
      expiresAt: new Date("2026-03-24T18:00:00.000Z"),
    },
    create: {
      id: "approval_demo_pending_1",
      planId: approvalPlan.id,
      planHash: approvalPlan.planHash,
      requestedBy: operator.id,
      stepUpRequired: true,
      stepUpVerified: false,
      expiresAt: new Date("2026-03-24T18:00:00.000Z"),
    },
  });

  await upsertAuditEvent({
    id: "audit_demo_1",
    organizationId: organization.id,
    entityType: "plan",
    entityId: lowRiskPlan.id,
    sequenceNo: 1,
    eventType: "plan.created",
    payloadJson: { status: "ready", riskScore: 20, planHash: lowRiskPlan.planHash },
    occurredAt: new Date("2026-03-24T09:55:00.000Z"),
    hash: "seed-hash-1",
  });

  await upsertAuditEvent({
    id: "audit_demo_2",
    organizationId: organization.id,
    entityType: "execution",
    entityId: readyExecution.id,
    sequenceNo: 2,
    eventType: "execution.finished",
    payloadJson: { status: "succeeded", executionId: readyExecution.id },
    occurredAt: new Date("2026-03-24T10:00:30.000Z"),
    hash: "seed-hash-2",
    prevHash: "seed-hash-1",
  });

  await upsertAuditEvent({
    id: "audit_demo_3",
    organizationId: organization.id,
    entityType: "plan",
    entityId: approvalPlan.id,
    sequenceNo: 3,
    eventType: "plan.policy_decided",
    payloadJson: { decision: "require_approval", riskScore: 78 },
    occurredAt: new Date("2026-03-24T11:00:00.000Z"),
    hash: "seed-hash-3",
    prevHash: "seed-hash-2",
  });

  await upsertAuditEvent({
    id: "audit_demo_4",
    organizationId: organization.id,
    entityType: "approval",
    entityId: "approval_demo_pending_1",
    sequenceNo: 4,
    eventType: "approval.requested",
    payloadJson: { planId: approvalPlan.id, stepUpRequired: true },
    occurredAt: new Date("2026-03-24T11:01:00.000Z"),
    hash: "seed-hash-4",
    prevHash: "seed-hash-3",
  });

  void calendarConnector;
}

void main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error: unknown) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
