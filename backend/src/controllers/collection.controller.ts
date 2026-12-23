import type { Request, Response } from "express";

import { withTransaction } from "../db";
import { getAuth } from "../middleware/auth.middleware";
import { getOrgAccess } from "../middleware/organization.middleware";
import {
  AUDIT_ACTIONS,
  auditService,
} from "../services/audit.service";
import {
  collectionService,
  type CollectionActor,
} from "../services/collection.service";
import { getAuditRequestMeta } from "../utils/audit-context";
import { AppError } from "../utils/errors";
import {
  addCollectionMemberSchema,
  type AddCollectionMemberInput,
  type CreateCollectionInput,
  type UpdateCollectionInput,
} from "../validators/collection.validator";

function getActor(res: Response): CollectionActor {
  const auth = getAuth(res);
  const { organization, membership } = getOrgAccess(res);

  return {
    orgId: organization.id,
    userId: auth.userId,
    role: membership.role,
  };
}

function getCollectionIdParam(req: Request): string {
  const collectionId = req.params.collectionId;

  if (
    typeof collectionId !== "string" ||
    collectionId.length === 0
  ) {
    throw new AppError(
      400,
      "COLLECTION_ID_REQUIRED",
      "Collection id is required"
    );
  }

  return collectionId;
}

function getMemberSubjectParams(
  req: Request
): AddCollectionMemberInput {
  const parsed = addCollectionMemberSchema.safeParse({
    subjectType: req.params.subjectType,
    subjectId: req.params.subjectId,
  });

  if (!parsed.success) {
    throw new AppError(
      422,
      "VALIDATION_ERROR",
      "Invalid collection member subject"
    );
  }

  return parsed.data;
}

export const collectionController = {
  /**
   * GET /api/v1/organizations/:orgId/collections
   */
  async list(
    _req: Request,
    res: Response
  ): Promise<void> {
    const actor = getActor(res);
    const collections = await collectionService.list(actor);

    res.status(200).json({ collections });
  },

  /**
   * POST /api/v1/organizations/:orgId/collections
   */
  async create(
    req: Request,
    res: Response
  ): Promise<void> {
    const actor = getActor(res);
    const input = req.body as CreateCollectionInput;

    const collection = await withTransaction(async () => {
      const created = await collectionService.create(
        actor,
        input
      );

      await auditService.log({
        orgId: actor.orgId,
        actorUserId: actor.userId,
        action: AUDIT_ACTIONS.COLLECTION_CREATED,
        targetType: "collection",
        targetId: created.id,
        ...getAuditRequestMeta(req, res),
        metadata: {
          name: created.name,
          visibility: created.visibility,
        },
      });

      return created;
    });

    res.status(201).json({ collection });
  },

  /**
   * GET /api/v1/organizations/:orgId/collections/:collectionId
   */
  async getOne(
    req: Request,
    res: Response
  ): Promise<void> {
    const actor = getActor(res);
    const collectionId = getCollectionIdParam(req);

    const collection = await collectionService.get(
      actor,
      collectionId
    );

    res.status(200).json({ collection });
  },

  /**
   * PATCH /api/v1/organizations/:orgId/collections/:collectionId
   */
  async update(
    req: Request,
    res: Response
  ): Promise<void> {
    const actor = getActor(res);
    const collectionId = getCollectionIdParam(req);
    const input = req.body as UpdateCollectionInput;

    const collection = await withTransaction(async () => {
      const updated = await collectionService.update(
        actor,
        collectionId,
        input
      );

      await auditService.log({
        orgId: actor.orgId,
        actorUserId: actor.userId,
        action: AUDIT_ACTIONS.COLLECTION_UPDATED,
        targetType: "collection",
        targetId: updated.id,
        ...getAuditRequestMeta(req, res),
        metadata: {
          name: updated.name,
          visibility: updated.visibility,
        },
      });

      return updated;
    });

    res.status(200).json({ collection });
  },

  /**
   * DELETE /api/v1/organizations/:orgId/collections/:collectionId
   *
   * Hard delete nahi, archive karta hai.
   */
  async archive(
    req: Request,
    res: Response
  ): Promise<void> {
    const actor = getActor(res);
    const collectionId = getCollectionIdParam(req);

    const result = await withTransaction(async () => {
      const archived = await collectionService.archive(
        actor,
        collectionId
      );

      if (archived.changed) {
        await auditService.log({
          orgId: actor.orgId,
          actorUserId: actor.userId,
          action: AUDIT_ACTIONS.COLLECTION_ARCHIVED,
          targetType: "collection",
          targetId: archived.collection.id,
          ...getAuditRequestMeta(req, res),
          metadata: {
            name: archived.collection.name,
          },
        });
      }

      return archived;
    });

    res.status(200).json({
      message: "Collection archived",
      collection: result.collection,
    });
  },

  /**
   * GET /api/v1/organizations/:orgId/collections/:collectionId/members
   */
  async listMembers(
    req: Request,
    res: Response
  ): Promise<void> {
    const actor = getActor(res);
    const collectionId = getCollectionIdParam(req);

    const members = await collectionService.listMembers(
      actor,
      collectionId
    );

    res.status(200).json({ members });
  },

  /**
   * POST /api/v1/organizations/:orgId/collections/:collectionId/members
   */
  async addMember(
    req: Request,
    res: Response
  ): Promise<void> {
    const actor = getActor(res);
    const collectionId = getCollectionIdParam(req);
    const input = req.body as AddCollectionMemberInput;

    const member = await withTransaction(async () => {
      const added = await collectionService.addMember(
        actor,
        collectionId,
        input
      );

      await auditService.log({
        orgId: actor.orgId,
        actorUserId: actor.userId,
        action: AUDIT_ACTIONS.COLLECTION_MEMBER_ADDED,
        targetType: "collection",
        targetId: collectionId,
        ...getAuditRequestMeta(req, res),
        metadata: {
          subjectType: added.subjectType,
          subjectId: added.subjectId,
        },
      });

      return added;
    });

    res.status(201).json({ member });
  },

  /**
   * DELETE /api/v1/organizations/:orgId/collections/:collectionId/members/:subjectType/:subjectId
   */
  async removeMember(
    req: Request,
    res: Response
  ): Promise<void> {
    const actor = getActor(res);
    const collectionId = getCollectionIdParam(req);
    const subject = getMemberSubjectParams(req);

    await withTransaction(async () => {
      await collectionService.removeMember(
        actor,
        collectionId,
        subject.subjectType,
        subject.subjectId
      );

      await auditService.log({
        orgId: actor.orgId,
        actorUserId: actor.userId,
        action: AUDIT_ACTIONS.COLLECTION_MEMBER_REMOVED,
        targetType: "collection",
        targetId: collectionId,
        ...getAuditRequestMeta(req, res),
        metadata: {
          subjectType: subject.subjectType,
          subjectId: subject.subjectId,
        },
      });
    });

    res.status(200).json({
      message: "Collection member removed",
    });
  },
};