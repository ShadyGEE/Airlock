import { afterEach, describe, expect, it } from "vitest";
import { createBrowserRunnerApp } from "./app";

describe("browser runner safety", () => {
  const apps: Array<ReturnType<typeof createBrowserRunnerApp>> = [];

  afterEach(async () => {
    await Promise.all(apps.map((app) => app.close()));
    apps.length = 0;
  });

  it("blocks non-allowlisted domains", async () => {
    const app = createBrowserRunnerApp({
      allowedBrowserDomains: ["example.com"],
      timeoutMs: 15000,
      internalToken: "test-internal-token-1234",
    });
    apps.push(app);

    const response = await app.inject({
      method: "POST",
      url: "/internal/browser/run",
      headers: {
        "x-airlock-internal-token": "test-internal-token-1234",
      },
      payload: {
        stepKind: "browser.navigate",
        targetUrl: "https://evil.example.org",
        input: {},
      },
    });

    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe("BROWSER_DOMAIN_NOT_ALLOWED");
  });

  it("blocks private network targets", async () => {
    const app = createBrowserRunnerApp({
      allowedBrowserDomains: ["192.168.0.10"],
      timeoutMs: 15000,
    });
    apps.push(app);

    const response = await app.inject({
      method: "POST",
      url: "/internal/browser/run",
      payload: {
        stepKind: "browser.navigate",
        targetUrl: "http://192.168.0.10/path",
        input: {},
      },
    });

    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe("BROWSER_TARGET_BLOCKED");
  });

  it("requires locators for mutating actions", async () => {
    const app = createBrowserRunnerApp({
      allowedBrowserDomains: ["example.com"],
      timeoutMs: 15000,
    });
    apps.push(app);

    const response = await app.inject({
      method: "POST",
      url: "/internal/browser/run",
      payload: {
        stepKind: "browser.click",
        targetUrl: "https://example.com",
        input: {},
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("BROWSER_LOCATOR_REQUIRED");
  });

  it("accepts safe read-only captures without a locator", async () => {
    const app = createBrowserRunnerApp({
      allowedBrowserDomains: ["example.com"],
      timeoutMs: 15000,
    });
    apps.push(app);

    const response = await app.inject({
      method: "POST",
      url: "/internal/browser/run",
      payload: {
        stepKind: "browser.capture",
        targetUrl: "https://example.com",
        input: {},
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.allowlisted).toBe(true);
  });
});
