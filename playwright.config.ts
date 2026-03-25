import { defineConfig } from "@playwright/test";

const baseUrl = "http://127.0.0.1:3001";
const mockApiUrl = "http://127.0.0.1:4011";
const nodePath = `C:\\Program Files\\nodejs;${process.env.PATH ?? ""}`;

export default defineConfig({
  testDir: "./apps/web/e2e",
  fullyParallel: false,
  reporter: "line",
  use: {
    baseURL: baseUrl,
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "\"C:\\Program Files\\nodejs\\node.exe\" apps/web/e2e/mock-airlock-server.mjs",
      url: `${mockApiUrl}/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
      env: {
        PATH: nodePath,
      },
    },
    {
      command: "\"C:\\Program Files\\nodejs\\node.exe\" apps/web/e2e/start-web-server.mjs",
      url: baseUrl,
      reuseExistingServer: !process.env.CI,
      timeout: 240_000,
      env: {
        PATH: nodePath,
        AIRLOCK_API_URL: mockApiUrl,
        AIRLOCK_ADMIN_API_KEY: "admin-api-key-123456",
        AIRLOCK_OPERATOR_API_KEY: "operator-api-key-123456",
        AIRLOCK_APPROVER_API_KEY: "approver-api-key-123456",
        AIRLOCK_ORG_ID: "org-demo",
        BASE_URL: baseUrl,
      },
    },
  ],
});
