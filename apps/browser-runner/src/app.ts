import Fastify from "fastify";
import { BrowserRunnerRequestSchema } from "@airlock/contracts";
import { withSpan } from "@airlock/observability";

const blockedHosts = new Set(["localhost", "127.0.0.1", "::1", "169.254.169.254", "metadata.google.internal"]);
const mutatingStepKinds = new Set(["browser.click", "browser.fill", "browser.submit"]);

export interface BrowserRunnerAppConfig {
  allowedBrowserDomains: string[];
  internalToken?: string;
  timeoutMs: number;
}

function isPrivateIpv4(host: string) {
  const rawParts = host.split(".");
  if (rawParts.length !== 4) {
    return false;
  }

  const first = Number(rawParts[0]);
  const second = Number(rawParts[1]);
  const third = Number(rawParts[2]);
  const fourth = Number(rawParts[3]);
  const parts = [first, second, third, fourth];

  if (parts.some((part) => Number.isNaN(part) || part < 0 || part > 255)) {
    return false;
  }

  return (
    first === 10 ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168) ||
    (first === 169 && second === 254)
  );
}

function chooseLocator(input: {
  locator?: { strategy: "role" | "label" | "text" | "test_id" | "css"; value: string };
  rawInput: Record<string, unknown>;
}) {
  if (input.locator) {
    return input.locator;
  }

  const role = typeof input.rawInput["role"] === "string" ? input.rawInput["role"] : undefined;
  const label = typeof input.rawInput["label"] === "string" ? input.rawInput["label"] : undefined;
  const text = typeof input.rawInput["text"] === "string" ? input.rawInput["text"] : undefined;
  const testId = typeof input.rawInput["testId"] === "string" ? input.rawInput["testId"] : undefined;
  const css = typeof input.rawInput["css"] === "string" ? input.rawInput["css"] : undefined;

  if (role) return { strategy: "role" as const, value: role };
  if (label) return { strategy: "label" as const, value: label };
  if (text) return { strategy: "text" as const, value: text };
  if (testId) return { strategy: "test_id" as const, value: testId };
  if (css) return { strategy: "css" as const, value: css };
  return undefined;
}

export function createBrowserRunnerApp(config: BrowserRunnerAppConfig) {
  const app = Fastify({ logger: true });

  app.post("/internal/browser/run", async (request, reply) =>
    withSpan(
      "browser_runner.execute",
      {
        "airlock.browser.path": "/internal/browser/run",
      },
      async () => {
        if (
          config.internalToken &&
          request.headers["x-airlock-internal-token"] !== config.internalToken
        ) {
          reply.code(401);
          return {
            error: {
              code: "UNAUTHORIZED",
              message: "Internal browser runner token is required.",
            },
          };
        }

        const parsed = BrowserRunnerRequestSchema.safeParse(request.body);
        if (!parsed.success) {
          reply.code(400);
          return {
            error: {
              code: "INVALID_BROWSER_REQUEST",
              message: "Browser action payload failed schema validation.",
              details: parsed.error.flatten(),
            },
          };
        }

        const target = new URL(parsed.data.targetUrl);
        const host = target.hostname.toLowerCase();

        if (target.protocol !== "https:" && target.protocol !== "http:") {
          reply.code(403);
          return {
            error: {
              code: "BROWSER_PROTOCOL_BLOCKED",
              message: `Protocol ${target.protocol} is not allowed.`,
            },
          };
        }

        if (blockedHosts.has(host) || isPrivateIpv4(host)) {
          reply.code(403);
          return {
            error: {
              code: "BROWSER_TARGET_BLOCKED",
              message: `Target host ${host} is blocked by browser safety rules.`,
            },
          };
        }

        if (!config.allowedBrowserDomains.includes(host)) {
          reply.code(403);
          return {
            error: {
              code: "BROWSER_DOMAIN_NOT_ALLOWED",
              message: `Target domain ${host} is not allowlisted.`,
            },
          };
        }

        const chosenLocator = chooseLocator(
          parsed.data.locator
            ? {
                locator: parsed.data.locator,
                rawInput: parsed.data.input,
              }
            : {
                rawInput: parsed.data.input,
              },
        );
        const mutating = mutatingStepKinds.has(parsed.data.stepKind);

        if (mutating && !chosenLocator) {
          reply.code(400);
          return {
            error: {
              code: "BROWSER_LOCATOR_REQUIRED",
              message: "Mutating browser steps require an explicit or derivable locator.",
            },
          };
        }

        const baseObjectKey = `browser-runs/${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        const artifacts = [
          {
            objectKey: `${baseObjectKey}/request.json`,
            mediaType: "application/json",
            metadata: {
              stepKind: parsed.data.stepKind,
              targetUrl: parsed.data.targetUrl,
            },
          },
          {
            objectKey: `${baseObjectKey}/dom-snippet.txt`,
            mediaType: "text/plain",
            metadata: {
              chosenLocator: chosenLocator ?? null,
            },
          },
          ...(mutating
            ? [
                {
                  objectKey: `${baseObjectKey}/before.png`,
                  mediaType: "image/png",
                  metadata: { phase: "before" },
                },
                {
                  objectKey: `${baseObjectKey}/after.png`,
                  mediaType: "image/png",
                  metadata: { phase: "after" },
                },
              ]
            : [
                {
                  objectKey: `${baseObjectKey}/capture.png`,
                  mediaType: "image/png",
                  metadata: { phase: "capture" },
                },
              ]),
        ];

        return {
          data: {
            summary: `Browser runner accepted ${parsed.data.stepKind} for ${parsed.data.targetUrl} within ${config.timeoutMs}ms budget.`,
            finalUrl: parsed.data.targetUrl,
            allowlisted: true,
            ...(chosenLocator ? { chosenLocator } : {}),
            mutating,
            domSnippet: `<main data-airlock-domain="${host}">typed browser execution accepted</main>`,
            artifacts,
          },
        };
      },
    ),
  );

  app.get("/health", async () => ({
    status: "ok",
    service: "browser-runner",
  }));

  return app;
}
