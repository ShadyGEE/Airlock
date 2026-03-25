import { prisma } from "../lib/prisma";

export interface PolicyVersionRecord {
  id: string;
  version: number;
  rego: string;
  isActive: boolean;
  createdAt: string;
}

export interface PolicyRecord {
  id: string;
  organizationId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  activeVersionId?: string;
  versions: PolicyVersionRecord[];
}

function mapPolicyVersion(row: {
  id: string;
  version: number;
  rego: string;
  isActive: boolean;
  createdAt: Date;
}): PolicyVersionRecord {
  return {
    id: row.id,
    version: row.version,
    rego: row.rego,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapPolicy(row: {
  id: string;
  organizationId: string;
  name: string;
  createdAt: Date;
  updatedAt: Date;
  versions: Array<{
    id: string;
    version: number;
    rego: string;
    isActive: boolean;
    createdAt: Date;
  }>;
}): PolicyRecord {
  const versions = row.versions
    .map((version) => mapPolicyVersion(version))
    .sort((left, right) => right.version - left.version);
  const activeVersion = versions.find((version) => version.isActive);

  const policy: PolicyRecord = {
    id: row.id,
    organizationId: row.organizationId,
    name: row.name,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    versions,
  };

  if (activeVersion) {
    policy.activeVersionId = activeVersion.id;
  }

  return policy;
}

export async function listPolicies(orgId?: string) {
  const rows = await prisma.policy.findMany({
    ...(orgId ? { where: { organizationId: orgId } } : {}),
    include: { versions: { orderBy: { version: "desc" } } },
    orderBy: { createdAt: "desc" },
  });

  return rows.map((row) => mapPolicy(row));
}

export async function createPolicy(input: { orgId: string; name: string }) {
  const row = await prisma.policy.create({
    data: {
      organizationId: input.orgId,
      name: input.name,
    },
    include: { versions: true },
  });

  return mapPolicy(row);
}

export async function createPolicyVersion(input: { policyId: string; rego: string }) {
  const policy = await prisma.policy.findUnique({
    where: { id: input.policyId },
    include: { versions: true },
  });

  if (!policy) {
    return undefined;
  }

  const nextVersion = (policy.versions[0]?.version ?? 0) + 1;

  const row = await prisma.policyVersion.create({
    data: {
      policyId: input.policyId,
      version: nextVersion,
      rego: input.rego,
      isActive: policy.versions.length === 0,
    },
  });

  return mapPolicyVersion(row);
}

export async function activatePolicyVersion(input: { policyId: string; versionId: string }) {
  const version = await prisma.policyVersion.findFirst({
    where: {
      id: input.versionId,
      policyId: input.policyId,
    },
  });

  if (!version) {
    return undefined;
  }

  await prisma.$transaction([
    prisma.policyVersion.updateMany({
      where: { policyId: input.policyId, isActive: true },
      data: { isActive: false },
    }),
    prisma.policyVersion.update({
      where: { id: input.versionId },
      data: { isActive: true },
    }),
  ]);

  const policy = await prisma.policy.findUnique({
    where: { id: input.policyId },
    include: { versions: true },
  });

  return policy ? mapPolicy(policy) : undefined;
}
