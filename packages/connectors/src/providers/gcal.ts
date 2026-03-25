import type { ActionStep, SimulationResult } from "@airlock/contracts";
import type { AdapterContext, ConnectorAdapter, ExecutionResult, ValidationResult } from "../base";
import { ensureGoogleAccessToken, googleJsonRequest, type GoogleRefreshConfig } from "../google-client";

function requireCalendarCredential(ctx: AdapterContext) {
  if (!ctx.credential || ctx.connector?.provider !== "gcal") {
    throw new Error("Google Calendar connector credentials are not available.");
  }

  return ctx.credential;
}

function requiredScope() {
  return "https://www.googleapis.com/auth/calendar.events";
}

export class GoogleCalendarConnectorAdapter implements ConnectorAdapter {
  constructor(private readonly googleConfig: GoogleRefreshConfig) {}

  async validate(step: ActionStep, ctx: AdapterContext): Promise<ValidationResult> {
    const granted = new Set(ctx.connector?.scopes ?? ctx.credential?.scopes ?? []);
    if (!granted.has(requiredScope())) {
      throw new Error("Connector is missing calendar.events scope.");
    }

    const warnings =
      step.kind === "gcal.delete_event"
        ? ["Deleted events are compensatable by recreation, but may receive a new provider ID."]
        : [];

    return { valid: true, warnings };
  }

  async simulate(step: ActionStep): Promise<SimulationResult> {
    return {
      summary: `Calendar action ${step.kind} will operate on the targeted event record.`,
      warnings:
        step.kind === "gcal.delete_event"
          ? ["Rollback recreates the event and may produce a new provider ID."]
          : [],
      reversible: step.reversible,
      blastRadius: {
        resourceCount: 1,
        externalDomains: [],
      },
      beforeSnapshot: {
        eventId: step.input["eventId"] ?? null,
        timezone: step.input["timeZone"] ?? null,
      },
      predictedAfter: {
        summary: step.input["summary"] ?? null,
      },
      diff: [{ path: "$.calendar.event", before: "before", after: step.kind }],
      artifacts: [{ type: "json", objectKey: `artifacts/${step.id}/gcal-simulation` }],
      freshnessTtlSeconds: 300,
    };
  }

  async execute(step: ActionStep, ctx: AdapterContext): Promise<ExecutionResult> {
    const initialCredential = requireCalendarCredential(ctx);
    const credential = await ensureGoogleAccessToken(initialCredential, this.googleConfig);
    if (credential !== initialCredential) {
      await ctx.onCredentialRefresh?.(credential);
    }

    const calendarId = typeof step.input["calendarId"] === "string" ? step.input["calendarId"] : "primary";

    switch (step.kind) {
      case "gcal.list_events": {
        const { payload } = await googleJsonRequest<{ items?: unknown[] }>({
          credential,
          config: this.googleConfig,
          path: `/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`,
        });

        return {
          ok: true,
          summary: `Loaded ${payload.items?.length ?? 0} calendar events.`,
          afterSnapshot: { items: payload.items ?? [] },
        };
      }
      case "gcal.get_event": {
        const eventId = String(step.input["eventId"] ?? "");
        const { payload } = await googleJsonRequest<Record<string, unknown>>({
          credential,
          config: this.googleConfig,
          path: `/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
        });

        return {
          ok: true,
          summary: `Fetched calendar event ${eventId}.`,
          afterSnapshot: payload,
        };
      }
      case "gcal.create_event": {
        const { payload } = await googleJsonRequest<Record<string, unknown>>({
          credential,
          config: this.googleConfig,
          path: `/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`,
          method: "POST",
          body: step.input,
        });

        return {
          ok: true,
          summary: `Created calendar event ${String(payload["id"] ?? "unknown")}.`,
          afterSnapshot: payload,
        };
      }
      case "gcal.update_event": {
        const eventId = String(step.input["eventId"] ?? "");
        const { payload: before } = await googleJsonRequest<Record<string, unknown>>({
          credential,
          config: this.googleConfig,
          path: `/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
        });
        const { payload } = await googleJsonRequest<Record<string, unknown>>({
          credential,
          config: this.googleConfig,
          path: `/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
          method: "PATCH",
          body: step.input,
        });

        return {
          ok: true,
          summary: `Updated calendar event ${eventId}.`,
          beforeSnapshot: before,
          afterSnapshot: payload,
        };
      }
      case "gcal.delete_event": {
        const eventId = String(step.input["eventId"] ?? "");
        const { payload: before } = await googleJsonRequest<Record<string, unknown>>({
          credential,
          config: this.googleConfig,
          path: `/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
        });
        await googleJsonRequest({
          credential,
          config: this.googleConfig,
          path: `/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
          method: "DELETE",
        });

        return {
          ok: true,
          summary: `Deleted calendar event ${eventId}.`,
          beforeSnapshot: before,
          afterSnapshot: { deleted: true, eventId },
        };
      }
      default:
        throw new Error(`Unsupported Google Calendar step kind: ${step.kind}`);
    }
  }

  async compensate(step: ActionStep, execution: ExecutionResult, ctx: AdapterContext) {
    const initialCredential = requireCalendarCredential(ctx);
    const credential = await ensureGoogleAccessToken(initialCredential, this.googleConfig);
    if (credential !== initialCredential) {
      await ctx.onCredentialRefresh?.(credential);
    }

    const calendarId = typeof step.input["calendarId"] === "string" ? step.input["calendarId"] : "primary";

    if (step.kind === "gcal.update_event" && execution.beforeSnapshot) {
      const eventId = String(step.input["eventId"] ?? "");
      await googleJsonRequest({
        credential,
        config: this.googleConfig,
        path: `/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
        method: "PUT",
        body: execution.beforeSnapshot,
      });

      return { ok: true as const, summary: `Restored calendar event ${eventId}.` };
    }

    if (step.kind === "gcal.delete_event" && execution.beforeSnapshot) {
      await googleJsonRequest({
        credential,
        config: this.googleConfig,
        path: `/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`,
        method: "POST",
        body: execution.beforeSnapshot,
      });

      return { ok: true as const, summary: "Recreated deleted calendar event." };
    }

    return { ok: true as const, summary: `No provider compensation executed for ${step.kind}.` };
  }
}
