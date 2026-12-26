function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable ${name}. Copy .env.example to .env and configure it.`);
  }
  return value;
}

const databaseUrl = required("DATABASE_URL");
try {
  const parsed = new URL(databaseUrl);
  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new Error();
  }
} catch {
  throw new Error("DATABASE_URL must be a valid PostgreSQL connection URL.");
}

const jwtSecret = required("JWT_SECRET");
if (jwtSecret.length < 32) {
  throw new Error("JWT_SECRET must be at least 32 characters long.");
}

const port = Number(process.env.PORT?.trim() || "5000");
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535.");
}

function positiveInteger(name: string, fallback: number, maximum = 1_000_000): number {
  const value = Number(process.env[name]?.trim() || String(fallback));
  if (!Number.isInteger(value) || value < 1 || value > maximum) {
    throw new Error(`${name} must be an integer between 1 and ${maximum}.`);
  }
  return value;
}

const corsOrigins = (process.env.CORS_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean)
  .map((origin) => {
    try {
      const parsed = new URL(origin);
      if (!new Set(["http:", "https:"]).has(parsed.protocol) || parsed.origin !== origin.replace(/\/$/, "")) throw new Error();
      return parsed.origin;
    } catch {
      throw new Error("CORS_ORIGINS must be a comma-separated list of HTTP or HTTPS origins without paths.");
    }
  });

const logLevel = process.env.LOG_LEVEL?.trim() || "info";
if (!["trace", "debug", "info", "warn", "error", "fatal", "silent"].includes(logLevel)) {
  throw new Error("LOG_LEVEL must be trace, debug, info, warn, error, fatal, or silent.");
}

const trustProxyHops = Number(process.env.TRUST_PROXY_HOPS?.trim() || "0");
if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0 || trustProxyHops > 5) {
  throw new Error("TRUST_PROXY_HOPS must be an integer between 0 and 5.");
}

const rabbitMqUrl = process.env.RABBITMQ_URL?.trim() || "amqp://localhost:5672";
try {
  const parsed = new URL(rabbitMqUrl);
  if (parsed.protocol !== "amqp:" && parsed.protocol !== "amqps:") {
    throw new Error();
  }
} catch {
  throw new Error("RABBITMQ_URL must be a valid AMQP or AMQPS connection URL.");
}

export const env = {
  DATABASE_URL: databaseUrl,
  JWT_SECRET: jwtSecret,
  PORT: port,
  RABBITMQ_URL: rabbitMqUrl,
  CORS_ORIGINS: corsOrigins,
  LOG_LEVEL: logLevel as "trace" | "debug" | "info" | "warn" | "error" | "fatal" | "silent",
  TRUST_PROXY_HOPS: trustProxyHops,
  AUTH_RATE_LIMIT_MAX: positiveInteger("AUTH_RATE_LIMIT_MAX", 20),
  API_RATE_LIMIT_MAX: positiveInteger("API_RATE_LIMIT_MAX", 600),
  INGEST_RATE_LIMIT_MAX: positiveInteger("INGEST_RATE_LIMIT_MAX", 600),
  // AI is optional so existing API features continue working without Gemini configured.
  GEMINI_API_KEY: process.env.GEMINI_API_KEY?.trim() || undefined,
  GEMINI_MODEL: process.env.GEMINI_MODEL?.trim() || "gemini-3.8-flash",
  GEMINI_TIMEOUT_MS: Number(process.env.GEMINI_TIMEOUT_MS?.trim() || "20000"),
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID?.trim() || undefined,
  GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET?.trim() || undefined,
  GOOGLE_REDIRECT_URI: process.env.GOOGLE_REDIRECT_URI?.trim() || "http://localhost:8080/api/auth/google/callback",
  FRONTEND_URL: process.env.FRONTEND_URL?.trim() || "http://localhost:8080",
};

if (!Number.isInteger(env.GEMINI_TIMEOUT_MS) || env.GEMINI_TIMEOUT_MS < 1_000 || env.GEMINI_TIMEOUT_MS > 120_000) {
  throw new Error("GEMINI_TIMEOUT_MS must be an integer between 1000 and 120000.");
}
