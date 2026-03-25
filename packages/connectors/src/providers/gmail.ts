import type { ActionStep, SimulationResult } from "@airlock/contracts";
import type { AdapterContext, ConnectorAdapter, ExecutionResult, ValidationResult } from "../base";
import { ensureGoogleAccessToken, googleJsonRequest, type GoogleRefreshConfig } from "../google-client";

function requireGoogleCredential(ctx: AdapterContext) {
  if (!ctx.credential || ctx.connector?.provider !== "gmail") {
    throw new Error("Gmail connector credentials are not available.");
  }

  return ctx.credential;
}

function requireScopes(ctx: AdapterContext, required: string[]) {
  const granted = new Set(ctx.connector?.scopes ?? ctx.credential?.scopes ?? []);
  const missing = required.filter((scope) => !granted.has(scope));
  if (missing.length > 0) {
    throw new Error(`Connector is missing required Gmail scopes: ${missing.join(", ")}`);
  }
}

function toBase64Url(input: string) {
  return Buffer.from(input, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function buildRawMessage(input: Record<string, unknown>) {
  const recipients = Array.isArray(input["to"]) ? input["to"].filter((value): value is string => typeof value === "string") : [];
  const ccRecipients = Array.isArray(input["cc"]) ? input["cc"].filter((value): value is string => typeof value === "string") : [];
  const subject = typeof input["subject"] === "string" ? input["subject"] : "(no subject)";
  const body = typeof input["body"] === "string" ? input["body"] : "";

  const lines = [
    `To: ${recipients.join(", ")}`,
    ...(ccRecipients.length > 0 ? [`Cc: ${ccRecipients.join(", ")}`] : []),
    `Subject: ${subject}`,
    "Content-Type: text/plain; charset=utf-8",
    "",
    body,
  ];

  return toBase64Url(lines.join("\r\n"));
}

function recipientDomains(input: Record<string, unknown>) {
  const recipients = ["to", "cc", "bcc"].flatMap((field) =>
    Array.isArray(input[field]) ? input[field].filter((value): value is string => typeof value === "string") : [],
  );

  return Array.from(
    new Set(
      recipients
        .map((recipient) => recipient.split("@")[1]?.toLowerCase())
        .filter((domain): domain is string => Boolean(domain)),
    ),
  );
}

export class GmailConnectorAdapter implements ConnectorAdapter {
  constructor(private readonly googleConfig: GoogleRefreshConfig) {}

  async validate(step: ActionStep, ctx: AdapterContext): Promise<ValidationResult> {
    if (!ctx.connector || ctx.connector.id !== step.connectorId) {
      throw new Error(`Gmail connector ${step.connectorId} could not be resolved.`);
    }

    const warnings: string[] = [];
    const externalDomains = recipientDomains(step.input);

    switch (step.kind) {
      case "gmail.search_threads":
      case "gmail.get_thread":
        requireScopes(ctx, ["https://www.googleapis.com/auth/gmail.readonly"]);
        break;
      case "gmail.create_draft":
        requireScopes(ctx, ["https://www.googleapis.com/auth/gmail.compose"]);
        break;
      case "gmail.send_email":
        requireScopes(ctx, ["https://www.googleapis.com/auth/gmail.send"]);
        warnings.push("True rollback is not available for sent email.");
        break;
      default:
        requireScopes(ctx, ["https://www.googleapis.com/auth/gmail.modify"]);
        break;
    }

    if (externalDomains.some((domain) => !domain.endsWith("airlock.local"))) {
      warnings.push("External recipients detected.");
    }

    return {
      valid: true,
      warnings,
    };
  }

  async simulate(step: ActionStep): Promise<SimulationResult> {
    const externalDomains = recipientDomains(step.input);
    const warnings: string[] = [];
    if (step.kind === "gmail.send_email") {
      warnings.push("Sent messages are non-reversible.");
    }
    if (externalDomains.some((domain) => !domain.endsWith("airlock.local"))) {
      warnings.push("Message includes external recipient domains.");
    }

    return {
      summary:
        step.kind === "gmail.create_draft" || step.kind === "gmail.send_email"
          ? `Email ${step.kind === "gmail.create_draft" ? "draft" : "send"} for subject "${String(step.input["subject"] ?? "(no subject)")}".`
          : `Gmail action ${step.kind} will target the supplied thread set.`,
      warnings,
      reversible: step.reversible,
      blastRadius: {
        resourceCount: Array.isArray(step.input["threadIds"]) ? step.input["threadIds"].length : 1,
        externalDomains,
      },
      beforeSnapshot: {
        connectorId: step.connectorId,
        recipients: step.input["to"] ?? [],
      },
      predictedAfter: {
        kind: step.kind,
        subject: step.input["subject"] ?? null,
      },
      diff: [{ path: "$.gmail.action", before: "pending", after: step.kind }],
      artifacts: [{ type: "json", objectKey: `artifacts/${step.id}/gmail-simulation` }],
      freshnessTtlSeconds: 300,
    };
  }

  async execute(step: ActionStep, ctx: AdapterContext): Promise<ExecutionResult> {
    const initialCredential = requireGoogleCredential(ctx);
    const credential = await ensureGoogleAccessToken(initialCredential, this.googleConfig);
    if (credential !== initialCredential) {
      await ctx.onCredentialRefresh?.(credential);
    }

    switch (step.kind) {
      case "gmail.search_threads": {
        const query = typeof step.input["query"] === "string" ? step.input["query"] : "";
        const { payload } = await googleJsonRequest<{ threads?: Array<{ id: string }> }>({
          credential,
          config: this.googleConfig,
          path: `/gmail/v1/users/me/threads?q=${encodeURIComponent(query)}`,
        });

        return {
          ok: true,
          summary: `Found ${payload.threads?.length ?? 0} Gmail threads.`,
          afterSnapshot: { threads: payload.threads ?? [] },
        };
      }
      case "gmail.get_thread": {
        const threadId = String(step.input["threadId"] ?? "");
        const { payload } = await googleJsonRequest<Record<string, unknown>>({
          credential,
          config: this.googleConfig,
          path: `/gmail/v1/users/me/threads/${threadId}`,
        });

        return {
          ok: true,
          summary: `Fetched Gmail thread ${threadId}.`,
          afterSnapshot: payload,
        };
      }
      case "gmail.create_draft": {
        const raw = buildRawMessage(step.input);
        const { payload } = await googleJsonRequest<{ id?: string; message?: Record<string, unknown> }>({
          credential,
          config: this.googleConfig,
          path: "/gmail/v1/users/me/drafts",
          method: "POST",
          body: { message: { raw } },
        });

        return {
          ok: true,
          summary: `Created Gmail draft ${payload.id ?? "unknown"}.`,
          afterSnapshot: payload,
        };
      }
      case "gmail.send_email": {
        const raw = buildRawMessage(step.input);
        const { payload } = await googleJsonRequest<{ id?: string; threadId?: string }>({
          credential,
          config: this.googleConfig,
          path: "/gmail/v1/users/me/messages/send",
          method: "POST",
          body: { raw },
        });

        return {
          ok: true,
          summary: `Sent Gmail message ${payload.id ?? "unknown"}.`,
          afterSnapshot: payload,
        };
      }
      case "gmail.archive_threads":
      case "gmail.add_labels":
      case "gmail.remove_labels": {
        const threadIds = Array.isArray(step.input["threadIds"])
          ? step.input["threadIds"].filter((value): value is string => typeof value === "string")
          : [];
        const addLabelIds =
          step.kind === "gmail.archive_threads"
            ? ["ARCHIVE"]
            : Array.isArray(step.input["labelIds"])
              ? step.input["labelIds"].filter((value): value is string => typeof value === "string")
              : [];
        const removeLabelIds =
          step.kind === "gmail.archive_threads"
            ? ["INBOX"]
            : step.kind === "gmail.remove_labels"
              ? Array.isArray(step.input["labelIds"])
                ? step.input["labelIds"].filter((value): value is string => typeof value === "string")
                : []
              : [];

        for (const threadId of threadIds) {
          await googleJsonRequest({
            credential,
            config: this.googleConfig,
            path: `/gmail/v1/users/me/threads/${threadId}/modify`,
            method: "POST",
            body: {
              addLabelIds,
              removeLabelIds,
            },
          });
        }

        return {
          ok: true,
          summary: `Updated ${threadIds.length} Gmail threads.`,
          beforeSnapshot: { threadIds },
          afterSnapshot: { addLabelIds, removeLabelIds },
        };
      }
      case "gmail.trash_threads": {
        const threadIds = Array.isArray(step.input["threadIds"])
          ? step.input["threadIds"].filter((value): value is string => typeof value === "string")
          : [];

        for (const threadId of threadIds) {
          await googleJsonRequest({
            credential,
            config: this.googleConfig,
            path: `/gmail/v1/users/me/threads/${threadId}/trash`,
            method: "POST",
            body: {},
          });
        }

        return {
          ok: true,
          summary: `Moved ${threadIds.length} Gmail threads to trash.`,
          afterSnapshot: { threadIds },
        };
      }
      default:
        throw new Error(`Unsupported Gmail step kind: ${step.kind}`);
    }
  }

  async compensate(step: ActionStep, execution: ExecutionResult, ctx: AdapterContext) {
    const initialCredential = requireGoogleCredential(ctx);
    const credential = await ensureGoogleAccessToken(initialCredential, this.googleConfig);
    if (credential !== initialCredential) {
      await ctx.onCredentialRefresh?.(credential);
    }

    if (step.kind === "gmail.create_draft") {
      const draftId =
        typeof execution.afterSnapshot?.["id"] === "string" ? String(execution.afterSnapshot["id"]) : undefined;
      if (draftId) {
        await googleJsonRequest({
          credential,
          config: this.googleConfig,
          path: `/gmail/v1/users/me/drafts/${draftId}`,
          method: "DELETE",
        });
      }

      return { ok: true as const, summary: `Removed draft ${draftId ?? "unknown"}.` };
    }

    if (step.kind === "gmail.archive_threads") {
      const threadIds = Array.isArray(execution.beforeSnapshot?.["threadIds"])
        ? execution.beforeSnapshot?.["threadIds"].filter((value): value is string => typeof value === "string")
        : [];

      for (const threadId of threadIds) {
        await googleJsonRequest({
          credential,
          config: this.googleConfig,
          path: `/gmail/v1/users/me/threads/${threadId}/modify`,
          method: "POST",
          body: { addLabelIds: ["INBOX"], removeLabelIds: [] },
        });
      }

      return { ok: true as const, summary: `Restored ${threadIds.length} archived threads to inbox.` };
    }

    return { ok: true as const, summary: `No provider compensation executed for ${step.kind}.` };
  }
}
