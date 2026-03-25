import { describe, expect, it } from "vitest";
import { buildAuditEntry } from ".";

describe("buildAuditEntry", () => {
  it("chains hashes in sequence", () => {
    const first = buildAuditEntry({
      orgId: "org_demo",
      entityId: "plan_1",
      entityType: "plan",
      eventType: "plan.created",
      payload: { status: "draft" },
    });
    const second = buildAuditEntry({
      orgId: "org_demo",
      entityId: "plan_1",
      entityType: "plan",
      eventType: "plan.validated",
      payload: { status: "validated" },
      previousHash: first.hash,
      previousSequenceNo: first.sequenceNo,
    });

    expect(second.sequenceNo).toBe(first.sequenceNo + 1);
    expect(second.prevHash).toBe(first.hash);
    expect(second.hash).not.toBe(first.hash);
  });
});
