import {createServer} from "node:http";

import{app} from "./app";
import {config} from "./config";
import {logger} from "./utils/logger";
import {prisma} from "./db";
import { closeDocumentIngestionQueue } from "./queues/document.queue";
import {
  startDocumentIngestionWorker,
  stopDocumentIngestionWorker,
} from "./workers/document.worker";

const server = createServer(app);

let isShuttingDown = false;

function shutdown(signal: string, exitCode = 0) {
    if (isShuttingDown) {
        return;
    }

    isShuttingDown = true;
    logger.info(`Shutting down server: ${signal}`);
    
    const forceExitTimer = setTimeout(() => {
     logger.error("shutdown timed out, forcing exit");
     process.exit(1);
    }, 10_000);

    server.close(async (error) => {
        let finalExitCode = exitCode;
        if (error) {
        logger.error(
            { err: error },
            "failed to close http server"
        );
        finalExitCode = 1;
        }

        try {
        await stopDocumentIngestionWorker();
        } catch (workerError) {
        logger.error(
            { err: workerError },
            "failed to stop document ingestion worker"
        );
        finalExitCode = 1;
        }

        try {
        await closeDocumentIngestionQueue();
        } catch (queueError) {
        logger.error(
            { err: queueError },
            "failed to close document ingestion queue"
        );
        }

        try {
        await prisma.$disconnect();
        } catch (disconnectError) {
        logger.error(
            { err: disconnectError },
            "failed to disconnect prisma"
        );
        finalExitCode = 1;
        }

        clearTimeout(forceExitTimer);

        logger.info("shutdown complete");

        process.exit(finalExitCode);
    });

    // Idle keep-alive connections turant band karo.
    server.closeIdleConnections();
    }

    // Ctrl+C
    process.on("SIGINT", () => {
    shutdown("SIGINT");
    });

    // Docker / Kubernetes / Render stop
    process.on("SIGTERM", () => {
    shutdown("SIGTERM");
    });

    // Koi promise reject hua aur handle nahi hua.
    process.on("unhandledRejection", (reason) => {
    logger.error(
        { err: reason },
        "unhandled promise rejection"
    );
    });

    // Koi unexpected exception aaya.
    process.on("uncaughtException", (error) => {
    logger.fatal(
        { err: error },
        "uncaught exception"
    );

    shutdown("uncaughtException", 1);
    });

    // Port already in use, permission error, etc.
    server.on("error", (error) => {
    logger.fatal(
        { err: error },
        "http server error"
    );

    process.exit(1);
    });

   server.listen(config.port, () => {
    logger.info(`Server listening on port ${config.port}`);

    // Worker API server ke saath hi start hota hai.
    // Alag process chahiye to START_DOCUMENT_WORKER=false rakh do.
    startDocumentIngestionWorker();
});