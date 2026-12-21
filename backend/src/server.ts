import app from "./app.js";
import prisma from "./config/prisma.js";
import { env } from "./config/env.js";
import { logger } from "./config/logger.js";
import type { Server } from "node:http";

let server: Server | undefined;
let shutdownStarted = false;

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (shutdownStarted) return;
  shutdownStarted = true;
  logger.info({ signal }, "Stopping API Lens server");

  try {
    if (server) await new Promise<void>((resolve, reject) => server!.close(error => error ? reject(error) : resolve()));
    await prisma.$disconnect();
    logger.info("API Lens server stopped");
  } catch (error) {
    logger.error({ err: error instanceof Error ? { name: error.name } : { name: "UnknownError" } }, "API Lens server shutdown failed");
    process.exitCode = 1;
  }
}

async function startServer(): Promise<void> {
  try {
    await prisma.$connect();
    logger.info("PostgreSQL connected");
    server = app.listen(env.PORT, () => logger.info({ port: env.PORT }, "API Lens server listening"));
    server.on("error", (error) => {
      logger.fatal({ err: { name: error.name, code: (error as NodeJS.ErrnoException).code } }, "API Lens listener failed");
      process.exitCode = 1;
      void shutdown("SIGTERM");
    });
    process.once("SIGINT", () => { void shutdown("SIGINT"); });
    process.once("SIGTERM", () => { void shutdown("SIGTERM"); });
  } catch (error) {
    logger.fatal({ err: error instanceof Error ? { name: error.name } : { name: "UnknownError" } }, "API Lens server startup failed");
    await prisma.$disconnect().catch(() => undefined);
    process.exitCode = 1;
  }
}

void startServer();
