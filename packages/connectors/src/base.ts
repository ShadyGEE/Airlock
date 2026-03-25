import type { ActionPlan, ActionStep, SimulationResult, StepKind } from "@airlock/contracts";

export interface ResolvedConnector {
  id: string;
  provider: "gmail" | "gcal" | "slack" | "browser";
  displayName: string;
  scopes: string[];
  hasCredentials: boolean;
}

export interface ProviderCredential {
  provider: "gmail" | "gcal" | "slack" | "browser";
  accessToken?: string;
  refreshToken?: string;
  expiryDate?: string;
  tokenType?: string;
  idToken?: string;
  teamId?: string;
  teamName?: string;
  botUserId?: string;
  scopes: string[];
}

export interface AdapterContext {
  orgId: string;
  actor: ActionPlan["actor"];
  allowedBrowserDomains: string[];
  connector?: ResolvedConnector;
  credential?: ProviderCredential;
  onCredentialRefresh?: (credential: ProviderCredential) => Promise<void>;
}

export interface ValidationResult {
  valid: true;
  warnings: string[];
}

export interface ExecutionResult {
  ok: true;
  summary: string;
  providerRequestId?: string;
  beforeSnapshot?: Record<string, unknown>;
  afterSnapshot?: Record<string, unknown>;
  artifacts?: Array<{
    objectKey: string;
    mediaType: string;
    metadata?: Record<string, unknown>;
  }>;
}

export interface CompensationResult {
  ok: true;
  summary: string;
  artifacts?: Array<{
    objectKey: string;
    mediaType: string;
    metadata?: Record<string, unknown>;
  }>;
}

export interface ConnectorAdapter {
  validate(step: ActionStep, ctx: AdapterContext): Promise<ValidationResult>;
  simulate(step: ActionStep, ctx: AdapterContext): Promise<SimulationResult>;
  execute(step: ActionStep, ctx: AdapterContext): Promise<ExecutionResult>;
  compensate?(step: ActionStep, execution: ExecutionResult, ctx: AdapterContext): Promise<CompensationResult>;
}

export interface AdapterRegistry {
  get(stepKind: StepKind): ConnectorAdapter;
}

export abstract class MockConnectorAdapter implements ConnectorAdapter {
  protected abstract readonly providerLabel: string;

  async validate(step: ActionStep, ctx: AdapterContext): Promise<ValidationResult> {
    if (step.kind.startsWith("browser.")) {
      const rawUrl = step.input["url"];
      const host = typeof rawUrl === "string" && rawUrl.length > 0 ? new URL(rawUrl).hostname : "";
      if (host && !ctx.allowedBrowserDomains.includes(host)) {
        throw new Error(`Browser domain ${host} is not allowlisted.`);
      }
    }

    return {
      valid: true,
      warnings: step.reversible === "non_reversible" ? ["This step is non-reversible."] : [],
    };
  }

  async simulate(step: ActionStep): Promise<SimulationResult> {
    const rawUrl = step.input["url"];
    const host = typeof rawUrl === "string" && rawUrl.length > 0 ? new URL(rawUrl).hostname : undefined;

    return {
      summary: `${this.providerLabel} simulated ${step.kind}.`,
      warnings: step.reversible === "non_reversible" ? ["True rollback is not available."] : [],
      reversible: step.reversible,
      blastRadius: {
        resourceCount: Number(step.input["resourceCount"] ?? 1),
        externalDomains: host ? [host] : [],
      },
      beforeSnapshot: { connectorId: step.connectorId, kind: step.kind, provider: this.providerLabel },
      predictedAfter: { status: "simulated", provider: this.providerLabel },
      diff: [{ path: "$.status", before: "before", after: "after" }],
      artifacts: [
        {
          type: step.kind.startsWith("browser.") ? "screenshot" : "json",
          objectKey: `artifacts/${step.id}/preview`,
        },
      ],
      freshnessTtlSeconds: 300,
    };
  }

  async execute(step: ActionStep): Promise<ExecutionResult> {
    return {
      ok: true,
      summary: `${this.providerLabel} executed ${step.kind} in mock mode.`,
      beforeSnapshot: { status: "before" },
      afterSnapshot: { status: "after" },
    };
  }

  async compensate(step: ActionStep): Promise<CompensationResult> {
    return {
      ok: true,
      summary: `${this.providerLabel} compensated ${step.kind} in mock mode.`,
    };
  }
}
