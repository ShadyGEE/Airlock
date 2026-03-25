import { z } from "zod";

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().positive().default(4010),
    HOST: z.string().min(1).default("0.0.0.0"),
    BROWSER_ALLOWED_DOMAINS: z.string().default("demo.airlock.local,example.com"),
    BROWSER_RUNNER_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),
    OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: z.string().url().optional(),
    AIRLOCK_INTERNAL_TOKEN: z.string().min(16).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.NODE_ENV === "production" && !value.AIRLOCK_INTERNAL_TOKEN) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Production browser-runner requires AIRLOCK_INTERNAL_TOKEN.",
      });
    }
  });

export const browserRunnerEnv = envSchema.parse(process.env);

export const allowedBrowserDomains = browserRunnerEnv.BROWSER_ALLOWED_DOMAINS.split(",")
  .map((domain: string) => domain.trim())
  .filter((domain: string) => domain.length > 0);
