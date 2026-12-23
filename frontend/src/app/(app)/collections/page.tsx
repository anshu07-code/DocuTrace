"use client";

import {
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";

import {
  Badge,
  EmptyState,
  ErrorBanner,
  InlineAlert,
  Modal,
  PageHeader,
  Skeleton,
  Spinner,
  WorkspaceGate,
} from "@/components/app-ui";
import {
  FolderIcon,
  LockIcon,
  PencilIcon,
  PlusIcon,
  RefreshIcon,
  ShieldCheckIcon,
  TrashIcon,
  UsersIcon,
} from "@/components/icons";
import { useOrg } from "@/components/org-provider";
import { Select } from "@/components/select";
import { apiFetch } from "@/lib/api";
import {
  collectionVisibilityLabels,
  membershipRoleLabels,
  membershipRoleOptions,
  type CollectionMemberRecord,
  type CollectionRecord,
  type CollectionVisibility,
  type MembershipRole,
  type OrgMemberRecord,
} from "@/lib/documents";
import { errorMessage, formatDate } from "@/lib/format";

function CollectionFormModal({
  orgId,
  mode,
  collection,
  onClose,
  onSaved,
}: {
  orgId: string;
  mode: "create" | "edit";
  collection: CollectionRecord | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(collection?.name ?? "");
  const [description, setDescription] = useState(
    collection?.description ?? ""
  );
  const [visibility, setVisibility] =
    useState<CollectionVisibility>(
      collection?.visibility ?? "ORG"
    );
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    setError(null);

    if (name.trim().length < 2) {
      setError(
        "Collection name must be at least 2 characters."
      );
      return;
    }

    setSubmitting(true);

    try {
      if (mode === "create") {
        await apiFetch(
          `/organizations/${orgId}/collections`,
          {
            method: "POST",
            body: {
              name: name.trim(),
              description: description.trim() || undefined,
              visibility,
            },
          }
        );
      } else if (collection) {
        await apiFetch(
          `/organizations/${orgId}/collections/${collection.id}`,
          {
            method: "PATCH",
            body: {
              name: name.trim(),
              description: description.trim() || null,
              visibility,
            },
          }
        );
      }

      onSaved();
    } catch (err) {
      setError(
        errorMessage(
          err,
          mode === "create"
            ? "We couldn't create the collection. Please try again."
            : "We couldn't update the collection. Please try again."
        )
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open
      onClose={() => {
        if (!submitting) {
          onClose();
        }
      }}
      title={
        mode === "create" ? "New collection" : "Edit collection"
      }
      description={
        mode === "create"
          ? "Collections group related documents and control who can see them."
          : "Update how this collection appears and who can access it."
      }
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
            form="collection-form"
            disabled={submitting}
            className="btn-primary"
          >
            {submitting ? (
              <>
                <Spinner />
                {mode === "create"
                  ? "Creating…"
                  : "Saving…"}
              </>
            ) : mode === "create" ? (
              <>
                <PlusIcon className="h-4 w-4" />
                Create collection
              </>
            ) : (
              "Save changes"
            )}
          </button>
        </>
      }
    >
      <form
        id="collection-form"
        onSubmit={handleSubmit}
        className="space-y-4"
      >
        <label className="block">
          <span className="field-label">Name</span>
          <input
            type="text"
            required
            minLength={2}
            maxLength={100}
            autoFocus
            placeholder="Policies & handbooks"
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="field-input"
          />
        </label>

        <label className="block">
          <span className="field-label">
            Description{" "}
            <span className="font-normal text-muted-foreground">
              (optional)
            </span>
          </span>
          <textarea
            rows={3}
            maxLength={1000}
            placeholder="What belongs in this collection."
            value={description}
            onChange={(event) =>
              setDescription(event.target.value)
            }
            className="field-input resize-y"
          />
        </label>

        <div>
          <span className="field-label">Visibility</span>
          <div className="grid gap-2 sm:grid-cols-2">
            {(
              [
                {
                  value: "ORG",
                  title: "Organization-wide",
                  copy: "Every member with read access can open its documents.",
                  icon: UsersIcon,
                },
                {
                  value: "RESTRICTED",
                  title: "Restricted",
                  copy: "Only listed roles and members can access its documents.",
                  icon: LockIcon,
                },
              ] as const
            ).map((option) => {
              const Icon = option.icon;
              const selected = visibility === option.value;

              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setVisibility(option.value)}
                  className={`rounded-2xl border p-3.5 text-left transition ${
                    selected
                      ? "border-accent bg-accent-soft/70"
                      : "border-border bg-background/60 hover:border-border-strong"
                  }`}
                >
                  <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                    <Icon className="h-4 w-4 text-accent" />
                    {option.title}
                  </span>
                  <span className="mt-1 block text-xs leading-5 text-muted-foreground">
                    {option.copy}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {mode === "edit" && collection ? (
          <p className="text-xs leading-5 text-muted-foreground">
            Created {formatDate(collection.createdAt)}. Visibility
            changes apply immediately to every member.
          </p>
        ) : null}

        {error ? <InlineAlert>{error}</InlineAlert> : null}
      </form>
    </Modal>
  );
}

function CollectionAccessModal({
  orgId,
  collection,
  onClose,
}: {
  orgId: string;
  collection: CollectionRecord;
  onClose: () => void;
}) {
  const [members, setMembers] = useState<
    CollectionMemberRecord[]
  >([]);
  const [orgMembers, setOrgMembers] = useState<
    OrgMemberRecord[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(
    null
  );
  const [reloadKey, setReloadKey] = useState(0);
  const [subjectType, setSubjectType] = useState<
    "ROLE" | "USER"
  >("ROLE");
  const [role, setRole] =
    useState<MembershipRole>("EMPLOYEE");
  const [userId, setUserId] = useState("");
  const [adding, setAdding] = useState(false);
  const [removingKey, setRemovingKey] = useState<
    string | null
  >(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    void Promise.resolve().then(() => {
      if (active) {
        setLoading(true);
        setLoadError(null);
      }
    });

    Promise.all([
      apiFetch<{ members: CollectionMemberRecord[] }>(
        `/organizations/${orgId}/collections/${collection.id}/members`
      ),
      apiFetch<{ members: OrgMemberRecord[] }>(
        `/organizations/${orgId}/members`
      ).catch(() => ({ members: [] as OrgMemberRecord[] })),
    ])
      .then(([collectionResult, orgResult]) => {
        if (!active) {
          return;
        }

        setMembers(collectionResult.members);
        setOrgMembers(orgResult.members);
        setUserId((previous) => {
          if (
            previous &&
            orgResult.members.some(
              (member) => member.userId === previous
            )
          ) {
            return previous;
          }

          return orgResult.members[0]?.userId ?? "";
        });
      })
      .catch((err: unknown) => {
        if (!active) {
          return;
        }

        setLoadError(
          errorMessage(
            err,
            "We couldn't load the members of this collection."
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
  }, [orgId, collection.id, reloadKey]);

  function describeSubject(member: CollectionMemberRecord): {
    title: string;
    subtitle: string;
  } {
    if (member.subjectType === "ROLE") {
      const matchedRole = member.subjectId as MembershipRole;

      return {
        title:
          membershipRoleLabels[matchedRole] ??
          member.subjectId,
        subtitle: "Role",
      };
    }

    const orgMember = orgMembers.find(
      (entry) => entry.userId === member.subjectId
    );

    return {
      title:
        orgMember?.user.displayName ?? member.subjectId,
      subtitle: orgMember?.user.email ?? "Member",
    };
  }

  async function handleAdd(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    setError(null);

    const subjectId = subjectType === "ROLE" ? role : userId;

    if (!subjectId) {
      setError(
        subjectType === "USER"
          ? "Select a workspace member."
          : "Select a role."
      );
      return;
    }

    setAdding(true);

    try {
      await apiFetch(
        `/organizations/${orgId}/collections/${collection.id}/members`,
        {
          method: "POST",
          body: { subjectType, subjectId },
        }
      );
      setReloadKey((value) => value + 1);
    } catch (err) {
      setError(
        errorMessage(
          err,
          "We couldn't add this member to the collection."
        )
      );
    } finally {
      setAdding(false);
    }
  }

  async function handleRemove(member: CollectionMemberRecord) {
    setError(null);
    setRemovingKey(
      `${member.subjectType}:${member.subjectId}`
    );

    try {
      await apiFetch(
        `/organizations/${orgId}/collections/${collection.id}/members/${member.subjectType}/${encodeURIComponent(
          member.subjectId
        )}`,
        { method: "DELETE" }
      );
      setReloadKey((value) => value + 1);
    } catch (err) {
      setError(
        errorMessage(
          err,
          "We couldn't remove this member from the collection."
        )
      );
    } finally {
      setRemovingKey(null);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Access · ${collection.name}`}
      description="Only the roles and members listed here can reach documents in this restricted collection, unless a document-level allow rule grants access."
      size="lg"
    >
      <div className="space-y-5">
        <form
          onSubmit={handleAdd}
          className="rounded-2xl border border-border bg-background/60 p-4"
        >
          <p className="text-sm font-semibold text-foreground">
            Add access
          </p>

          <div className="mt-3 grid gap-3 sm:grid-cols-[0.8fr_1.2fr_auto] sm:items-end">
            <label className="block">
              <span className="field-label">Type</span>
              <Select
                value={subjectType}
                onChange={(next) =>
                  setSubjectType(next as "ROLE" | "USER")
                }
                options={[
                  { value: "ROLE", label: "Role" },
                  { value: "USER", label: "Member" },
                ]}
              />
            </label>

            {subjectType === "ROLE" ? (
              <label className="block">
                <span className="field-label">Role</span>
                <Select
                  value={role}
                  onChange={(next) =>
                    setRole(next as MembershipRole)
                  }
                  options={membershipRoleOptions.map((option) => ({
                    value: option,
                    label: membershipRoleLabels[option],
                  }))}
                />
              </label>
            ) : (
              <label className="block">
                <span className="field-label">Member</span>
                <Select
                  value={userId}
                  onChange={setUserId}
                  disabled={orgMembers.length === 0}
                  placeholder="No members available"
                  options={orgMembers.map((member) => ({
                    value: member.userId,
                    label: `${member.user.displayName} · ${member.user.email}`,
                  }))}
                />
              </label>
            )}

            <button
              type="submit"
              disabled={adding}
              className="btn-primary"
            >
              {adding ? (
                <Spinner />
              ) : (
                <PlusIcon className="h-4 w-4" />
              )}
              Add
            </button>
          </div>
        </form>

        {error ? <InlineAlert>{error}</InlineAlert> : null}

        {loading && members.length === 0 ? (
          <div className="space-y-2">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        ) : loadError ? (
          <ErrorBanner
            title="Access list couldn't be loaded"
            message={loadError}
            onRetry={() => setReloadKey((value) => value + 1)}
          />
        ) : members.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border px-4 py-6 text-center">
            <LockIcon className="mx-auto h-5 w-5 text-muted-foreground" />
            <p className="mt-2 text-sm font-medium text-foreground">
              Nobody has access yet
            </p>
            <p className="mx-auto mt-1 max-w-sm text-xs leading-5 text-muted-foreground">
              Add at least one role or member so documents in
              this collection can be found in search and chat.
            </p>
          </div>
        ) : (
          <ul className="space-y-2">
            {members.map((member) => {
              const subject = describeSubject(member);
              const key = `${member.subjectType}:${member.subjectId}`;

              return (
                <li
                  key={member.id}
                  className="flex items-center gap-3 rounded-2xl border border-border bg-card px-3.5 py-3"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-background text-accent">
                    {member.subjectType === "ROLE" ? (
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
                      {subject.subtitle} · added{" "}
                      {formatDate(member.createdAt)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemove(member)}
                    disabled={removingKey !== null}
                    aria-label={`Remove access for ${subject.title}`}
                    title="Remove access"
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:hover:bg-red-950/40 dark:hover:text-red-300"
                  >
                    {removingKey === key ? (
                      <Spinner className="h-4 w-4" />
                    ) : (
                      <TrashIcon className="h-4 w-4" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Modal>
  );
}

function CollectionsWorkspace({ orgId }: { orgId: string }) {
  const [collections, setCollections] = useState<
    CollectionRecord[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(
    null
  );
  const [reloadKey, setReloadKey] = useState(0);

  const [formState, setFormState] = useState<
    | { mode: "create" }
    | { mode: "edit"; collection: CollectionRecord }
    | null
  >(null);
  const [accessCollection, setAccessCollection] =
    useState<CollectionRecord | null>(null);
  const [archiveTarget, setArchiveTarget] =
    useState<CollectionRecord | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [archiveError, setArchiveError] = useState<
    string | null
  >(null);

  useEffect(() => {
    let active = true;

    void Promise.resolve().then(() => {
      if (active) {
        setLoading(true);
        setLoadError(null);
      }
    });

    apiFetch<{ collections: CollectionRecord[] }>(
      `/organizations/${orgId}/collections`
    )
      .then((result) => {
        if (active) {
          setCollections(result.collections);
        }
      })
      .catch((err: unknown) => {
        if (!active) {
          return;
        }

        setLoadError(
          errorMessage(
            err,
            "We couldn't load your collections. Please try again."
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
  }, [orgId, reloadKey]);

  const sorted = useMemo(
    () =>
      [...collections].sort((a, b) =>
        a.name.localeCompare(b.name)
      ),
    [collections]
  );

  async function handleArchive() {
    if (!archiveTarget) {
      return;
    }

    setArchiveError(null);
    setArchiving(true);

    try {
      await apiFetch(
        `/organizations/${orgId}/collections/${archiveTarget.id}`,
        { method: "DELETE" }
      );
      setArchiveTarget(null);
      setReloadKey((value) => value + 1);
    } catch (err) {
      setArchiveError(
        errorMessage(
          err,
          "We couldn't archive this collection. Please try again."
        )
      );
    } finally {
      setArchiving(false);
    }
  }

  const restrictedCount = sorted.filter(
    (collection) => collection.visibility === "RESTRICTED"
  ).length;

  return (
    <div>
      <PageHeader
        eyebrow="Library"
        title="Collections"
        description="Group documents by team or topic, then decide whether everyone in the organization or only selected roles and members can access them."
        actions={
          <>
            <button
              type="button"
              onClick={() => setReloadKey((value) => value + 1)}
              disabled={loading}
              className="btn-secondary"
              title="Refresh collections"
            >
              <RefreshIcon
                className={`h-4 w-4 ${
                  loading ? "animate-spin" : ""
                }`}
              />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => setFormState({ mode: "create" })}
              className="btn-primary"
            >
              <PlusIcon className="h-4 w-4" />
              New collection
            </button>
          </>
        }
      />

      {!loadError && sorted.length > 0 ? (
        <div className="mt-6 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Badge tone="sage">
            <UsersIcon className="h-3 w-3" />
            {sorted.length - restrictedCount} organization-wide
          </Badge>
          <Badge tone="gold">
            <LockIcon className="h-3 w-3" />
            {restrictedCount} restricted
          </Badge>
        </div>
      ) : null}

      {loadError ? (
        <div className="mt-6">
          <ErrorBanner
            title="Collections couldn't be loaded"
            message={loadError}
            onRetry={() => setReloadKey((value) => value + 1)}
          />
        </div>
      ) : null}

      {loading && !loadError && sorted.length === 0 ? (
        <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((item) => (
            <div
              key={item}
              className="surface-card space-y-3 p-5"
            >
              <div className="flex items-center justify-between">
                <Skeleton className="h-10 w-10 rounded-xl" />
                <Skeleton className="h-6 w-24 rounded-full" />
              </div>
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-4/5" />
              <Skeleton className="h-9 w-full" />
            </div>
          ))}
        </div>
      ) : null}

      {!loading && !loadError && sorted.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            icon={<FolderIcon className="h-5 w-5" />}
            title="No collections yet"
            copy="Collections keep documents organized and control access. Create your first one before uploading files."
            action={
              <button
                type="button"
                onClick={() =>
                  setFormState({ mode: "create" })
                }
                className="btn-primary"
              >
                <PlusIcon className="h-4 w-4" />
                New collection
              </button>
            }
          />
        </div>
      ) : null}

      {!loadError && sorted.length > 0 ? (
        <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {sorted.map((collection) => {
            const restricted =
              collection.visibility === "RESTRICTED";

            return (
              <article
                key={collection.id}
                className="surface-card flex min-w-0 flex-col p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <span
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                      restricted
                        ? "border-gold/30 bg-gold/10 text-gold"
                        : "border-border bg-background text-accent"
                    }`}
                  >
                    <FolderIcon className="h-[18px] w-[18px]" />
                  </span>
                  <Badge tone={restricted ? "gold" : "sage"}>
                    {restricted ? (
                      <LockIcon className="h-3 w-3" />
                    ) : (
                      <UsersIcon className="h-3 w-3" />
                    )}
                    {collectionVisibilityLabels[
                      collection.visibility
                    ]}
                  </Badge>
                </div>

                <h2 className="mt-4 truncate text-base font-semibold tracking-[-0.015em] text-foreground">
                  {collection.name}
                </h2>
                <p className="mt-1.5 line-clamp-3 min-h-[3.75rem] text-sm leading-6 text-muted-foreground">
                  {collection.description ||
                    "No description added yet."}
                </p>

                <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                  Updated {formatDate(collection.updatedAt)}
                </p>

                <div className="mt-4 flex items-center gap-2 border-t border-border pt-4">
                  {restricted ? (
                    <button
                      type="button"
                      onClick={() =>
                        setAccessCollection(collection)
                      }
                      className="btn-secondary px-3 py-1.5 text-xs"
                    >
                      <UsersIcon className="h-3.5 w-3.5" />
                      Manage access
                    </button>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      Visible to all readers
                    </span>
                  )}

                  <span className="ml-auto flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        setFormState({
                          mode: "edit",
                          collection,
                        })
                      }
                      aria-label={`Edit ${collection.name}`}
                      title="Edit collection"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground"
                    >
                      <PencilIcon className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setArchiveError(null);
                        setArchiveTarget(collection);
                      }}
                      aria-label={`Archive ${collection.name}`}
                      title="Archive collection"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-300"
                    >
                      <TrashIcon className="h-4 w-4" />
                    </button>
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      ) : null}

      {formState ? (
        <CollectionFormModal
          key={
            formState.mode === "edit"
              ? formState.collection.id
              : "new"
          }
          orgId={orgId}
          mode={formState.mode}
          collection={
            formState.mode === "edit"
              ? formState.collection
              : null
          }
          onClose={() => setFormState(null)}
          onSaved={() => {
            setFormState(null);
            setReloadKey((value) => value + 1);
          }}
        />
      ) : null}

      {accessCollection ? (
        <CollectionAccessModal
          orgId={orgId}
          collection={accessCollection}
          onClose={() => setAccessCollection(null)}
        />
      ) : null}

      <Modal
        open={archiveTarget !== null}
        onClose={() => {
          if (!archiving) {
            setArchiveTarget(null);
          }
        }}
        title="Archive collection?"
        description={
          archiveTarget
            ? `"${archiveTarget.name}" will be hidden from the library and upload forms.`
            : undefined
        }
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setArchiveTarget(null)}
              disabled={archiving}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleArchive}
              disabled={archiving}
              className="btn-primary"
              style={{ background: "#b91c1c", color: "#fff" }}
            >
              {archiving ? (
                <>
                  <Spinner />
                  Archiving…
                </>
              ) : (
                <>
                  <TrashIcon className="h-4 w-4" />
                  Archive collection
                </>
              )}
            </button>
          </>
        }
      >
        <p className="text-sm leading-6 text-muted-foreground">
          Collections that still contain active documents
          can&apos;t be archived. Move or delete those documents
          first. Archiving is recorded in the audit log.
        </p>
        {archiveError ? (
          <div className="mt-4">
            <InlineAlert>{archiveError}</InlineAlert>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

export default function CollectionsPage() {
  const { currentOrgId, loading, error } = useOrg();

  return (
    <WorkspaceGate
      loading={loading}
      error={error}
      hasOrg={Boolean(currentOrgId)}
    >
      {currentOrgId ? (
        <CollectionsWorkspace
          key={currentOrgId}
          orgId={currentOrgId}
        />
      ) : null}
    </WorkspaceGate>
  );
}
