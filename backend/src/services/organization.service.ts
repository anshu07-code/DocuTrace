import { randomBytes } from "node:crypto";

import { Prisma, type Role } from "@prisma/client";

import { membershipRepository } from "../repositories/membership.repository";
import type { MembershipRecord } from "../repositories/membership.repository";
import { organizationRepository } from "../repositories/organization.repository";
import type { OrganizationRecord } from "../repositories/organization.repository";
import { AppError } from "../utils/errors";
import type {
  CreateOrganizationInput,
  UpdateOrganizationInput,
} from "../validators/organization.validator";

function buildBaseSlug(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");

  return slug.length > 0 ? slug : "org";
}

function randomSuffix(): string {
  return randomBytes(3).toString("hex");
}

async function create(
  userId: string,
  input: CreateOrganizationInput
): Promise<OrganizationRecord> {
  const baseSlug = buildBaseSlug(input.name);

  const existing =
    await organizationRepository.findBySlug(baseSlug);

  const slug = existing
    ? `${baseSlug}-${randomSuffix()}`
    : baseSlug;

  try {
    return await organizationRepository.createWithOwner({
      name: input.name,
      slug,
      ownerUserId: userId,
    });
  } catch (error) {
    // Race condition: koi dusra same slug bana chuka hoga.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return organizationRepository.createWithOwner({
        name: input.name,
        slug: `${baseSlug}-${randomSuffix()}`,
        ownerUserId: userId,
      });
    }

    throw error;
  }
}

async function listMine(userId: string) {
  return membershipRepository.listForUser(userId);
}

async function listMembers(orgId: string) {
  return membershipRepository.listForOrg(orgId);
}

async function updateSettings(
  orgId: string,
  input: UpdateOrganizationInput
): Promise<OrganizationRecord> {
  return organizationRepository.update(orgId, {
    name: input.name,
    retentionDays: input.retentionDays,
  });
}

async function updateMemberRole(
  orgId: string,
  targetUserId: string,
  role: Role
): Promise<{
  membership: MembershipRecord;
  previousRole: Role;
}> {
  const result =
    await membershipRepository.updateMemberRoleSafely({
      orgId,
      targetUserId,
      role,
    });

  if (result.status === "not_found") {
    throw new AppError(
      404,
      "MEMBER_NOT_FOUND",
      "Member not found"
    );
  }

  if (result.status === "last_admin") {
    throw new AppError(
      409,
      "LAST_ORG_ADMIN",
      "Organization must have at least one admin"
    );
  }

  return {
    membership: result.membership,
    previousRole: result.previousRole,
  };
}

async function removeMember(
  orgId: string,
  targetUserId: string
): Promise<MembershipRecord> {
  const result =
    await membershipRepository.removeMemberSafely({
      orgId,
      targetUserId,
    });

  if (result.status === "not_found") {
    throw new AppError(
      404,
      "MEMBER_NOT_FOUND",
      "Member not found"
    );
  }

  if (result.status === "last_admin") {
    throw new AppError(
      409,
      "LAST_ORG_ADMIN",
      "Cannot remove the last organization admin"
    );
  }

  return result.membership;
}

async function leaveOrganization(
  orgId: string,
  userId: string
): Promise<MembershipRecord> {
  const result =
    await membershipRepository.removeMemberSafely({
      orgId,
      targetUserId: userId,
    });

  if (result.status === "not_found") {
    throw new AppError(
      404,
      "MEMBER_NOT_FOUND",
      "Member not found"
    );
  }

  if (result.status === "last_admin") {
    throw new AppError(
      409,
      "LAST_ORG_ADMIN",
      "Cannot leave the organization as the last admin"
    );
  }

  return result.membership;
}

export const organizationService = {
  create,
  listMine,
  listMembers,
  updateSettings,
  updateMemberRole,
  removeMember,
  leaveOrganization,
};
