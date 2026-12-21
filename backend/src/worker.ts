import prisma from "./config/prisma.js";
import { startTelemetryWorker } from "./services/telemetry-worker.service.js";
import { logger } from "./config/logger.js";

const worker = startTelemetryWorker();
let shuttingDown = false;

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, "Stopping API Lens telemetry worker");

  try {
    await worker.close();
    await prisma.$disconnect();
    logger.info("API Lens telemetry worker stopped");
  } catch (error) {
    logger.error({ errorName: error instanceof Error ? error.name : "UnknownError" }, "API Lens telemetry worker shutdown failed");
    process.exitCode = 1;
  }
}

process.once("SIGINT", () => { void shutdown("SIGINT"); });
process.once("SIGTERM", () => { void shutdown("SIGTERM"); });
