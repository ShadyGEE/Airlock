import { z } from "zod";

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().positive().default(4000),
    HOST: z.string().min(1).default("0.0.0.0"),
    API_BASE_URL: z.string().url().default("http://localhost:4000"),
    BASE_URL: z.string().url().default("http://localhost:3000"),
    BROWSER_RUNNER_URL: z.string().url().default("http://localhost:4010"),
    OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: z.string().url().optional(),
    TEMPORAL_ADDRESS: z.string().min(1).default("localhost:7233"),
    TEMPORAL_TASK_QUEUE: z.string().min(1).default("airlock-control-plane"),
    DATABASE_URL: z.string().min(1),
    OPA_URL: z.string().url().optional(),
    BROWSER_ALLOWED_DOMAINS: z.string().default("demo.airlock.local,example.com"),
    ENCRYPTION_MASTER_KEY: z.string().min(1),
    SESSION_SECRET: z.string().min(16),
    WEBAUTHN_RP_ID: z.string().min(1).default("localhost"),
    WEBAUTHN_RP_NAME: z.string().min(1).default("Airlock"),
    WEBAUTHN_ORIGIN: z.string().url().default("http://localhost:3000"),
    GOOGLE_CLIENT_ID: z.string().optional(),
    GOOGLE_CLIENT_SECRET: z.string().optional(),
    SLACK_CLIENT_ID: z.string().optional(),
    SLACK_CLIENT_SECRET: z.string().optional(),
    AIRLOCK_ADMIN_API_KEY: z.string().min(16).optional(),
    AIRLOCK_OPERATOR_API_KEY: z.string().min(16).optional(),
    AIRLOCK_APPROVER_API_KEY: z.string().min(16).optional(),
    AIRLOCK_INTERNAL_TOKEN: z.string().min(16).optional(),
    API_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(200),
    API_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60000),
  })
  .superRefine((value, ctx) => {
    if (
      value.NODE_ENV === "production" &&
      !value.AIRLOCK_ADMIN_API_KEY &&
      !value.AIRLOCK_OPERATOR_API_KEY &&
      !value.AIRLOCK_APPROVER_API_KEY
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Production API requires at least one AIRLOCK_*_API_KEY.",
      });
    }
  });

export const apiEnv = envSchema.parse(process.env);

export function getAllowedBrowserDomains() {
  return apiEnv.BROWSER_ALLOWED_DOMAINS.split(",")
    .map((domain) => domain.trim())
    .filter((domain) => domain.length > 0);
}
