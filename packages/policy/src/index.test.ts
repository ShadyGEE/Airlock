import { describe, expect, it } from "vitest";
import { buildNormalizedPlan } from "@airlock/contracts";
import { highRiskPlanFixture, lowRiskPlanFixture } from "@airlock/testkits";
import { scorePlanRisk } from ".";

describe("scorePlanRisk", () => {
  it("keeps a low-risk draft plan below approval threshold", () => {
    const plan = buildNormalizedPlan(lowRiskPlanFixture);
    const result = scorePlanRisk(plan, {
      allowedBrowserDomains: ["example.com"],
      isFirstConnectorUse: false,
      now: new Date("2026-03-24T12:00:00.000Z"),
    });

    expect(result.score).toBeLessThan(30);
    expect(result.level).toBe("low");
  });

  it("elevates browser submit plus external send into critical territory", () => {
    const plan = buildNormalizedPlan(highRiskPlanFixture);
    const result = scorePlanRisk(plan, {
      allowedBrowserDomains: ["demo.airlock.local"],
      isFirstConnectorUse: true,
      now: new Date("2026-03-24T12:00:00.000Z"),
    });

    expect(result.score).toBeGreaterThanOrEqual(70);
    expect(result.level).toBe("critical");
  });
});
