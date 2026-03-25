import type { FastifyPluginAsync } from "fastify";
import { ZodError } from "zod";
import { requireRoles } from "../lib/auth";
import { appendAuditForPlan, createPlan, getPlans, simulatePlan, validatePlan } from "../services/plan-service";
import { evaluatePlanPolicy, executePlan, getPlanDetailById, submitPlanForReview } from "../services/workflow-service";

export const plansRoutes: FastifyPluginAsync = async (app) => {
  app.get("/api/v1/plans", { preHandler: requireRoles(["admin", "operator", "approver"]) }, async () => ({ data: await getPlans() }));

  app.get<{ Params: { id: string } }>(
    "/api/v1/plans/:id",
    { preHandler: requireRoles(["admin", "operator", "approver"]) },
    async (request, reply) => {
    const detail = await getPlanDetailById(request.params.id);
    if (!detail) {
      reply.code(404);
      return {
        error: {
          code: "PLAN_NOT_FOUND",
          message: "The requested plan was not found.",
        },
      };
    }
    return { data: detail };
    },
  );

  app.post("/api/v1/plans", { preHandler: requireRoles(["admin", "operator"]) }, async (request, reply) => {
    try {
      const result = await createPlan(request.body as Record<string, unknown>);
      return {
        data: {
          planId: result.plan.id,
          status: result.plan.status,
          planHash: result.plan.planHash,
          policyDecision: result.plan.policyDecision,
        },
      };
    } catch (error) {
      if (error instanceof ZodError) {
        reply.code(400);
        return {
          error: {
            code: "VALIDATION_ERROR",
            message: "Plan input failed schema validation.",
            details: error.flatten(),
          },
        };
      }
      throw error;
    }
  });

  app.post<{ Params: { id: string } }>(
    "/api/v1/plans/:id/validate",
    { preHandler: requireRoles(["admin", "operator"]) },
    async (request, reply) => {
    const plan = await validatePlan(request.params.id);
    if (!plan) {
      reply.code(404);
      return {
        error: {
          code: "PLAN_NOT_FOUND",
          message: "The requested plan was not found.",
        },
      };
    }

    await appendAuditForPlan(plan.id, "plan.validated", { status: plan.status });
    return { data: plan };
    },
  );

  app.post<{ Params: { id: string } }>(
    "/api/v1/plans/:id/simulate",
    { preHandler: requireRoles(["admin", "operator"]) },
    async (request, reply) => {
    const simulation = await simulatePlan(request.params.id);
    if (!simulation) {
      reply.code(404);
      return {
        error: {
          code: "PLAN_NOT_FOUND",
          message: "The requested plan was not found.",
        },
      };
    }

    await appendAuditForPlan(request.params.id, "plan.simulated", {
      simulationId: simulation.id,
      reversible: simulation.reversible,
    });
    return { data: simulation };
    },
  );

  app.post<{ Params: { id: string } }>(
    "/api/v1/plans/:id/submit",
    { preHandler: requireRoles(["admin", "operator"]) },
    async (request, reply) => {
    const result = await submitPlanForReview(request.params.id);
    if (!result) {
      reply.code(404);
      return {
        error: {
          code: "PLAN_NOT_FOUND",
          message: "The requested plan was not found.",
        },
      };
    }

    return { data: result };
    },
  );

  app.post<{ Params: { id: string } }>(
    "/api/v1/plans/:id/execute",
    { preHandler: requireRoles(["admin", "operator"]) },
    async (request, reply) => {
    try {
      const execution = await executePlan(request.params.id);
      if (!execution) {
        reply.code(404);
        return {
          error: {
            code: "PLAN_NOT_FOUND",
            message: "The requested plan was not found.",
          },
        };
      }

      return { data: execution };
    } catch (error) {
      reply.code(409);
      return {
        error: {
          code: "EXECUTION_BLOCKED",
          message: error instanceof Error ? error.message : "Plan execution could not start.",
        },
      };
    }
    },
  );

  app.post<{ Params: { id: string } }>(
    "/api/v1/plans/:id/policy/evaluate",
    { preHandler: requireRoles(["admin", "operator", "approver"]) },
    async (request, reply) => {
    const result = await evaluatePlanPolicy(request.params.id);
    if (!result) {
      reply.code(404);
      return {
        error: {
          code: "PLAN_NOT_FOUND",
          message: "The requested plan was not found.",
        },
      };
    }

    return { data: result };
    },
  );
};
