import type { FastifyPluginAsync } from "fastify";
import { requireRoles } from "../lib/auth";
import {
  bindExecutionWorkflow,
  executeExecutionStep,
  executePlanInline,
  finishExecutionRun,
  finishRollbackRun,
  prepareExecutionRun,
  prepareRollbackRun,
  rollbackExecutionInline,
  rollbackExecutionStep,
} from "../services/workflow-service";

export const internalWorkflowRoutes: FastifyPluginAsync = async (app) => {
  app.post(
    "/internal/workflows/prepare-execution",
    { preHandler: requireRoles(["internal"]) },
    async (request, reply) => {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const planId = typeof body["planId"] === "string" ? body["planId"] : undefined;

      if (!planId) {
        reply.code(400);
        return {
          error: {
            code: "PLAN_ID_REQUIRED",
            message: "Internal execution preparation requires a planId.",
          },
        };
      }

      const result = await prepareExecutionRun(planId);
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

  app.post(
    "/internal/workflows/bind-execution",
    { preHandler: requireRoles(["internal"]) },
    async (request, reply) => {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const executionId = typeof body["executionId"] === "string" ? body["executionId"] : undefined;
      const workflowId = typeof body["workflowId"] === "string" ? body["workflowId"] : undefined;

      if (!executionId || !workflowId) {
        reply.code(400);
        return {
          error: {
            code: "EXECUTION_BIND_REQUIRED",
            message: "Binding an execution requires executionId and workflowId.",
          },
        };
      }

      return {
        data: await bindExecutionWorkflow({ executionId, workflowId }),
      };
    },
  );

  app.post(
    "/internal/workflows/execute-step",
    { preHandler: requireRoles(["internal"]) },
    async (request, reply) => {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const executionId = typeof body["executionId"] === "string" ? body["executionId"] : undefined;
      const stepId = typeof body["stepId"] === "string" ? body["stepId"] : undefined;
      const attempt = typeof body["attempt"] === "number" ? body["attempt"] : undefined;

      if (!executionId || !stepId || !attempt || attempt < 1) {
        reply.code(400);
        return {
          error: {
            code: "EXECUTION_STEP_REQUIRED",
            message: "Executing a step requires executionId, stepId, and attempt.",
          },
        };
      }

      const result = await executeExecutionStep({ executionId, stepId, attempt });
      if (!result) {
        reply.code(404);
        return {
          error: {
            code: "EXECUTION_STEP_NOT_FOUND",
            message: "The requested execution step context was not found.",
          },
        };
      }

      return { data: result };
    },
  );

  app.post(
    "/internal/workflows/finish-execution",
    { preHandler: requireRoles(["internal"]) },
    async (request, reply) => {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const executionId = typeof body["executionId"] === "string" ? body["executionId"] : undefined;
      const status = body["status"];
      const error =
        body["error"] && typeof body["error"] === "object" && !Array.isArray(body["error"])
          ? (body["error"] as Record<string, unknown>)
          : undefined;

      if (!executionId || (status !== "succeeded" && status !== "failed")) {
        reply.code(400);
        return {
          error: {
            code: "EXECUTION_FINISH_REQUIRED",
            message: "Finishing execution requires executionId and final status.",
          },
        };
      }

      const result = await finishExecutionRun({ executionId, status, ...(error ? { error } : {}) });
      if (!result) {
        reply.code(404);
        return {
          error: {
            code: "EXECUTION_NOT_FOUND",
            message: "The requested execution was not found.",
          },
        };
      }

      return { data: result };
    },
  );

  app.post(
    "/internal/workflows/prepare-rollback",
    { preHandler: requireRoles(["internal"]) },
    async (request, reply) => {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const executionId = typeof body["executionId"] === "string" ? body["executionId"] : undefined;

      if (!executionId) {
        reply.code(400);
        return {
          error: {
            code: "EXECUTION_ID_REQUIRED",
            message: "Preparing rollback requires executionId.",
          },
        };
      }

      const result = await prepareRollbackRun(executionId);
      if (!result) {
        reply.code(404);
        return {
          error: {
            code: "EXECUTION_NOT_FOUND",
            message: "The requested execution was not found.",
          },
        };
      }

      return { data: result };
    },
  );

  app.post(
    "/internal/workflows/rollback-step",
    { preHandler: requireRoles(["internal"]) },
    async (request, reply) => {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const executionId = typeof body["executionId"] === "string" ? body["executionId"] : undefined;
      const stepId = typeof body["stepId"] === "string" ? body["stepId"] : undefined;

      if (!executionId || !stepId) {
        reply.code(400);
        return {
          error: {
            code: "ROLLBACK_STEP_REQUIRED",
            message: "Rollback step requires executionId and stepId.",
          },
        };
      }

      const result = await rollbackExecutionStep({ executionId, stepId });
      if (!result) {
        reply.code(404);
        return {
          error: {
            code: "ROLLBACK_STEP_NOT_FOUND",
            message: "The requested rollback step context was not found.",
          },
        };
      }

      return { data: result };
    },
  );

  app.post(
    "/internal/workflows/finish-rollback",
    { preHandler: requireRoles(["internal"]) },
    async (request, reply) => {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const executionId = typeof body["executionId"] === "string" ? body["executionId"] : undefined;
      const status = body["status"];

      if (!executionId || (status !== "rolled_back" && status !== "rollback_failed")) {
        reply.code(400);
        return {
          error: {
            code: "ROLLBACK_FINISH_REQUIRED",
            message: "Finishing rollback requires executionId and final status.",
          },
        };
      }

      const result = await finishRollbackRun({ executionId, status });
      if (!result) {
        reply.code(404);
        return {
          error: {
            code: "EXECUTION_NOT_FOUND",
            message: "The requested execution was not found.",
          },
        };
      }

      return { data: result };
    },
  );

  app.post(
    "/internal/workflows/execute-plan",
    { preHandler: requireRoles(["internal"]) },
    async (request, reply) => {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const planId = typeof body["planId"] === "string" ? body["planId"] : undefined;

      if (!planId) {
        reply.code(400);
        return {
          error: {
            code: "PLAN_ID_REQUIRED",
            message: "Internal workflow execution requires a planId.",
          },
        };
      }

      const result = await executePlanInline(planId);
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

  app.post(
    "/internal/workflows/rollback-execution",
    { preHandler: requireRoles(["internal"]) },
    async (request, reply) => {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const executionId = typeof body["executionId"] === "string" ? body["executionId"] : undefined;

      if (!executionId) {
        reply.code(400);
        return {
          error: {
            code: "EXECUTION_ID_REQUIRED",
            message: "Internal rollback requires an executionId.",
          },
        };
      }

      const result = await rollbackExecutionInline(executionId);
      if (!result) {
        reply.code(404);
        return {
          error: {
            code: "EXECUTION_NOT_FOUND",
            message: "The requested execution was not found.",
          },
        };
      }

      return { data: result };
    },
  );
};
