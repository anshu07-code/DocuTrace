import { randomUUID } from "node:crypto";

import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";

import { app } from "../../src/app";
import { prisma } from "../../src/db";
import { documentIngestionQueue } from "../../src/queues/document.queue";
import { auditLogRepository } from "../../src/repositories/audit-log.repository";
import { AUDIT_ACTIONS } from "../../src/services/audit.service";
import { storageService } from "../../src/services/storage.service";
import {
  generateOpaqueToken,
  hashToken,
} from "../../src/utils/tokens";
import {
  auditRowsForRequest,
  bearer,
  createCollection,
  createOrganization,
  createVerifiedUser,
  resetDatabase,
} from "../helpers/api";

async function expectOneAudit(
  requestId: string,
  action: string,
  orgId?: string
): Promise<void> {
  const rows = await auditRowsForRequest(requestId);

  expect(rows).toHaveLength(1);
  expect(rows[0]?.action).toBe(action);

  if (orgId) {
    expect(rows[0]?.orgId).toBe(orgId);
  }
}

describe("audit append-only and fail-closed hardening", () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it("rejects UPDATE and DELETE on AuditLog at the database layer", async () => {
    const row = await prisma.auditLog.create({
      data: {
        action: "test.append_only",
        metadata: { test: true },
      },
    });

    await expect(
      prisma.auditLog.update({
        where: { id: row.id },
        data: { action: "test.tampered" },
      })
    ).rejects.toThrow(/append-only|permission denied/i);

    await expect(
      prisma.auditLog.delete({
        where: { id: row.id },
      })
    ).rejects.toThrow(/append-only|permission denied/i);

    const stillThere = await prisma.auditLog.findUnique({
      where: { id: row.id },
    });

    expect(stillThere?.action).toBe("test.append_only");
  });

  it("fails closed with 500 when audit write fails during a mutation", async () => {
    const { user } = await createVerifiedUser();

    vi.spyOn(auditLogRepository, "create").mockRejectedValueOnce(
      new Error("audit storage unavailable")
    );

    const requestId = randomUUID();
    const response = await request(app)
      .post("/api/v1/organizations")
      .set("Authorization", bearer(user.id))
      .set("x-request-id", requestId)
      .send({ name: "Unsaved Audit Org" });

    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe(
      "AUDIT_LOG_WRITE_FAILED"
    );
    expect(await auditRowsForRequest(requestId)).toHaveLength(0);

    // Mutation aur audit ek hi transaction me hain: audit fail par
    // organization/membership dono rollback hone chahiye.
    const org = await prisma.organization.findFirst({
      where: { name: "Unsaved Audit Org" },
    });
    expect(org).toBeNull();

    const membershipCount = await prisma.membership.count({
      where: { userId: user.id },
    });
    expect(membershipCount).toBe(0);
  });

  it("rolls back collection creation when audit write fails", async () => {
    const { user } = await createVerifiedUser();
    const organization = await createOrganization(
      user.id,
      "Rollback Org"
    );

    vi.spyOn(
      auditLogRepository,
      "create"
    ).mockRejectedValueOnce(new Error("audit down"));

    const requestId = randomUUID();
    const response = await request(app)
      .post(
        `/api/v1/organizations/${organization.id}/collections`
      )
      .set("Authorization", bearer(user.id))
      .set("x-request-id", requestId)
      .send({ name: "Should Rollback", visibility: "ORG" });

    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe(
      "AUDIT_LOG_WRITE_FAILED"
    );
    expect(await auditRowsForRequest(requestId)).toHaveLength(0);

    const collection = await prisma.collection.findFirst({
      where: {
        orgId: organization.id,
        name: "Should Rollback",
      },
    });
    expect(collection).toBeNull();
  });

  it("rolls back document upload, storage cleanup, and queue enqueue on audit failure", async () => {
    const { user } = await createVerifiedUser();
    const organization = await createOrganization(
      user.id,
      "Document Rollback Org"
    );
    const collection = await createCollection(
      user.id,
      organization.id,
      "Rollback Docs"
    );

    const uploadSpy = vi
      .spyOn(storageService, "uploadObject")
      .mockResolvedValue(undefined);
    const removeSpy = vi
      .spyOn(storageService, "removeObject")
      .mockResolvedValue(undefined);
    const enqueueSpy = vi
      .spyOn(documentIngestionQueue, "add")
      .mockResolvedValue({ id: "should-not-enqueue" } as never);

    vi.spyOn(
      auditLogRepository,
      "create"
    ).mockRejectedValueOnce(new Error("audit down"));

    const requestId = randomUUID();
    const response = await request(app)
      .post(`/api/v1/organizations/${organization.id}/documents`)
      .set("Authorization", bearer(user.id))
      .set("x-request-id", requestId)
      .field("title", "Rollback Document")
      .field("collectionId", collection.id)
      .attach(
        "file",
        Buffer.from("%PDF-1.4\nrollback-test"),
        {
          filename: "rollback.pdf",
          contentType: "application/pdf",
        }
      );

    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe(
      "AUDIT_LOG_WRITE_FAILED"
    );
    expect(await auditRowsForRequest(requestId)).toHaveLength(0);

    const document = await prisma.document.findFirst({
      where: {
        orgId: organization.id,
        title: "Rollback Document",
      },
    });
    expect(document).toBeNull();

    const versions = await prisma.documentVersion.count({
      where: { orgId: organization.id },
    });
    expect(versions).toBe(0);

    expect(uploadSpy).toHaveBeenCalledTimes(1);
    expect(removeSpy).toHaveBeenCalledTimes(1);
    expect(enqueueSpy).not.toHaveBeenCalled();
  });

  it("writes exactly one audit row for the main mutation flow", async () => {
    const userA = await createVerifiedUser({
      displayName: "Admin User",
    });
    const userB = await createVerifiedUser({
      displayName: "Invited User",
    });
    const platformAdmin = await createVerifiedUser({
      displayName: "Platform Admin",
      isPlatformAdmin: true,
    });

    // Login success audit.
    const loginRequestId = randomUUID();
    await request(app)
      .post("/api/v1/auth/login")
      .set("x-request-id", loginRequestId)
      .send({
        email: userA.email,
        password: userA.password,
      })
      .expect(200);

    await expectOneAudit(
      loginRequestId,
      AUDIT_ACTIONS.LOGIN_SUCCEEDED
    );

    // Organization create + update.
    const createOrgRequestId = randomUUID();
    const createOrgResponse = await request(app)
      .post("/api/v1/organizations")
      .set("Authorization", bearer(userA.user.id))
      .set("x-request-id", createOrgRequestId)
      .send({ name: "Audit Org" })
      .expect(201);

    const orgId = createOrgResponse.body.organization.id as string;
    await expectOneAudit(
      createOrgRequestId,
      AUDIT_ACTIONS.ORGANIZATION_CREATED,
      orgId
    );

    const updateOrgRequestId = randomUUID();
    await request(app)
      .patch(`/api/v1/organizations/${orgId}`)
      .set("Authorization", bearer(userA.user.id))
      .set("x-request-id", updateOrgRequestId)
      .send({ name: "Audit Org Updated" })
      .expect(200);

    await expectOneAudit(
      updateOrgRequestId,
      AUDIT_ACTIONS.ORGANIZATION_UPDATED,
      orgId
    );

    // Collection create.
    const createCollectionRequestId = randomUUID();
    const createCollectionResponse = await request(app)
      .post(`/api/v1/organizations/${orgId}/collections`)
      .set("Authorization", bearer(userA.user.id))
      .set("x-request-id", createCollectionRequestId)
      .send({ name: "Policies", visibility: "RESTRICTED" })
      .expect(201);

    const collectionId = createCollectionResponse.body.collection
      .id as string;

    await expectOneAudit(
      createCollectionRequestId,
      AUDIT_ACTIONS.COLLECTION_CREATED,
      orgId
    );

    // Invitation create + accept.
    const inviteRequestId = randomUUID();
    const inviteResponse = await request(app)
      .post(`/api/v1/organizations/${orgId}/invitations`)
      .set("Authorization", bearer(userA.user.id))
      .set("x-request-id", inviteRequestId)
      .send({ email: userB.email, role: "EMPLOYEE" })
      .expect(201);

    const invitationId = inviteResponse.body.invitation
      .id as string;

    await expectOneAudit(
      inviteRequestId,
      AUDIT_ACTIONS.INVITATION_CREATED,
      orgId
    );

    const rawInviteToken = generateOpaqueToken();
    await prisma.invitation.update({
      where: { id: invitationId },
      data: { tokenHash: hashToken(rawInviteToken) },
    });

    const acceptRequestId = randomUUID();
    await request(app)
      .post("/api/v1/invitations/accept")
      .set("Authorization", bearer(userB.user.id))
      .set("x-request-id", acceptRequestId)
      .send({ token: rawInviteToken })
      .expect(200);

    await expectOneAudit(
      acceptRequestId,
      AUDIT_ACTIONS.INVITATION_ACCEPTED,
      orgId
    );

    // Collection member add + remove + update + archive.
    const addMemberRequestId = randomUUID();
    await request(app)
      .post(
        `/api/v1/organizations/${orgId}/collections/${collectionId}/members`
      )
      .set("Authorization", bearer(userA.user.id))
      .set("x-request-id", addMemberRequestId)
      .send({ subjectType: "USER", subjectId: userB.user.id })
      .expect(201);

    await expectOneAudit(
      addMemberRequestId,
      AUDIT_ACTIONS.COLLECTION_MEMBER_ADDED,
      orgId
    );

    const removeMemberRequestId = randomUUID();
    await request(app)
      .delete(
        `/api/v1/organizations/${orgId}/collections/${collectionId}/members/USER/${userB.user.id}`
      )
      .set("Authorization", bearer(userA.user.id))
      .set("x-request-id", removeMemberRequestId)
      .expect(200);

    await expectOneAudit(
      removeMemberRequestId,
      AUDIT_ACTIONS.COLLECTION_MEMBER_REMOVED,
      orgId
    );

    const updateCollectionRequestId = randomUUID();
    await request(app)
      .patch(
        `/api/v1/organizations/${orgId}/collections/${collectionId}`
      )
      .set("Authorization", bearer(userA.user.id))
      .set("x-request-id", updateCollectionRequestId)
      .send({ name: "Policies Updated" })
      .expect(200);

    await expectOneAudit(
      updateCollectionRequestId,
      AUDIT_ACTIONS.COLLECTION_UPDATED,
      orgId
    );

    const archiveCollectionRequestId = randomUUID();
    await request(app)
      .delete(
        `/api/v1/organizations/${orgId}/collections/${collectionId}`
      )
      .set("Authorization", bearer(userA.user.id))
      .set("x-request-id", archiveCollectionRequestId)
      .expect(200);

    await expectOneAudit(
      archiveCollectionRequestId,
      AUDIT_ACTIONS.COLLECTION_ARCHIVED,
      orgId
    );

    // Member role update + remove.
    const updateRoleRequestId = randomUUID();
    await request(app)
      .patch(
        `/api/v1/organizations/${orgId}/members/${userB.user.id}`
      )
      .set("Authorization", bearer(userA.user.id))
      .set("x-request-id", updateRoleRequestId)
      .send({ role: "MANAGER" })
      .expect(200);

    await expectOneAudit(
      updateRoleRequestId,
      AUDIT_ACTIONS.MEMBER_ROLE_UPDATED,
      orgId
    );

    const removeUserRequestId = randomUUID();
    await request(app)
      .delete(
        `/api/v1/organizations/${orgId}/members/${userB.user.id}`
      )
      .set("Authorization", bearer(userA.user.id))
      .set("x-request-id", removeUserRequestId)
      .expect(200);

    await expectOneAudit(
      removeUserRequestId,
      AUDIT_ACTIONS.MEMBER_REMOVED,
      orgId
    );

    // Conversation create + rename + delete.
    const createConversationRequestId = randomUUID();
    const conversationResponse = await request(app)
      .post("/api/v1/conversations")
      .set("Authorization", bearer(userA.user.id))
      .set("x-request-id", createConversationRequestId)
      .send({ orgId, title: "Audit Conversation" })
      .expect(201);

    const conversationId = conversationResponse.body.conversation
      .id as string;

    await expectOneAudit(
      createConversationRequestId,
      AUDIT_ACTIONS.CONVERSATION_CREATED,
      orgId
    );

    const renameConversationRequestId = randomUUID();
    await request(app)
      .patch(`/api/v1/conversations/${conversationId}`)
      .set("Authorization", bearer(userA.user.id))
      .set("x-request-id", renameConversationRequestId)
      .send({ orgId, title: "Renamed Conversation" })
      .expect(200);

    await expectOneAudit(
      renameConversationRequestId,
      AUDIT_ACTIONS.CONVERSATION_RENAMED,
      orgId
    );

    const deleteConversationRequestId = randomUUID();
    await request(app)
      .delete(
        `/api/v1/conversations/${conversationId}?orgId=${orgId}`
      )
      .set("Authorization", bearer(userA.user.id))
      .set("x-request-id", deleteConversationRequestId)
      .expect(200);

    await expectOneAudit(
      deleteConversationRequestId,
      AUDIT_ACTIONS.CONVERSATION_DELETED,
      orgId
    );

    // Platform admin suspend + unsuspend.
    const suspendRequestId = randomUUID();
    await request(app)
      .post(`/api/v1/admin/organizations/${orgId}/suspend`)
      .set("Authorization", bearer(platformAdmin.user.id))
      .set("x-request-id", suspendRequestId)
      .expect(200);

    await expectOneAudit(
      suspendRequestId,
      AUDIT_ACTIONS.ORGANIZATION_SUSPENDED,
      orgId
    );

    const unsuspendRequestId = randomUUID();
    await request(app)
      .post(`/api/v1/admin/organizations/${orgId}/unsuspend`)
      .set("Authorization", bearer(platformAdmin.user.id))
      .set("x-request-id", unsuspendRequestId)
      .expect(200);

    await expectOneAudit(
      unsuspendRequestId,
      AUDIT_ACTIONS.ORGANIZATION_UNSUSPENDED,
      orgId
    );
  });
});
