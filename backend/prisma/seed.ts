import "dotenv/config";

import {
  PrismaClient,
  type Permission,
  type Role,
} from "@prisma/client";

const prisma = new PrismaClient();

/**
 * System role -> permission matrix.
 *
 * Source: docs/FEATURES.md section 3.
 * - Super Admin platform-level hai (User.isPlatformAdmin), isliye org role me nahi.
 * - Manager ke "own collection" wale rules service layer me enforce honge.
 */
const ALL_PERMISSIONS: Permission[] = [
  "MEMBER_INVITE",
  "MEMBER_UPDATE_ROLE",
  "MEMBER_REMOVE",
  "COLLECTION_CREATE",
  "COLLECTION_MANAGE",
  "DOCUMENT_UPLOAD",
  "DOCUMENT_DELETE",
  "DOCUMENT_MANAGE_PERMISSIONS",
  "CHAT_ASK",
  "DOCUMENT_READ",
  "ANALYTICS_VIEW",
  "AUDIT_VIEW",
];

const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  ORG_ADMIN: ALL_PERMISSIONS,
  MANAGER: [
    "COLLECTION_CREATE",
    "COLLECTION_MANAGE",
    "DOCUMENT_UPLOAD",
    "DOCUMENT_DELETE",
    "DOCUMENT_MANAGE_PERMISSIONS",
    "CHAT_ASK",
    "DOCUMENT_READ",
    "ANALYTICS_VIEW",
  ],
  EMPLOYEE: ["CHAT_ASK", "DOCUMENT_READ"],
};

async function main(): Promise<void> {
  const rows = (
    Object.entries(ROLE_PERMISSIONS) as Array<[Role, Permission[]]>
  ).flatMap(([role, permissions]) =>
    permissions.map((permission) => ({ role, permission }))
  );

  await prisma.$transaction(async (tx) => {
    // Seed exact system matrix: stale rows remove + fresh rows insert.
    await tx.rolePermission.deleteMany();
    await tx.rolePermission.createMany({ data: rows });
  });

  const counts = await prisma.rolePermission.groupBy({
    by: ["role"],
    _count: { _all: true },
  });

  const summary = counts
    .map((row) => `${row.role}=${row._count._all}`)
    .join(", ");

  console.log(
    `Seeded ${rows.length} role permissions (${summary}).`
  );
}

main()
  .catch((error) => {
    console.error("Failed to seed role permissions:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
