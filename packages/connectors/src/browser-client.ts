import { BrowserRunnerRequestSchema } from "@airlock/contracts";

export interface BrowserRunnerConfig {
  runnerUrl: string;
  internalToken?: string;
}

export interface BrowserRunnerResponse {
  summary: string;
  finalUrl: string;
  allowlisted: boolean;
  chosenLocator?: {
    strategy: "role" | "label" | "text" | "test_id" | "css";
    value: string;
  };
  mutating: boolean;
  artifacts: Array<{
    objectKey: string;
    mediaType: string;
    metadata?: Record<string, unknown>;
  }>;
  domSnippet?: string;
}

export async function callBrowserRunner(
  input: {
    stepKind: string;
    targetUrl: string;
    locator?: { strategy: "role" | "label" | "text" | "test_id" | "css"; value: string };
    input: Record<string, unknown>;
  },
  config: BrowserRunnerConfig,
) {
  const payload = BrowserRunnerRequestSchema.parse(input);
  const response = await fetch(`${config.runnerUrl}/internal/browser/run`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(config.internalToken ? { "x-airlock-internal-token": config.internalToken } : {}),
    },
    body: JSON.stringify(payload),
  });

  const parsed = (await response.json()) as { data?: BrowserRunnerResponse; error?: { message?: string } };
  if (!response.ok || !parsed.data) {
    throw new Error(parsed.error?.message ?? "Browser runner request failed.");
  }

  return parsed.data;
}
