export type MembershipRole =
  | "ORG_ADMIN"
  | "MANAGER"
  | "EMPLOYEE";

export const membershipRoleLabels: Record<MembershipRole, string> =
  {
    ORG_ADMIN: "Organization admin",
    MANAGER: "Manager",
    EMPLOYEE: "Employee",
  };

export const membershipRoleOptions: MembershipRole[] = [
  "ORG_ADMIN",
  "MANAGER",
  "EMPLOYEE",
];

export type CollectionVisibility = "ORG" | "RESTRICTED";

export type CollectionRecord = {
  id: string;
  orgId: string;
  name: string;
  description: string | null;
  visibility: CollectionVisibility;
  archivedAt: string | null;
  createdById: string;
  createdAt: string;
  updatedAt: string;
};

export type DocumentStatus =
  | "UPLOADED"
  | "QUEUED"
  | "PROCESSING"
  | "INDEXED"
  | "INDEXED_LOW_TEXT"
  | "FAILED"
  | "SUPERSEDED";

export type StatusTone =
  | "neutral"
  | "accent"
  | "sage"
  | "gold"
  | "danger";

export const documentStatusMeta: Record<
  DocumentStatus,
  { label: string; tone: StatusTone }
> = {
  UPLOADED: { label: "Uploaded", tone: "accent" },
  QUEUED: { label: "Queued", tone: "accent" },
  PROCESSING: { label: "Processing", tone: "gold" },
  INDEXED: { label: "Indexed", tone: "sage" },
  INDEXED_LOW_TEXT: { label: "Low text", tone: "gold" },
  FAILED: { label: "Failed", tone: "danger" },
  SUPERSEDED: { label: "Superseded", tone: "neutral" },
};

export function isDocumentProcessing(status?: string | null): boolean {
  return (
    status === "UPLOADED" ||
    status === "QUEUED" ||
    status === "PROCESSING"
  );
}

export type DocumentVersion = {
  id: string;
  orgId: string;
  documentId: string;
  versionNumber: number;
  originalFilename: string;
  sizeBytes: number;
  sha256: string;
  mimeType: string;
  pageCount: number | null;
  status: DocumentStatus;
  stage: string | null;
  errorCode: string | null;
  bullJobId: string | null;
  indexGeneration: number | null;
  chunkCount: number | null;
  pageCoveragePercent: number | null;
  chunkerVersion: string | null;
  embeddingModel: string | null;
  indexedAt: string | null;
  createdAt: string;
  updatedAt: string;
  isActive?: boolean;
};

export type DocumentRecord = {
  id: string;
  orgId: string;
  collectionId: string;
  title: string;
  description: string | null;
  language: string;
  sourceUrl: string | null;
  sha256: string | null;
  activeVersionId: string | null;
  createdById: string;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  collection: {
    id: string;
    name: string;
    visibility: CollectionVisibility;
    createdById: string;
    archivedAt: string | null;
  };
  activeVersion: DocumentVersion | null;
  versions?: DocumentVersion[];
};

export type DocumentPermissionRecord = {
  id: string;
  orgId: string;
  documentId: string;
  subjectType: "USER" | "ROLE";
  subjectId: string;
  effect: "ALLOW" | "DENY";
  createdAt: string;
  updatedAt: string;
};

export type ChunkRecord = {
  chunkId: string;
  documentId: string;
  versionId: string;
  ordinal: number;
  text: string;
  tokenCount: number | null;
  pageStart: number | null;
  pageEnd: number | null;
  headingPath: string[] | null;
  blockIds: string[] | null;
  chunkerVersion: string | null;
  embeddingModel: string | null;
  isActive: boolean;
  createdAt: string;
};

export type OrgMemberRecord = {
  id: string;
  orgId: string;
  userId: string;
  role: MembershipRole;
  createdAt: string;
  updatedAt: string;
  user: {
    id: string;
    email: string;
    displayName: string;
    isActive: boolean;
  };
};

export type CollectionMemberRecord = {
  id: string;
  orgId: string;
  collectionId: string;
  subjectType: "USER" | "ROLE";
  subjectId: string;
  createdAt: string;
};

export type InvitationRecord = {
  id: string;
  orgId: string;
  email: string;
  role: MembershipRole;
  invitedById: string;
  acceptedById: string | null;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
};

export const collectionVisibilityLabels: Record<
  CollectionVisibility,
  string
> = {
  ORG: "Organization-wide",
  RESTRICTED: "Restricted",
};
