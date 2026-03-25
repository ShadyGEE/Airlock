import Fastify from "fastify";
import rateLimit from "@fastify/rate-limit";
import { withSpan } from "@airlock/observability";
import { prisma } from "./lib/prisma";
import { apiEnv } from "./lib/env";
import { resolveAuthContext } from "./lib/auth";
import { toErrorEnvelope } from "./lib/errors";
import { approvalsRoutes } from "./routes/approvals";
import { auditRoutes } from "./routes/audit";
import { authRoutes } from "./routes/auth";
import { connectorsRoutes } from "./routes/connectors";
import { executionsRoutes } from "./routes/executions";
import { internalWorkflowRoutes } from "./routes/internal-workflows";
import { plansRoutes } from "./routes/plans";
import { policiesRoutes } from "./routes/policies";

export function createApp() {
  const app = Fastify({ logger: true });

  app.register(rateLimit, {
    max: apiEnv.API_RATE_LIMIT_MAX,
    timeWindow: apiEnv.API_RATE_LIMIT_WINDOW_MS,
  });

  app.decorateRequest("authContext", null);

  app.addHook("onRequest", async (request, reply) => {
    await withSpan(
      "api.request.resolve_auth",
      {
        "airlock.request.id": request.id,
        "http.method": request.method,
        "http.route": request.url,
      },
      async () => {
        request.authContext = await resolveAuthContext(request);
        reply.header("x-request-id", request.id);
      },
    );
  });

  app.setErrorHandler((error, _request, reply) => {
    const envelope = toErrorEnvelope(error);
    reply.code(envelope.statusCode).send(envelope.body);
  });

  app.get("/health", async () => ({
    status: "ok",
    service: "api",
  }));

  app.get("/ready", async (_request, reply) => {
    try {
      await prisma.$queryRaw`SELECT 1`;

      let opaReachable = true;
      if (apiEnv.OPA_URL) {
        const response = await fetch(apiEnv.OPA_URL, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ input: {} }),
          signal: AbortSignal.timeout(2000),
        });
        opaReachable = response.ok;
      }

      if (!opaReachable) {
        reply.code(503);
        return {
          status: "degraded",
          service: "api",
          checks: {
            database: "ok",
            opa: "unreachable",
          },
        };
      }

      return {
        status: "ready",
        service: "api",
        checks: {
          database: "ok",
          opa: apiEnv.OPA_URL ? "ok" : "not_configured",
        },
      };
    } catch (error) {
      reply.code(503);
      return {
        status: "not_ready",
        service: "api",
        error: error instanceof Error ? error.message : "Unknown readiness failure",
      };
    }
  });

  app.register(authRoutes);
  app.register(connectorsRoutes);
  app.register(internalWorkflowRoutes);
  app.register(plansRoutes);
  app.register(policiesRoutes);
  app.register(approvalsRoutes);
  app.register(executionsRoutes);
  app.register(auditRoutes);

  return app;
}
