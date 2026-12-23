import type { Prisma } from "@prisma/client";

import { prisma } from "../db";

const organizationSelect = {
  id: true,
  name: true,
  slug: true,
  retentionDays: true,
  suspendedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.OrganizationSelect;

export type OrganizationRecord =
  Prisma.OrganizationGetPayload<{
    select: typeof organizationSelect;
  }>;

export type CreateOrganizationData = {
  name: string;
  slug: string;
};

export type UpdateOrganizationData = {
  name?: string;
  retentionDays?: number;
};

export const organizationRepository = {
  create(data: CreateOrganizationData) {
    return prisma.organization.create({
      data: {
        name: data.name,
        slug: data.slug,
      },
      select: organizationSelect,
    });
  },

  findById(orgId: string) {
    return prisma.organization.findUnique({
      where: { id: orgId },
      select: organizationSelect,
    });
  },

  findBySlug(slug: string) {
    return prisma.organization.findUnique({
      where: { slug },
      select: organizationSelect,
    });
  },

  update(
    orgId: string,
    data: UpdateOrganizationData
  ) {
    return prisma.organization.update({
      where: { id: orgId },
      data,
      select: organizationSelect,
    });
  },

  setSuspendedAt(
    orgId: string,
    suspendedAt: Date | null
  ) {
    return prisma.organization.update({
      where: { id: orgId },
      data: { suspendedAt },
      select: organizationSelect,
    });
  },

  /**
   * Organization + creator ka ORG_ADMIN membership
   * ek saath banata hai.
   */
  createWithOwner(data: {
    name: string;
    slug: string;
    ownerUserId: string;
  }) {
    return prisma.$transaction(async (tx) => {
      const organization = await tx.organization.create({
        data: {
          name: data.name,
          slug: data.slug,
        },
        select: organizationSelect,
      });

      await tx.membership.create({
        data: {
          orgId: organization.id,
          userId: data.ownerUserId,
          role: "ORG_ADMIN",
        },
      });

      return organization;
    });
  },
};
