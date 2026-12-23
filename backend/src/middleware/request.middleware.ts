import { randomUUID } from "node:crypto";
import type { RequestHandler } from "express";

import { getRouteLabel } from "../utils/http-route";
import { logger } from "../utils/logger";
import { observeHttpRequest } from "../utils/metrics";

/**
 * Har request ko unique requestId deta hai.
 * Ye requestId response header, logs aur error response me use hota hai.
 */
export const requestContext: RequestHandler = (req, res, next) => {
  const incoming = req.header("x-request-id")?.trim();

  // Client se aayi requestId ko blindly trust nahi karte.
  // Sirf safe characters aur max 100 length allow karte hain.
  const isValidIncoming =
    incoming && /^[A-Za-z0-9._-]{1,100}$/.test(incoming);

  const requestId = isValidIncoming
    ? incoming
    : randomUUID();

  res.locals.requestId = requestId;
  res.locals.startedAt = Date.now();

  res.setHeader("X-Request-Id", requestId);

  next();
};

/**
 * Request complete hone ke baad log + metrics record karta hai:
 * method, route, path, status, duration, requestId, userId, orgId.
 *
 * Query string logs me nahi jati kyunki usme sensitive data aa sakta hai.
 */
export const requestLogger: RequestHandler = (req, res, next) => {
  res.on("finish", () => {
    const startedAt = Number(
      res.locals.startedAt ?? Date.now()
    );
    const durationMs = Math.max(0, Date.now() - startedAt);
    const route = getRouteLabel(req);

    const auth = res.locals.auth as
      | { userId?: unknown; orgId?: unknown }
      | undefined;
    const organization = res.locals.organization as
      | { id?: unknown }
      | undefined;

    const userId =
      typeof auth?.userId === "string"
        ? auth.userId
        : typeof res.locals.logUserId === "string"
          ? res.locals.logUserId
          : null;

    const orgId =
      typeof organization?.id === "string"
        ? organization.id
        : typeof auth?.orgId === "string"
          ? auth.orgId
          : typeof res.locals.logOrgId === "string"
            ? res.locals.logOrgId
            : null;

    logger.info(
      {
        requestId: res.locals.requestId,
        method: req.method,
        route,
        path: req.originalUrl.split("?")[0],
        status: res.statusCode,
        durationMs,
        userId,
        orgId,
        ip: req.ip ?? null,
        userAgent: req.get("user-agent") ?? null,
      },
      "request completed"
    );

    try {
      observeHttpRequest({
        method: req.method,
        route,
        statusCode: res.statusCode,
        durationSeconds: durationMs / 1000,
      });
    } catch (error) {
      logger.warn(
        { err: error },
        "failed to record HTTP metrics"
      );
    }
  });

  next();
};
