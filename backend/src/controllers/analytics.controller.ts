import type { Permission } from "@prisma/client";
import type { Request, Response } from "express";

import { getAuth } from "../middleware/auth.middleware";
import { getOrgAccess } from "../middleware/organization.middleware";
import {
  analyticsService,
  type AnalyticsActor,
} from "../services/analytics.service";
import { AppError } from "../utils/errors";
import type {
  AnalyticsBaseQueryInput,
  AnalyticsUnansweredQueryInput,
  AnalyticsWindowQueryInput,
} from "../validators/analytics.validator";

function getActor(res: Response): AnalyticsActor {
  const auth = getAuth(res);
  const { organization, membership } = getOrgAccess(res);
  const permissions = res.locals.rolePermissions as
    | Set<Permission>
    | undefined;

  return {
    orgId: organization.id,
    userId: auth.userId,
    role: membership.role,
    canReadOrgDocuments:
      permissions?.has("DOCUMENT_READ") ?? false,
  };
}

function getValidatedQuery<T>(res: Response): T {
  const query = res.locals.validatedQuery as
    | T
    | undefined;

  if (!query) {
    throw new AppError(
      422,
      "VALIDATION_ERROR",
      "Invalid query parameters"
    );
  }

  return query;
}

export const analyticsController = {
  /**
   * GET /api/v1/analytics/overview?orgId=&days=
   */
  async overview(
    _req: Request,
    res: Response
  ): Promise<void> {
    const actor = getActor(res);
    const query =
      getValidatedQuery<AnalyticsWindowQueryInput>(res);

    const result = await analyticsService.overview(
      actor,
      query
    );

    res.status(200).json(result);
  },

  /**
   * GET /api/v1/analytics/usage?orgId=&days=
   */
  async usage(
    _req: Request,
    res: Response
  ): Promise<void> {
    const actor = getActor(res);
    const query =
      getValidatedQuery<AnalyticsWindowQueryInput>(res);

    const result = await analyticsService.usage(
      actor,
      query
    );

    res.status(200).json(result);
  },

  /**
   * GET /api/v1/analytics/retrieval?orgId=
   */
  async retrieval(
    _req: Request,
    res: Response
  ): Promise<void> {
    const actor = getActor(res);
    getValidatedQuery<AnalyticsBaseQueryInput>(res);

    const result = analyticsService.retrieval(actor);

    res.status(200).json(result);
  },

  /**
   * GET /api/v1/analytics/unanswered?orgId=&days=&limit=
   */
  async unanswered(
    _req: Request,
    res: Response
  ): Promise<void> {
    const actor = getActor(res);
    const query =
      getValidatedQuery<AnalyticsUnansweredQueryInput>(
        res
      );

    const result = await analyticsService.unanswered(
      actor,
      query
    );

    res.status(200).json(result);
  },
};
