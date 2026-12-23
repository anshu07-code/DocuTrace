import type { Role } from "@prisma/client";

import { config } from "../config";
import { afterCommit } from "../db";
import { invitationRepository } from "../repositories/invitation.repository";
import type { InvitationRecord } from "../repositories/invitation.repository";
import { membershipRepository } from "../repositories/membership.repository";
import { organizationRepository } from "../repositories/organization.repository";
import { userRepository } from "../repositories/user.repository";
import { AppError } from "../utils/errors";
import { logger } from "../utils/logger";
import {
  expiresAtFromNow,
  generateOpaqueToken,
  hashToken,
} from "../utils/tokens";
import type {
  AcceptInvitationInput,
  CreateInvitationInput,
} from "../validators/invitation.validator";
import { sendInvitationEmail } from "./email.service";

const DAY_IN_SECONDS = 24 * 60 * 60;

function invalidInvitation(): AppError {
  return new AppError(
    400,
    "INVALID_OR_EXPIRED_INVITATION",
    "Invalid or expired invitation"
  );
}

async function create(
  actorUserId: string,
  orgId: string,
  input: CreateInvitationInput
): Promise<InvitationRecord> {
  const [inviter, organization] = await Promise.all([
    userRepository.findById(actorUserId),
    organizationRepository.findById(orgId),
  ]);

  if (!inviter || !inviter.isActive) {
    throw new AppError(
      401,
      "AUTH_REQUIRED",
      "Authentication required"
    );
  }

  if (!organization) {
    throw new AppError(
      404,
      "ORGANIZATION_NOT_FOUND",
      "Organization not found"
    );
  }

  const invitedUser = await userRepository.findByEmail(
    input.email
  );

  if (invitedUser) {
    const existingMembership =
      await membershipRepository.findByOrgAndUser(
        orgId,
        invitedUser.id
      );

    if (existingMembership) {
      throw new AppError(
        409,
        "ALREADY_MEMBER",
        "This user is already a member of the organization"
      );
    }
  }

  const pending =
    await invitationRepository.findPendingByOrgAndEmail(
      orgId,
      input.email
    );

  if (pending) {
    throw new AppError(
      409,
      "INVITATION_ALREADY_PENDING",
      "A pending invitation already exists for this email"
    );
  }

  const rawToken = generateOpaqueToken();
  const tokenHash = hashToken(rawToken);

  const expiresAt = expiresAtFromNow(
    config.invitationTtlDays * DAY_IN_SECONDS
  );

  const invitation = await invitationRepository.create({
    orgId,
    email: input.email,
    role: input.role,
    tokenHash,
    invitedById: actorUserId,
    expiresAt,
  });

  // Email sirf DB commit ke baad jata hai; audit fail/rollback par email
  // nahi jayega.
  await afterCommit(async () => {
    try {
      await sendInvitationEmail({
        to: invitation.email,
        inviterName: inviter.displayName,
        organizationName: organization.name,
        role: invitation.role,
        token: rawToken,
      });
    } catch (error) {
      logger.error(
        { err: error, invitationId: invitation.id },
        "failed to send invitation email"
      );

      // Commit ke baad email fail hua to invitation DB me chhodna nahi hai.
      try {
        await invitationRepository.delete(invitation.id);
      } catch (cleanupError) {
        logger.error(
          {
            err: cleanupError,
            invitationId: invitation.id,
          },
          "failed to cleanup invitation after email failure"
        );
      }

      throw error;
    }
  });

  return invitation;
}

async function listForOrg(orgId: string) {
  return invitationRepository.listForOrg(orgId);
}

async function revoke(
  orgId: string,
  invitationId: string
): Promise<void> {
  const invitation =
    await invitationRepository.findById(invitationId);

  if (!invitation || invitation.orgId !== orgId) {
    throw new AppError(
      404,
      "INVITATION_NOT_FOUND",
      "Invitation not found"
    );
  }

  if (invitation.acceptedAt !== null) {
    throw new AppError(
      409,
      "INVITATION_ALREADY_ACCEPTED",
      "Invitation has already been accepted"
    );
  }

  if (invitation.revokedAt !== null) {
    return;
  }

  await invitationRepository.revoke(invitation.id);
}

async function accept(
  userId: string,
  input: AcceptInvitationInput
): Promise<{
  organizationId: string;
  role: Role;
  invitationId: string;
}> {
  const user = await userRepository.findById(userId);

  if (!user || !user.isActive) {
    throw new AppError(
      401,
      "AUTH_REQUIRED",
      "Authentication required"
    );
  }

  const tokenHash = hashToken(input.token);

  const invitation =
    await invitationRepository.findByTokenHash(tokenHash);

  if (
    !invitation ||
    invitation.acceptedAt !== null ||
    invitation.revokedAt !== null ||
    invitation.expiresAt.getTime() <= Date.now()
  ) {
    throw invalidInvitation();
  }

  if (invitation.email !== user.email) {
    throw new AppError(
      403,
      "INVITATION_EMAIL_MISMATCH",
      "This invitation was sent to a different email address"
    );
  }

  const existingMembership =
    await membershipRepository.findByOrgAndUser(
      invitation.orgId,
      user.id
    );

  if (existingMembership) {
    throw new AppError(
      409,
      "ALREADY_MEMBER",
      "You are already a member of this organization"
    );
  }

  const membership =
    await invitationRepository.acceptAndAddMember({
      invitationId: invitation.id,
      orgId: invitation.orgId,
      userId: user.id,
      role: invitation.role,
    });

  if (!membership) {
    throw invalidInvitation();
  }

  return {
    organizationId: membership.orgId,
    role: membership.role,
    invitationId: invitation.id,
  };
}

export const invitationService = {
  create,
  listForOrg,
  revoke,
  accept,
};