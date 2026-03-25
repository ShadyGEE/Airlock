import type {
  ActionPlan,
  ActionStep,
  PolicyEvaluationResult,
  RiskAssessment,
  RiskLevel,
  RiskReason,
} from "@airlock/contracts";

const baseRiskByStep: Record<ActionStep["kind"], number> = {
  "gmail.search_threads": 5,
  "gmail.get_thread": 5,
  "gmail.create_draft": 15,
  "gmail.send_email": 40,
  "gmail.archive_threads": 20,
  "gmail.add_labels": 15,
  "gmail.remove_labels": 15,
  "gmail.trash_threads": 35,
  "gcal.list_events": 5,
  "gcal.get_event": 5,
  "gcal.create_event": 25,
  "gcal.update_event": 30,
  "gcal.delete_event": 45,
  "slack.post_message": 25,
  "slack.update_message": 20,
  "slack.delete_message": 40,
  "browser.navigate": 10,
  "browser.extract": 15,
  "browser.click": 40,
  "browser.fill": 35,
  "browser.submit": 50,
  "browser.download": 25,
  "browser.capture": 10,
};

export interface RiskEngineContext {
  allowedBrowserDomains: string[];
  isFirstConnectorUse: boolean;
  now?: Date;
}

export interface OpaDecisionResponse {
  decision?: PolicyEvaluationResult["decision"];
  reasons?: string[];
}

function fallbackPolicyDecision(
  plan: ActionPlan,
  risk: RiskAssessment,
  roles: string[],
): PolicyEvaluationResult {
  const hasMutation = plan.steps.some(
    (step) =>
      !step.kind.endsWith("search_threads") &&
      !step.kind.endsWith("get_thread") &&
      !step.kind.endsWith("list_events") &&
      !step.kind.endsWith("get_event") &&
      step.kind !== "browser.navigate" &&
      step.kind !== "browser.extract" &&
      step.kind !== "browser.capture",
  );

  const preliminaryDecision =
    risk.level === "critical"
      ? "block"
      : hasMutation || risk.score >= 30
        ? "require_approval"
        : "allow";

  const ownerRequired = risk.level === "critical" && !roles.includes("owner");

  return {
    decision: ownerRequired ? "block" : preliminaryDecision,
    reasons: ownerRequired
      ? ["critical_requires_owner"]
      : preliminaryDecision === "allow"
        ? ["read_only_low_risk"]
        : preliminaryDecision === "block"
          ? ["critical_risk_threshold"]
          : ["mutating_action_or_elevated_risk"],
    requiresStepUp: risk.score >= 70 || risk.level === "critical",
  };
}

function riskLevelForScore(score: number): RiskLevel {
  if (score >= 70) return "critical";
  if (score >= 50) return "high";
  if (score >= 30) return "medium";
  return "low";
}

function extractExternalDomains(step: ActionStep): string[] {
  const recipients = step.input["recipients"];
  if (!Array.isArray(recipients)) return [];
  return recipients
    .flatMap((recipient) => (typeof recipient === "string" ? [recipient] : []))
    .map((email) => email.split("@")[1] ?? "")
    .filter((domain) => domain.length > 0 && domain !== "example.internal");
}

function addReason(reasons: RiskReason[], code: string, message: string, delta: number) {
  reasons.push({ code, message, delta });
}

export function scorePlanRisk(plan: ActionPlan, context: RiskEngineContext): RiskAssessment {
  const reasons: RiskReason[] = [];
  const connectors = new Set<string>();
  const externalDomains = new Set<string>();
  let score = 0;
  let estimatedResourceCount = 0;
  let destructiveStepCount = 0;

  for (const step of plan.steps) {
    connectors.add(step.connectorId);
    score += baseRiskByStep[step.kind];
    estimatedResourceCount += Number(step.input["resourceCount"] ?? 1);

    if (step.reversible === "non_reversible") {
      score += 20;
      addReason(reasons, "non_reversible", `${step.kind} is non-reversible.`, 20);
    }

    if (
      step.kind === "gmail.trash_threads" ||
      step.kind === "gcal.delete_event" ||
      step.kind === "slack.delete_message" ||
      step.kind === "browser.submit"
    ) {
      destructiveStepCount += 1;
      score += 15;
      addReason(reasons, "destructive_action", `${step.kind} is destructive.`, 15);
    }

    for (const domain of extractExternalDomains(step)) {
      externalDomains.add(domain);
    }

    if ("attachments" in step.input && Array.isArray(step.input["attachments"])) {
      score += 10;
      addReason(reasons, "attachments_present", "Attachments increase plan risk.", 10);
    }

    if (step.kind.startsWith("browser.")) {
      const rawUrl = step.input["url"];
      const host = typeof rawUrl === "string" && rawUrl.length > 0 ? new URL(rawUrl).hostname : "";
      if (!context.allowedBrowserDomains.includes(host)) {
        score += 25;
        addReason(reasons, "browser_domain_not_allowlisted", `Browser target ${host || "unknown"} is not allowlisted.`, 25);
      }
    }
  }

  if (externalDomains.size > 0) {
    score += 20;
    addReason(reasons, "external_recipients", "Plan touches external recipient domains.", 20);
  }

  if (estimatedResourceCount > 10) {
    score += 15;
    addReason(reasons, "large_blast_radius", "Plan touches more than 10 resources.", 15);
  }

  if (context.isFirstConnectorUse) {
    score += 10;
    addReason(reasons, "first_connector_use", "Actor is using this connector for the first time.", 10);
  }

  if (plan.steps.length > 5) {
    score += 10;
    addReason(reasons, "many_steps", "Plan contains more than 5 steps.", 10);
  }

  const hour = (context.now ?? new Date()).getUTCHours();
  if (hour < 6 || hour > 20) {
    score += 10;
    addReason(reasons, "off_hours", "Plan was submitted outside typical hours.", 10);
  }

  const clampedScore = Math.min(score, 100);

  return {
    score: clampedScore,
    level: riskLevelForScore(clampedScore),
    reasons,
    blastRadius: {
      connectors: Array.from(connectors),
      estimatedResourceCount,
      externalDomains: Array.from(externalDomains),
      destructiveStepCount,
    },
  };
}

export async function evaluatePolicy(
  plan: ActionPlan,
  risk: RiskAssessment,
  org: { id: string; plan: string },
  roles: string[],
  tags: string[],
): Promise<PolicyEvaluationResult> {
  const fallback = fallbackPolicyDecision(plan, risk, roles);
  const opaUrl = process.env["OPA_URL"];

  if (!opaUrl) {
    return fallback;
  }

  try {
    const response = await fetch(opaUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify({
        input: {
          org,
          actor: {
            type: plan.actor.type,
            id: plan.actor.id,
            roles,
            tags,
          },
          plan: {
            id: plan.id,
            goal: plan.goal,
            risk_score: risk.score,
            risk_level: risk.level,
            plan_hash: plan.planHash,
          },
          steps: plan.steps.map((step) => ({
            kind: step.kind,
            connector_id: step.connectorId,
            reversible: step.reversible !== "non_reversible",
            domain_allowed:
              !step.kind.startsWith("browser.") ||
              (() => {
                const rawUrl = step.input["url"];
                const host =
                  typeof rawUrl === "string" && rawUrl.length > 0 ? new URL(rawUrl).hostname : "";
                return host.length === 0 || !risk.reasons.some((reason) => reason.code === "browser_domain_not_allowlisted");
              })(),
          })),
          risk_assessment: risk,
          context: {
            current_time: new Date().toISOString(),
          },
        },
      }),
    });

    if (!response.ok) {
      return fallback;
    }

    const raw = (await response.json()) as unknown;
    const payload =
      typeof raw === "object" && raw !== null && "result" in raw
        ? (((raw as { result?: OpaDecisionResponse }).result ?? {}) as OpaDecisionResponse)
        : ((raw as OpaDecisionResponse) ?? {});
    const decision = payload.decision;

    if (decision !== "allow" && decision !== "require_approval" && decision !== "block") {
      return fallback;
    }

    return {
      decision,
      reasons: payload.reasons ?? fallback.reasons,
      requiresStepUp: risk.score >= 70 || risk.level === "critical",
    };
  } catch {
    return fallback;
  }
}
