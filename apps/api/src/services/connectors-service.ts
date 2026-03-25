import { SignJWT, jwtVerify } from "jose";
import {
  buildGoogleOAuthUrl,
  buildSlackOAuthUrl,
  exchangeGoogleCode,
  exchangeSlackCode,
  getGoogleScopes,
  getSlackScopes,
} from "@airlock/connectors";
import { encryptJson } from "@airlock/crypto";
import { ApiError } from "../lib/errors";
import { apiEnv } from "../lib/env";
import {
  createConnector,
  deleteConnector,
  getConnectorById,
  listConnectors,
  upsertConnectorCredential,
} from "../repositories/connectors-repository";

const encoder = new TextEncoder();
const oauthStateSecret = () => encoder.encode(apiEnv.SESSION_SECRET);

type OAuthStatePayload = {
  connectorId: string;
  orgId: string;
  userId: string;
  provider: "gmail" | "gcal" | "slack";
};

function getGoogleCallbackUrl() {
  return `${apiEnv.API_BASE_URL}/api/v1/connectors/google/callback`;
}

function getSlackCallbackUrl() {
  return `${apiEnv.API_BASE_URL}/api/v1/connectors/slack/callback`;
}

async function signOAuthState(payload: OAuthStatePayload) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(oauthStateSecret());
}

async function verifyOAuthState(state: string) {
  const verified = await jwtVerify(state, oauthStateSecret());
  const connectorId = verified.payload["connectorId"];
  const orgId = verified.payload["orgId"];
  const userId = verified.payload["userId"];
  const provider = verified.payload["provider"];

  if (
    typeof connectorId !== "string" ||
    typeof orgId !== "string" ||
    typeof userId !== "string" ||
    (provider !== "gmail" && provider !== "gcal" && provider !== "slack")
  ) {
    throw new ApiError(400, "INVALID_OAUTH_STATE", "Connector OAuth state is invalid.");
  }

  return {
    connectorId,
    orgId,
    userId,
    provider,
  } satisfies OAuthStatePayload;
}

export async function listConnectorInventory(orgId?: string) {
  return listConnectors(orgId);
}

export async function createConnectorRecord(input: {
  orgId: string;
  provider: "gmail" | "gcal" | "slack" | "browser";
  displayName: string;
}) {
  const scopes =
    input.provider === "gmail" || input.provider === "gcal"
      ? getGoogleScopes(input.provider)
      : input.provider === "slack"
        ? getSlackScopes()
        : [];

  return createConnector({
    orgId: input.orgId,
    provider: input.provider,
    displayName: input.displayName,
    scopes,
  });
}

export async function beginConnectorOAuth(input: {
  connectorId: string;
  userId: string;
  orgId: string;
}) {
  const connector = await getConnectorById(input.connectorId);
  if (!connector || connector.orgId !== input.orgId) {
    return undefined;
  }

  if (connector.provider !== "gmail" && connector.provider !== "gcal" && connector.provider !== "slack") {
    throw new ApiError(400, "OAUTH_NOT_SUPPORTED", "OAuth is not supported for this connector.");
  }

  const state = await signOAuthState({
    connectorId: connector.id,
    orgId: input.orgId,
    userId: input.userId,
    provider: connector.provider,
  });

  if (connector.provider === "gmail" || connector.provider === "gcal") {
    if (!apiEnv.GOOGLE_CLIENT_ID || !apiEnv.GOOGLE_CLIENT_SECRET) {
      throw new ApiError(500, "GOOGLE_OAUTH_NOT_CONFIGURED", "Google OAuth credentials are not configured.");
    }

    return {
      connectorId: connector.id,
      authorizationUrl: buildGoogleOAuthUrl({
        clientId: apiEnv.GOOGLE_CLIENT_ID,
        redirectUri: getGoogleCallbackUrl(),
        state,
        scopes: connector.scopes,
      }),
    };
  }

  if (!apiEnv.SLACK_CLIENT_ID || !apiEnv.SLACK_CLIENT_SECRET) {
    throw new ApiError(500, "SLACK_OAUTH_NOT_CONFIGURED", "Slack OAuth credentials are not configured.");
  }

  return {
    connectorId: connector.id,
    authorizationUrl: buildSlackOAuthUrl({
      clientId: apiEnv.SLACK_CLIENT_ID,
      redirectUri: getSlackCallbackUrl(),
      state,
      scopes: connector.scopes,
    }),
  };
}

export async function completeGoogleOAuth(input: {
  code: string;
  state: string;
}) {
  if (!apiEnv.GOOGLE_CLIENT_ID || !apiEnv.GOOGLE_CLIENT_SECRET) {
    throw new ApiError(500, "GOOGLE_OAUTH_NOT_CONFIGURED", "Google OAuth credentials are not configured.");
  }

  const state = await verifyOAuthState(input.state);
  const connector = await getConnectorById(state.connectorId);
  if (
    !connector ||
    connector.orgId !== state.orgId ||
    connector.provider !== state.provider ||
    (connector.provider !== "gmail" && connector.provider !== "gcal")
  ) {
    throw new ApiError(404, "CONNECTOR_NOT_FOUND", "Connector for OAuth callback was not found.");
  }

  const tokenSet = await exchangeGoogleCode({
    clientId: apiEnv.GOOGLE_CLIENT_ID,
    clientSecret: apiEnv.GOOGLE_CLIENT_SECRET,
    code: input.code,
    redirectUri: getGoogleCallbackUrl(),
  });

  const requestedScopes = new Set(connector.scopes);
  const grantedScopes = tokenSet.scope;
  const expandedScopes = grantedScopes.filter((scope) => !requestedScopes.has(scope));
  if (expandedScopes.length > 0) {
    throw new ApiError(
      400,
      "OAUTH_SCOPE_EXPANSION_BLOCKED",
      `OAuth grant returned unexpected scopes: ${expandedScopes.join(", ")}`,
    );
  }

  const encrypted = encryptJson(
    {
      provider: connector.provider,
      accessToken: tokenSet.accessToken,
      ...(tokenSet.refreshToken ? { refreshToken: tokenSet.refreshToken } : {}),
      ...(tokenSet.expiryDate ? { expiryDate: tokenSet.expiryDate } : {}),
      ...(tokenSet.tokenType ? { tokenType: tokenSet.tokenType } : {}),
      ...(tokenSet.idToken ? { idToken: tokenSet.idToken } : {}),
      scopes: grantedScopes,
    },
    apiEnv.ENCRYPTION_MASTER_KEY,
  );

  await upsertConnectorCredential({
    connectorId: connector.id,
    keyVersion: encrypted.keyVersion,
    encryptedJson: encrypted as unknown as Record<string, unknown>,
    scopes: grantedScopes,
    status: "active",
  });

  return {
    connectorId: connector.id,
    provider: connector.provider,
    status: "active" as const,
  };
}

export async function completeSlackOAuth(input: {
  code: string;
  state: string;
}) {
  if (!apiEnv.SLACK_CLIENT_ID || !apiEnv.SLACK_CLIENT_SECRET) {
    throw new ApiError(500, "SLACK_OAUTH_NOT_CONFIGURED", "Slack OAuth credentials are not configured.");
  }

  const state = await verifyOAuthState(input.state);
  const connector = await getConnectorById(state.connectorId);
  if (!connector || connector.orgId !== state.orgId || connector.provider !== "slack" || connector.provider !== state.provider) {
    throw new ApiError(404, "CONNECTOR_NOT_FOUND", "Connector for OAuth callback was not found.");
  }

  const tokenSet = await exchangeSlackCode({
    clientId: apiEnv.SLACK_CLIENT_ID,
    clientSecret: apiEnv.SLACK_CLIENT_SECRET,
    code: input.code,
    redirectUri: getSlackCallbackUrl(),
  });

  const requestedScopes = new Set(connector.scopes);
  const grantedScopes = tokenSet.scope;
  const expandedScopes = grantedScopes.filter((scope) => !requestedScopes.has(scope));
  if (expandedScopes.length > 0) {
    throw new ApiError(
      400,
      "OAUTH_SCOPE_EXPANSION_BLOCKED",
      `OAuth grant returned unexpected scopes: ${expandedScopes.join(", ")}`,
    );
  }

  const encrypted = encryptJson(
    {
      provider: connector.provider,
      accessToken: tokenSet.accessToken,
      ...(tokenSet.tokenType ? { tokenType: tokenSet.tokenType } : {}),
      ...(tokenSet.teamId ? { teamId: tokenSet.teamId } : {}),
      ...(tokenSet.teamName ? { teamName: tokenSet.teamName } : {}),
      ...(tokenSet.botUserId ? { botUserId: tokenSet.botUserId } : {}),
      scopes: grantedScopes,
    },
    apiEnv.ENCRYPTION_MASTER_KEY,
  );

  await upsertConnectorCredential({
    connectorId: connector.id,
    keyVersion: encrypted.keyVersion,
    encryptedJson: encrypted as unknown as Record<string, unknown>,
    scopes: grantedScopes,
    status: "active",
  });

  return {
    connectorId: connector.id,
    provider: connector.provider,
    status: "active" as const,
  };
}

export async function removeConnector(connectorId: string) {
  await deleteConnector(connectorId);
  return { success: true as const };
}
