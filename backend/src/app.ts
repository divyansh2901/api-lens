import express from "express";
import helmet from "helmet";
import cors from "cors";
import pinoHttp from "pino-http";
import { randomUUID } from "node:crypto";
import { env } from "./config/env.js";
import { logger } from "./config/logger.js";
import { apiRateLimit, ingestionRateLimit } from "./middleware/rate-limits.js";
import authRoutes from "./routes/auth.routes.js";
import projectRoutes from "./routes/project.routes.js";
import ingestionRoutes from "./routes/ingestion.routes.js";
import analyticsRoutes from "./routes/analytics.routes.js";
import { errorHandler } from "./middleware/error-handler.js";

const app = express();

app.set("trust proxy", env.TRUST_PROXY_HOPS);
app.disable("x-powered-by");
app.use(helmet({ strictTransportSecurity: process.env.NODE_ENV === "production" ? undefined : false }));
app.use(cors({
  origin(origin, callback) {
    callback(null, Boolean(origin && env.CORS_ORIGINS.includes(origin)));
  },
  methods: ["GET", "POST", "DELETE", "OPTIONS"],
  allowedHeaders: ["Authorization", "Content-Type"],
  maxAge: 600,
}));
app.use(pinoHttp({
  logger,
  genReqId(_req, res) {
    const requestId = randomUUID();
    res.setHeader("X-Request-Id", requestId);
    return requestId;
  },
  serializers: {
    req(req) {
      const route = (req as typeof req & { route?: { path?: string } }).route?.path;
      return { id: req.id, method: req.method, route: route ?? "unmatched" };
    },
    res(res) { return { statusCode: res.statusCode }; },
  },
  customLogLevel(_req, res, error) {
    if (error || res.statusCode >= 500) return "error";
    if (res.statusCode >= 400) return "warn";
    return "info";
  },
}));

app.use("/api", apiRateLimit);
app.use("/ingest", ingestionRateLimit);

// Parse JSON request bodies — without this, req.body would be undefined
app.use(express.json({ limit: "16kb" }));

// ── Health Check ─────────────────────────────────────────────────
// Simple endpoint to verify the server is running.
// Used by Docker, load balancers, and monitoring tools.
app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

// ── API Routes ───────────────────────────────────────────────────
// Mount auth routes under /api/auth prefix
// So routes become: POST /api/auth/signup, POST /api/auth/login
app.use("/api/auth", authRoutes);

// Mount project routes under /api/projects prefix
// All project routes require JWT authentication (handled inside the router)
app.use("/api/projects", projectRoutes);

// The SDK ingestion endpoint authenticates with a project API key and queues
// the validated event. Persistence belongs to the Phase 6 worker.
app.use("/ingest", ingestionRoutes);

// Project-scoped analytics are protected by JWT and enforce project ownership.
app.use("/api/analytics", analyticsRoutes);

// ── Error Handler ────────────────────────────────────────────────
// MUST be registered AFTER all routes.
// Express identifies error handlers by the 4-parameter signature
// (err, req, res, next). Any error thrown or passed via next(err)
// in the routes above will be caught here.
app.use(errorHandler);

export default app;
