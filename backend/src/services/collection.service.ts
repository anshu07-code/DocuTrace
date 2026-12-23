import type { SubjectType } from "@prisma/client";

import { collectionRepository } from "../repositories/collection.repository";
import type {
  CollectionActor,
  CollectionMemberRecord,
  CollectionRecord,
} from "../repositories/collection.repository";
import { membershipRepository } from "../repositories/membership.repository";
import { AppError } from "../utils/errors";
import type {
  AddCollectionMemberInput,
  CreateCollectionInput,
  UpdateCollectionInput,
} from "../validators/collection.validator";

export type { CollectionActor } from "../repositories/collection.repository";

async function getVisibleCollectionOrThrow(
  actor: CollectionActor,
  collectionId: string
): Promise<CollectionRecord> {
  const collection =
    await collectionRepository.findVisibleById(
      actor,
      collectionId
    );

  if (!collection) {
    throw new AppError(
      404,
      "COLLECTION_NOT_FOUND",
      "Collection not found"
    );
  }

  return collection;
}

function ensureNotArchived(
  collection: CollectionRecord
): void {
  if (collection.archivedAt !== null) {
    throw new AppError(
      409,
      "COLLECTION_ARCHIVED",
      "Archived collection cannot be modified"
    );
  }
}

async function list(
  actor: CollectionActor
): Promise<CollectionRecord[]> {
  return collectionRepository.listForOrg(actor);
}

async function get(
  actor: CollectionActor,
  collectionId: string
): Promise<CollectionRecord> {
  return getVisibleCollectionOrThrow(actor, collectionId);
}

async function create(
  actor: CollectionActor,
  input: CreateCollectionInput
): Promise<CollectionRecord> {
  return collectionRepository.create({
    orgId: actor.orgId,
    name: input.name,
    description: input.description ?? null,
    visibility: input.visibility,
    createdById: actor.userId,
  });
}

async function update(
  actor: CollectionActor,
  collectionId: string,
  input: UpdateCollectionInput
): Promise<CollectionRecord> {
  const collection = await getVisibleCollectionOrThrow(
    actor,
    collectionId
  );

  ensureNotArchived(collection);

  const downgrading =
    collection.visibility === "ORG" &&
    input.visibility === "RESTRICTED";

  return collectionRepository.update(
    actor.orgId,
    collectionId,
    {
      name: input.name,
      description: input.description,
      visibility: input.visibility,
    },
    downgrading ? actor.userId : undefined
  );
}

async function archive(
  actor: CollectionActor,
  collectionId: string
): Promise<{
  collection: CollectionRecord;
  changed: boolean;
}> {
  const collection = await getVisibleCollectionOrThrow(
    actor,
    collectionId
  );

  if (collection.archivedAt !== null) {
    return {
      collection,
      changed: false,
    };
  }

  const activeDocuments =
    await collectionRepository.countActiveDocuments(
      actor.orgId,
      collectionId
    );

  if (activeDocuments > 0) {
    throw new AppError(
      409,
      "COLLECTION_HAS_DOCUMENTS",
      "Move or archive documents before archiving this collection"
    );
  }

  const archived =
    await collectionRepository.setArchivedAt(
      collectionId,
      new Date()
    );

  return {
    collection: archived,
    changed: true,
  };
}

async function listMembers(
  actor: CollectionActor,
  collectionId: string
): Promise<CollectionMemberRecord[]> {
  await getVisibleCollectionOrThrow(actor, collectionId);

  return collectionRepository.listMembers(
    actor.orgId,
    collectionId
  );
}

async function addMember(
  actor: CollectionActor,
  collectionId: string,
  input: AddCollectionMemberInput
): Promise<CollectionMemberRecord> {
  const collection = await getVisibleCollectionOrThrow(
    actor,
    collectionId
  );

  ensureNotArchived(collection);

  if (collection.visibility !== "RESTRICTED") {
    throw new AppError(
      409,
      "COLLECTION_NOT_RESTRICTED",
      "Members can only be added to restricted collections"
    );
  }

  if (input.subjectType === "USER") {
    const member =
      await membershipRepository.findByOrgAndUser(
        actor.orgId,
        input.subjectId
      );

    if (!member) {
      throw new AppError(
        404,
        "ORG_MEMBER_NOT_FOUND",
        "User is not a member of this organization"
      );
    }
  }

  return collectionRepository.upsertMember({
    orgId: actor.orgId,
    collectionId,
    subjectType: input.subjectType,
    subjectId: input.subjectId,
  });
}

async function removeMember(
  actor: CollectionActor,
  collectionId: string,
  subjectType: SubjectType,
  subjectId: string
): Promise<void> {
  const collection = await getVisibleCollectionOrThrow(
    actor,
    collectionId
  );

  ensureNotArchived(collection);

  const removed = await collectionRepository.removeMember({
    orgId: actor.orgId,
    collectionId,
    subjectType,
    subjectId,
  });

  if (removed === 0) {
    throw new AppError(
      404,
      "COLLECTION_MEMBER_NOT_FOUND",
      "Collection member not found"
    );
  }
}

export const collectionService = {
  list,
  get,
  create,
  update,
  archive,
  listMembers,
  addMember,
  removeMember,
};