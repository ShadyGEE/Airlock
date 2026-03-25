import { initTelemetry } from "@airlock/observability";
import { createBrowserRunnerApp } from "./app";
import { allowedBrowserDomains, browserRunnerEnv } from "./env";

const shutdownTelemetry = initTelemetry({
  serviceName: "airlock-browser-runner",
  serviceVersion: "0.1.0",
  environment: browserRunnerEnv.NODE_ENV,
  ...(browserRunnerEnv.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT
    ? { exporterUrl: browserRunnerEnv.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT }
    : {}),
});

const app = createBrowserRunnerApp({
  allowedBrowserDomains,
  timeoutMs: browserRunnerEnv.BROWSER_RUNNER_TIMEOUT_MS,
  ...(browserRunnerEnv.AIRLOCK_INTERNAL_TOKEN ? { internalToken: browserRunnerEnv.AIRLOCK_INTERNAL_TOKEN } : {}),
});

void app.listen({
  port: browserRunnerEnv.PORT,
  host: browserRunnerEnv.HOST,
});

void shutdownTelemetry;
