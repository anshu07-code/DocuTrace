import { organizationRepository } from "../repositories/organization.repository";
import type { OrganizationRecord } from "../repositories/organization.repository";
import { AppError } from "../utils/errors";

async function suspendOrganization(
  orgId: string
): Promise<{
  organization: OrganizationRecord;
  changed: boolean;
}> {
  const existing = await organizationRepository.findById(orgId);

  if (!existing) {
    throw new AppError(
      404,
      "ORGANIZATION_NOT_FOUND",
      "Organization not found"
    );
  }

  if (existing.suspendedAt !== null) {
    return {
      organization: existing,
      changed: false,
    };
  }

  const organization =
    await organizationRepository.setSuspendedAt(
      orgId,
      new Date()
    );

  return {
    organization,
    changed: true,
  };
}

async function unsuspendOrganization(
  orgId: string
): Promise<{
  organization: OrganizationRecord;
  changed: boolean;
}> {
  const existing = await organizationRepository.findById(orgId);

  if (!existing) {
    throw new AppError(
      404,
      "ORGANIZATION_NOT_FOUND",
      "Organization not found"
    );
  }

  if (existing.suspendedAt === null) {
    return {
      organization: existing,
      changed: false,
    };
  }

  const organization =
    await organizationRepository.setSuspendedAt(
      orgId,
      null
    );

  return {
    organization,
    changed: true,
  };
}

export const platformAdminService = {
  suspendOrganization,
  unsuspendOrganization,
};
