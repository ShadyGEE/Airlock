import type { ProviderCredential } from "./base";
import { withSpan } from "@airlock/observability";

export interface GoogleRefreshConfig {
  clientId: string;
  clientSecret: string;
}

function isExpired(expiryDate?: string) {
  if (!expiryDate) {
    return false;
  }

  return new Date(expiryDate).getTime() <= Date.now() + 60_000;
}

export async function ensureGoogleAccessToken(
  credential: ProviderCredential,
  config: GoogleRefreshConfig,
): Promise<ProviderCredential> {
  if (credential.accessToken && !isExpired(credential.expiryDate)) {
    return credential;
  }

  if (!credential.refreshToken) {
    throw new Error("Connector is missing a refresh token for Google access.");
  }

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      refresh_token: credential.refreshToken,
      grant_type: "refresh_token",
    }),
  });

  const payload = (await response.json()) as {
    access_token?: string;
    expires_in?: number;
    scope?: string;
    token_type?: string;
    error?: string;
    error_description?: string;
  };

  if (!response.ok || !payload.access_token) {
    throw new Error(payload.error_description ?? payload.error ?? "Google token refresh failed.");
  }

  return {
    ...credential,
    accessToken: payload.access_token,
    ...(typeof payload.expires_in === "number"
      ? { expiryDate: new Date(Date.now() + payload.expires_in * 1000).toISOString() }
      : credential.expiryDate
        ? { expiryDate: credential.expiryDate }
        : {}),
    scopes: payload.scope ? payload.scope.split(" ").filter((entry) => entry.length > 0) : credential.scopes,
    ...(payload.token_type ? { tokenType: payload.token_type } : {}),
  };
}

export async function googleJsonRequest<T>(input: {
  credential: ProviderCredential;
  config: GoogleRefreshConfig;
  path: string;
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: Record<string, unknown>;
}) {
  return withSpan(
    "connector.google.request",
    {
      "airlock.connector.path": input.path,
      "http.method": input.method ?? "GET",
    },
    async () => {
      const credential = await ensureGoogleAccessToken(input.credential, input.config);
      const response = await fetch(`https://www.googleapis.com${input.path}`, {
        method: input.method ?? "GET",
        headers: {
          authorization: `Bearer ${credential.accessToken}`,
          ...(input.body ? { "content-type": "application/json" } : {}),
        },
        ...(input.body ? { body: JSON.stringify(input.body) } : {}),
      });

      const payload = (await response.json()) as T & { error?: { message?: string } };
      if (!response.ok) {
        throw new Error(payload.error?.message ?? `Google API request failed for ${input.path}`);
      }

      return {
        payload,
        credential,
      };
    },
  );
}
