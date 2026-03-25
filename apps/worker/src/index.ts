import { startWorker } from "./worker.js";
import { initTelemetry } from "@airlock/observability";
import { workerEnv } from "./env.js";

const shutdownTelemetry = initTelemetry({
  serviceName: "airlock-worker",
  serviceVersion: "0.1.0",
  environment: workerEnv.NODE_ENV,
  ...(workerEnv.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT
    ? { exporterUrl: workerEnv.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT }
    : {}),
});

void startWorker().catch((error: unknown) => {
  console.error("Airlock worker failed", error);
  void shutdownTelemetry();
  process.exit(1);
});
