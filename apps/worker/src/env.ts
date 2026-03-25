import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  TEMPORAL_ADDRESS: z.string().min(1).default("localhost:7233"),
  TEMPORAL_TASK_QUEUE: z.string().min(1).default("airlock-control-plane"),
  API_INTERNAL_URL: z.string().url().default("http://localhost:4000"),
  AIRLOCK_INTERNAL_TOKEN: z.string().min(16).optional(),
  OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: z.string().url().optional(),
});

export const workerEnv = envSchema.parse(process.env);
