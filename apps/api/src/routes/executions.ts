import type { FastifyPluginAsync } from "fastify";
import { requireRoles } from "../lib/auth";
import { getExecutionById, rollbackExecution } from "../services/workflow-service";

export const executionsRoutes: FastifyPluginAsync = async (app) => {
  app.get<{ Params: { id: string } }>(
    "/api/v1/executions/:id",
    { preHandler: requireRoles(["admin", "operator", "approver"]) },
    async (request, reply) => {
    const execution = await getExecutionById(request.params.id);
    if (!execution) {
      reply.code(404);
      return {
        error: {
          code: "EXECUTION_NOT_FOUND",
          message: "The requested execution was not found.",
        },
      };
    }

    return { data: execution };
    },
  );

  app.post<{ Params: { id: string } }>(
    "/api/v1/executions/:id/rollback",
    { preHandler: requireRoles(["admin", "approver"]) },
    async (request, reply) => {
    const rollback = await rollbackExecution(request.params.id);
    if (!rollback) {
      reply.code(404);
      return {
        error: {
          code: "EXECUTION_NOT_FOUND",
          message: "The requested execution was not found.",
        },
      };
    }

    return { data: rollback };
    },
  );
};
