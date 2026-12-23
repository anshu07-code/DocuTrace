import type {
  Prisma,
  Role,
} from "@prisma/client";

import { prisma } from "../db";

const membershipSelect = {
  id: true,
  orgId: true,
  userId: true,
  role: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.MembershipSelect;

export type MembershipRecord =
  Prisma.MembershipGetPayload<{
    select: typeof membershipSelect;
  }>;

export type CreateMembershipData = {
  orgId: string;
  userId: string;
  role: Role;
};

export type UpdateMemberRoleResult =
  | {
      status: "updated";
      membership: MembershipRecord;
      previousRole: Role;
    }
  | { status: "not_found" }
  | { status: "last_admin" };

export type RemoveMemberResult =
  | {
      status: "removed";
      membership: MembershipRecord;
    }
  | { status: "not_found" }
  | { status: "last_admin" };

/**
 * Member role/remove operations ko serialize karta hai.
 *
 * Organization row ko update karke lock lete hain, taaki do admins
 * ek saath last admin ko demote/remove na kar sakein.
 */
async function lockOrganization(
  tx: Prisma.TransactionClient,
  orgId: string
): Promise<void> {
  await tx.organization.update({
    where: { id: orgId },
    data: { updatedAt: new Date() },
    select: { id: true },
  });
}

async function countAdmins(
  tx: Prisma.TransactionClient,
  orgId: string
): Promise<number> {
  return tx.membership.count({
    where: {
      orgId,
      role: "ORG_ADMIN",
    },
  });
}

export const membershipRepository = {
  create(data: CreateMembershipData) {
    return prisma.membership.create({
      data,
      select: membershipSelect,
    });
  },

  findByOrgAndUser(
    orgId: string,
    userId: string
  ) {
    return prisma.membership.findUnique({
      where: {
        orgId_userId: {
          orgId,
          userId,
        },
      },
      select: membershipSelect,
    });
  },

  listForOrg(orgId: string) {
    return prisma.membership.findMany({
      where: { orgId },
      select: {
        ...membershipSelect,
        user: {
          select: {
            id: true,
            email: true,
            displayName: true,
            isActive: true,
          },
        },
      },
      orderBy: {
        createdAt: "asc",
      },
    });
  },

  listForUser(userId: string) {
    return prisma.membership.findMany({
      where: { userId },
      select: {
        role: true,
        organization: {
          select: {
            id: true,
            name: true,
            slug: true,
            retentionDays: true,
            suspendedAt: true,
            createdAt: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });
  },

  updateRole(
    membershipId: string,
    role: Role
  ) {
    return prisma.membership.update({
      where: { id: membershipId },
      data: { role },
      select: membershipSelect,
    });
  },

  delete(membershipId: string) {
    return prisma.membership.delete({
      where: { id: membershipId },
      select: membershipSelect,
    });
  },

  /**
   * Role update + last-admin protection ek transaction me.
   */
  updateMemberRoleSafely(params: {
    orgId: string;
    targetUserId: string;
    role: Role;
  }): Promise<UpdateMemberRoleResult> {
    return prisma.$transaction(async (tx) => {
      await lockOrganization(tx, params.orgId);

      const target = await tx.membership.findUnique({
        where: {
          orgId_userId: {
            orgId: params.orgId,
            userId: params.targetUserId,
          },
        },
        select: membershipSelect,
      });

      if (!target) {
        return { status: "not_found" };
      }

      if (
        target.role === "ORG_ADMIN" &&
        params.role !== "ORG_ADMIN"
      ) {
        const adminCount = await countAdmins(tx, params.orgId);

        if (adminCount <= 1) {
          return { status: "last_admin" };
        }
      }

      const membership = await tx.membership.update({
        where: { id: target.id },
        data: { role: params.role },
        select: membershipSelect,
      });

      return {
        status: "updated",
        membership,
        previousRole: target.role,
      };
    });
  },

  /**
   * Member remove + last-admin protection + refresh sessions revoke
   * ek transaction me.
   */
  removeMemberSafely(params: {
    orgId: string;
    targetUserId: string;
  }): Promise<RemoveMemberResult> {
    return prisma.$transaction(async (tx) => {
      await lockOrganization(tx, params.orgId);

      const target = await tx.membership.findUnique({
        where: {
          orgId_userId: {
            orgId: params.orgId,
            userId: params.targetUserId,
          },
        },
        select: membershipSelect,
      });

      if (!target) {
        return { status: "not_found" };
      }

      if (target.role === "ORG_ADMIN") {
        const adminCount = await countAdmins(tx, params.orgId);

        if (adminCount <= 1) {
          return { status: "last_admin" };
        }
      }

      const membership = await tx.membership.delete({
        where: { id: target.id },
        select: membershipSelect,
      });

      // Removed member ke refresh tokens turant invalid.
      await tx.refreshSession.updateMany({
        where: {
          userId: params.targetUserId,
          revokedAt: null,
        },
        data: {
          revokedAt: new Date(),
        },
      });

      return {
        status: "removed",
        membership,
      };
    });
  },
};
