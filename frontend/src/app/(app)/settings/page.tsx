"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";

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
import { Avatar } from "@/components/avatar";
import {
  CameraIcon,
  CheckIcon,
  ClockIcon,
  CopyIcon,
  LogOutIcon,
  MailIcon,
  MoonIcon,
  RefreshIcon,
  SunIcon,
  TrashIcon,
} from "@/components/icons";
import { useAuth } from "@/components/auth-provider";
import { useOrg } from "@/components/org-provider";
import { useTheme } from "@/components/theme-provider";
import { apiFetch, type SafeUser } from "@/lib/api";
import {
  AVATAR_ACCEPT,
  fileToAvatarDataUrl,
} from "@/lib/avatar";
import {
  membershipRoleLabels,
  type MembershipRole,
} from "@/lib/documents";
import {
  errorMessage,
  formatDate,
  formatDateTime,
} from "@/lib/format";

type OrganizationDetails = {
  id: string;
  name: string;
  slug: string;
  retentionDays: number;
  suspendedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

function SettingsWorkspace({
  orgId,
  isAdmin,
  orgRole,
}: {
  orgId: string;
  isAdmin: boolean;
  orgRole: MembershipRole;
}) {
  const router = useRouter();
  const { user, refreshUser } = useAuth();
  const { reload: reloadOrg } = useOrg();
  const { theme, setTheme } = useTheme();

  const [organization, setOrganization] =
    useState<OrganizationDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const photoInputRef = useRef<HTMLInputElement>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoSuccess, setPhotoSuccess] = useState<string | null>(null);

  const [displayName, setDisplayName] = useState(
    user?.displayName ?? ""
  );
  const [nameSaving, setNameSaving] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [nameSuccess, setNameSuccess] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [retentionDays, setRetentionDays] = useState("365");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(
    null
  );

  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaveBusy, setLeaveBusy] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(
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

    apiFetch<{ organization: OrganizationDetails }>(
      `/organizations/${orgId}`
    )
      .then((result) => {
        if (!active) {
          return;
        }

        setOrganization(result.organization);
        setName(result.organization.name);
        setRetentionDays(
          String(result.organization.retentionDays)
        );
      })
      .catch((err: unknown) => {
        if (active) {
          setLoadError(
            errorMessage(
              err,
              "We couldn't load the settings for this organization."
            )
          );
        }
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

  const parsedRetention = Number(retentionDays);
  const retentionValid =
    Number.isInteger(parsedRetention) &&
    parsedRetention >= 1 &&
    parsedRetention <= 3650;

  const dirty = useMemo(() => {
    if (!organization) {
      return false;
    }

    return (
      name.trim() !== organization.name ||
      parsedRetention !== organization.retentionDays
    );
  }, [organization, name, parsedRetention]);

  const handlePhotoFile = async (file: File) => {
    setPhotoBusy(true);
    setPhotoError(null);
    setPhotoSuccess(null);

    try {
      const avatarUrl = await fileToAvatarDataUrl(file);

      await apiFetch<{ user: SafeUser }>("/auth/me", {
        method: "PATCH",
        body: { avatarUrl },
      });
      await refreshUser();
      setPhotoSuccess("Profile photo updated.");
    } catch (err: unknown) {
      setPhotoError(
        errorMessage(
          err,
          "We couldn't update your profile photo. Please try again."
        )
      );
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleRemovePhoto = async () => {
    setPhotoBusy(true);
    setPhotoError(null);
    setPhotoSuccess(null);

    try {
      await apiFetch<{ user: SafeUser }>("/auth/me", {
        method: "PATCH",
        body: { avatarUrl: null },
      });
      await refreshUser();
      setPhotoSuccess("Profile photo removed.");
    } catch (err: unknown) {
      setPhotoError(
        errorMessage(
          err,
          "We couldn't remove your profile photo. Please try again."
        )
      );
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleSaveDisplayName = async (
    event: FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();
    setNameError(null);
    setNameSuccess(null);

    const trimmed = displayName.trim();

    if (trimmed.length < 2 || trimmed.length > 100) {
      setNameError(
        "Display name must be between 2 and 100 characters."
      );
      return;
    }

    if (trimmed === user?.displayName) {
      return;
    }

    setNameSaving(true);

    try {
      const result = await apiFetch<{ user: SafeUser }>(
        "/auth/me",
        {
          method: "PATCH",
          body: { displayName: trimmed },
        }
      );

      setDisplayName(result.user.displayName);
      await refreshUser();
      setNameSuccess("Display name updated.");
    } catch (err: unknown) {
      setNameError(
        errorMessage(
          err,
          "We couldn't update your display name. Please try again."
        )
      );
    } finally {
      setNameSaving(false);
    }
  };

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((current) =>
          current === key ? null : current
        );
      }, 1800);
    } catch {
      // Clipboard can be blocked; the value stays visible to
      // copy manually.
    }
  };

  const handleSave = async () => {
    if (!organization || !isAdmin) {
      return;
    }

    const trimmedName = name.trim();

    if (trimmedName.length < 2 || trimmedName.length > 100) {
      setSaveError(
        "Organization name must be between 2 and 100 characters."
      );
      setSaveSuccess(null);
      return;
    }

    if (!retentionValid) {
      setSaveError(
        "Retention must be a whole number of days between 1 and 3650."
      );
      setSaveSuccess(null);
      return;
    }

    const body: Record<string, unknown> = {};

    if (trimmedName !== organization.name) {
      body.name = trimmedName;
    }

    if (parsedRetention !== organization.retentionDays) {
      body.retentionDays = parsedRetention;
    }

    if (Object.keys(body).length === 0) {
      return;
    }

    setSaving(true);
    setSaveError(null);
    setSaveSuccess(null);

    try {
      const result = await apiFetch<{
        organization: OrganizationDetails;
      }>(`/organizations/${orgId}`, {
        method: "PATCH",
        body,
      });

      setOrganization(result.organization);
      setName(result.organization.name);
      setRetentionDays(
        String(result.organization.retentionDays)
      );
      setSaveSuccess(
        "Organization settings saved. Changes are active immediately."
      );
      reloadOrg();
    } catch (err: unknown) {
      setSaveError(
        errorMessage(
          err,
          "We couldn't save these settings. Please try again."
        )
      );
    } finally {
      setSaving(false);
    }
  };

  const handleLeave = async () => {
    setLeaveBusy(true);
    setLeaveError(null);

    try {
      await apiFetch(`/organizations/${orgId}/leave`, {
        method: "POST",
      });
      setLeaveOpen(false);
      reloadOrg();
      router.push("/dashboard");
    } catch (err: unknown) {
      setLeaveError(
        errorMessage(
          err,
          "We couldn't leave this organization. Please try again."
        )
      );
    } finally {
      setLeaveBusy(false);
    }
  };

  if (loading && !organization) {
    return (
      <div>
        <PageHeader
          eyebrow="Workspace"
          title="Settings"
          description="Organization profile, appearance, account details, and workspace identifiers."
        />
        <div className="mt-8 space-y-5">
          <Skeleton className="h-72 w-full rounded-[1.25rem]" />
          <Skeleton className="h-52 w-full rounded-[1.25rem]" />
          <Skeleton className="h-44 w-full rounded-[1.25rem]" />
        </div>
      </div>
    );
  }

  if (loadError || !organization) {
    return (
      <div>
        <PageHeader
          eyebrow="Workspace"
          title="Settings"
          description="Organization profile, appearance, account details, and workspace identifiers."
        />
        <div className="mt-8">
          <ErrorBanner
            title="Settings couldn't be loaded"
            message={
              loadError ??
              "We couldn't load the settings for this organization."
            }
            onRetry={() => setReloadKey((value) => value + 1)}
          />
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow="Workspace"
        title="Settings"
        description="Organization profile, appearance, account details, and workspace identifiers."
        actions={
          <button
            type="button"
            onClick={() => {
              setSaveSuccess(null);
              setReloadKey((value) => value + 1);
            }}
            disabled={loading}
            className="btn-secondary"
          >
            <RefreshIcon
              className={`h-4 w-4 ${
                loading ? "animate-spin" : ""
              }`}
            />
            Refresh
          </button>
        }
      />

      {organization.suspendedAt ? (
        <div className="mt-6">
          <InlineAlert>
            This organization was suspended on{" "}
            {formatDateTime(organization.suspendedAt)}. Workspace
            actions are unavailable until a platform admin lifts
            the suspension.
          </InlineAlert>
        </div>
      ) : null}

      <div className="mt-8 space-y-6">
        <section
          data-profile-section
          className="surface-card min-w-0 overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
            <div>
              <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
                Your profile
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                The photo and name shown across your workspace
              </p>
            </div>
            <Badge tone="accent">
              {membershipRoleLabels[orgRole]}
            </Badge>
          </div>

          <div className="grid gap-7 px-5 py-5 sm:px-6 md:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]">
            <div className="min-w-0">
              <p className="field-label">Profile photo</p>
              <div className="flex items-center gap-4">
                <Avatar
                  name={user?.displayName ?? "Account"}
                  src={user?.avatarUrl}
                  className="h-20 w-20 sm:h-24 sm:w-24"
                  textClassName="text-2xl"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">
                    {user?.displayName ?? "Your account"}
                  </p>
                  <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
                    JPG, PNG or WebP · up to 5 MB
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <input
                      ref={photoInputRef}
                      data-profile-photo-input
                      type="file"
                      accept={AVATAR_ACCEPT}
                      className="sr-only"
                      aria-label="Choose profile photo"
                      disabled={photoBusy || !user}
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.target.value = "";

                        if (file) {
                          void handlePhotoFile(file);
                        }
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      disabled={photoBusy || !user}
                      className="btn-secondary"
                    >
                      {photoBusy ? (
                        <Spinner className="h-4 w-4" />
                      ) : (
                        <CameraIcon className="h-4 w-4" />
                      )}
                      {user?.avatarUrl ? "Change photo" : "Upload photo"}
                    </button>
                    {user?.avatarUrl ? (
                      <button
                        type="button"
                        onClick={() => void handleRemovePhoto()}
                        disabled={photoBusy}
                        className="btn-ghost"
                      >
                        <TrashIcon className="h-4 w-4" />
                        Remove
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>

              {photoError ? (
                <div className="mt-4">
                  <InlineAlert>{photoError}</InlineAlert>
                </div>
              ) : null}
              {photoSuccess ? (
                <div className="mt-4">
                  <InlineAlert tone="success">
                    {photoSuccess}
                  </InlineAlert>
                </div>
              ) : null}

              <p className="mt-4 text-xs leading-5 text-muted-foreground">
                Photos are center-cropped into a square and resized
                before upload so they stay sharp in the sidebar and
                on your profile.
              </p>
            </div>

            <div className="min-w-0">
              <form
                className="space-y-3"
                onSubmit={(event) =>
                  void handleSaveDisplayName(event)
                }
              >
                <div>
                  <label
                    htmlFor="settings-display-name"
                    className="field-label"
                  >
                    Display name
                  </label>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      id="settings-display-name"
                      value={displayName}
                      onChange={(event) => {
                        setDisplayName(event.target.value);
                        setNameSuccess(null);
                      }}
                      disabled={nameSaving || !user}
                      maxLength={100}
                      className="field-input min-w-0 flex-1"
                      required
                    />
                    <button
                      type="submit"
                      disabled={
                        nameSaving ||
                        !user ||
                        displayName.trim() === user.displayName
                      }
                      className="btn-primary shrink-0"
                    >
                      {nameSaving ? (
                        <Spinner className="h-4 w-4" />
                      ) : (
                        <CheckIcon className="h-4 w-4" />
                      )}
                      Save name
                    </button>
                  </div>
                  <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
                    Shown on invitations, audit events, and activity
                    in Insights.
                  </p>
                </div>
                {nameError ? <InlineAlert>{nameError}</InlineAlert> : null}
                {nameSuccess ? (
                  <InlineAlert tone="success">
                    {nameSuccess}
                  </InlineAlert>
                ) : null}
              </form>

              {user ? (
                <dl className="mt-5 grid gap-3 border-t border-border pt-4 text-xs sm:grid-cols-2">
                  <div className="min-w-0">
                    <dt className="text-muted-foreground">Email</dt>
                    <dd className="mt-1 flex items-center gap-1.5 truncate text-foreground">
                      <MailIcon className="h-3.5 w-3.5 shrink-0 text-accent" />
                      <span className="truncate">{user.email}</span>
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-muted-foreground">
                      Email status
                    </dt>
                    <dd className="mt-1">
                      {user.emailVerifiedAt ? (
                        <Badge tone="sage">
                          Verified {formatDate(user.emailVerifiedAt)}
                        </Badge>
                      ) : (
                        <Badge tone="gold">
                          Verification pending
                        </Badge>
                      )}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-muted-foreground">
                      Role in this organization
                    </dt>
                    <dd className="mt-1 text-foreground">
                      {membershipRoleLabels[orgRole]}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-muted-foreground">
                      Account created
                    </dt>
                    <dd className="mt-1 text-foreground">
                      {formatDate(user.createdAt)}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="mt-5 text-sm text-muted-foreground">
                  Account details are unavailable right now.
                </p>
              )}
            </div>
          </div>
        </section>

        <section className="surface-card min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
            <div>
              <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
                Organization profile
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                How this workspace is named and how long it keeps
                activity records
              </p>
            </div>
            <Badge tone="accent">
              {membershipRoleLabels[orgRole]}
            </Badge>
          </div>

          <div className="px-5 py-5 sm:px-6">
            {!isAdmin ? (
              <div className="mb-5">
                <InlineAlert tone="info">
                  Only organization admins can change the name or
                  retention policy. You can still review the
                  current values below.
                </InlineAlert>
              </div>
            ) : null}

            {saveError ? (
              <div className="mb-5">
                <InlineAlert>{saveError}</InlineAlert>
              </div>
            ) : null}

            {saveSuccess ? (
              <div className="mb-5">
                <InlineAlert tone="success">
                  {saveSuccess}
                </InlineAlert>
              </div>
            ) : null}

            <form
              className="space-y-5"
              onSubmit={(event) => {
                event.preventDefault();
                void handleSave();
              }}
            >
              <div className="grid gap-5 lg:grid-cols-2">
                <div className="min-w-0">
                  <label
                    htmlFor="settings-org-name"
                    className="field-label"
                  >
                    Organization name
                  </label>
                  <input
                    id="settings-org-name"
                    value={name}
                    onChange={(event) => {
                      setName(event.target.value);
                      setSaveSuccess(null);
                    }}
                    disabled={!isAdmin || saving}
                    maxLength={100}
                    className="field-input mt-1.5 disabled:cursor-not-allowed disabled:opacity-65"
                    required
                  />
                  <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
                    Shown in the workspace switcher, headers, and
                    invitation emails. Between 2 and 100 characters.
                  </p>
                </div>

                <div className="min-w-0">
                  <label
                    htmlFor="settings-org-slug"
                    className="field-label"
                  >
                    Workspace slug
                  </label>
                  <div className="mt-1.5 flex items-center gap-2">
                    <input
                      id="settings-org-slug"
                      value={organization.slug}
                      readOnly
                      className="field-input flex-1 font-mono text-xs opacity-80"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy(
                          "slug",
                          organization.slug
                        )
                      }
                      className="btn-secondary shrink-0 px-3 py-2.5"
                      aria-label="Copy workspace slug"
                      title="Copy slug"
                    >
                      {copiedKey === "slug" ? (
                        <CheckIcon className="h-4 w-4 text-sage" />
                      ) : (
                        <CopyIcon className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                  <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
                    Slugs are permanent identifiers and can&apos;t
                    be changed after the organization is created.
                  </p>
                </div>

                <div className="min-w-0">
                  <label
                    htmlFor="settings-retention"
                    className="field-label"
                  >
                    Audit &amp; activity retention (days)
                  </label>
                  <input
                    id="settings-retention"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={3650}
                    step={1}
                    value={retentionDays}
                    onChange={(event) => {
                      setRetentionDays(event.target.value);
                      setSaveSuccess(null);
                    }}
                    disabled={!isAdmin || saving}
                    className="field-input mt-1.5 disabled:cursor-not-allowed disabled:opacity-65"
                    required
                  />
                  <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
                    A whole number of days between 1 and 3650.
                    Currently set to {organization.retentionDays}{" "}
                    {organization.retentionDays === 1
                      ? "day"
                      : "days"}.
                  </p>
                </div>

                <div className="min-w-0">
                  <span className="field-label">
                    Created
                  </span>
                  <div className="mt-1.5 flex min-h-[42px] items-center gap-2 rounded-xl border border-border bg-background/55 px-3.5 py-2.5 text-sm text-muted-foreground">
                    <ClockIcon className="h-4 w-4 shrink-0 text-accent" />
                    {formatDate(organization.createdAt)} · last
                    updated {formatDateTime(organization.updatedAt)}
                  </div>
                </div>
              </div>

              {isAdmin ? (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
                  <p className="text-xs text-muted-foreground">
                    {dirty
                      ? "You have unsaved changes."
                      : "Everything is up to date."}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setName(organization.name);
                        setRetentionDays(
                          String(organization.retentionDays)
                        );
                        setSaveError(null);
                        setSaveSuccess(null);
                      }}
                      disabled={!dirty || saving}
                      className="btn-secondary"
                    >
                      Reset
                    </button>
                    <button
                      type="submit"
                      disabled={!dirty || saving}
                      className="btn-primary"
                    >
                      {saving ? (
                        <Spinner className="h-4 w-4" />
                      ) : null}
                      Save changes
                    </button>
                  </div>
                </div>
              ) : null}
            </form>
          </div>
        </section>

        <div className="grid gap-6 lg:grid-cols-2">
          <section className="surface-card min-w-0 overflow-hidden">
            <div className="border-b border-border px-5 py-4 sm:px-6">
              <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
                Appearance
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Choose how DocuTrace looks on this device
              </p>
            </div>

            <div className="px-5 py-5 sm:px-6">
              <div
                className="grid grid-cols-2 gap-3"
                role="group"
                aria-label="Color theme"
              >
                <button
                  type="button"
                  onClick={() => setTheme("light")}
                  aria-pressed={theme === "light"}
                  className={`flex flex-col items-start gap-2 rounded-2xl border p-4 text-left transition ${
                    theme === "light"
                      ? "border-accent bg-accent-soft/50 shadow-[var(--shadow-card)]"
                      : "border-border bg-background/50 hover:border-accent/40"
                  }`}
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-card text-accent">
                    <SunIcon className="h-5 w-5" />
                  </span>
                  <span className="flex w-full items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-foreground">
                      Light
                    </span>
                    {theme === "light" ? (
                      <CheckIcon className="h-4 w-4 text-accent" />
                    ) : null}
                  </span>
                  <span className="text-xs leading-5 text-muted-foreground">
                    Warm parchment surfaces with copper accents.
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setTheme("dark")}
                  aria-pressed={theme === "dark"}
                  className={`flex flex-col items-start gap-2 rounded-2xl border p-4 text-left transition ${
                    theme === "dark"
                      ? "border-accent bg-accent-soft/50 shadow-[var(--shadow-card)]"
                      : "border-border bg-background/50 hover:border-accent/40"
                  }`}
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-card text-accent">
                    <MoonIcon className="h-5 w-5" />
                  </span>
                  <span className="flex w-full items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-foreground">
                      Dark
                    </span>
                    {theme === "dark" ? (
                      <CheckIcon className="h-4 w-4 text-accent" />
                    ) : null}
                  </span>
                  <span className="text-xs leading-5 text-muted-foreground">
                    Deep ink surfaces with brighter contrast.
                  </span>
                </button>
              </div>
              <p className="mt-4 text-xs leading-5 text-muted-foreground">
                Your choice is remembered on this browser. The
                toggle in the top bar switches it just as quickly.
              </p>
            </div>
          </section>

          <section className="surface-card min-w-0 overflow-hidden">
            <div className="border-b border-border px-5 py-4 sm:px-6">
              <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
                Workspace identifiers
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Useful for support requests, integrations, and
                auditing
              </p>
            </div>

            <ul className="divide-y divide-border">
              {[
                {
                  key: "org-id",
                  label: "Organization ID",
                  value: organization.id,
                },
                {
                  key: "slug",
                  label: "Slug",
                  value: organization.slug,
                },
                {
                  key: "retention",
                  label: "Retention window",
                  value: `${organization.retentionDays} ${
                    organization.retentionDays === 1
                      ? "day"
                      : "days"
                  }`,
                },
              ].map((item) => (
                <li
                  key={item.key}
                  className="flex items-center justify-between gap-3 px-5 py-3.5 sm:px-6"
                >
                  <div className="min-w-0">
                    <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                      {item.label}
                    </p>
                    <p
                      className="mt-1 truncate font-mono text-xs text-foreground"
                      title={item.value}
                    >
                      {item.value}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy(item.key, item.value)
                    }
                    aria-label={`Copy ${item.label}`}
                    title={`Copy ${item.label}`}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground"
                  >
                    {copiedKey === item.key ? (
                      <CheckIcon className="h-3.5 w-3.5 text-sage" />
                    ) : (
                      <CopyIcon className="h-3.5 w-3.5" />
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <section className="surface-card min-w-0 overflow-hidden border-red-200/70 dark:border-red-900/50">
          <div className="flex flex-col gap-4 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
                Leave organization
              </h2>
              <p className="mt-1 max-w-xl text-xs leading-5 text-muted-foreground">
                Remove your own membership from{" "}
                <span className="font-medium text-foreground">
                  {organization.name}
                </span>
                . You&apos;ll lose access to its collections,
                documents, and conversations until you&apos;re
                invited again. The last admin can&apos;t leave.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setLeaveError(null);
                setLeaveOpen(true);
              }}
              className="btn-secondary shrink-0 text-red-700 hover:border-red-300 dark:text-red-300"
            >
              <LogOutIcon className="h-4 w-4" />
              Leave organization
            </button>
          </div>
        </section>
      </div>

      <Modal
        open={leaveOpen}
        onClose={() => {
          if (!leaveBusy) {
            setLeaveOpen(false);
            setLeaveError(null);
          }
        }}
        title="Leave this organization?"
        description="You can only rejoin if an admin sends you a new invitation."
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setLeaveOpen(false);
                setLeaveError(null);
              }}
              disabled={leaveBusy}
              className="btn-secondary"
            >
              Stay
            </button>
            <button
              type="button"
              onClick={() => void handleLeave()}
              disabled={leaveBusy}
              className="btn-primary"
              style={{ background: "#b91c1c", color: "#fff" }}
            >
              {leaveBusy ? (
                <Spinner className="h-4 w-4" />
              ) : (
                <LogOutIcon className="h-4 w-4" />
              )}
              Leave organization
            </button>
          </>
        }
      >
        <div className="space-y-4">
          {leaveError ? (
            <InlineAlert>{leaveError}</InlineAlert>
          ) : null}
          <p className="text-sm leading-6 text-muted-foreground">
            You&apos;re about to leave{" "}
            <span className="font-semibold text-foreground">
              {organization.name}
            </span>{" "}
            as{" "}
            <span className="font-semibold text-foreground">
              {membershipRoleLabels[orgRole].toLowerCase()}
            </span>
            .
          </p>
          <div className="rounded-xl border border-border bg-background/55 px-3.5 py-3 text-xs leading-5 text-muted-foreground">
            Documents, conversations, and audit history stay with
            the organization. If you&apos;re the only admin, promote
            another member first.
          </div>
        </div>
      </Modal>
    </div>
  );
}

export default function SettingsPage() {
  const { currentOrgId, current, loading, error } = useOrg();

  return (
    <WorkspaceGate
      loading={loading}
      error={error}
      hasOrg={Boolean(currentOrgId)}
    >
      {currentOrgId ? (
        <SettingsWorkspace
          key={currentOrgId}
          orgId={currentOrgId}
          isAdmin={current?.role === "ORG_ADMIN"}
          orgRole={current?.role ?? "EMPLOYEE"}
        />
      ) : null}
    </WorkspaceGate>
  );
}
