import type { Permission } from "@prisma/client";
import type { RequestHandler } from "express";

import { getOrgAccess } from "./organization.middleware";
import { permissionRepository } from "../repositories/permission.repository";
import { AppError } from "../utils/errors";

/**
 * Route ke liye permission check.
 *
 * Important:
 * - requireAuth pehle chalna chahiye.
 * - requireOrgAccess bhi pehle chalna chahiye,
 *   kyunki wahi membership res.locals me set karta hai.
 */
export function requirePermission(
  permission: Permission
): RequestHandler {
  return async (_req, res, next) => {
    try {
      // Membership ke bina role pata nahi chalega.
      const { membership } = getOrgAccess(res);

      // Ek request me multiple permission checks ho sakte hain,
      // isliye permissions ko request me cache karte hain.
      let permissions = res.locals.rolePermissions as
        | Set<Permission>
        | undefined;

      if (!permissions) {
        const list = await permissionRepository.listForRole(
          membership.role
        );

        permissions = new Set(list);
        res.locals.rolePermissions = permissions;
      }

      if (!permissions.has(permission)) {
        throw new AppError(
          403,
          "FORBIDDEN",
          "You do not have permission to perform this action"
        );
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}
