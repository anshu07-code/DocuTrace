import type {
  CollectionVisibility,
  Prisma,
  Role,
  SubjectType,
} from "@prisma/client";

import { prisma } from "../db";

const collectionSelect = {
  id: true,
  orgId: true,
  name: true,
  description: true,
  visibility: true,
  archivedAt: true,
  createdById: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.CollectionSelect;

const collectionMemberSelect = {
  id: true,
  orgId: true,
  collectionId: true,
  subjectType: true,
  subjectId: true,
  createdAt: true,
} satisfies Prisma.CollectionMemberSelect;

export type CollectionRecord =
  Prisma.CollectionGetPayload<{
    select: typeof collectionSelect;
  }>;

export type CollectionMemberRecord =
  Prisma.CollectionMemberGetPayload<{
    select: typeof collectionMemberSelect;
  }>;

export type CollectionActor = {
  orgId: string;
  userId: string;
  role: Role;
};

export type CreateCollectionData = {
  orgId: string;
  name: string;
  description?: string | null;
  visibility: CollectionVisibility;
  createdById: string;
};

export type UpdateCollectionData = {
  name?: string;
  description?: string | null;
  visibility?: CollectionVisibility;
};

/**
 * Collection visibility ka single source of truth.
 *
 * ORG collection sab members ko dikhti hai.
 * RESTRICTED collection sirf explicit USER/ROLE member ko dikhti hai.
 */
function visibilityWhere(
  actor: CollectionActor
): Prisma.CollectionWhereInput {
  return {
    orgId: actor.orgId,
    OR: [
      { visibility: "ORG" },
      {
        visibility: "RESTRICTED",
        members: {
          some: {
            orgId: actor.orgId,
            OR: [
              {
                subjectType: "USER",
                subjectId: actor.userId,
              },
              {
                subjectType: "ROLE",
                subjectId: actor.role,
              },
            ],
          },
        },
      },
    ],
  };
}

export const collectionRepository = {
  create(data: CreateCollectionData) {
    return prisma.$transaction(async (tx) => {
      const collection = await tx.collection.create({
        data: {
          orgId: data.orgId,
          name: data.name,
          description: data.description ?? null,
          visibility: data.visibility,
          createdById: data.createdById,
        },
        select: collectionSelect,
      });

      // Restricted collection banate waqt creator ko
      // automatically USER member bana dete hain.
      if (data.visibility === "RESTRICTED") {
        await tx.collectionMember.create({
          data: {
            orgId: data.orgId,
            collectionId: collection.id,
            subjectType: "USER",
            subjectId: data.createdById,
          },
        });
      }

      return collection;
    });
  },

  listForOrg(actor: CollectionActor) {
    return prisma.collection.findMany({
      where: {
        ...visibilityWhere(actor),
        archivedAt: null,
      },
      select: collectionSelect,
      orderBy: [
        { updatedAt: "desc" },
        { createdAt: "desc" },
      ],
    });
  },

  findVisibleById(
    actor: CollectionActor,
    collectionId: string
  ) {
    return prisma.collection.findFirst({
      where: {
        ...visibilityWhere(actor),
        id: collectionId,
      },
      select: collectionSelect,
    });
  },

  update(
    orgId: string,
    collectionId: string,
    data: UpdateCollectionData,
    ensureMemberUserId?: string
  ) {
    return prisma.$transaction(async (tx) => {
      const collection = await tx.collection.update({
        where: { id: collectionId },
        data: {
          name: data.name,
          description: data.description,
          visibility: data.visibility,
        },
        select: collectionSelect,
      });

      // ORG -> RESTRICTED downgrade par actor ko
      // member bana dete hain taaki wo immediately visible rahe.
      if (ensureMemberUserId) {
        await tx.collectionMember.upsert({
          where: {
            collectionId_subjectType_subjectId: {
              collectionId,
              subjectType: "USER",
              subjectId: ensureMemberUserId,
            },
          },
          create: {
            orgId,
            collectionId,
            subjectType: "USER",
            subjectId: ensureMemberUserId,
          },
          update: {},
        });
      }

      return collection;
    });
  },

  setArchivedAt(
    collectionId: string,
    archivedAt: Date
  ) {
    return prisma.collection.update({
      where: { id: collectionId },
      data: { archivedAt },
      select: collectionSelect,
    });
  },

  countActiveDocuments(
    orgId: string,
    collectionId: string
  ) {
    return prisma.document.count({
      where: {
        orgId,
        collectionId,
        deletedAt: null,
      },
    });
  },

  listMembers(
    orgId: string,
    collectionId: string
  ) {
    return prisma.collectionMember.findMany({
      where: {
        orgId,
        collectionId,
      },
      select: collectionMemberSelect,
      orderBy: { createdAt: "asc" },
    });
  },

  upsertMember(data: {
    orgId: string;
    collectionId: string;
    subjectType: SubjectType;
    subjectId: string;
  }): Promise<CollectionMemberRecord> {
    return prisma.collectionMember.upsert({
      where: {
        collectionId_subjectType_subjectId: {
          collectionId: data.collectionId,
          subjectType: data.subjectType,
          subjectId: data.subjectId,
        },
      },
      create: data,
      update: {},
      select: collectionMemberSelect,
    });
  },

  async removeMember(data: {
    orgId: string;
    collectionId: string;
    subjectType: SubjectType;
    subjectId: string;
  }): Promise<number> {
    const result = await prisma.collectionMember.deleteMany({
      where: {
        orgId: data.orgId,
        collectionId: data.collectionId,
        subjectType: data.subjectType,
        subjectId: data.subjectId,
      },
    });

    return result.count;
  },
};