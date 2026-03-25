import { beforeEach, describe, expect, it, vi } from "vitest";

const buildGoogleOAuthUrl = vi.fn();
const buildSlackOAuthUrl = vi.fn();
const exchangeGoogleCode = vi.fn();
const exchangeSlackCode = vi.fn();
const getGoogleScopes = vi.fn();
const getSlackScopes = vi.fn();
const encryptJson = vi.fn();
const createConnector = vi.fn();
const deleteConnector = vi.fn();
const getConnectorById = vi.fn();
const listConnectors = vi.fn();
const upsertConnectorCredential = vi.fn();

vi.mock("@airlock/connectors", () => ({
  buildGoogleOAuthUrl,
  buildSlackOAuthUrl,
  exchangeGoogleCode,
  exchangeSlackCode,
  getGoogleScopes,
  getSlackScopes,
}));

vi.mock("@airlock/crypto", () => ({
  encryptJson,
}));

vi.mock("../repositories/connectors-repository", () => ({
  createConnector,
  deleteConnector,
  getConnectorById,
  listConnectors,
  upsertConnectorCredential,
}));

describe("connectors-service", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    process.env["SESSION_SECRET"] = "test-session-secret-1234";
    process.env["ENCRYPTION_MASTER_KEY"] = "test-master-key";
    process.env["API_BASE_URL"] = "http://localhost:4000";
    process.env["BASE_URL"] = "http://localhost:3000";
    process.env["DATABASE_URL"] = "postgresql://postgres:postgres@localhost:5432/airlock";
    process.env["GOOGLE_CLIENT_ID"] = "google-client";
    process.env["GOOGLE_CLIENT_SECRET"] = "google-secret";
    process.env["SLACK_CLIENT_ID"] = "slack-client";
    process.env["SLACK_CLIENT_SECRET"] = "slack-secret";

    buildGoogleOAuthUrl.mockImplementation(({ state }: { state: string }) => `https://accounts.google.test/oauth?state=${state}`);
    buildSlackOAuthUrl.mockImplementation(({ state }: { state: string }) => `https://slack.test/oauth?state=${state}`);
    getGoogleScopes.mockImplementation((provider: string) =>
      provider === "gmail" ? ["gmail.scope"] : ["gcal.scope"],
    );
    getSlackScopes.mockReturnValue(["chat:write"]);
    encryptJson.mockReturnValue({
      keyVersion: "v1",
      ciphertext: "encrypted",
    });
  });

  it("creates slack connectors with slack scopes", async () => {
    createConnector.mockResolvedValue({ id: "connector-1" });
    const service = await import("./connectors-service");

    await service.createConnectorRecord({
      orgId: "org-1",
      provider: "slack",
      displayName: "Slack Workspace",
    });

    expect(getSlackScopes).toHaveBeenCalled();
    expect(createConnector).toHaveBeenCalledWith({
      orgId: "org-1",
      provider: "slack",
      displayName: "Slack Workspace",
      scopes: ["chat:write"],
    });
  });

  it("starts slack oauth with slack authorization url", async () => {
    getConnectorById.mockResolvedValue({
      id: "connector-1",
      orgId: "org-1",
      provider: "slack",
      scopes: ["chat:write"],
    });
    const service = await import("./connectors-service");

    const result = await service.beginConnectorOAuth({
      connectorId: "connector-1",
      userId: "user-1",
      orgId: "org-1",
    });

    expect(buildSlackOAuthUrl).toHaveBeenCalled();
    expect(result?.connectorId).toBe("connector-1");
    expect(result?.authorizationUrl.startsWith("https://slack.test/oauth?state=")).toBe(true);
  });

  it("completes slack oauth and stores encrypted credentials", async () => {
    getConnectorById.mockResolvedValue({
      id: "connector-1",
      orgId: "org-1",
      provider: "slack",
      scopes: ["chat:write"],
    });
    exchangeSlackCode.mockResolvedValue({
      accessToken: "xoxb-token",
      scope: ["chat:write"],
      tokenType: "bot",
      teamId: "T123",
      teamName: "Airlock",
      botUserId: "U123",
    });
    const service = await import("./connectors-service");
    const state = await (service as typeof import("./connectors-service") & {
      beginConnectorOAuth: typeof service.beginConnectorOAuth;
    }).beginConnectorOAuth({
      connectorId: "connector-1",
      userId: "user-1",
      orgId: "org-1",
    });
    const slackState = new URL(state!.authorizationUrl).searchParams.get("state");

    await service.completeSlackOAuth({
      code: "test-code",
      state: slackState ?? "",
    });

    expect(exchangeSlackCode).toHaveBeenCalled();
    expect(upsertConnectorCredential).toHaveBeenCalledWith({
      connectorId: "connector-1",
      keyVersion: "v1",
      encryptedJson: { keyVersion: "v1", ciphertext: "encrypted" },
      scopes: ["chat:write"],
      status: "active",
    });
  });

  it("blocks oauth scope expansion", async () => {
    getConnectorById.mockResolvedValue({
      id: "connector-1",
      orgId: "org-1",
      provider: "slack",
      scopes: ["chat:write"],
    });
    exchangeSlackCode.mockResolvedValue({
      accessToken: "xoxb-token",
      scope: ["chat:write", "channels:history"],
    });
    const service = await import("./connectors-service");
    const state = await service.beginConnectorOAuth({
      connectorId: "connector-1",
      userId: "user-1",
      orgId: "org-1",
    });
    const slackState = new URL(state!.authorizationUrl).searchParams.get("state");

    await expect(
      service.completeSlackOAuth({
        code: "test-code",
        state: slackState ?? "",
      }),
    ).rejects.toMatchObject({
      code: "OAUTH_SCOPE_EXPANSION_BLOCKED",
    });
  });
});
