import type { FastifyPluginAsync } from "fastify";
import { requireRoles } from "../lib/auth";
import {
  approvePlan,
  createApprovalStepUpOptions,
  getApprovalById,
  listApprovalInbox,
  rejectPlan,
  verifyApprovalStepUp,
} from "../services/workflow-service";

export const approvalsRoutes: FastifyPluginAsync = async (app) => {
  app.get("/api/v1/approvals", { preHandler: requireRoles(["admin", "approver"]) }, async () => ({
    data: await listApprovalInbox(),
  }));

  app.get<{ Params: { id: string } }>(
    "/api/v1/approvals/:id",
    { preHandler: requireRoles(["admin", "approver"]) },
    async (request, reply) => {
    const approval = await getApprovalById(request.params.id);
    if (!approval) {
      reply.code(404);
      return {
        error: {
          code: "APPROVAL_NOT_FOUND",
          message: "The requested approval was not found.",
        },
      };
    }

    return { data: approval };
    },
  );

  app.post<{ Params: { id: string } }>(
    "/api/v1/approvals/:id/step-up/options",
    { preHandler: requireRoles(["admin", "approver"]) },
    async (request, reply) => {
    if (!request.authContext?.sessionId) {
      reply.code(403);
      return {
        error: {
          code: "STEP_UP_SESSION_REQUIRED",
          message: "A signed-in passkey session is required for approval step-up.",
        },
      };
    }

    const result = await createApprovalStepUpOptions({
      approvalId: request.params.id,
      userId: request.authContext.actorId,
    });

    if (!result) {
      reply.code(404);
      return {
        error: {
          code: "APPROVAL_NOT_FOUND",
          message: "The requested approval was not found.",
        },
      };
    }

    return { data: result };
    },
  );

  app.post<{ Params: { id: string } }>(
    "/api/v1/approvals/:id/step-up/verify",
    { preHandler: requireRoles(["admin", "approver"]) },
    async (request, reply) => {
    if (!request.authContext?.sessionId) {
      reply.code(403);
      return {
        error: {
          code: "STEP_UP_SESSION_REQUIRED",
          message: "A signed-in passkey session is required for approval step-up.",
        },
      };
    }

    const body = (request.body ?? {}) as Record<string, unknown>;
    const result = await verifyApprovalStepUp({
      approvalId: request.params.id,
      userId: request.authContext.actorId,
      response: body["response"],
    });

    if (!result) {
      reply.code(404);
      return {
        error: {
          code: "APPROVAL_NOT_FOUND",
          message: "The requested approval was not found.",
        },
      };
    }

    return { data: result };
    },
  );

  app.post<{ Params: { id: string } }>(
    "/api/v1/approvals/:id/approve",
    { preHandler: requireRoles(["admin", "approver"]) },
    async (request, reply) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const payload: {
      approvalId: string;
      decidedBy: string;
      decisionNote?: string;
    } = {
      approvalId: request.params.id,
      decidedBy: request.authContext!.actorId,
    };
    if (typeof body["decisionNote"] === "string") {
      payload.decisionNote = body["decisionNote"];
    }

    const approval = await approvePlan(payload);

    if (!approval) {
      reply.code(404);
      return {
        error: {
          code: "APPROVAL_NOT_FOUND",
          message: "The requested approval was not found.",
        },
      };
    }

    return { data: approval };
    },
  );

  app.post<{ Params: { id: string } }>(
    "/api/v1/approvals/:id/reject",
    { preHandler: requireRoles(["admin", "approver"]) },
    async (request, reply) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const payload: {
      approvalId: string;
      decidedBy: string;
      decisionNote?: string;
    } = {
      approvalId: request.params.id,
      decidedBy: request.authContext!.actorId,
    };
    if (typeof body["decisionNote"] === "string") {
      payload.decisionNote = body["decisionNote"];
    }

    const approval = await rejectPlan(payload);

    if (!approval) {
      reply.code(404);
      return {
        error: {
          code: "APPROVAL_NOT_FOUND",
          message: "The requested approval was not found.",
        },
      };
    }

    return { data: approval };
    },
  );
};
