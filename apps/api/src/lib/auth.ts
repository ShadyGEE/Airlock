import type { FastifyReply, FastifyRequest, preHandlerHookHandler } from "fastify";
import { apiEnv } from "./env";
import { validateSessionToken } from "../services/auth-service";

export type AuthRole = "admin" | "operator" | "approver" | "internal";

export interface AuthContext {
  role: AuthRole;
  actorId: string;
  orgId?: string;
  sessionId?: string;
}

declare module "fastify" {
  interface FastifyRequest {
    authContext: AuthContext | null;
  }
}

function unauthorized(reply: FastifyReply) {
  reply.code(401).send({
    error: {
      code: "UNAUTHORIZED",
      message: "Authentication is required for this route.",
    },
  });

  return reply;
}

export async function resolveAuthContext(request: FastifyRequest): Promise<AuthContext | null> {
  const authorization = request.headers.authorization;
  const orgIdHeader = request.headers["x-airlock-org-id"];
  const orgId = typeof orgIdHeader === "string" ? orgIdHeader : undefined;
  const token =
    typeof authorization === "string" && authorization.startsWith("Bearer ")
      ? authorization.slice("Bearer ".length)
      : undefined;

  if (!token) {
    return null;
  }

  const session = await validateSessionToken(token);
  if (session) {
    return {
      role: session.role,
      actorId: session.userId,
      orgId: session.orgId,
      sessionId: session.sessionId,
    };
  }

  if (token === apiEnv.AIRLOCK_ADMIN_API_KEY) {
    return { role: "admin", actorId: "admin_api_key", ...(orgId ? { orgId } : {}) };
  }
  if (token === apiEnv.AIRLOCK_OPERATOR_API_KEY) {
    return { role: "operator", actorId: "operator_api_key", ...(orgId ? { orgId } : {}) };
  }
  if (token === apiEnv.AIRLOCK_APPROVER_API_KEY) {
    return { role: "approver", actorId: "approver_api_key", ...(orgId ? { orgId } : {}) };
  }
  if (token === apiEnv.AIRLOCK_INTERNAL_TOKEN) {
    return { role: "internal", actorId: "internal_service", ...(orgId ? { orgId } : {}) };
  }

  return null;
}

export function requireRoles(roles: AuthRole[]): preHandlerHookHandler {
  return async (request, reply) => {
    if (!request.authContext || !roles.includes(request.authContext.role)) {
      return unauthorized(reply);
    }
    return undefined;
  };
}
