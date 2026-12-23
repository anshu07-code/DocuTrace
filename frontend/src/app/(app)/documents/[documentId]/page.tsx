"use client";

import {
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";

import {
  Badge,
  ErrorBanner,
  InlineAlert,
  Modal,
  PageHeader,
  Skeleton,
  Spinner,
  WorkspaceGate,
} from "@/components/app-ui";
import {
  ChevronRightIcon,
  DownloadIcon,
  FileTextIcon,
  FolderIcon,
  HistoryIcon,
  LayersIcon,
  LockIcon,
  RefreshIcon,
  ShieldCheckIcon,
  TrashIcon,
  UploadIcon,
  UsersIcon,
} from "@/components/icons";
import { useOrg } from "@/components/org-provider";
import { Select } from "@/components/select";
import { apiFetch } from "@/lib/api";
import {
  collectionVisibilityLabels,
  documentStatusMeta,
  isDocumentProcessing,
  membershipRoleLabels,
  membershipRoleOptions,
  type ChunkRecord,
  type CollectionRecord,
  type DocumentPermissionRecord,
  type DocumentRecord,
  type DocumentStatus,
  type DocumentVersion,
  type MembershipRole,
} from "@/lib/documents";
import {
  errorMessage,
  formatBytes,
  formatDateTime,
  formatNumber,
  formatPercent,
} from "@/lib/format";

type TabId = "overview" | "versions" | "permissions" | "chunks";

type MemberRecord = {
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

type DraftPermission = {
  subjectType: "USER" | "ROLE";
  subjectId: string;
  effect: "ALLOW" | "DENY";
};

function StatusBadge({
  status,
}: {
  status?: DocumentStatus | null;
}) {
  if (!status) {
    return <Badge>No version</Badge>;
  }

  const meta = documentStatusMeta[status];

  return (
    <Badge tone={meta.tone}>
      {isDocumentProcessing(status) ? (
        <Spinner className="h-3 w-3" />
      ) : null}
      {meta.label}
    </Badge>
  );
}

function OverviewTab({
  orgId,
  doc,
  onUpdated,
}: {
  orgId: string;
  doc: DocumentRecord;
  onUpdated: (next: DocumentRecord) => void;
}) {
  const [collections, setCollections] = useState<
    CollectionRecord[]
  >([]);
  const [title, setTitle] = useState(doc.title);
  const [description, setDescription] = useState(
    doc.description ?? ""
  );
  const [language, setLanguage] = useState(doc.language);
  const [collectionId, setCollectionId] = useState(
    doc.collectionId
  );
  const [sourceUrl, setSourceUrl] = useState(
    doc.sourceUrl ?? ""
  );
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(
    null
  );
  const [savedNotice, setSavedNotice] = useState<
    string | null
  >(null);

  useEffect(() => {
    let active = true;

    apiFetch<{ collections: CollectionRecord[] }>(
      `/organizations/${orgId}/collections`
    )
      .then((result) => {
        if (active) {
          setCollections(result.collections);
        }
      })
      .catch(() => {
        // The current collection stays selectable below.
      });

    return () => {
      active = false;
    };
  }, [orgId]);

  const collectionOptions = useMemo<
    Array<{
      id: string;
      name: string;
      archivedAt: string | null;
    }>
  >(() => {
    const hasCurrent = collections.some(
      (collection) => collection.id === doc.collectionId
    );

    if (hasCurrent) {
      return collections;
    }

    return [
      {
        id: doc.collection.id,
        name: doc.collection.name,
        archivedAt: doc.collection.archivedAt,
      },
      ...collections,
    ];
  }, [collections, doc.collection, doc.collectionId]);

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaveError(null);
    setSavedNotice(null);

    if (title.trim().length < 2) {
      setSaveError("Title must be at least 2 characters.");
      return;
    }

    if (language.trim().length < 2) {
      setSaveError("Language must be at least 2 characters.");
      return;
    }

    setSaving(true);

    try {
      const result = await apiFetch<{
        document: DocumentRecord;
      }>(
        `/organizations/${orgId}/documents/${doc.id}`,
        {
          method: "PATCH",
          body: {
            title: title.trim(),
            description: description.trim()
              ? description.trim()
              : null,
            language: language.trim(),
            collectionId,
            sourceUrl: sourceUrl.trim()
              ? sourceUrl.trim()
              : null,
          },
        }
      );

      onUpdated(result.document);
      setTitle(result.document.title);
      setDescription(result.document.description ?? "");
      setLanguage(result.document.language);
      setCollectionId(result.document.collectionId);
      setSourceUrl(result.document.sourceUrl ?? "");
      setSavedNotice("Document details saved.");
    } catch (err) {
      setSaveError(
        errorMessage(
          err,
          "We couldn't save your changes. Please try again."
        )
      );
    } finally {
      setSaving(false);
    }
  }

  const version = doc.activeVersion;
  const processing = isDocumentProcessing(version?.status);

  return (
    <div className="grid gap-5 lg:grid-cols-[1.05fr_0.95fr]">
      <section className="surface-card min-w-0 p-5 sm:p-6">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-background text-accent">
            <FileTextIcon className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
              Document details
            </h2>
            <p className="text-xs text-muted-foreground">
              Metadata shown across the library and citations
            </p>
          </div>
        </div>

        <form onSubmit={handleSave} className="mt-5 space-y-4">
          <label className="block">
            <span className="field-label">Title</span>
            <input
              type="text"
              required
              minLength={2}
              maxLength={200}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              className="field-input"
            />
          </label>

          <label className="block">
            <span className="field-label">Description</span>
            <textarea
              rows={3}
              maxLength={2000}
              placeholder="What this document covers."
              value={description}
              onChange={(event) =>
                setDescription(event.target.value)
              }
              className="field-input resize-y"
            />
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="field-label">Collection</span>
              <Select
                value={collectionId}
                onChange={setCollectionId}
                options={collectionOptions.map((collection) => ({
                  value: collection.id,
                  label: `${collection.name}${
                    collection.archivedAt ? " (archived)" : ""
                  }`,
                  disabled: Boolean(collection.archivedAt),
                }))}
              />
            </label>

            <label className="block">
              <span className="field-label">Language</span>
              <input
                type="text"
                required
                minLength={2}
                maxLength={20}
                value={language}
                onChange={(event) =>
                  setLanguage(event.target.value)
                }
                className="field-input"
              />
            </label>
          </div>

          <label className="block">
            <span className="field-label">
              Source URL{" "}
              <span className="font-normal text-muted-foreground">
                (optional)
              </span>
            </span>
            <input
              type="url"
              maxLength={2048}
              placeholder="https://intranet.example.com/handbook"
              value={sourceUrl}
              onChange={(event) =>
                setSourceUrl(event.target.value)
              }
              className="field-input"
            />
          </label>

          {saveError ? <InlineAlert>{saveError}</InlineAlert> : null}
          {savedNotice ? (
            <InlineAlert tone="success">{savedNotice}</InlineAlert>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="btn-primary"
            >
              {saving ? (
                <>
                  <Spinner />
                  Saving…
                </>
              ) : (
                "Save changes"
              )}
            </button>
          </div>
        </form>
      </section>

      <div className="min-w-0 space-y-5">
        <section className="surface-card min-w-0 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-background text-accent">
                <HistoryIcon className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
                  Active version
                </h2>
                <p className="text-xs text-muted-foreground">
                  What search and chat currently read
                </p>
              </div>
            </div>
            <StatusBadge status={version?.status} />
          </div>

          {!version ? (
            <p className="mt-4 rounded-xl border border-dashed border-border px-4 py-4 text-sm text-muted-foreground">
              This document has no active version yet.
            </p>
          ) : (
            <>
              <div className="mt-4 rounded-2xl border border-border bg-background/65 px-4 py-3">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                  Version {version.versionNumber} · file
                </p>
                <p className="mt-1 truncate text-sm font-medium text-foreground">
                  {version.originalFilename}
                </p>
                <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                  {version.mimeType} ·{" "}
                  {formatBytes(version.sizeBytes)}
                </p>
              </div>

              {processing ? (
                <div className="mt-3">
                  <InlineAlert tone="info">
                    Processing is in progress
                    {version.stage
                      ? ` (stage: ${version.stage.replace(/_/g, " ").toLowerCase()})`
                      : ""}
                    . This page refreshes automatically.
                  </InlineAlert>
                </div>
              ) : null}

              {version.status === "FAILED" ? (
                <div className="mt-3">
                  <InlineAlert>
                    Indexing failed
                    {version.errorCode
                      ? ` with code ${version.errorCode}`
                      : ""}
                    . Upload a corrected file as a new version.
                  </InlineAlert>
                </div>
              ) : null}

              {version.status === "INDEXED_LOW_TEXT" ? (
                <div className="mt-3">
                  <InlineAlert tone="info">
                    This file has very little extractable text.
                    Answers may be sparse because no OCR fallback is
                    applied.
                  </InlineAlert>
                </div>
              ) : null}

              <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {[
                  {
                    label: "Pages",
                    value:
                      version.pageCount !== null
                        ? formatNumber(version.pageCount)
                        : "—",
                  },
                  {
                    label: "Chunks",
                    value:
                      version.chunkCount !== null
                        ? formatNumber(version.chunkCount)
                        : "—",
                  },
                  {
                    label: "Coverage",
                    value:
                      version.pageCoveragePercent !== null
                        ? formatPercent(
                            version.pageCoveragePercent,
                            1
                          )
                        : "—",
                  },
                  {
                    label: "Embedding",
                    value: version.embeddingModel ?? "—",
                  },
                  {
                    label: "Chunker",
                    value: version.chunkerVersion ?? "—",
                  },
                  {
                    label: "Indexed",
                    value: version.indexedAt
                      ? formatDateTime(version.indexedAt)
                      : "—",
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="min-w-0 rounded-xl border border-border bg-background/50 px-3 py-2.5"
                  >
                    <dt className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                      {item.label}
                    </dt>
                    <dd className="mt-1 truncate text-xs font-medium text-foreground">
                      {item.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </>
          )}
        </section>

        <section className="surface-card min-w-0 p-5 sm:p-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-background text-accent">
              <FolderIcon className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
                Source &amp; identifiers
              </h2>
              <p className="text-xs text-muted-foreground">
                Where this document lives
              </p>
            </div>
          </div>

          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex items-center justify-between gap-4">
              <dt className="text-muted-foreground">Collection</dt>
              <dd className="truncate text-right font-medium text-foreground">
                {doc.collection.name}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-muted-foreground">Visibility</dt>
              <dd>
                <Badge
                  tone={
                    doc.collection.visibility === "RESTRICTED"
                      ? "gold"
                      : "sage"
                  }
                >
                  {doc.collection.visibility === "RESTRICTED"
                    ? <LockIcon className="h-3 w-3" />
                    : <UsersIcon className="h-3 w-3" />}
                  {collectionVisibilityLabels[
                    doc.collection.visibility
                  ]}
                </Badge>
              </dd>
            </div>
            {doc.sourceUrl ? (
              <div className="flex items-center justify-between gap-4">
                <dt className="shrink-0 text-muted-foreground">
                  Source URL
                </dt>
                <dd className="min-w-0 truncate text-right">
                  <a
                    href={doc.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent"
                  >
                    {doc.sourceUrl}
                  </a>
                </dd>
              </div>
            ) : null}
            <div className="flex items-center justify-between gap-4">
              <dt className="text-muted-foreground">Created</dt>
              <dd className="font-medium text-foreground">
                {formatDateTime(doc.createdAt)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-muted-foreground">Updated</dt>
              <dd className="font-medium text-foreground">
                {formatDateTime(doc.updatedAt)}
              </dd>
            </div>
          </dl>

          {doc.sha256 ? (
            <div className="mt-4 rounded-2xl border border-border bg-background/65 px-4 py-3">
              <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                Content hash · SHA-256
              </p>
              <p className="mt-1 break-all font-mono text-[11px] leading-5 text-foreground">
                {doc.sha256}
              </p>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}

function VersionsTab({
  orgId,
  doc,
  refreshing,
  onReload,
  onOpenUpload,
}: {
  orgId: string;
  doc: DocumentRecord;
  refreshing: boolean;
  onReload: () => void;
  onOpenUpload: () => void;
}) {
  const [activatingId, setActivatingId] = useState<
    string | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const versions = useMemo(
    () =>
      [...(doc.versions ?? [])].sort(
        (a, b) => b.versionNumber - a.versionNumber
      ),
    [doc.versions]
  );

  async function handleActivate(version: DocumentVersion) {
    setError(null);
    setNotice(null);
    setActivatingId(version.id);

    try {
      await apiFetch(
        `/organizations/${orgId}/documents/${doc.id}/versions/${version.id}/activate`,
        { method: "POST" }
      );
      setNotice(
        `Version ${version.versionNumber} is now the active version.`
      );
      onReload();
    } catch (err) {
      setError(
        errorMessage(
          err,
          "We couldn't activate this version. Please try again."
        )
      );
    } finally {
      setActivatingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          {versions.length}{" "}
          {versions.length === 1 ? "version" : "versions"} stored.
          Only indexed versions can be activated.
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onReload}
            disabled={refreshing}
            className="btn-secondary"
          >
            <RefreshIcon
              className={`h-4 w-4 ${
                refreshing ? "animate-spin" : ""
              }`}
            />
            Refresh
          </button>
          <button
            type="button"
            onClick={onOpenUpload}
            className="btn-primary"
          >
            <UploadIcon className="h-4 w-4" />
            Upload new version
          </button>
        </div>
      </div>

      {error ? <InlineAlert>{error}</InlineAlert> : null}
      {notice ? (
        <InlineAlert tone="success">{notice}</InlineAlert>
      ) : null}

      {versions.length === 0 ? (
        <div className="surface-card px-2 py-2">
          <div className="flex flex-col items-center px-6 py-10 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-background text-accent">
              <HistoryIcon className="h-5 w-5" />
            </span>
            <h2 className="mt-4 font-display text-xl tracking-[-0.015em] text-foreground">
              No versions recorded
            </h2>
            <p className="mt-1.5 max-w-md text-sm leading-6 text-muted-foreground">
              Upload a file to create the first version of this
              document.
            </p>
          </div>
        </div>
      ) : (
        <ul className="space-y-3">
          {versions.map((version) => {
            const active = version.id === doc.activeVersionId;
            const canActivate =
              !active &&
              (version.status === "INDEXED" ||
                version.status === "INDEXED_LOW_TEXT");

            return (
              <li
                key={version.id}
                className={`surface-card min-w-0 p-4 sm:p-5 ${
                  active ? "ring-1 ring-accent/35" : ""
                }`}
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-background font-mono text-xs font-semibold text-accent">
                      v{version.versionNumber}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-semibold tracking-[-0.01em] text-foreground">
                          {version.originalFilename}
                        </p>
                        {active ? (
                          <Badge tone="accent">Active</Badge>
                        ) : null}
                        <StatusBadge status={version.status} />
                      </div>
                      <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                        <span>
                          {formatBytes(version.sizeBytes)}
                        </span>
                        <span className="h-1 w-1 rounded-full bg-border-strong" />
                        <span>
                          {version.pageCount !== null
                            ? `${formatNumber(version.pageCount)} pages`
                            : "Pages pending"}
                        </span>
                        <span className="h-1 w-1 rounded-full bg-border-strong" />
                        <span>
                          {version.chunkCount !== null
                            ? `${formatNumber(version.chunkCount)} chunks`
                            : "Chunks pending"}
                        </span>
                        <span className="h-1 w-1 rounded-full bg-border-strong" />
                        <span>
                          Uploaded {formatDateTime(version.createdAt)}
                        </span>
                      </p>
                      {version.status === "FAILED" &&
                      version.errorCode ? (
                        <p className="mt-2 text-xs text-red-600 dark:text-red-300">
                          Error code: {version.errorCode}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2 sm:pl-4">
                    {active ? (
                      <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                        In use
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleActivate(version)}
                        disabled={
                          !canActivate ||
                          activatingId !== null
                        }
                        title={
                          canActivate
                            ? "Make this the active version"
                            : "Only indexed versions can be activated"
                        }
                        className="btn-secondary px-3 py-2 text-xs"
                      >
                        {activatingId === version.id ? (
                          <>
                            <Spinner className="h-3.5 w-3.5" />
                            Activating…
                          </>
                        ) : (
                          "Activate"
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function PermissionsTab({
  orgId,
  documentId,
}: {
  orgId: string;
  documentId: string;
}) {
  const [members, setMembers] = useState<MemberRecord[]>([]);
  const [saved, setSaved] = useState<DraftPermission[]>([]);
  const [draft, setDraft] = useState<DraftPermission[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(
    null
  );
  const [reloadKey, setReloadKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(
    null
  );
  const [savedNotice, setSavedNotice] = useState<
    string | null
  >(null);
  const [formError, setFormError] = useState<string | null>(
    null
  );

  const [newType, setNewType] = useState<"ROLE" | "USER">(
    "ROLE"
  );
  const [newRole, setNewRole] =
    useState<MembershipRole>("EMPLOYEE");
  const [newUser, setNewUser] = useState("");
  const [newEffect, setNewEffect] = useState<"ALLOW" | "DENY">(
    "ALLOW"
  );

  useEffect(() => {
    let active = true;

    void Promise.resolve().then(() => {
      if (active) {
        setLoading(true);
        setLoadError(null);
      }
    });

    Promise.all([
      apiFetch<{ permissions: DocumentPermissionRecord[] }>(
        `/organizations/${orgId}/documents/${documentId}/permissions`
      ),
      apiFetch<{ members: MemberRecord[] }>(
        `/organizations/${orgId}/members`
      ).catch(() => ({ members: [] as MemberRecord[] })),
    ])
      .then(([permissionResult, memberResult]) => {
        if (!active) {
          return;
        }

        const normalized = permissionResult.permissions.map(
          (permission) => ({
            subjectType: permission.subjectType,
            subjectId: permission.subjectId,
            effect: permission.effect,
          })
        );

        setMembers(memberResult.members);
        setSaved(normalized);
        setDraft(normalized);
        setNewUser((previous) => {
          if (
            previous &&
            memberResult.members.some(
              (member) => member.userId === previous
            )
          ) {
            return previous;
          }

          return memberResult.members[0]?.userId ?? "";
        });
      })
      .catch((err: unknown) => {
        if (!active) {
          return;
        }

        setLoadError(
          errorMessage(
            err,
            "We couldn't load the permissions for this document."
          )
        );
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [orgId, documentId, reloadKey]);

  const dirty =
    JSON.stringify(draft) !== JSON.stringify(saved);

  function describeSubject(permission: DraftPermission): {
    title: string;
    subtitle: string;
  } {
    if (permission.subjectType === "ROLE") {
      const role = permission.subjectId as MembershipRole;

      return {
        title: membershipRoleLabels[role] ?? permission.subjectId,
        subtitle: "Role rule · applies to every member with this role",
      };
    }

    const member = members.find(
      (entry) => entry.userId === permission.subjectId
    );

    return {
      title: member?.user.displayName ?? permission.subjectId,
      subtitle: member?.user.email ?? "User rule",
    };
  }

  function handleAdd() {
    setFormError(null);
    setSavedNotice(null);

    const subjectId = newType === "ROLE" ? newRole : newUser;

    if (!subjectId) {
      setFormError(
        newType === "USER"
          ? "Select a workspace member first."
          : "Select a role first."
      );
      return;
    }

    if (
      draft.some(
        (permission) =>
          permission.subjectType === newType &&
          permission.subjectId === subjectId
      )
    ) {
      setFormError(
        "That subject already has a rule below. Remove it first to change the effect."
      );
      return;
    }

    setDraft((previous) => [
      ...previous,
      {
        subjectType: newType,
        subjectId,
        effect: newEffect,
      },
    ]);
  }

  function handleRemove(permission: DraftPermission) {
    setFormError(null);
    setSavedNotice(null);
    setDraft((previous) =>
      previous.filter(
        (entry) =>
          !(
            entry.subjectType === permission.subjectType &&
            entry.subjectId === permission.subjectId
          )
      )
    );
  }

  async function handleSave() {
    setSaveError(null);
    setSavedNotice(null);
    setSaving(true);

    try {
      const result = await apiFetch<{
        documentId: string;
        permissions: DocumentPermissionRecord[];
      }>(
        `/organizations/${orgId}/documents/${documentId}/permissions`,
        {
          method: "PUT",
          body: { permissions: draft },
        }
      );

      const normalized = result.permissions.map(
        (permission) => ({
          subjectType: permission.subjectType,
          subjectId: permission.subjectId,
          effect: permission.effect,
        })
      );

      setSaved(normalized);
      setDraft(normalized);
      setSavedNotice("Document permissions saved.");
    } catch (err) {
      setSaveError(
        errorMessage(
          err,
          "We couldn't save permissions. Please try again."
        )
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="surface-card space-y-3 p-5 sm:p-6">
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-14 w-full" />
      </div>
    );
  }

  if (loadError) {
    return (
      <ErrorBanner
        title="Permissions couldn't be loaded"
        message={loadError}
        onRetry={() => setReloadKey((value) => value + 1)}
      />
    );
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
      <section className="surface-card min-w-0 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-background text-accent">
              <ShieldCheckIcon className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
                Access rules
              </h2>
              <p className="text-xs text-muted-foreground">
                {draft.length}{" "}
                {draft.length === 1 ? "rule" : "rules"} configured
              </p>
            </div>
          </div>
          {dirty ? (
            <Badge tone="gold">Unsaved changes</Badge>
          ) : (
            <Badge tone="sage">Saved</Badge>
          )}
        </div>

        <div className="mt-5 space-y-2.5">
          {draft.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border px-4 py-6 text-center">
              <p className="text-sm font-medium text-foreground">
                No explicit rules
              </p>
              <p className="mx-auto mt-1 max-w-sm text-xs leading-5 text-muted-foreground">
                Access follows the collection&apos;s visibility
                rules. Add a role or user rule to allow or deny
                this specific document.
              </p>
            </div>
          ) : (
            draft.map((permission) => {
              const subject = describeSubject(permission);

              return (
                <div
                  key={`${permission.subjectType}:${permission.subjectId}`}
                  className="flex items-center gap-3 rounded-2xl border border-border bg-background/60 px-3.5 py-3"
                >
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                      permission.effect === "ALLOW"
                        ? "border-sage/25 bg-sage/10 text-sage"
                        : "border-red-200 bg-red-50 text-red-600 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-300"
                    }`}
                  >
                    {permission.subjectType === "ROLE" ? (
                      <ShieldCheckIcon className="h-4 w-4" />
                    ) : (
                      <UsersIcon className="h-4 w-4" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground">
                      {subject.title}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {subject.subtitle}
                    </p>
                  </div>
                  <Badge
                    tone={
                      permission.effect === "ALLOW"
                        ? "sage"
                        : "danger"
                    }
                  >
                    {permission.effect}
                  </Badge>
                  <button
                    type="button"
                    onClick={() => handleRemove(permission)}
                    aria-label={`Remove rule for ${subject.title}`}
                    title="Remove rule"
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-300"
                  >
                    <TrashIcon className="h-4 w-4" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        {saveError ? (
          <div className="mt-4">
            <InlineAlert>{saveError}</InlineAlert>
          </div>
        ) : null}
        {savedNotice ? (
          <div className="mt-4">
            <InlineAlert tone="success">
              {savedNotice}
            </InlineAlert>
          </div>
        ) : null}

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
          {dirty ? (
            <button
              type="button"
              onClick={() => {
                setDraft(saved);
                setFormError(null);
                setSaveError(null);
              }}
              disabled={saving}
              className="btn-ghost"
            >
              Discard changes
            </button>
          ) : null}
          <button
            type="button"
            onClick={handleSave}
            disabled={!dirty || saving}
            className="btn-primary"
          >
            {saving ? (
              <>
                <Spinner />
                Saving…
              </>
            ) : (
              "Save permissions"
            )}
          </button>
        </div>
      </section>

      <div className="min-w-0 space-y-5">
        <section className="surface-card min-w-0 p-5 sm:p-6">
          <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
            Add a rule
          </h2>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            Allow grants access to this document even inside
            restricted collections. Deny blocks access even when
            the collection would otherwise allow it. Deny always
            wins.
          </p>

          <div className="mt-4 space-y-4">
            <div>
              <span className="field-label">Rule applies to</span>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { value: "ROLE", label: "A role" },
                    { value: "USER", label: "A member" },
                  ] as const
                ).map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => {
                      setNewType(option.value);
                      setFormError(null);
                    }}
                    className={`rounded-xl border px-3 py-2.5 text-sm font-medium transition ${
                      newType === option.value
                        ? "border-accent bg-accent-soft text-foreground"
                        : "border-border bg-background/60 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            {newType === "ROLE" ? (
              <label className="block">
                <span className="field-label">Role</span>
                <Select
                  value={newRole}
                  onChange={(next) =>
                    setNewRole(next as MembershipRole)
                  }
                  options={membershipRoleOptions.map((role) => ({
                    value: role,
                    label: membershipRoleLabels[role],
                  }))}
                />
              </label>
            ) : (
              <label className="block">
                <span className="field-label">Member</span>
                <Select
                  value={newUser}
                  onChange={setNewUser}
                  disabled={members.length === 0}
                  placeholder="No members available"
                  options={members.map((member) => ({
                    value: member.userId,
                    label: `${member.user.displayName} · ${member.user.email}`,
                  }))}
                />
              </label>
            )}

            <div>
              <span className="field-label">Effect</span>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    {
                      value: "ALLOW",
                      label: "Allow",
                      copy: "Grant access",
                    },
                    {
                      value: "DENY",
                      label: "Deny",
                      copy: "Block access",
                    },
                  ] as const
                ).map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setNewEffect(option.value)}
                    className={`rounded-xl border px-3 py-2.5 text-left transition ${
                      newEffect === option.value
                        ? option.value === "ALLOW"
                          ? "border-sage/50 bg-sage/10"
                          : "border-red-300 bg-red-50 dark:border-red-900/60 dark:bg-red-950/35"
                        : "border-border bg-background/60 hover:border-border-strong"
                    }`}
                  >
                    <span className="block text-sm font-medium text-foreground">
                      {option.label}
                    </span>
                    <span className="mt-0.5 block text-[11px] text-muted-foreground">
                      {option.copy}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {formError ? <InlineAlert>{formError}</InlineAlert> : null}

            <button
              type="button"
              onClick={handleAdd}
              className="btn-secondary w-full"
            >
              Add rule to list
            </button>
          </div>
        </section>

        <div className="flex items-start gap-2.5 rounded-2xl border border-border bg-background/60 px-4 py-3.5">
          <LockIcon className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
          <p className="text-xs leading-5 text-muted-foreground">
            Changes are applied when you save, and the update is
            recorded in the audit log.
          </p>
        </div>
      </div>
    </div>
  );
}

function ChunksTab({
  orgId,
  doc,
}: {
  orgId: string;
  doc: DocumentRecord;
}) {
  const versions = useMemo(
    () =>
      [...(doc.versions ?? [])].sort(
        (a, b) => b.versionNumber - a.versionNumber
      ),
    [doc.versions]
  );

  const [versionId, setVersionId] = useState(
    doc.activeVersionId ?? versions[0]?.id ?? ""
  );
  const [chunks, setChunks] = useState<ChunkRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [expanded, setExpanded] = useState<Set<string>>(
    () => new Set()
  );
  const limit = 25;

  useEffect(() => {
    if (!versionId) {
      return;
    }

    let active = true;

    void Promise.resolve().then(() => {
      if (active) {
        setLoading(true);
        setError(null);
      }
    });

    const params = new URLSearchParams();
    params.set("versionId", versionId);
    params.set("limit", String(limit));
    params.set("offset", String(offset));

    apiFetch<{
      documentId: string;
      versionId: string;
      versionNumber: number;
      versionStatus: DocumentStatus;
      total: number;
      limit: number;
      offset: number;
      chunks: ChunkRecord[];
    }>(
      `/organizations/${orgId}/documents/${doc.id}/chunks?${params.toString()}`
    )
      .then((result) => {
        if (!active) {
          return;
        }

        setChunks(result.chunks);
        setTotal(result.total);
      })
      .catch((err: unknown) => {
        if (!active) {
          return;
        }

        setError(
          errorMessage(
            err,
            "We couldn't load the chunks for this version."
          )
        );
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [orgId, doc.id, versionId, offset, reloadKey]);

  function toggleExpanded(chunkId: string) {
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(chunkId)) {
        next.delete(chunkId);
      } else {
        next.add(chunkId);
      }
      return next;
    });
  }

  const processing = isDocumentProcessing(doc.activeVersion?.status);
  const activeStatus =
    doc.activeVersion?.status ?? doc.versions?.[0]?.status ?? null;

  if (versions.length === 0) {
    return (
      <div className="surface-card px-6 py-10 text-center">
        <p className="text-sm text-muted-foreground">
          No versions exist yet, so there are no chunks to inspect.
        </p>
      </div>
    );
  }

  const pageStart = total === 0 ? 0 : offset + 1;
  const pageEnd = Math.min(offset + limit, total);

  return (
    <div className="space-y-4">
      <div className="surface-card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <div className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
            <LayersIcon className="h-4 w-4 shrink-0 text-accent" />
            <span className="shrink-0">Version</span>
            <Select
              value={versionId}
              onChange={(next) => {
                setVersionId(next);
                setOffset(0);
                setExpanded(new Set());
              }}
              size="sm"
              className="w-[240px] max-w-full"
              ariaLabel="Chunks version"
              options={versions.map((version) => ({
                value: version.id,
                label: `v${version.versionNumber} · ${version.originalFilename}${
                  version.id === doc.activeVersionId
                    ? " (active)"
                    : ""
                }`,
              }))}
            />
          </div>
          <StatusBadge status={activeStatus} />
        </div>

        <div className="flex items-center gap-2">
          <p className="text-xs text-muted-foreground">
            {loading && chunks.length === 0
              ? "Loading chunks…"
              : `${formatNumber(total)} ${
                  total === 1 ? "chunk" : "chunks"
                }`}
          </p>
          <button
            type="button"
            onClick={() => setReloadKey((value) => value + 1)}
            disabled={loading}
            className="btn-secondary px-3 py-2 text-xs"
          >
            <RefreshIcon
              className={`h-3.5 w-3.5 ${
                loading ? "animate-spin" : ""
              }`}
            />
            Refresh
          </button>
        </div>
      </div>

      {processing && chunks.length === 0 && !error ? (
        <InlineAlert tone="info">
          This version is still being indexed. Chunks appear here
          as soon as processing finishes.
        </InlineAlert>
      ) : null}

      {error ? (
        <ErrorBanner
          title="Chunks couldn't be loaded"
          message={error}
          onRetry={() => setReloadKey((value) => value + 1)}
        />
      ) : null}

      {loading && chunks.length === 0 && !error ? (
        <div className="space-y-3">
          {[0, 1, 2].map((item) => (
            <div
              key={item}
              className="surface-card space-y-3 p-5"
            >
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-5/6" />
            </div>
          ))}
        </div>
      ) : null}

      {!loading && !error && chunks.length === 0 ? (
        <div className="surface-card px-6 py-10 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-background text-accent">
            <LayersIcon className="h-5 w-5" />
          </span>
          <h2 className="mt-4 font-display text-xl tracking-[-0.015em] text-foreground">
            No chunks for this version
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm leading-6 text-muted-foreground">
            Chunks are created during indexing. If this version
            failed or is still processing, check its status on the
            Versions tab.
          </p>
        </div>
      ) : null}

      {chunks.length > 0 && !error ? (
        <>
          <div className="space-y-3">
            {chunks.map((chunk) => {
              const isExpanded = expanded.has(chunk.chunkId);
              const hasRange =
                chunk.pageStart !== null ||
                chunk.pageEnd !== null;
              const headings = chunk.headingPath ?? [];
              const canToggle = chunk.text.length > 320;

              return (
                <article
                  key={chunk.chunkId}
                  className="surface-card min-w-0 p-4 sm:p-5"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-accent">
                      Chunk{" "}
                      {String(chunk.ordinal).padStart(2, "0")}
                    </span>
                    {hasRange ? (
                      <Badge>
                        {chunk.pageStart !== null &&
                        chunk.pageEnd !== null &&
                        chunk.pageStart !== chunk.pageEnd
                          ? `pp. ${chunk.pageStart}–${chunk.pageEnd}`
                          : `p. ${
                              chunk.pageStart ?? chunk.pageEnd
                            }`}
                      </Badge>
                    ) : null}
                    {headings.length > 0 ? (
                      <span className="min-w-0 truncate text-xs text-muted-foreground">
                        {headings.join(" › ")}
                      </span>
                    ) : null}
                    <span className="ml-auto shrink-0 font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
                      {chunk.tokenCount !== null
                        ? `${formatNumber(chunk.tokenCount)} tokens`
                        : "—"}
                    </span>
                  </div>

                  {headings.length > 0 ? (
                    <p className="mt-2 text-xs font-medium text-foreground">
                      {headings[headings.length - 1]}
                    </p>
                  ) : null}

                  <p
                    className={`mt-2 whitespace-pre-wrap text-sm leading-6 text-foreground/90 ${
                      isExpanded ? "" : "line-clamp-4"
                    }`}
                  >
                    {chunk.text}
                  </p>

                  {canToggle ? (
                    <button
                      type="button"
                      onClick={() =>
                        toggleExpanded(chunk.chunkId)
                      }
                      className="btn-ghost mt-2 px-2 py-1 text-xs"
                    >
                      {isExpanded
                        ? "Show less"
                        : "Show full chunk"}
                    </button>
                  ) : null}

                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border pt-2.5 font-mono text-[10px] text-muted-foreground">
                    <span className="truncate">
                      id {chunk.chunkId}
                    </span>
                    {chunk.embeddingModel ? (
                      <span>{chunk.embeddingModel}</span>
                    ) : null}
                    {chunk.chunkerVersion ? (
                      <span>{chunk.chunkerVersion}</span>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>

          {total > limit ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">
                Showing {pageStart}–{pageEnd} of {total}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={offset === 0 || loading}
                  onClick={() =>
                    setOffset((value) =>
                      Math.max(0, value - limit)
                    )
                  }
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={
                    offset + limit >= total || loading
                  }
                  onClick={() =>
                    setOffset((value) => value + limit)
                  }
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  Next
                </button>
              </div>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function UploadVersionModal({
  orgId,
  documentId,
  open,
  onClose,
  onUploaded,
}: {
  orgId: string;
  documentId: string;
  open: boolean;
  onClose: () => void;
  onUploaded: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }

    let active = true;

    void Promise.resolve().then(() => {
      if (active) {
        setFile(null);
        setError(null);
      }
    });

    return () => {
      active = false;
    };
  }, [open]);

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (!file) {
      setError("Choose a PDF or DOCX file to upload.");
      return;
    }

    setError(null);
    setSubmitting(true);

    try {
      const formData = new FormData();
      formData.append("file", file);

      await apiFetch(
        `/organizations/${orgId}/documents/${documentId}/versions`,
        {
          method: "POST",
          body: formData,
        }
      );

      onUploaded();
    } catch (err) {
      setError(
        errorMessage(
          err,
          "We couldn't upload the new version. Please try again."
        )
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!submitting) {
          onClose();
        }
      }}
      title="Upload new version"
      description="The new version is processed in the background. Activate it from the Versions tab once it is indexed."
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="btn-secondary"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="upload-version-form"
            disabled={submitting}
            className="btn-primary"
          >
            {submitting ? (
              <>
                <Spinner />
                Uploading…
              </>
            ) : (
              <>
                <UploadIcon className="h-4 w-4" />
                Upload version
              </>
            )}
          </button>
        </>
      }
    >
      <form
        id="upload-version-form"
        onSubmit={handleSubmit}
        className="space-y-4"
      >
        <label className="block">
          <span className="field-label">File</span>
          <input
            type="file"
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            onChange={(event) =>
              setFile(event.target.files?.[0] ?? null)
            }
            className="field-input cursor-pointer file:mr-3 file:rounded-lg file:border-0 file:bg-foreground file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-background"
          />
          <span className="mt-1.5 block text-xs leading-5 text-muted-foreground">
            PDF or DOCX. A file identical to an existing version
            is rejected automatically.
          </span>
        </label>

        {error ? <InlineAlert>{error}</InlineAlert> : null}
      </form>
    </Modal>
  );
}

function DocumentDetailWorkspace({
  orgId,
  documentId,
}: {
  orgId: string;
  documentId: string;
}) {
  const router = useRouter();
  const [doc, setDoc] = useState<DocumentRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(
    null
  );
  const [reloadKey, setReloadKey] = useState(0);
  const [tab, setTab] = useState<TabId>("overview");

  const [downloading, setDownloading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(
    null
  );
  const [versionModalOpen, setVersionModalOpen] =
    useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(
    null
  );

  useEffect(() => {
    let active = true;

    void Promise.resolve().then(() => {
      if (active) {
        setLoading(true);
        setLoadError(null);
      }
    });

    apiFetch<{ document: DocumentRecord }>(
      `/organizations/${orgId}/documents/${documentId}`
    )
      .then((result) => {
        if (active) {
          setDoc(result.document);
        }
      })
      .catch((err: unknown) => {
        if (!active) {
          return;
        }

        setLoadError(
          errorMessage(
            err,
            "We couldn't load this document. It may have been deleted or moved."
          )
        );
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [orgId, documentId, reloadKey]);

  const activeStatus = doc?.activeVersion?.status ?? null;
  const processing = isDocumentProcessing(activeStatus);

  useEffect(() => {
    if (!processing) {
      return;
    }

    const timer = window.setInterval(() => {
      apiFetch<{ document: DocumentRecord }>(
        `/organizations/${orgId}/documents/${documentId}`
      )
        .then((result) => {
          setDoc(result.document);
        })
        .catch(() => {
          // Keep the last known state until the next tick.
        });
    }, 3000);

    return () => window.clearInterval(timer);
  }, [processing, orgId, documentId]);

  async function handleDownload() {
    setActionError(null);
    setDownloading(true);

    try {
      const result = await apiFetch<{
        url: string;
        filename: string;
      }>(
        `/organizations/${orgId}/documents/${documentId}/download`
      );

      const link = document.createElement("a");
      link.href = result.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.download = result.filename ?? "";
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      setActionError(
        errorMessage(
          err,
          "We couldn't prepare the download link. Please try again."
        )
      );
    } finally {
      setDownloading(false);
    }
  }

  async function handleDelete() {
    setDeleteError(null);
    setDeleting(true);

    try {
      await apiFetch(
        `/organizations/${orgId}/documents/${documentId}`,
        { method: "DELETE" }
      );
      router.push("/documents");
    } catch (err) {
      setDeleteError(
        errorMessage(
          err,
          "We couldn't delete this document. Please try again."
        )
      );
      setDeleting(false);
    }
  }

  if (loading && !doc) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-10 w-2/3 max-w-lg" />
        <Skeleton className="h-4 w-1/2 max-w-md" />
        <Skeleton className="h-11 w-full max-w-md" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (loadError || !doc) {
    return (
      <div className="space-y-4">
        <Link
          href="/documents"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition hover:text-foreground"
        >
          <ChevronRightIcon className="h-4 w-4 rotate-180" />
          Back to documents
        </Link>
        <ErrorBanner
          title="Document couldn't be loaded"
          message={
            loadError ?? "This document is not available."
          }
          onRetry={() => setReloadKey((value) => value + 1)}
        />
      </div>
    );
  }

  const version = doc.activeVersion;
  const versionMeta = version
    ? documentStatusMeta[version.status]
    : null;

  const tabs: Array<{
    id: TabId;
    label: string;
    icon: typeof FileTextIcon;
  }> = [
    { id: "overview", label: "Overview", icon: FileTextIcon },
    { id: "versions", label: "Versions", icon: HistoryIcon },
    { id: "permissions", label: "Permissions", icon: LockIcon },
    {
      id: "chunks",
      label: "Chunks & outline",
      icon: LayersIcon,
    },
  ];

  return (
    <div>
      <Link
        href="/documents"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition hover:text-foreground"
      >
        <ChevronRightIcon className="h-4 w-4 rotate-180" />
        Back to documents
      </Link>

      <div className="mt-4">
        <PageHeader
          eyebrow="Document"
          title={doc.title}
          description={
            doc.description ??
            "No description yet. Add one from the Overview tab so your team knows what this file covers."
          }
          actions={
            <>
              <button
                type="button"
                onClick={handleDownload}
                disabled={
                  downloading || !version || versionMeta?.tone === "danger"
                }
                title={
                  version
                    ? "Download the active version"
                    : "No active version to download"
                }
                className="btn-secondary"
              >
                {downloading ? (
                  <>
                    <Spinner />
                    Preparing…
                  </>
                ) : (
                  <>
                    <DownloadIcon className="h-4 w-4" />
                    Download
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setVersionModalOpen(true)}
                className="btn-secondary"
              >
                <UploadIcon className="h-4 w-4" />
                New version
              </button>
              <button
                type="button"
                onClick={() => {
                  setDeleteError(null);
                  setDeleteOpen(true);
                }}
                className="btn-secondary text-red-600 hover:text-red-700 dark:text-red-300 dark:hover:text-red-200"
              >
                <TrashIcon className="h-4 w-4" />
                Delete
              </button>
            </>
          }
        />
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <StatusBadge status={version?.status} />
        <Badge>
          <FolderIcon className="h-3 w-3" />
          {doc.collection.name}
        </Badge>
        {version ? (
          <>
            <Badge>Version v{version.versionNumber}</Badge>
            <Badge>{formatBytes(version.sizeBytes)}</Badge>
            {version.pageCount !== null ? (
              <Badge>
                {formatNumber(version.pageCount)}{" "}
                {version.pageCount === 1 ? "page" : "pages"}
              </Badge>
            ) : null}
            {version.chunkCount !== null ? (
              <Badge>
                {formatNumber(version.chunkCount)} chunks
              </Badge>
            ) : null}
            <span className="text-xs text-muted-foreground">
              Active since {formatDateTime(doc.updatedAt)}
            </span>
          </>
        ) : null}
      </div>

      {actionError ? (
        <div className="mt-4">
          <InlineAlert>{actionError}</InlineAlert>
        </div>
      ) : null}

      <div className="mt-6 flex gap-1 overflow-x-auto border-b border-border">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              aria-current={active ? "page" : undefined}
              className={`inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm font-medium transition ${
                active
                  ? "border-accent text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      <div className="mt-6">
        {tab === "overview" ? (
          <OverviewTab
            orgId={orgId}
            doc={doc}
            onUpdated={setDoc}
          />
        ) : null}

        {tab === "versions" ? (
          <VersionsTab
            orgId={orgId}
            doc={doc}
            refreshing={loading}
            onReload={() => setReloadKey((value) => value + 1)}
            onOpenUpload={() => setVersionModalOpen(true)}
          />
        ) : null}

        {tab === "permissions" ? (
          <PermissionsTab orgId={orgId} documentId={doc.id} />
        ) : null}

        {tab === "chunks" ? (
          <ChunksTab orgId={orgId} doc={doc} />
        ) : null}
      </div>

      <UploadVersionModal
        orgId={orgId}
        documentId={doc.id}
        open={versionModalOpen}
        onClose={() => setVersionModalOpen(false)}
        onUploaded={() => {
          setVersionModalOpen(false);
          setReloadKey((value) => value + 1);
          setTab("versions");
        }}
      />

      <Modal
        open={deleteOpen}
        onClose={() => {
          if (!deleting) {
            setDeleteOpen(false);
          }
        }}
        title="Delete document?"
        description={`"${doc.title}" will be removed from the library, search, and chat.`}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeleteOpen(false)}
              disabled={deleting}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleDelete}
              disabled={deleting}
              className="btn-primary"
              style={{ background: "#b91c1c", color: "#fff" }}
            >
              {deleting ? (
                <>
                  <Spinner />
                  Deleting…
                </>
              ) : (
                <>
                  <TrashIcon className="h-4 w-4" />
                  Delete document
                </>
              )}
            </button>
          </>
        }
      >
        <p className="text-sm leading-6 text-muted-foreground">
          The file is soft-deleted with its versions and chunks
          excluded from retrieval. This action is recorded in the
          audit log.
        </p>
        {deleteError ? (
          <div className="mt-4">
            <InlineAlert>{deleteError}</InlineAlert>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

export default function DocumentDetailPage() {
  const params = useParams<{ documentId: string }>();
  const { currentOrgId, loading, error } = useOrg();
  const documentId =
    typeof params.documentId === "string"
      ? params.documentId
      : "";

  return (
    <WorkspaceGate
      loading={loading}
      error={error}
      hasOrg={Boolean(currentOrgId)}
    >
      {currentOrgId && documentId ? (
        <DocumentDetailWorkspace
          key={`${currentOrgId}:${documentId}`}
          orgId={currentOrgId}
          documentId={documentId}
        />
      ) : null}
    </WorkspaceGate>
  );
}
