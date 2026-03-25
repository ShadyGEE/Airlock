import { randomUUID } from "node:crypto";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { SignJWT, jwtVerify } from "jose";
import { sha256 } from "@airlock/crypto";
import { ApiError } from "../lib/errors";
import { apiEnv } from "../lib/env";
import {
  consumeWebAuthnChallenge,
  createPasskey,
  createSession,
  createWebAuthnChallenge,
  getPasskeyByCredentialId,
  getSessionById,
  getUserByEmailAndOrg,
  getUserById,
  listPasskeysForUser,
  revokeSession,
  updatePasskeyCounter,
} from "../repositories/auth-repository";

const encoder = new TextEncoder();
type SessionRole = "admin" | "approver" | "operator";

function asRecord(value: unknown) {
  if (!value || typeof value !== "object") {
    throw new ApiError(400, "INVALID_WEBAUTHN_RESPONSE", "WebAuthn response payload is malformed.");
  }

  return value as Record<string, unknown>;
}

function sessionSecret() {
  return encoder.encode(apiEnv.SESSION_SECRET);
}

function mapRole(role: "owner" | "approver" | "operator"): SessionRole {
  return role === "owner" ? "admin" : role;
}

export async function beginLogin(input: { email: string; orgSlug: string }) {
  const user = await getUserByEmailAndOrg(input);
  if (!user) {
    throw new ApiError(404, "USER_NOT_FOUND", "No user was found for the provided organization and email.");
  }

  const passkeys = await listPasskeysForUser(user.userId);

  return {
    userId: user.userId,
    displayName: user.displayName,
    email: user.email,
    orgSlug: user.organizationSlug,
    hasPasskeys: passkeys.length > 0,
  };
}

export async function generatePasskeyRegistrationOptions(input: { userId: string }) {
  const user = await getUserById(input.userId);
  if (!user) {
    throw new ApiError(404, "USER_NOT_FOUND", "Authenticated user was not found.");
  }

  const existingPasskeys = await listPasskeysForUser(user.userId);
  const options = await generateRegistrationOptions({
    rpID: apiEnv.WEBAUTHN_RP_ID,
    rpName: apiEnv.WEBAUTHN_RP_NAME,
    userName: user.email,
    userDisplayName: user.displayName,
    userID: Buffer.from(user.userId, "utf8"),
    authenticatorSelection: {
      residentKey: "preferred",
      userVerification: "preferred",
    },
    excludeCredentials: existingPasskeys.map((passkey) => ({
      id: passkey.credentialId,
      transports: passkey.transports,
    })),
  });

  await createWebAuthnChallenge({
    organizationId: user.organizationId,
    userId: user.userId,
    challenge: options.challenge,
    kind: "registration",
    expiresAt: new Date(Date.now() + 5 * 60 * 1000),
  });

  return options;
}

export async function verifyPasskeyRegistration(input: {
  userId: string;
  response: unknown;
}) {
  const user = await getUserById(input.userId);
  if (!user) {
    throw new ApiError(404, "USER_NOT_FOUND", "Authenticated user was not found.");
  }

  const expectedChallenge = await consumeWebAuthnChallenge({
    userId: user.userId,
    organizationId: user.organizationId,
    kind: "registration",
  });

  if (!expectedChallenge) {
    throw new ApiError(400, "CHALLENGE_NOT_FOUND", "Registration challenge is missing or expired.");
  }

  const response = asRecord(input.response);

  const verification = await verifyRegistrationResponse({
    response: response as never,
    expectedChallenge,
    expectedOrigin: apiEnv.WEBAUTHN_ORIGIN,
    expectedRPID: apiEnv.WEBAUTHN_RP_ID,
  });

  if (!verification.verified || !verification.registrationInfo) {
    throw new ApiError(400, "PASSKEY_REGISTRATION_FAILED", "Passkey registration could not be verified.");
  }

  const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;

  await createPasskey({
    organizationId: user.organizationId,
    userId: user.userId,
    credentialId: credential.id,
    publicKey: Buffer.from(credential.publicKey).toString("base64"),
    counter: credential.counter,
    transports: credential.transports ?? [],
    deviceType: credentialDeviceType,
    backedUp: credentialBackedUp,
  });

  return {
    verified: true,
  };
}

export async function generatePasskeyAuthenticationOptions(input: { email: string; orgSlug: string }) {
  const user = await getUserByEmailAndOrg(input);
  if (!user) {
    throw new ApiError(404, "USER_NOT_FOUND", "No user was found for the provided organization and email.");
  }

  const passkeys = await listPasskeysForUser(user.userId);
  if (passkeys.length === 0) {
    throw new ApiError(400, "NO_PASSKEYS_REGISTERED", "This user does not have any registered passkeys.");
  }

  const options = await generateAuthenticationOptions({
    rpID: apiEnv.WEBAUTHN_RP_ID,
    userVerification: "preferred",
    allowCredentials: passkeys.map((passkey) => ({
      id: passkey.credentialId,
      transports: passkey.transports,
    })),
  });

  await createWebAuthnChallenge({
    organizationId: user.organizationId,
    userId: user.userId,
    challenge: options.challenge,
    kind: "authentication",
    expiresAt: new Date(Date.now() + 5 * 60 * 1000),
  });

  return {
    userId: user.userId,
    options,
  };
}

async function issueSessionToken(input: {
  sessionId: string;
  userId: string;
  organizationId: string;
  role: "owner" | "approver" | "operator";
  expiresAt: Date;
}) {
  return new SignJWT({
    sub: input.userId,
    orgId: input.organizationId,
    role: mapRole(input.role),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(input.expiresAt)
    .setJti(input.sessionId)
    .sign(sessionSecret());
}

export async function verifyPasskeyAuthentication(input: {
  userId: string;
  response: unknown;
}) {
  const user = await getUserById(input.userId);
  if (!user) {
    throw new ApiError(404, "USER_NOT_FOUND", "No user was found for the provided authentication request.");
  }

  const expectedChallenge = await consumeWebAuthnChallenge({
    userId: user.userId,
    organizationId: user.organizationId,
    kind: "authentication",
  });

  if (!expectedChallenge) {
    throw new ApiError(400, "CHALLENGE_NOT_FOUND", "Authentication challenge is missing or expired.");
  }

  const response = asRecord(input.response);
  const credentialId = response["id"];
  if (typeof credentialId !== "string") {
    throw new ApiError(400, "INVALID_WEBAUTHN_RESPONSE", "WebAuthn response is missing a credential ID.");
  }

  const passkey = await getPasskeyByCredentialId(credentialId);
  if (!passkey) {
    throw new ApiError(404, "PASSKEY_NOT_FOUND", "Passkey could not be located.");
  }

  const verification = await verifyAuthenticationResponse({
    response: response as never,
    expectedChallenge,
    expectedOrigin: apiEnv.WEBAUTHN_ORIGIN,
    expectedRPID: apiEnv.WEBAUTHN_RP_ID,
    credential: {
      id: passkey.credentialId,
      publicKey: Buffer.from(passkey.publicKey, "base64"),
      counter: passkey.counter,
      transports: passkey.transports,
    },
  });

  if (!verification.verified) {
    throw new ApiError(400, "PASSKEY_AUTH_FAILED", "Passkey authentication failed.");
  }

  await updatePasskeyCounter({
    credentialId: passkey.credentialId,
    counter: verification.authenticationInfo.newCounter,
  });

  const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000);
  const sessionId = randomUUID();

  const token = await issueSessionToken({
    sessionId,
    userId: user.userId,
    organizationId: user.organizationId,
    role: user.role,
    expiresAt,
  });

  await createSession({
    sessionId,
    organizationId: user.organizationId,
    userId: user.userId,
    tokenHash: sha256(token),
    expiresAt,
  });

  return {
    token,
    expiresAt: expiresAt.toISOString(),
    user: {
      id: user.userId,
      email: user.email,
      displayName: user.displayName,
      orgId: user.organizationId,
      orgSlug: user.organizationSlug,
      role: mapRole(user.role),
    },
  };
}

export async function validateSessionToken(token: string) {
  try {
    const verified = await jwtVerify(token, sessionSecret());
    const sessionId = verified.protectedHeader.alg === "HS256" ? verified.payload.jti : undefined;
    if (!sessionId || typeof verified.payload.sub !== "string" || typeof verified.payload["orgId"] !== "string") {
      return null;
    }

    const session = await getSessionById(sessionId);
    if (
      !session ||
      session.revokedAt ||
      session.tokenHash !== sha256(token) ||
      new Date(session.expiresAt) <= new Date()
    ) {
      return null;
    }

    const user = await getUserById(verified.payload.sub);
    if (!user) {
      return null;
    }

    return {
      sessionId,
      userId: user.userId,
      orgId: user.organizationId,
      role: mapRole(user.role),
    };
  } catch {
    return null;
  }
}

export async function logoutSession(sessionId: string) {
  await revokeSession(sessionId);
}
