import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { requireRoles } from "../lib/auth";
import { apiEnv } from "../lib/env";
import {
  beginConnectorOAuth,
  completeGoogleOAuth,
  completeSlackOAuth,
  createConnectorRecord,
  listConnectorInventory,
  removeConnector,
} from "../services/connectors-service";

const connectorCreateSchema = z.object({
  provider: z.enum(["gmail", "gcal", "slack", "browser"]),
  displayName: z.string().min(1),
});

export const connectorsRoutes: FastifyPluginAsync = async (app) => {
  app.get(
    "/api/v1/connectors",
    { preHandler: requireRoles(["admin", "operator", "approver"]) },
    async (request) => ({
      data: await listConnectorInventory(request.authContext?.orgId),
    }),
  );

  app.post(
    "/api/v1/connectors",
    { preHandler: requireRoles(["admin", "operator"]) },
    async (request) => {
      const input = connectorCreateSchema.parse(request.body);
      return {
        data: await createConnectorRecord({
          orgId: request.authContext?.orgId ?? "demo-org",
          provider: input.provider,
          displayName: input.displayName,
        }),
      };
    },
  );

  app.post<{ Params: { id: string } }>(
    "/api/v1/connectors/:id/oauth/start",
    { preHandler: requireRoles(["admin", "operator"]) },
    async (request, reply) => {
      const result = await beginConnectorOAuth({
        connectorId: request.params.id,
        userId: request.authContext!.actorId,
        orgId: request.authContext?.orgId ?? "demo-org",
      });

      if (!result) {
        reply.code(404);
        return {
          error: {
            code: "CONNECTOR_NOT_FOUND",
            message: "The requested connector was not found.",
          },
        };
      }

      return { data: result };
    },
  );

  app.get<{ Params: { provider: string }; Querystring: { code?: string; state?: string; error?: string } }>(
    "/api/v1/connectors/:provider/callback",
    async (request, reply) => {
      if (request.params.provider !== "google" && request.params.provider !== "slack") {
        reply.code(400);
        return {
          error: {
            code: "UNSUPPORTED_CONNECTOR_CALLBACK",
            message: "This OAuth callback provider is not supported.",
          },
        };
      }

      if (request.query.error) {
        reply.redirect(`${apiEnv.BASE_URL}/connectors?oauth=error`);
        return reply;
      }

      if (!request.query.code || !request.query.state) {
        reply.code(400);
        return {
          error: {
            code: "INVALID_OAUTH_CALLBACK",
            message: "OAuth callback is missing code or state.",
          },
        };
      }

      try {
        if (request.params.provider === "google") {
          await completeGoogleOAuth({
            code: request.query.code,
            state: request.query.state,
          });
        } else {
          await completeSlackOAuth({
            code: request.query.code,
            state: request.query.state,
          });
        }
        reply.redirect(`${apiEnv.BASE_URL}/connectors?oauth=success`);
        return reply;
      } catch {
        reply.redirect(`${apiEnv.BASE_URL}/connectors?oauth=error`);
        return reply;
      }
    },
  );

  app.delete<{ Params: { id: string } }>(
    "/api/v1/connectors/:id",
    { preHandler: requireRoles(["admin"]) },
    async (request) => ({
      data: await removeConnector(request.params.id),
    }),
  );
};
