import type { ProviderCredential } from "./base";
import { withSpan } from "@airlock/observability";

function requireSlackToken(credential: ProviderCredential) {
  if (!credential.accessToken) {
    throw new Error("Slack connector is missing an access token.");
  }

  return credential.accessToken;
}

export async function slackApiRequest<T>(input: {
  credential: ProviderCredential;
  method: string;
  body?: Record<string, unknown>;
}) {
  return withSpan(
    "connector.slack.request",
    {
      "airlock.connector.method": input.method,
    },
    async () => {
      const response = await fetch(`https://slack.com/api/${input.method}`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${requireSlackToken(input.credential)}`,
          "content-type": "application/json; charset=utf-8",
        },
        ...(input.body ? { body: JSON.stringify(input.body) } : {}),
      });

      const payload = (await response.json()) as T & { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error ?? `Slack API request failed for ${input.method}`);
      }

      return payload;
    },
  );
}
