import { beforeEach, describe, expect, it, vi } from "vitest";

const airlockProxyRequest = vi.fn();
const setSessionToken = vi.fn();
const json = vi.fn((value: unknown) => ({
  json: async () => value,
}));

vi.mock("next/server", () => ({
  NextResponse: {
    json,
  },
}));

vi.mock("../../lib/airlock", () => ({
  airlockProxyRequest,
  setSessionToken,
}));

describe("web session proxy routes", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    json.mockImplementation((value: unknown) => ({
      json: async () => value,
    }));
  });

  it("forwards login to the api login endpoint without requiring a session", async () => {
    airlockProxyRequest.mockResolvedValue({
      userId: "user-1",
      displayName: "Approver",
      email: "approver@airlock.local",
      orgSlug: "demo-org",
      hasPasskeys: true,
    });

    const { POST } = await import("./login/route.js");
    const response = await POST(
      new Request("http://localhost/api/session/login", {
        method: "POST",
        body: JSON.stringify({
          email: "approver@airlock.local",
          orgSlug: "demo-org",
        }),
      }),
    );

    expect(airlockProxyRequest).toHaveBeenCalledWith(
      "/api/v1/auth/login",
      {
        method: "POST",
        body: JSON.stringify({
          email: "approver@airlock.local",
          orgSlug: "demo-org",
        }),
      },
      false,
    );
    await expect(response.json()).resolves.toEqual({
      data: {
        userId: "user-1",
        displayName: "Approver",
        email: "approver@airlock.local",
        orgSlug: "demo-org",
        hasPasskeys: true,
      },
    });
  });

  it("stores the returned session cookie after passkey authentication verify", async () => {
    airlockProxyRequest.mockResolvedValue({
      token: "session-token-abc",
      expiresAt: "2026-03-24T22:00:00.000Z",
      user: {
        id: "user-1",
        email: "approver@airlock.local",
        displayName: "Approver",
        orgId: "org-1",
        orgSlug: "demo-org",
        role: "approver",
      },
    });

    const { POST } = await import("./passkeys/authenticate/verify/route.js");
    const response = await POST(
      new Request("http://localhost/api/session/passkeys/authenticate/verify", {
        method: "POST",
        body: JSON.stringify({
          userId: "user-1",
          response: { id: "credential-1" },
        }),
      }),
    );

    expect(airlockProxyRequest).toHaveBeenCalledWith(
      "/api/v1/auth/passkeys/authenticate/verify",
      {
        method: "POST",
        body: JSON.stringify({
          userId: "user-1",
          response: { id: "credential-1" },
        }),
      },
      false,
    );
    expect(setSessionToken).toHaveBeenCalledWith("session-token-abc", "2026-03-24T22:00:00.000Z");
    await expect(response.json()).resolves.toEqual({
      data: {
        expiresAt: "2026-03-24T22:00:00.000Z",
        user: {
          id: "user-1",
          email: "approver@airlock.local",
          displayName: "Approver",
          orgId: "org-1",
          orgSlug: "demo-org",
          role: "approver",
        },
      },
    });
  });

  it("forwards approval step-up option requests with the approval id and session preference", async () => {
    airlockProxyRequest.mockResolvedValue({
      approvalId: "approval-1",
      options: {
        challenge: "test-challenge",
      },
    });

    const { POST } = await import("./approvals/[id]/step-up/options/route.js");
    const response = await POST(
      new Request("http://localhost/api/session/approvals/approval-1/step-up/options", {
        method: "POST",
        body: JSON.stringify({}),
      }),
      {
        params: Promise.resolve({
          id: "approval-1",
        }),
      },
    );

    expect(airlockProxyRequest).toHaveBeenCalledWith(
      "/api/v1/approvals/approval-1/step-up/options",
      {
        method: "POST",
        body: JSON.stringify({}),
      },
      true,
    );
    await expect(response.json()).resolves.toEqual({
      data: {
        approvalId: "approval-1",
        options: {
          challenge: "test-challenge",
        },
      },
    });
  });

  it("forwards approval step-up verification responses with the approval id", async () => {
    airlockProxyRequest.mockResolvedValue({
      verified: true,
      approval: {
        id: "approval-1",
        stepUpVerified: true,
      },
    });

    const { POST } = await import("./approvals/[id]/step-up/verify/route.js");
    const response = await POST(
      new Request("http://localhost/api/session/approvals/approval-1/step-up/verify", {
        method: "POST",
        body: JSON.stringify({
          response: {
            id: "credential-1",
          },
        }),
      }),
      {
        params: Promise.resolve({
          id: "approval-1",
        }),
      },
    );

    expect(airlockProxyRequest).toHaveBeenCalledWith(
      "/api/v1/approvals/approval-1/step-up/verify",
      {
        method: "POST",
        body: JSON.stringify({
          response: {
            id: "credential-1",
          },
        }),
      },
      true,
    );
    await expect(response.json()).resolves.toEqual({
      data: {
        verified: true,
        approval: {
          id: "approval-1",
          stepUpVerified: true,
        },
      },
    });
  });
});
