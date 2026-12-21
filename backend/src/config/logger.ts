import pino from "pino";
import { env } from "./env.js";

/** Shared JSON logger; never attach headers or bodies to request log records. */
export const logger = pino({
  level: env.LOG_LEVEL,
  redact: {
    paths: ["req.headers.authorization", "req.headers.cookie", "req.headers.x-api-key", "apiKey", "password", "passwordHash"],
    censor: "[REDACTED]",
  },
  serializers: { err: pino.stdSerializers.err },
});
