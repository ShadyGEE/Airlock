const SLACK_AUTH_BASE_URL = "https://slack.com/oauth/v2/authorize";
const SLACK_TOKEN_URL = "https://slack.com/api/oauth.v2.access";

export interface SlackOAuthExchangeInput {
  clientId: string;
  clientSecret: string;
  code: string;
  redirectUri: string;
}

export interface SlackOAuthTokenSet {
  accessToken: string;
  tokenType?: string;
  scope: string[];
  teamId?: string;
  teamName?: string;
  botUserId?: string;
}

export function getSlackScopes() {
  return ["chat:write", "channels:history", "groups:history", "im:history", "mpim:history"];
}

export function buildSlackOAuthUrl(input: {
  clientId: string;
  redirectUri: string;
  state: string;
  scopes: string[];
}) {
  const url = new URL(SLACK_AUTH_BASE_URL);
  url.searchParams.set("client_id", input.clientId);
  url.searchParams.set("redirect_uri", input.redirectUri);
  url.searchParams.set("scope", input.scopes.join(","));
  url.searchParams.set("state", input.state);
  return url.toString();
}

export async function exchangeSlackCode(input: SlackOAuthExchangeInput): Promise<SlackOAuthTokenSet> {
  const response = await fetch(SLACK_TOKEN_URL, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      client_id: input.clientId,
      client_secret: input.clientSecret,
      code: input.code,
      redirect_uri: input.redirectUri,
    }),
  });

  const payload = (await response.json()) as {
    ok?: boolean;
    access_token?: string;
    token_type?: string;
    scope?: string;
    bot_user_id?: string;
    team?: {
      id?: string;
      name?: string;
    };
    error?: string;
  };

  if (!response.ok || !payload.ok || !payload.access_token) {
    throw new Error(payload.error ?? "Slack OAuth exchange failed.");
  }

  return {
    accessToken: payload.access_token,
    ...(payload.token_type ? { tokenType: payload.token_type } : {}),
    scope: payload.scope ? payload.scope.split(",").filter((entry) => entry.length > 0) : [],
    ...(payload.bot_user_id ? { botUserId: payload.bot_user_id } : {}),
    ...(payload.team?.id ? { teamId: payload.team.id } : {}),
    ...(payload.team?.name ? { teamName: payload.team.name } : {}),
  };
}
