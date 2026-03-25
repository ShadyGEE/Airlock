import type { FastifyPluginAsync } from "fastify";
import { requireRoles } from "../lib/auth";
import { getAuditFeed, getAuditForEntity } from "../services/workflow-service";

export const auditRoutes: FastifyPluginAsync = async (app) => {
  app.get(
    "/api/v1/audit/events",
    { preHandler: requireRoles(["admin", "approver"]) },
    async () => ({
      data: await getAuditFeed(),
    }),
  );

  app.get<{ Params: { type: string; id: string } }>(
    "/api/v1/audit/entities/:type/:id",
    { preHandler: requireRoles(["admin", "approver"]) },
    async (request) => ({
      data: await getAuditForEntity(request.params.type, request.params.id),
    }),
  );
};
