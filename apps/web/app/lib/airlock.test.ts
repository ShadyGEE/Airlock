import { beforeEach, describe, expect, it, vi } from "vitest";

const cookiesMock = vi.fn();

vi.mock("next/headers", () => ({
  cookies: cookiesMock,
}));

describe("airlock web helper", () => {
  const get = vi.fn();
  const set = vi.fn();

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();

    process.env["AIRLOCK_API_URL"] = "http://localhost:4000";
    process.env["AIRLOCK_OPERATOR_API_KEY"] = "operator-api-key-123456";
    process.env["AIRLOCK_ORG_ID"] = "org-1";

    cookiesMock.mockResolvedValue({
      get,
      set,
    });
    get.mockReturnValue(undefined);
  });

  it("prefers the session cookie token when requested", async () => {
    get.mockReturnValue({
      value: "session-token-abc",
    });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          status: "ok",
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const { airlockRequest } = await import("./airlock.js");
    const result = await airlockRequest<{ status: string }>(
      "/api/v1/approvals",
      {
        method: "GET",
      },
      { preferSession: true },
    );

    expect(result).toEqual({
      status: "ok",
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:4000/api/v1/approvals",
      expect.objectContaining({
        cache: "no-store",
        headers: expect.any(Headers),
      }),
    );

    const headers = fetchMock.mock.calls[0]?.[1]?.headers as Headers;
    expect(headers.get("authorization")).toBe("Bearer session-token-abc");
    expect(headers.get("x-airlock-org-id")).toBe("org-1");
    expect(headers.get("content-type")).toBe("application/json");

    vi.unstubAllGlobals();
  });

  it("falls back to the console api key when no session is available", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          connectors: 0,
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const { airlockRequest } = await import("./airlock.js");
    await airlockRequest<{ connectors: number }>("/api/v1/connectors");

    const headers = fetchMock.mock.calls[0]?.[1]?.headers as Headers;
    expect(headers.get("authorization")).toBe("Bearer operator-api-key-123456");

    vi.unstubAllGlobals();
  });

  it("throws the structured api error message when the proxy call fails", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({
        error: {
          message: "Approval is required before execution.",
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const { airlockRequest } = await import("./airlock.js");

    await expect(
      airlockRequest("/api/v1/plans/plan-1/execute", { method: "POST" }),
    ).rejects.toThrow("Approval is required before execution.");

    vi.unstubAllGlobals();
  });
});
