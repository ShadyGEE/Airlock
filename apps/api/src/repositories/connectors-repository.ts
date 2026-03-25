import type { Prisma } from "@airlock/db";
import { ConnectorProvider, ConnectorStatus } from "@airlock/db";
import { prisma } from "../lib/prisma";

function parseJsonArray(value: Prisma.JsonValue | null | undefined): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];
}

export interface ConnectorRecord {
  id: string;
  orgId: string;
  provider: "gmail" | "gcal" | "slack" | "browser";
  displayName: string;
  status: "active" | "disconnected" | "error";
  scopes: string[];
  hasCredentials: boolean;
  keyVersion?: string;
  credentialUpdatedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ConnectorRuntimeRecord {
  id: string;
  orgId: string;
  provider: ConnectorRecord["provider"];
  displayName: string;
  scopes: string[];
  keyVersion?: string;
  encryptedCredential?: Prisma.JsonValue;
}

function toDbProvider(provider: ConnectorRecord["provider"]) {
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

function fromDbProvider(provider: ConnectorProvider): ConnectorRecord["provider"] {
  switch (provider) {
    case ConnectorProvider.GMAIL:
      return "gmail";
    case ConnectorProvider.GCAL:
      return "gcal";
    case ConnectorProvider.SLACK:
      return "slack";
    case ConnectorProvider.BROWSER:
      return "browser";
  }
}

function fromDbStatus(status: ConnectorStatus): ConnectorRecord["status"] {
  switch (status) {
    case ConnectorStatus.ACTIVE:
      return "active";
    case ConnectorStatus.DISCONNECTED:
      return "disconnected";
    case ConnectorStatus.ERROR:
      return "error";
  }
}

function mapConnector(
  row: Prisma.ConnectorGetPayload<{ include: { credential: true } }>,
): ConnectorRecord {
  const connector: ConnectorRecord = {
    id: row.id,
    orgId: row.organizationId,
    provider: fromDbProvider(row.provider),
    displayName: row.displayName,
    status: fromDbStatus(row.status),
    scopes: parseJsonArray(row.scopesJson),
    hasCredentials: Boolean(row.credential),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };

  if (row.credential) {
    connector.keyVersion = row.credential.keyVersion;
    connector.credentialUpdatedAt = row.credential.updatedAt.toISOString();
  }

  return connector;
}

export async function listConnectors(orgId?: string) {
  const rows = orgId
    ? await prisma.connector.findMany({
        where: { organizationId: orgId },
        include: { credential: true },
        orderBy: { createdAt: "desc" },
      })
    : await prisma.connector.findMany({
        include: { credential: true },
        orderBy: { createdAt: "desc" },
      });

  return rows.map((row) => mapConnector(row));
}

export async function getConnectorById(connectorId: string) {
  const row = await prisma.connector.findUnique({
    where: { id: connectorId },
    include: { credential: true },
  });

  return row ? mapConnector(row) : undefined;
}

export async function createConnector(input: {
  orgId: string;
  provider: ConnectorRecord["provider"];
  displayName: string;
  scopes: string[];
}) {
  const row = await prisma.connector.create({
    data: {
      organizationId: input.orgId,
      provider: toDbProvider(input.provider),
      displayName: input.displayName,
      status: ConnectorStatus.DISCONNECTED,
      scopesJson: input.scopes,
    },
    include: { credential: true },
  });

  return mapConnector(row);
}

export async function upsertConnectorCredential(input: {
  connectorId: string;
  keyVersion: string;
  encryptedJson: Record<string, unknown>;
  scopes: string[];
  status: ConnectorRecord["status"];
}) {
  const row = await prisma.connector.update({
    where: { id: input.connectorId },
    data: {
      status:
        input.status === "active"
          ? ConnectorStatus.ACTIVE
          : input.status === "error"
            ? ConnectorStatus.ERROR
            : ConnectorStatus.DISCONNECTED,
      scopesJson: input.scopes,
      credential: {
        upsert: {
          update: {
            keyVersion: input.keyVersion,
            encryptedJson: input.encryptedJson as Prisma.InputJsonValue,
          },
          create: {
            keyVersion: input.keyVersion,
            encryptedJson: input.encryptedJson as Prisma.InputJsonValue,
          },
        },
      },
    },
    include: { credential: true },
  });

  return mapConnector(row);
}

export async function deleteConnector(connectorId: string) {
  await prisma.connector.delete({
    where: { id: connectorId },
  });
}

export async function getConnectorRuntime(connectorId: string) {
  const row = await prisma.connector.findUnique({
    where: { id: connectorId },
    include: { credential: true },
  });

  if (!row) {
    return undefined;
  }

  const runtime: ConnectorRuntimeRecord = {
    id: row.id,
    orgId: row.organizationId,
    provider: fromDbProvider(row.provider),
    displayName: row.displayName,
    scopes: parseJsonArray(row.scopesJson),
  };

  if (row.credential) {
    runtime.keyVersion = row.credential.keyVersion;
    runtime.encryptedCredential = row.credential.encryptedJson;
  }

  return runtime;
}

export async function updateConnectorCredentialEnvelope(input: {
  connectorId: string;
  keyVersion: string;
  encryptedJson: Record<string, unknown>;
  scopes: string[];
}) {
  const row = await prisma.connector.update({
    where: { id: input.connectorId },
    data: {
      scopesJson: input.scopes,
      status: ConnectorStatus.ACTIVE,
      credential: {
        update: {
          keyVersion: input.keyVersion,
          encryptedJson: input.encryptedJson as Prisma.InputJsonValue,
        },
      },
    },
    include: { credential: true },
  });

  return mapConnector(row);
}
