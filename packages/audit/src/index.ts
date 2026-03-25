import { randomUUID } from "node:crypto";
import type { AuditEventPayload } from "@airlock/contracts";
import { canonicalizeJson, sha256 } from "@airlock/crypto";

export interface BuildAuditEntryInput {
  orgId: string;
  entityType: AuditEventPayload["entityType"];
  entityId: string;
  eventType: AuditEventPayload["eventType"];
  payload: Record<string, unknown>;
  previousHash?: string;
  previousSequenceNo?: number;
}

export function buildAuditEntry(input: BuildAuditEntryInput): AuditEventPayload {
  const sequenceNo = (input.previousSequenceNo ?? 0) + 1;
  const prevHash = input.previousHash ?? null;
  const occurredAt = new Date().toISOString();
  const payloadJson = canonicalizeJson({
    entityId: input.entityId,
    entityType: input.entityType,
    eventType: input.eventType,
    payload: input.payload,
    occurredAt,
    sequenceNo,
  });
  const hash = sha256(`${prevHash ?? ""}${payloadJson}`);

  return {
    id: randomUUID(),
    orgId: input.orgId,
    entityType: input.entityType,
    entityId: input.entityId,
    eventType: input.eventType,
    payload: input.payload,
    sequenceNo,
    occurredAt,
    prevHash,
    hash,
  };
}
