import type { RequestHandler, Response } from "express";
import { z } from "zod";

import { getAuth } from "./auth.middleware";
import { membershipRepository } from "../repositories/membership.repository";
import type { MembershipRecord } from "../repositories/membership.repository";
import { organizationRepository } from "../repositories/organization.repository";
import type { OrganizationRecord } from "../repositories/organization.repository";
import { AppError } from "../utils/errors";

const orgIdSchema = z.string().uuid();

export type OrgAccess = {
  organization: OrganizationRecord;
  membership: MembershipRecord;
};

/**
 * Org id route params (`:orgId`) ya top-level routes ke liye
 * validated body (`orgId`) se aata hai.
 *
 * Ye middleware check karta hai:
 * 1. org exist karti hai?
 * 2. org suspended nahi hai?
 * 3. logged-in user us org ka member hai?
 *
 * Success par res.locals me organization aur
 * membership rakh deta hai.
 */
export const requireOrgAccess: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    const paramOrgId = req.params.orgId;
    const bodyOrgId =
      typeof req.body === "object" &&
      req.body !== null &&
      "orgId" in req.body
        ? (req.body as { orgId?: unknown }).orgId
        : undefined;
    const queryOrgId =
      typeof req.query.orgId === "string"
        ? req.query.orgId
        : undefined;

    const orgId =
      paramOrgId !== undefined
        ? paramOrgId
        : bodyOrgId !== undefined
          ? bodyOrgId
          : queryOrgId;

    if (typeof orgId !== "string" || orgId.length === 0) {
      throw new AppError(
        400,
        "ORG_ID_REQUIRED",
        "Organization id is required"
      );
    }

    if (!orgIdSchema.safeParse(orgId).success) {
      throw new AppError(
        400,
        "INVALID_ORG_ID",
        "Valid organization id is required"
      );
    }

    // requireAuth pehle chala hoga, isliye auth mil jayega.
    const auth = getAuth(res);

    const organization =
      await organizationRepository.findById(orgId);

    if (!organization) {
      throw new AppError(
        404,
        "ORGANIZATION_NOT_FOUND",
        "Organization not found"
      );
    }

    if (organization.suspendedAt !== null) {
      throw new AppError(
        403,
        "ORGANIZATION_SUSPENDED",
        "Organization is suspended"
      );
    }

    const membership =
      await membershipRepository.findByOrgAndUser(
        orgId,
        auth.userId
      );

    if (!membership) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "You do not have access to this organization"
      );
    }

    res.locals.organization = organization;
    res.locals.membership = membership;

    next();
  } catch (error) {
    next(error);
  }
};

/**
 * Sirf ORG_ADMIN allow karta hai.
 * Isse pehle requireOrgAccess chalna chahiye.
 */
export const requireOrgAdmin: RequestHandler = (
  _req,
  res,
  next
) => {
  try {
    const membership = res.locals
      .membership as MembershipRecord | undefined;

    if (!membership) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "Organization access required"
      );
    }

    if (membership.role !== "ORG_ADMIN") {
      throw new AppError(
        403,
        "FORBIDDEN",
        "Only organization admins can perform this action"
      );
    }

    next();
  } catch (error) {
    next(error);
  }
};

/**
 * Controller me checked organization + membership
 * nikalne ke liye.
 */
export function getOrgAccess(
  res: Response
): OrgAccess {
  const organization = res.locals
    .organization as OrganizationRecord | undefined;

  const membership = res.locals
    .membership as MembershipRecord | undefined;

  if (!organization || !membership) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Organization access required"
    );
  }

  return {
    organization,
    membership,
  };
}