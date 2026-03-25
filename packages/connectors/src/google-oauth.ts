const GOOGLE_AUTH_BASE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";

export type GoogleConnectorKind = "gmail" | "gcal";

export interface GoogleOAuthExchangeInput {
  clientId: string;
  clientSecret: string;
  code: string;
  redirectUri: string;
}

export interface GoogleOAuthTokenSet {
  accessToken: string;
  refreshToken?: string;
  expiryDate?: string;
  scope: string[];
  tokenType?: string;
  idToken?: string;
}

export function getGoogleScopes(kind: GoogleConnectorKind) {
  switch (kind) {
    case "gmail":
      return [
        "https://www.googleapis.com/auth/gmail.readonly",
        "https://www.googleapis.com/auth/gmail.modify",
        "https://www.googleapis.com/auth/gmail.compose",
        "https://www.googleapis.com/auth/gmail.send",
      ];
    case "gcal":
      return ["https://www.googleapis.com/auth/calendar.events"];
  }
}

export function buildGoogleOAuthUrl(input: {
  clientId: string;
  redirectUri: string;
  state: string;
  scopes: string[];
}) {
  const url = new URL(GOOGLE_AUTH_BASE_URL);
  url.searchParams.set("client_id", input.clientId);
  url.searchParams.set("redirect_uri", input.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", input.scopes.join(" "));
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("state", input.state);
  return url.toString();
}

export async function exchangeGoogleCode(input: GoogleOAuthExchangeInput): Promise<GoogleOAuthTokenSet> {
  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      code: input.code,
      client_id: input.clientId,
      client_secret: input.clientSecret,
      redirect_uri: input.redirectUri,
      grant_type: "authorization_code",
    }),
  });

  const payload = (await response.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    token_type?: string;
    id_token?: string;
    error?: string;
    error_description?: string;
  };

  if (!response.ok || !payload.access_token) {
    throw new Error(payload.error_description ?? payload.error ?? "Google OAuth exchange failed.");
  }

  return {
    accessToken: payload.access_token,
    ...(payload.refresh_token ? { refreshToken: payload.refresh_token } : {}),
    ...(typeof payload.expires_in === "number"
      ? { expiryDate: new Date(Date.now() + payload.expires_in * 1000).toISOString() }
      : {}),
    scope: payload.scope ? payload.scope.split(" ").filter((entry) => entry.length > 0) : [],
    ...(payload.token_type ? { tokenType: payload.token_type } : {}),
    ...(payload.id_token ? { idToken: payload.id_token } : {}),
  };
}
