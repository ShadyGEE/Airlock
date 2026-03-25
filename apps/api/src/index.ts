import { createApp } from "./app";
import { apiEnv } from "./lib/env";
import { initTelemetry } from "@airlock/observability";

const shutdownTelemetry = initTelemetry({
  serviceName: "airlock-api",
  serviceVersion: "0.1.0",
  environment: apiEnv.NODE_ENV,
  ...(apiEnv.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT
    ? { exporterUrl: apiEnv.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT }
    : {}),
});

async function main() {
  const app = createApp();
  await app.listen({ port: apiEnv.PORT, host: apiEnv.HOST });
}

void main().catch(async (error: unknown) => {
  await shutdownTelemetry();
  throw error;
});
