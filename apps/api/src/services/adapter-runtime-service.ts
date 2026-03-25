import { createAdapterRegistry, type AdapterContext, type ProviderCredential } from "@airlock/connectors";
import { decryptJson, encryptJson } from "@airlock/crypto";
import type { ActionPlan, ActionStep } from "@airlock/contracts";
import { apiEnv, getAllowedBrowserDomains } from "../lib/env";
import {
  getConnectorRuntime,
  updateConnectorCredentialEnvelope,
} from "../repositories/connectors-repository";

const adapters = createAdapterRegistry({
  google: {
    clientId: apiEnv.GOOGLE_CLIENT_ID ?? "",
    clientSecret: apiEnv.GOOGLE_CLIENT_SECRET ?? "",
  },
  browser: {
    runnerUrl: apiEnv.BROWSER_RUNNER_URL,
    ...(apiEnv.AIRLOCK_INTERNAL_TOKEN ? { internalToken: apiEnv.AIRLOCK_INTERNAL_TOKEN } : {}),
  },
});

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }

  return value as Record<string, unknown>;
}

function toProviderCredential(value: Record<string, unknown>): ProviderCredential {
  return {
    provider: (value["provider"] as ProviderCredential["provider"]) ?? "gmail",
    ...(typeof value["accessToken"] === "string" ? { accessToken: value["accessToken"] } : {}),
    ...(typeof value["refreshToken"] === "string" ? { refreshToken: value["refreshToken"] } : {}),
    ...(typeof value["expiryDate"] === "string" ? { expiryDate: value["expiryDate"] } : {}),
    ...(typeof value["tokenType"] === "string" ? { tokenType: value["tokenType"] } : {}),
    ...(typeof value["idToken"] === "string" ? { idToken: value["idToken"] } : {}),
    ...(typeof value["teamId"] === "string" ? { teamId: value["teamId"] } : {}),
    ...(typeof value["teamName"] === "string" ? { teamName: value["teamName"] } : {}),
    ...(typeof value["botUserId"] === "string" ? { botUserId: value["botUserId"] } : {}),
    scopes: Array.isArray(value["scopes"])
      ? value["scopes"].filter((entry): entry is string => typeof entry === "string")
      : [],
  };
}

export function getAdapterForStep(step: ActionStep) {
  return adapters.get(step.kind);
}

export async function buildAdapterContext(plan: ActionPlan, step: ActionStep): Promise<AdapterContext> {
  const connector = await getConnectorRuntime(step.connectorId);
  const base: AdapterContext = {
    actor: plan.actor,
    orgId: plan.orgId,
    allowedBrowserDomains: getAllowedBrowserDomains(),
  };

  if (!connector) {
    return base;
  }

  const context: AdapterContext = {
    ...base,
    connector: {
      id: connector.id,
      provider: connector.provider,
      displayName: connector.displayName,
      scopes: connector.scopes,
      hasCredentials: Boolean(connector.encryptedCredential),
    },
  };

  const encryptedRecord = asRecord(connector.encryptedCredential);
  if (encryptedRecord) {
    const credential = toProviderCredential(decryptJson(encryptedRecord as never, apiEnv.ENCRYPTION_MASTER_KEY));
    context.credential = credential;
    context.onCredentialRefresh = async (nextCredential) => {
      const encrypted = encryptJson(
        {
          ...nextCredential,
          scopes: nextCredential.scopes,
        },
        apiEnv.ENCRYPTION_MASTER_KEY,
      );

      await updateConnectorCredentialEnvelope({
        connectorId: connector.id,
        keyVersion: encrypted.keyVersion,
        encryptedJson: encrypted as unknown as Record<string, unknown>,
        scopes: nextCredential.scopes,
      });
    };
  }

  return context;
}
