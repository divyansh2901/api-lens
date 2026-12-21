import { rateLimit } from "express-rate-limit";
import { env } from "../config/env.js";
import { AppError } from "../utils/errors.js";

function makeRateLimit(limit: number, windowMs: number, code: string, message: string) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, _res, next, options) => next(new AppError(options.statusCode, code, message)),
  });
}

/** Brute-force protection shared by signup and login routes. */
export const authRateLimit = makeRateLimit(
  env.AUTH_RATE_LIMIT_MAX,
  15 * 60 * 1_000,
  "AUTH_RATE_LIMITED",
  "Too many authentication requests. Try again later.",
);

/** Broad per-IP budget for dashboard endpoints. */
export const apiRateLimit = makeRateLimit(
  env.API_RATE_LIMIT_MAX,
  60 * 1_000,
  "API_RATE_LIMITED",
  "Too many API requests. Try again shortly.",
);

/** Protect the public telemetry intake from a single abusive source. */
export const ingestionRateLimit = makeRateLimit(
  env.INGEST_RATE_LIMIT_MAX,
  60 * 1_000,
  "INGEST_RATE_LIMITED",
  "Telemetry request limit reached. Try again shortly.",
);
