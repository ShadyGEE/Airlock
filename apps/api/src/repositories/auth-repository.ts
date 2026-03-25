import type { AuthenticatorTransportFuture } from "@simplewebauthn/server";
import { prisma } from "../lib/prisma";
import type { Prisma } from "@airlock/db";

export interface AuthUserRecord {
  userId: string;
  email: string;
  displayName: string;
  organizationId: string;
  organizationSlug: string;
  role: "owner" | "approver" | "operator";
}

export interface StoredPasskeyRecord {
  id: string;
  organizationId: string;
  userId: string;
  credentialId: string;
  publicKey: string;
  counter: number;
  transports: AuthenticatorTransportFuture[];
  deviceType?: string;
  backedUp?: boolean;
}

export interface AuthSessionRecord {
  id: string;
  organizationId: string;
  userId: string;
  expiresAt: string;
  revokedAt?: string;
}

function parseRole(role: string): AuthUserRecord["role"] {
  return role.toLowerCase() as AuthUserRecord["role"];
}

function parseJsonArray<T>(value: Prisma.JsonValue | null | undefined): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

export async function getUserByEmailAndOrg(input: { email: string; orgSlug: string }) {
  const membership = await prisma.membership.findFirst({
    where: {
      user: { email: input.email },
      organization: { slug: input.orgSlug },
    },
    include: {
      user: true,
      organization: true,
    },
  });

  if (!membership) {
    return undefined;
  }

  return {
    userId: membership.userId,
    email: membership.user.email,
    displayName: membership.user.displayName,
    organizationId: membership.organizationId,
    organizationSlug: membership.organization.slug,
    role: parseRole(membership.role),
  } satisfies AuthUserRecord;
}

export async function getUserById(userId: string) {
  const membership = await prisma.membership.findFirst({
    where: { userId },
    include: { user: true, organization: true },
    orderBy: { createdAt: "asc" },
  });

  if (!membership) {
    return undefined;
  }

  return {
    userId: membership.userId,
    email: membership.user.email,
    displayName: membership.user.displayName,
    organizationId: membership.organizationId,
    organizationSlug: membership.organization.slug,
    role: parseRole(membership.role),
  } satisfies AuthUserRecord;
}

export async function listPasskeysForUser(userId: string) {
  const rows = await prisma.passkey.findMany({
    where: { userId },
    orderBy: { createdAt: "asc" },
  });

  return rows.map(
    (row) =>
      ({
        id: row.id,
        organizationId: row.organizationId,
        userId: row.userId,
        credentialId: row.credentialId,
        publicKey: row.publicKey,
        counter: row.counter,
        transports: parseJsonArray<AuthenticatorTransportFuture>(row.transportsJson),
        ...(row.deviceType ? { deviceType: row.deviceType } : {}),
        ...(typeof row.backedUp === "boolean" ? { backedUp: row.backedUp } : {}),
      }) satisfies StoredPasskeyRecord,
  );
}

export async function getPasskeyByCredentialId(credentialId: string) {
  const row = await prisma.passkey.findUnique({
    where: { credentialId },
  });

  if (!row) {
    return undefined;
  }

  return {
    id: row.id,
    organizationId: row.organizationId,
    userId: row.userId,
    credentialId: row.credentialId,
    publicKey: row.publicKey,
    counter: row.counter,
    transports: parseJsonArray<AuthenticatorTransportFuture>(row.transportsJson),
    ...(row.deviceType ? { deviceType: row.deviceType } : {}),
    ...(typeof row.backedUp === "boolean" ? { backedUp: row.backedUp } : {}),
  } satisfies StoredPasskeyRecord;
}

export async function createWebAuthnChallenge(input: {
  organizationId: string;
  userId: string;
  challenge: string;
  kind: "registration" | "authentication";
  expiresAt: Date;
}) {
  return prisma.webAuthnChallenge.create({
    data: {
      organizationId: input.organizationId,
      userId: input.userId,
      challenge: input.challenge,
      kind: input.kind,
      expiresAt: input.expiresAt,
    },
  });
}

export async function consumeWebAuthnChallenge(input: {
  userId: string;
  organizationId: string;
  kind: "registration" | "authentication";
}) {
  const row = await prisma.webAuthnChallenge.findFirst({
    where: {
      userId: input.userId,
      organizationId: input.organizationId,
      kind: input.kind,
      expiresAt: { gt: new Date() },
      consumedAt: null,
    },
    orderBy: { createdAt: "desc" },
  });

  if (!row) {
    return undefined;
  }

  await prisma.webAuthnChallenge.update({
    where: { id: row.id },
    data: { consumedAt: new Date() },
  });

  return row.challenge;
}

export async function createPasskey(input: {
  organizationId: string;
  userId: string;
  credentialId: string;
  publicKey: string;
  counter: number;
  transports: AuthenticatorTransportFuture[];
  deviceType?: string;
  backedUp?: boolean;
}) {
  return prisma.passkey.create({
    data: {
      organizationId: input.organizationId,
      userId: input.userId,
      credentialId: input.credentialId,
      publicKey: input.publicKey,
      counter: input.counter,
      transportsJson: input.transports,
      ...(input.deviceType ? { deviceType: input.deviceType } : {}),
      ...(typeof input.backedUp === "boolean" ? { backedUp: input.backedUp } : {}),
    },
  });
}

export async function updatePasskeyCounter(input: { credentialId: string; counter: number }) {
  return prisma.passkey.update({
    where: { credentialId: input.credentialId },
    data: { counter: input.counter },
  });
}

export async function createSession(input: {
  sessionId: string;
  organizationId: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
}) {
  const row = await prisma.authSession.create({
    data: {
      id: input.sessionId,
      organizationId: input.organizationId,
      userId: input.userId,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
    },
  });

  return {
    id: row.id,
    organizationId: row.organizationId,
    userId: row.userId,
    expiresAt: row.expiresAt.toISOString(),
  } satisfies AuthSessionRecord;
}

export async function getSessionById(sessionId: string) {
  const row = await prisma.authSession.findUnique({
    where: { id: sessionId },
  });

  if (!row) {
    return undefined;
  }

  return {
    id: row.id,
    organizationId: row.organizationId,
    userId: row.userId,
    expiresAt: row.expiresAt.toISOString(),
    ...(row.revokedAt ? { revokedAt: row.revokedAt.toISOString() } : {}),
    tokenHash: row.tokenHash,
  };
}

export async function revokeSession(sessionId: string) {
  await prisma.authSession.update({
    where: { id: sessionId },
    data: { revokedAt: new Date() },
  });
}
