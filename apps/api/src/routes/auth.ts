import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { requireRoles } from "../lib/auth";
import {
  beginLogin,
  generatePasskeyAuthenticationOptions,
  generatePasskeyRegistrationOptions,
  logoutSession,
  verifyPasskeyAuthentication,
  verifyPasskeyRegistration,
} from "../services/auth-service";

const loginSchema = z.object({
  email: z.string().email(),
  orgSlug: z.string().min(1),
});

const passkeyAuthenticateOptionsSchema = loginSchema;

const passkeyAuthenticateVerifySchema = z.object({
  userId: z.string().min(1),
  response: z.record(z.string(), z.unknown()),
});

const passkeyRegisterVerifySchema = z.object({
  response: z.record(z.string(), z.unknown()),
});

export const authRoutes: FastifyPluginAsync = async (app) => {
  app.post("/api/v1/auth/login", async (request) => {
    const input = loginSchema.parse(request.body);
    return {
      data: await beginLogin(input),
    };
  });

  app.post("/api/v1/auth/logout", async (request) => {
    if (request.authContext?.sessionId) {
      await logoutSession(request.authContext.sessionId);
    }

    return {
      data: {
        success: true,
      },
    };
  });

  app.post(
    "/api/v1/auth/passkeys/register/options",
    { preHandler: requireRoles(["admin", "operator", "approver"]) },
    async (request) => ({
      data: await generatePasskeyRegistrationOptions({
        userId: request.authContext!.actorId,
      }),
    }),
  );

  app.post(
    "/api/v1/auth/passkeys/register/verify",
    { preHandler: requireRoles(["admin", "operator", "approver"]) },
    async (request) => {
      const input = passkeyRegisterVerifySchema.parse(request.body);
      return {
        data: await verifyPasskeyRegistration({
          userId: request.authContext!.actorId,
          response: input.response as never,
        }),
      };
    },
  );

  app.post("/api/v1/auth/passkeys/authenticate/options", async (request) => {
    const input = passkeyAuthenticateOptionsSchema.parse(request.body);
    return {
      data: await generatePasskeyAuthenticationOptions(input),
    };
  });

  app.post("/api/v1/auth/passkeys/authenticate/verify", async (request) => {
    const input = passkeyAuthenticateVerifySchema.parse(request.body);
    return {
      data: await verifyPasskeyAuthentication({
        userId: input.userId,
        response: input.response as never,
      }),
    };
  });
};
