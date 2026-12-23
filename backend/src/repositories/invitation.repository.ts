import type {
  Prisma,
  Role,
} from "@prisma/client";

import { prisma } from "../db";

const invitationSelect = {
  id: true,
  orgId: true,
  email: true,
  role: true,
  invitedById: true,
  acceptedById: true,
  expiresAt: true,
  acceptedAt: true,
  revokedAt: true,
  createdAt: true,
} satisfies Prisma.InvitationSelect;

export type InvitationRecord =
  Prisma.InvitationGetPayload<{
    select: typeof invitationSelect;
  }>;

export type CreateInvitationData = {
  orgId: string;
  email: string;
  role: Role;
  tokenHash: string;
  invitedById: string;
  expiresAt: Date;
};

export const invitationRepository = {
  create(data: CreateInvitationData) {
    return prisma.invitation.create({
      data: {
        orgId: data.orgId,
        email: data.email,
        role: data.role,
        tokenHash: data.tokenHash,
        invitedById: data.invitedById,
        expiresAt: data.expiresAt,
      },
      select: invitationSelect,
    });
  },

  findByTokenHash(tokenHash: string) {
    return prisma.invitation.findUnique({
      where: { tokenHash },
      select: invitationSelect,
    });
  },

  findById(invitationId: string) {
    return prisma.invitation.findUnique({
      where: { id: invitationId },
      select: invitationSelect,
    });
  },

  findPendingByOrgAndEmail(
    orgId: string,
    email: string
  ) {
    return prisma.invitation.findFirst({
      where: {
        orgId,
        email,
        acceptedAt: null,
        revokedAt: null,
        expiresAt: {
          gt: new Date(),
        },
      },
      select: invitationSelect,
    });
  },

  listForOrg(orgId: string) {
    return prisma.invitation.findMany({
      where: { orgId },
      select: {
        ...invitationSelect,
        invitedBy: {
          select: {
            id: true,
            email: true,
            displayName: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });
  },

  revoke(invitationId: string) {
    return prisma.invitation.updateMany({
      where: {
        id: invitationId,
        acceptedAt: null,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });
  },

  delete(invitationId: string) {
    return prisma.invitation.delete({
      where: { id: invitationId },
      select: invitationSelect,
    });
  },

  /**
   * Invitation accept + membership create ek saath.
   * Koi ek fail hua to dono cancel.
   */
  acceptAndAddMember(params: {
    invitationId: string;
    orgId: string;
    userId: string;
    role: Role;
  }) {
    return prisma.$transaction(async (tx) => {
      const now = new Date();

      const accepted = await tx.invitation.updateMany({
        where: {
          id: params.invitationId,
          acceptedAt: null,
          revokedAt: null,
          expiresAt: {
            gt: now,
          },
        },
        data: {
          acceptedAt: now,
          acceptedById: params.userId,
        },
      });

      if (accepted.count !== 1) {
        return null;
      }

      return tx.membership.create({
        data: {
          orgId: params.orgId,
          userId: params.userId,
          role: params.role,
        },
        select: {
          id: true,
          orgId: true,
          userId: true,
          role: true,
        },
      });
    });
  },
};