import { trace, SpanStatusCode, type Attributes } from "@opentelemetry/api";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { Resource } from "@opentelemetry/resources";
import { BasicTracerProvider, BatchSpanProcessor } from "@opentelemetry/sdk-trace-base";
import { SemanticResourceAttributes } from "@opentelemetry/semantic-conventions";

export interface TelemetryConfig {
  serviceName: string;
  serviceVersion?: string;
  exporterUrl?: string;
  environment?: string;
}

let telemetryStarted = false;

export function initTelemetry(config: TelemetryConfig) {
  if (telemetryStarted || !config.exporterUrl) {
    telemetryStarted = true;
    return async () => undefined;
  }

  const provider = new BasicTracerProvider({
    resource: new Resource({
      [SemanticResourceAttributes.SERVICE_NAME]: config.serviceName,
      ...(config.serviceVersion
        ? { [SemanticResourceAttributes.SERVICE_VERSION]: config.serviceVersion }
        : {}),
      ...(config.environment
        ? { [SemanticResourceAttributes.DEPLOYMENT_ENVIRONMENT]: config.environment }
        : {}),
    }),
  });

  provider.addSpanProcessor(
    new BatchSpanProcessor(
      new OTLPTraceExporter({
        url: config.exporterUrl,
      }),
    ),
  );
  provider.register();
  telemetryStarted = true;

  return async () => {
    await provider.shutdown();
  };
}

export function getTracer(name: string) {
  return trace.getTracer(name);
}

export async function withSpan<T>(
  name: string,
  attributes: Attributes,
  fn: () => Promise<T>,
) {
  const tracer = getTracer("airlock");
  return tracer.startActiveSpan(name, { attributes }, async (span) => {
    try {
      const result = await fn();
      span.setStatus({ code: SpanStatusCode.OK });
      span.end();
      return result;
    } catch (error) {
      span.recordException(error instanceof Error ? error : new Error("Unknown span error"));
      span.setStatus({
        code: SpanStatusCode.ERROR,
        message: error instanceof Error ? error.message : "Unknown span error",
      });
      span.end();
      throw error;
    }
  });
}
