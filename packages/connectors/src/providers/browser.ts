import type { ActionStep, SimulationResult } from "@airlock/contracts";
import type { AdapterContext, ConnectorAdapter, ExecutionResult, ValidationResult } from "../base";
import { callBrowserRunner, type BrowserRunnerConfig } from "../browser-client";

function getTargetUrl(step: ActionStep) {
  const value = step.input["url"];
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`Browser step ${step.kind} requires a target url.`);
  }

  return value;
}

function getLocator(step: ActionStep): { strategy: "role" | "label" | "text" | "test_id" | "css"; value: string } | undefined {
  const locator = step.input["locator"];
  if (!locator || typeof locator !== "object" || Array.isArray(locator)) {
    return undefined;
  }

  const parsedLocator = locator as Record<string, unknown>;
  const strategy = parsedLocator["strategy"];
  const value = parsedLocator["value"];
  if (
    (strategy === "role" || strategy === "label" || strategy === "text" || strategy === "test_id" || strategy === "css") &&
    typeof value === "string" &&
    value.length > 0
  ) {
    return { strategy, value };
  }

  return undefined;
}

function isMutatingStep(step: ActionStep) {
  return step.kind === "browser.click" || step.kind === "browser.fill" || step.kind === "browser.submit";
}

export class BrowserConnectorAdapter implements ConnectorAdapter {
  constructor(private readonly config: BrowserRunnerConfig) {}

  async validate(step: ActionStep, ctx: AdapterContext): Promise<ValidationResult> {
    const targetUrl = getTargetUrl(step);
    const host = new URL(targetUrl).hostname;
    if (!ctx.allowedBrowserDomains.includes(host)) {
      throw new Error(`Browser domain ${host} is not allowlisted.`);
    }

    const locator = getLocator(step);
    const warnings: string[] = [];
    if (isMutatingStep(step)) {
      warnings.push("Browser mutations are non-reversible by default.");
    }
    if (!locator && step.kind !== "browser.navigate" && step.kind !== "browser.capture") {
      warnings.push("No explicit locator was supplied; execution may be rejected by the runner.");
    }

    return {
      valid: true,
      warnings,
    };
  }

  async simulate(step: ActionStep, ctx: AdapterContext): Promise<SimulationResult> {
    const targetUrl = getTargetUrl(step);
    const locator = getLocator(step);
    const host = new URL(targetUrl).hostname;

    return {
      summary: `Browser step ${step.kind} will target ${targetUrl}.`,
      warnings: [
        ...(isMutatingStep(step) ? ["Browser mutation requires before/after capture and is non-reversible."] : []),
        ...(locator ? [] : ["No locator supplied in the plan input."]),
      ],
      reversible: step.reversible,
      blastRadius: {
        resourceCount: 1,
        externalDomains: [host],
      },
      beforeSnapshot: {
        targetUrl,
        allowlisted: ctx.allowedBrowserDomains.includes(host),
      },
      predictedAfter: {
        targetUrl,
        chosenLocator: locator ?? null,
        mutating: isMutatingStep(step),
      },
      diff: [{ path: "$.browser.action", before: "planned", after: step.kind }],
      artifacts: [
        { type: "json" as const, objectKey: `artifacts/${step.id}/browser-plan` },
        ...(isMutatingStep(step)
          ? [{ type: "screenshot" as const, objectKey: `artifacts/${step.id}/browser-preview` }]
          : []),
      ],
      freshnessTtlSeconds: 120,
    };
  }

  async execute(step: ActionStep): Promise<ExecutionResult> {
    const targetUrl = getTargetUrl(step);
    const locator = getLocator(step);
    const result = await callBrowserRunner(
      {
        stepKind: step.kind,
        targetUrl,
        ...(locator ? { locator } : {}),
        input: step.input,
      },
      this.config,
    );

    return {
      ok: true,
      summary: result.summary,
      beforeSnapshot: {
        targetUrl,
        chosenLocator: result.chosenLocator ?? null,
      },
      afterSnapshot: {
        finalUrl: result.finalUrl,
        allowlisted: result.allowlisted,
        mutating: result.mutating,
        ...(result.domSnippet ? { domSnippet: result.domSnippet } : {}),
      },
      artifacts: result.artifacts,
    };
  }
}
