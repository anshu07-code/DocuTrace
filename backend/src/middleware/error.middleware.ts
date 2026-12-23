import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";

import { AppError } from "../utils/errors";
import { logger } from "../utils/logger";

/**
 * Unknown route ke liye 404 response.
 */
export const notFoundHandler: RequestHandler = (req, res) => {
  res.status(404).json({
    error: {
      code: "NOT_FOUND",
      message: "Route not found",
      requestId: res.locals.requestId ?? null,
    },
  });
};

/**
 * Saare errors yahan aayenge.
 *
 * Express error middleware ko 4 arguments chahiye:
 * (error, req, res, next)
 */
export const errorHandler: ErrorRequestHandler = (
  error,
  req,
  res,
  _next
) => {
  const requestId = res.locals.requestId ?? "unknown";

  // Zod validation error
  if (error instanceof ZodError) {
    res.status(422).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid request",
        details: error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
        requestId,
      },
    });
    return;
  }

  // Expected application error
  if (error instanceof AppError) {
    res.status(error.statusCode).json({
      error: {
        code: error.code,
        message: error.message,
        details: error.details,
        requestId,
      },
    });
    return;
  }

  // Unexpected error: log kar diya, client ko detail nii bhejna chahiye 
  const auth = res.locals.auth as
    | { userId?: unknown; orgId?: unknown }
    | undefined;
  const organization = res.locals.organization as
    | { id?: unknown }
    | undefined;

  logger.error(
    {
      err: error,
      requestId,
      method: req.method,
      path: req.originalUrl.split("?")[0],
      route: (req as { route?: { path?: string } }).route?.path ?? null,
      userId:
        typeof auth?.userId === "string"
          ? auth.userId
          : null,
      orgId:
        typeof organization?.id === "string"
          ? organization.id
          : typeof auth?.orgId === "string"
            ? auth.orgId
            : null,
    },
    "Unhandled request error"
  );

  res.status(500).json({
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "Something went wrong",
      requestId,
    },
  });
};