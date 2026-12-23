import { Router, type RequestHandler } from "express";

import { config } from "../config";
import {
  authorizeMetricsRequest,
} from "../utils/metrics-auth";
import {
  getMetricsContentType,
  getMetricsText,
} from "../utils/metrics";

export const metricsRouter = Router();

const requireMetricsAccess: RequestHandler = (
  req,
  res,
  next
) => {
  const decision = authorizeMetricsRequest(
    {
      authorization: req.get("authorization"),
      ip: req.ip,
    },
    {
      token: config.metricsToken,
      allowedIps: config.metricsAllowedIps,
      isProduction: config.isProduction,
    }
  );

  if (!decision.allowed) {
    if (decision.challenge) {
      res.setHeader(
        "WWW-Authenticate",
        decision.challenge
      );
    }

    res.status(decision.status).json({
      error: {
        code: decision.code,
        message: decision.message,
        requestId:
          res.locals.requestId ?? null,
      },
    });
    return;
  }

  next();
};

/**
 * GET /metrics
 *
 * Prometheus scrape endpoint. Queue depth scrape ke time refresh hoti hai
 * taaki Redis down hone par bhi metrics endpoint fail na ho.
 *
 * Production me bearer token (`METRICS_TOKEN`) aur/ya IP allowlist
 * (`METRICS_ALLOWED_IPS`) ke bina endpoint hidden rehta hai.
 */
metricsRouter.get(
  "/",
  requireMetricsAccess,
  async (_req, res, next) => {
    try {
      res.setHeader(
        "Content-Type",
        getMetricsContentType()
      );
      res.status(200).send(await getMetricsText());
    } catch (error) {
      next(error);
    }
  }
);
