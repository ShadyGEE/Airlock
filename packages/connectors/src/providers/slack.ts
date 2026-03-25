import type { ActionStep, SimulationResult } from "@airlock/contracts";
import type { AdapterContext, ConnectorAdapter, ExecutionResult, ValidationResult } from "../base";
import { slackApiRequest } from "../slack-client";

function requireSlackCredential(ctx: AdapterContext) {
  if (!ctx.credential || ctx.connector?.provider !== "slack") {
    throw new Error("Slack connector credentials are not available.");
  }

  return ctx.credential;
}

function requireScopes(ctx: AdapterContext, required: string[]) {
  const granted = new Set(ctx.connector?.scopes ?? ctx.credential?.scopes ?? []);
  const missing = required.filter((scope) => !granted.has(scope));
  if (missing.length > 0) {
    throw new Error(`Connector is missing required Slack scopes: ${missing.join(", ")}`);
  }
}

function getChannel(step: ActionStep) {
  const channel = step.input["channel"];
  if (typeof channel !== "string" || channel.length === 0) {
    throw new Error(`Slack step ${step.kind} requires a channel.`);
  }

  return channel;
}

function getText(step: ActionStep) {
  return typeof step.input["text"] === "string" ? step.input["text"] : "";
}

function getTs(step: ActionStep) {
  const ts = step.input["ts"];
  if (typeof ts !== "string" || ts.length === 0) {
    throw new Error(`Slack step ${step.kind} requires a message ts.`);
  }

  return ts;
}

async function getMessageSnapshot(step: ActionStep, ctx: AdapterContext) {
  const credential = requireSlackCredential(ctx);
  const channel = getChannel(step);
  const ts = getTs(step);
  const payload = await slackApiRequest<{
    messages?: Array<Record<string, unknown>>;
  }>({
    credential,
    method: "conversations.history",
    body: {
      channel,
      latest: ts,
      inclusive: true,
      limit: 1,
    },
  });

  return payload.messages?.[0];
}

export class SlackConnectorAdapter implements ConnectorAdapter {
  async validate(step: ActionStep, ctx: AdapterContext): Promise<ValidationResult> {
    requireScopes(ctx, ["chat:write"]);

    const warnings =
      step.kind === "slack.delete_message"
        ? ["Deleting a Slack message is compensatable by reposting, not perfectly reversible."]
        : [];

    if (step.kind !== "slack.post_message") {
      requireScopes(ctx, ["channels:history"]);
    }

    return {
      valid: true,
      warnings,
    };
  }

  async simulate(step: ActionStep): Promise<SimulationResult> {
    return {
      summary: `Slack action ${step.kind} will operate in ${getChannel(step)}.`,
      warnings:
        step.kind === "slack.delete_message"
          ? ["Rollback can repost message content, but not preserve the original timestamp."]
          : [],
      reversible: step.reversible,
      blastRadius: {
        resourceCount: 1,
        externalDomains: [],
      },
      beforeSnapshot: {
        channel: getChannel(step),
        ts: step.kind === "slack.post_message" ? null : getTs(step),
      },
      predictedAfter: {
        text: getText(step),
      },
      diff: [{ path: "$.slack.message", before: "before", after: step.kind }],
      artifacts: [{ type: "json", objectKey: `artifacts/${step.id}/slack-simulation` }],
      freshnessTtlSeconds: 120,
    };
  }

  async execute(step: ActionStep, ctx: AdapterContext): Promise<ExecutionResult> {
    const credential = requireSlackCredential(ctx);
    const channel = getChannel(step);

    switch (step.kind) {
      case "slack.post_message": {
        const payload = await slackApiRequest<{
          channel?: string;
          ts?: string;
          message?: Record<string, unknown>;
        }>({
          credential,
          method: "chat.postMessage",
          body: {
            channel,
            text: getText(step),
          },
        });

        const result: ExecutionResult = {
          ok: true,
          summary: `Posted Slack message to ${channel}.`,
          afterSnapshot: {
            channel: payload.channel ?? channel,
            ts: payload.ts ?? null,
            message: payload.message ?? null,
          },
        };

        if (payload.ts) {
          result.providerRequestId = payload.ts;
        }

        return result;
      }
      case "slack.update_message": {
        const before = await getMessageSnapshot(step, ctx);
        const payload = await slackApiRequest<{
          channel?: string;
          ts?: string;
          text?: string;
          message?: Record<string, unknown>;
        }>({
          credential,
          method: "chat.update",
          body: {
            channel,
            ts: getTs(step),
            text: getText(step),
          },
        });

        const result: ExecutionResult = {
          ok: true,
          summary: `Updated Slack message ${getTs(step)} in ${channel}.`,
          afterSnapshot: payload.message ?? { channel: payload.channel ?? channel, ts: payload.ts ?? getTs(step) },
        };

        if (payload.ts) {
          result.providerRequestId = payload.ts;
        }
        if (before) {
          result.beforeSnapshot = before;
        }

        return result;
      }
      case "slack.delete_message": {
        const before = await getMessageSnapshot(step, ctx);
        const payload = await slackApiRequest<{
          channel?: string;
          ts?: string;
        }>({
          credential,
          method: "chat.delete",
          body: {
            channel,
            ts: getTs(step),
          },
        });

        const result: ExecutionResult = {
          ok: true,
          summary: `Deleted Slack message ${getTs(step)} in ${channel}.`,
          afterSnapshot: {
            deleted: true,
            channel: payload.channel ?? channel,
            ts: payload.ts ?? getTs(step),
          },
        };

        if (payload.ts) {
          result.providerRequestId = payload.ts;
        }
        if (before) {
          result.beforeSnapshot = before;
        }

        return result;
      }
      default:
        throw new Error(`Unsupported Slack step kind: ${step.kind}`);
    }
  }

  async compensate(step: ActionStep, execution: ExecutionResult, ctx: AdapterContext) {
    const credential = requireSlackCredential(ctx);
    const channel = getChannel(step);

    if (step.kind === "slack.update_message" && execution.beforeSnapshot) {
      const originalText = execution.beforeSnapshot["text"];
      await slackApiRequest({
        credential,
        method: "chat.update",
        body: {
          channel,
          ts: getTs(step),
          text: typeof originalText === "string" ? originalText : "",
        },
      });

      return {
        ok: true as const,
        summary: `Restored Slack message ${getTs(step)} in ${channel}.`,
      };
    }

    if (step.kind === "slack.delete_message" && execution.beforeSnapshot) {
      const originalText = execution.beforeSnapshot["text"];
      await slackApiRequest({
        credential,
        method: "chat.postMessage",
        body: {
          channel,
          text: typeof originalText === "string" ? originalText : "",
        },
      });

      return {
        ok: true as const,
        summary: `Reposted deleted Slack message content in ${channel}.`,
      };
    }

    if (step.kind === "slack.post_message") {
      const ts = execution.afterSnapshot?.["ts"];
      if (typeof ts === "string") {
        await slackApiRequest({
          credential,
          method: "chat.delete",
          body: {
            channel,
            ts,
          },
        });
      }

      return {
        ok: true as const,
        summary: `Removed Slack message ${typeof ts === "string" ? ts : "unknown"}.`,
      };
    }

    return { ok: true as const, summary: `No provider compensation executed for ${step.kind}.` };
  }
}
