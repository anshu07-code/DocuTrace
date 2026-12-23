import type { Request, Response } from "express";

import { getAuth } from "../middleware/auth.middleware";
import { getOrgAccess } from "../middleware/organization.middleware";
import { searchService } from "../services/search.service";
import type { SearchInput } from "../validators/search.validator";

export const searchController = {
  /**
   * POST /api/v1/search
   */
  async search(
    req: Request,
    res: Response
  ): Promise<void> {
    const auth = getAuth(res);
    const { organization, membership } = getOrgAccess(res);
    const input = req.body as SearchInput;

    const result = await searchService.search(
      {
        orgId: organization.id,
        userId: auth.userId,
        role: membership.role,
      },
      input
    );

    res.status(200).json(result);
  },
};
