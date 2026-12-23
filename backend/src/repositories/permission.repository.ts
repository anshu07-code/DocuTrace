import type { Permission, Role } from "@prisma/client";

import { prisma } from "../db";

export const permissionRepository = {
  /**
   * Ek role ke saare permissions DB se laata hai.
   *
   * Permissions JWT me nahi rakhte; har request par DB se
   * check karte hain taaki role/permission changes turant
   * effect me aayein.
   */
  async listForRole(role: Role): Promise<Permission[]> {
    const rows = await prisma.rolePermission.findMany({
      where: { role },
      select: { permission: true },
    });

    return rows.map((row) => row.permission);
  },
};
