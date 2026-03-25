import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { requireRoles } from "../lib/auth";
import {
  activatePolicyVersionRecord,
  createPolicyRecord,
  createPolicyVersionRecord,
  listPolicyInventory,
} from "../services/policies-service";

const createPolicySchema = z.object({
  name: z.string().min(1),
});

const createPolicyVersionSchema = z.object({
  rego: z.string().min(1),
});

const activatePolicySchema = z.object({
  versionId: z.string().min(1),
});

export const policiesRoutes: FastifyPluginAsync = async (app) => {
  app.get(
    "/api/v1/policies",
    { preHandler: requireRoles(["admin", "operator", "approver"]) },
    async (request) => ({
      data: await listPolicyInventory(request.authContext?.orgId),
    }),
  );

  app.post(
    "/api/v1/policies",
    { preHandler: requireRoles(["admin"]) },
    async (request) => {
      const input = createPolicySchema.parse(request.body);
      return {
        data: await createPolicyRecord({
          orgId: request.authContext?.orgId ?? "demo-org",
          name: input.name,
        }),
      };
    },
  );

  app.post<{ Params: { id: string } }>(
    "/api/v1/policies/:id/versions",
    { preHandler: requireRoles(["admin"]) },
    async (request) => {
      const input = createPolicyVersionSchema.parse(request.body);
      return {
        data: await createPolicyVersionRecord({
          policyId: request.params.id,
          rego: input.rego,
        }),
      };
    },
  );

  app.post<{ Params: { id: string } }>(
    "/api/v1/policies/:id/activate",
    { preHandler: requireRoles(["admin"]) },
    async (request) => {
      const input = activatePolicySchema.parse(request.body);
      return {
        data: await activatePolicyVersionRecord({
          policyId: request.params.id,
          versionId: input.versionId,
        }),
      };
    },
  );
};
