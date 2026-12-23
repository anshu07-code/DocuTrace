"use client";

import { useCallback, useEffect, useState } from "react";

import {
  Badge,
  ErrorBanner,
  InlineAlert,
  Modal,
  PageHeader,
  Skeleton,
  Spinner,
  WorkspaceGate,
  type BadgeTone,
} from "@/components/app-ui";
import {
  ClockIcon,
  MailIcon,
  PlusIcon,
  RefreshIcon,
  ShieldCheckIcon,
  TrashIcon,
  UsersIcon,
} from "@/components/icons";
import { useAuth } from "@/components/auth-provider";
import { useOrg } from "@/components/org-provider";
import { Select } from "@/components/select";
import { apiFetch } from "@/lib/api";
import {
  membershipRoleLabels,
  membershipRoleOptions,
  type InvitationRecord,
  type MembershipRole,
  type OrgMemberRecord,
} from "@/lib/documents";
import {
  errorMessage,
  formatDate,
  formatDateTime,
  formatRelative,
} from "@/lib/format";

function initialsFor(name: string, email: string): string {
  const source = name.trim() || email.trim();
  const parts = source
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2);

  if (parts.length === 0) {
    return "?";
  }

  return parts
    .map((part) => part.slice(0, 1).toUpperCase())
    .join("");
}

function roleTone(role: MembershipRole): BadgeTone {
  if (role === "ORG_ADMIN") {
    return "accent";
  }

  if (role === "MANAGER") {
    return "sage";
  }

  return "neutral";
}

function invitationStatus(invitation: InvitationRecord): {
  label: string;
  tone: BadgeTone;
} {
  if (invitation.acceptedAt) {
    return { label: "Accepted", tone: "sage" };
  }

  if (invitation.revokedAt) {
    return { label: "Revoked", tone: "neutral" };
  }

  if (new Date(invitation.expiresAt).getTime() < Date.now()) {
    return { label: "Expired", tone: "gold" };
  }

  return { label: "Pending", tone: "accent" };
}

function MembersWorkspace({
  orgId,
  isAdmin,
}: {
  orgId: string;
  isAdmin: boolean;
}) {
  const { user } = useAuth();
  const { reload: reloadOrg } = useOrg();

  const [members, setMembers] = useState<OrgMemberRecord[]>([]);
  const [membersLoading, setMembersLoading] = useState(true);
  const [membersError, setMembersError] = useState<string | null>(null);

  const [invitations, setInvitations] = useState<
    InvitationRecord[]
  >([]);
  const [invitationsLoading, setInvitationsLoading] =
    useState(isAdmin);
  const [invitationsError, setInvitationsError] = useState<
    string | null
  >(null);
  const [invitationsDenied, setInvitationsDenied] = useState(false);

  const [reloadKey, setReloadKey] = useState(0);

  const [feedback, setFeedback] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);

  const [updatingUserId, setUpdatingUserId] = useState<
    string | null
  >(null);

  const [removeTarget, setRemoveTarget] =
    useState<OrgMemberRecord | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(
    null
  );

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] =
    useState<MembershipRole>("EMPLOYEE");
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(
    null
  );

  const [revokeTarget, setRevokeTarget] =
    useState<InvitationRecord | null>(null);
  const [revokeBusy, setRevokeBusy] = useState(false);
  const [revokeError, setRevokeError] = useState<string | null>(
    null
  );

  useEffect(() => {
    let active = true;

    void Promise.resolve().then(() => {
      if (active) {
        setMembersLoading(true);
        setMembersError(null);
      }
    });

    apiFetch<{ members: OrgMemberRecord[] }>(
      `/organizations/${orgId}/members`
    )
      .then((result) => {
        if (active) {
          setMembers(result.members);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setMembersError(
            errorMessage(
              err,
              "We couldn't load the members of this organization."
            )
          );
        }
      })
      .finally(() => {
        if (active) {
          setMembersLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [orgId, reloadKey]);

  useEffect(() => {
    if (!isAdmin) {
      void Promise.resolve().then(() => {
        setInvitations([]);
        setInvitationsLoading(false);
        setInvitationsError(null);
        setInvitationsDenied(false);
      });
      return;
    }

    let active = true;

    void Promise.resolve().then(() => {
      if (active) {
        setInvitationsLoading(true);
        setInvitationsError(null);
        setInvitationsDenied(false);
      }
    });

    apiFetch<{ invitations: InvitationRecord[] }>(
      `/organizations/${orgId}/invitations`
    )
      .then((result) => {
        if (active) {
          setInvitations(result.invitations);
        }
      })
      .catch((err: unknown) => {
        if (!active) {
          return;
        }

        setInvitationsDenied(true);
        setInvitationsError(
          errorMessage(
            err,
            "We couldn't load pending invitations."
          )
        );
      })
      .finally(() => {
        if (active) {
          setInvitationsLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [orgId, isAdmin, reloadKey]);

  const refreshAll = useCallback(() => {
    setFeedback(null);
    setReloadKey((value) => value + 1);
  }, []);

  const handleRoleChange = useCallback(
    async (member: OrgMemberRecord, role: MembershipRole) => {
      if (member.role === role) {
        return;
      }

      setFeedback(null);
      setUpdatingUserId(member.userId);

      try {
        await apiFetch(
          `/organizations/${orgId}/members/${member.userId}`,
          {
            method: "PATCH",
            body: { role },
          }
        );

        setMembers((previous) =>
          previous.map((entry) =>
            entry.userId === member.userId
              ? {
                  ...entry,
                  role,
                  updatedAt: new Date().toISOString(),
                }
              : entry
          )
        );

        setFeedback({
          tone: "success",
          message: `${member.user.displayName} is now ${
            role === "ORG_ADMIN"
              ? "an organization admin"
              : `a ${membershipRoleLabels[role].toLowerCase()}`
          }.`,
        });

        reloadOrg();
      } catch (err: unknown) {
        setFeedback({
          tone: "error",
          message: errorMessage(
            err,
            "The member's role couldn't be updated. Please try again."
          ),
        });
      } finally {
        setUpdatingUserId(null);
      }
    },
    [orgId, reloadOrg]
  );

  const handleRemoveMember = useCallback(async () => {
    if (!removeTarget) {
      return;
    }

    setRemoveBusy(true);
    setRemoveError(null);

    try {
      await apiFetch(
        `/organizations/${orgId}/members/${removeTarget.userId}`,
        { method: "DELETE" }
      );

      setMembers((previous) =>
        previous.filter(
          (entry) => entry.userId !== removeTarget.userId
        )
      );
      setFeedback({
        tone: "success",
        message: `${removeTarget.user.displayName} was removed from the organization.`,
      });
      setRemoveTarget(null);
    } catch (err: unknown) {
      setRemoveError(
        errorMessage(
          err,
          "We couldn't remove this member. Please try again."
        )
      );
    } finally {
      setRemoveBusy(false);
    }
  }, [orgId, removeTarget]);

  const openInviteModal = useCallback(() => {
    setInviteEmail("");
    setInviteRole("EMPLOYEE");
    setInviteError(null);
    setInviteOpen(true);
  }, []);

  const handleInvite = useCallback(async () => {
    const trimmedEmail = inviteEmail.trim().toLowerCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setInviteError("Enter a valid email address.");
      return;
    }

    setInviteBusy(true);
    setInviteError(null);

    try {
      const result = await apiFetch<{
        invitation: InvitationRecord;
      }>(`/organizations/${orgId}/invitations`, {
        method: "POST",
        body: { email: trimmedEmail, role: inviteRole },
      });

      setInvitations((previous) => [
        result.invitation,
        ...previous.filter(
          (entry) => entry.id !== result.invitation.id
        ),
      ]);
      setInviteOpen(false);
      setFeedback({
        tone: "success",
        message: `Invitation sent to ${result.invitation.email} as ${membershipRoleLabels[
          result.invitation.role
        ].toLowerCase()}. The link expires on ${formatDate(
          result.invitation.expiresAt
        )}.`,
      });
    } catch (err: unknown) {
      setInviteError(
        errorMessage(
          err,
          "The invitation couldn't be sent. Please try again."
        )
      );
    } finally {
      setInviteBusy(false);
    }
  }, [inviteEmail, inviteRole, orgId]);

  const handleRevoke = useCallback(async () => {
    if (!revokeTarget) {
      return;
    }

    setRevokeBusy(true);
    setRevokeError(null);

    try {
      await apiFetch(
        `/organizations/${orgId}/invitations/${revokeTarget.id}`,
        { method: "DELETE" }
      );

      setInvitations((previous) =>
        previous.map((entry) =>
          entry.id === revokeTarget.id
            ? {
                ...entry,
                revokedAt: new Date().toISOString(),
              }
            : entry
        )
      );
      setFeedback({
        tone: "success",
        message: `The invitation for ${revokeTarget.email} was revoked.`,
      });
      setRevokeTarget(null);
    } catch (err: unknown) {
      setRevokeError(
        errorMessage(
          err,
          "We couldn't revoke this invitation. Please try again."
        )
      );
    } finally {
      setRevokeBusy(false);
    }
  }, [orgId, revokeTarget]);

  const pendingInvitationsCount = invitations.filter(
    (entry) => invitationStatus(entry).label === "Pending"
  ).length;

  return (
    <div>
      <PageHeader
        eyebrow="Governance"
        title="Members"
        description="Manage who can access this organization, what they can do, and who has been invited to join."
        actions={
          <>
            <button
              type="button"
              onClick={refreshAll}
              disabled={membersLoading || invitationsLoading}
              className="btn-secondary"
            >
              <RefreshIcon
                className={`h-4 w-4 ${
                  membersLoading || invitationsLoading
                    ? "animate-spin"
                    : ""
                }`}
              />
              Refresh
            </button>
            {isAdmin ? (
              <button
                type="button"
                onClick={openInviteModal}
                className="btn-primary"
              >
                <PlusIcon className="h-4 w-4" />
                Invite member
              </button>
            ) : null}
          </>
        }
      />

      {!isAdmin ? (
        <div className="mt-6">
          <InlineAlert tone="info">
            You can view the organization directory. Inviting
            people, changing roles, and removing members are
            reserved for organization admins.
          </InlineAlert>
        </div>
      ) : null}

      {feedback ? (
        <div className="mt-6">
          <InlineAlert tone={feedback.tone}>
            {feedback.message}
          </InlineAlert>
        </div>
      ) : null}

      <section className="surface-card mt-6 min-w-0 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-background text-accent">
              <UsersIcon className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
                Organization members
              </h2>
              <p className="text-xs text-muted-foreground">
                {membersLoading && members.length === 0
                  ? "Loading members…"
                  : `${members.length} ${
                      members.length === 1 ? "member" : "members"
                    } with access`}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="accent">Org admins</Badge>
            <Badge tone="sage">Managers</Badge>
            <Badge tone="neutral">Employees</Badge>
          </div>
        </div>

        {membersError ? (
          <div className="p-5">
            <ErrorBanner
              title="Members couldn't be loaded"
              message={membersError}
              onRetry={refreshAll}
            />
          </div>
        ) : membersLoading && members.length === 0 ? (
          <div className="space-y-3 p-5 sm:p-6">
            {[0, 1, 2].map((item) => (
              <div
                key={item}
                className="flex items-center gap-3"
              >
                <Skeleton className="h-10 w-10 rounded-full" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-40" />
                  <Skeleton className="h-3 w-56" />
                </div>
                <Skeleton className="h-9 w-40" />
              </div>
            ))}
          </div>
        ) : members.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-muted-foreground">
            No members found in this organization.
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {members.map((member) => {
              const isSelf = member.userId === user?.id;
              const rowBusy = updatingUserId === member.userId;

              return (
                <li
                  key={member.id}
                  className="flex flex-col gap-4 px-5 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-background font-mono text-[11px] font-semibold text-accent"
                    >
                      {initialsFor(
                        member.user.displayName,
                        member.user.email
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-semibold text-foreground">
                          {member.user.displayName}
                        </p>
                        {isSelf ? (
                          <Badge tone="neutral">You</Badge>
                        ) : null}
                        {!member.user.isActive ? (
                          <Badge tone="danger">Inactive</Badge>
                        ) : null}
                      </div>
                      <p className="truncate text-xs text-muted-foreground">
                        {member.user.email}
                      </p>
                      <p className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        <ClockIcon className="h-3 w-3" />
                        Joined {formatDate(member.createdAt)}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 sm:pl-[52px] lg:pl-0">
                    {isAdmin ? (
                      <>
                        <label className="sr-only" htmlFor={`role-${member.userId}`}>
                          Role for {member.user.displayName}
                        </label>
                        <Select
                          id={`role-${member.userId}`}
                          value={member.role}
                          disabled={rowBusy || isSelf}
                          size="sm"
                          className="w-[190px]"
                          title={
                            isSelf
                              ? "You can't change your own role."
                              : "Change role"
                          }
                          onChange={(next) =>
                            void handleRoleChange(
                              member,
                              next as MembershipRole
                            )
                          }
                          options={membershipRoleOptions.map((role) => ({
                            value: role,
                            label: membershipRoleLabels[role],
                          }))}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setRemoveError(null);
                            setRemoveTarget(member);
                          }}
                          disabled={
                            rowBusy || isSelf || removeBusy
                          }
                          title={
                            isSelf
                              ? "You can't remove yourself. Leave the organization from Settings instead."
                              : `Remove ${member.user.displayName}`
                          }
                          className="btn-ghost px-2.5 py-2 text-xs text-muted-foreground hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:text-red-300"
                        >
                          {rowBusy ? (
                            <Spinner className="h-4 w-4" />
                          ) : (
                            <TrashIcon className="h-4 w-4" />
                          )}
                          Remove
                        </button>
                      </>
                    ) : (
                      <Badge tone={roleTone(member.role)}>
                        {membershipRoleLabels[member.role]}
                      </Badge>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {isAdmin ? (
          <div className="border-t border-border bg-background/40 px-5 py-3 text-[11px] leading-5 text-muted-foreground sm:px-6">
            Role changes take effect immediately. An organization
            must always keep at least one admin.
          </div>
        ) : null}
      </section>

      {isAdmin ? (
        <section className="surface-card mt-6 min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-background text-accent">
                <MailIcon className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
                  Invitations
                </h2>
                <p className="text-xs text-muted-foreground">
                  Pending invites sent to new members of this
                  organization
                </p>
              </div>
            </div>
            {pendingInvitationsCount > 0 ? (
              <Badge tone="accent">
                {pendingInvitationsCount} pending
              </Badge>
            ) : null}
          </div>

          {invitationsLoading && invitations.length === 0 ? (
            <div className="space-y-3 p-5 sm:p-6">
              {[0, 1].map((item) => (
                <div
                  key={item}
                  className="flex items-center gap-3"
                >
                  <Skeleton className="h-10 w-10 rounded-xl" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-3.5 w-48" />
                    <Skeleton className="h-3 w-32" />
                  </div>
                  <Skeleton className="h-8 w-24" />
                </div>
              ))}
            </div>
          ) : invitationsError ? (
            <div className="p-5">
              {invitationsDenied ? (
                <InlineAlert tone="info">
                  {invitationsError}
                </InlineAlert>
              ) : (
                <ErrorBanner
                  title="Invitations couldn't be loaded"
                  message={invitationsError}
                  onRetry={refreshAll}
                />
              )}
            </div>
          ) : invitations.length === 0 ? (
            <div className="flex flex-col items-center px-5 py-10 text-center">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-border bg-background text-accent">
                <MailIcon className="h-5 w-5" />
              </span>
              <p className="mt-3 text-sm font-semibold text-foreground">
                No invitations yet
              </p>
              <p className="mt-1 max-w-sm text-xs leading-5 text-muted-foreground">
                Invite a colleague by email and choose the role
                they should start with. They&apos;ll get a secure
                link to accept.
              </p>
              <button
                type="button"
                onClick={openInviteModal}
                className="btn-secondary mt-4"
              >
                <PlusIcon className="h-4 w-4" />
                Send an invitation
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {invitations.map((invitation) => {
                const status = invitationStatus(invitation);
                const canRevoke = status.label === "Pending";

                return (
                  <li
                    key={invitation.id}
                    className="flex flex-col gap-3 px-5 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-background text-accent">
                        <MailIcon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-sm font-semibold text-foreground">
                            {invitation.email}
                          </p>
                          <Badge tone={status.tone}>
                            {status.label}
                          </Badge>
                          <Badge
                            tone={roleTone(invitation.role)}
                          >
                            {membershipRoleLabels[invitation.role]}
                          </Badge>
                        </div>
                        <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
                          Sent{" "}
                          {formatRelative(invitation.createdAt)} ·
                          expires{" "}
                          {formatDateTime(invitation.expiresAt)}
                          {invitation.acceptedAt
                            ? ` · accepted ${formatDate(
                                invitation.acceptedAt
                              )}`
                            : ""}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2 sm:pl-[52px] lg:pl-0">
                      {canRevoke ? (
                        <button
                          type="button"
                          onClick={() => {
                            setRevokeError(null);
                            setRevokeTarget(invitation);
                          }}
                          disabled={revokeBusy}
                          className="btn-ghost px-3 py-2 text-xs text-muted-foreground hover:text-red-700 dark:hover:text-red-300"
                        >
                          <TrashIcon className="h-4 w-4" />
                          Revoke
                        </button>
                      ) : (
                        <span className="text-[11px] text-muted-foreground">
                          {status.label === "Accepted"
                            ? "Already joined"
                            : status.label === "Revoked"
                              ? "No longer valid"
                              : "Expired"}
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ) : null}

      <Modal
        open={removeTarget !== null}
        onClose={() => {
          if (!removeBusy) {
            setRemoveTarget(null);
            setRemoveError(null);
          }
        }}
        title="Remove member"
        description="This immediately revokes their access to this organization."
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setRemoveTarget(null);
                setRemoveError(null);
              }}
              disabled={removeBusy}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleRemoveMember()}
              disabled={removeBusy}
              className="btn-primary"
              style={{ background: "#b91c1c", color: "#fff" }}
            >
              {removeBusy ? (
                <Spinner className="h-4 w-4" />
              ) : (
                <TrashIcon className="h-4 w-4" />
              )}
              Remove member
            </button>
          </>
        }
      >
        {removeTarget ? (
          <div className="space-y-4">
            {removeError ? (
              <InlineAlert>{removeError}</InlineAlert>
            ) : null}
            <p className="text-sm leading-6 text-muted-foreground">
              <span className="font-semibold text-foreground">
                {removeTarget.user.displayName}
              </span>{" "}
              ({removeTarget.user.email}) will lose access to this
              organization&apos;s collections, documents, and
              conversations. They can be invited again later.
            </p>
            <div className="rounded-xl border border-border bg-background/55 px-3.5 py-3 text-xs leading-5 text-muted-foreground">
              <ShieldCheckIcon className="mr-1.5 inline h-3.5 w-3.5 text-accent" />
              Documents they uploaded stay in the workspace.
              Organization admins cannot remove the last admin.
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={inviteOpen}
        onClose={() => {
          if (!inviteBusy) {
            setInviteOpen(false);
            setInviteError(null);
          }
        }}
        title="Invite a member"
        description="They'll receive an email with a secure link to join this organization."
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setInviteOpen(false);
                setInviteError(null);
              }}
              disabled={inviteBusy}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleInvite()}
              disabled={inviteBusy}
              className="btn-primary"
            >
              {inviteBusy ? (
                <Spinner className="h-4 w-4" />
              ) : (
                <MailIcon className="h-4 w-4" />
              )}
              Send invitation
            </button>
          </>
        }
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void handleInvite();
          }}
        >
          {inviteError ? (
            <InlineAlert>{inviteError}</InlineAlert>
          ) : null}
          <div>
            <label
              htmlFor="invite-email"
              className="field-label"
            >
              Email address
            </label>
            <input
              id="invite-email"
              type="email"
              autoComplete="off"
              value={inviteEmail}
              onChange={(event) =>
                setInviteEmail(event.target.value)
              }
              placeholder="colleague@company.com"
              className="field-input mt-1.5"
              disabled={inviteBusy}
              required
            />
          </div>
          <div>
            <label
              htmlFor="invite-role"
              className="field-label"
            >
              Starting role
            </label>
            <Select
              id="invite-role"
              value={inviteRole}
              onChange={(next) =>
                setInviteRole(next as MembershipRole)
              }
              className="mt-1.5"
              disabled={inviteBusy}
              options={membershipRoleOptions.map((role) => ({
                value: role,
                label: membershipRoleLabels[role],
              }))}
            />
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              {inviteRole === "ORG_ADMIN"
                ? "Admins manage members, settings, audits, and every collection and document."
                : inviteRole === "MANAGER"
                  ? "Managers upload and manage documents in the collections they create."
                  : "Employees can search and ask questions across the documents they can access."}
            </p>
          </div>
          <button
            type="submit"
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
          >
            Submit invitation
          </button>
        </form>
      </Modal>

      <Modal
        open={revokeTarget !== null}
        onClose={() => {
          if (!revokeBusy) {
            setRevokeTarget(null);
            setRevokeError(null);
          }
        }}
        title="Revoke invitation"
        description="The acceptance link in this invitation will stop working immediately."
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setRevokeTarget(null);
                setRevokeError(null);
              }}
              disabled={revokeBusy}
              className="btn-secondary"
            >
              Keep invitation
            </button>
            <button
              type="button"
              onClick={() => void handleRevoke()}
              disabled={revokeBusy}
              className="btn-primary"
              style={{ background: "#b91c1c", color: "#fff" }}
            >
              {revokeBusy ? (
                <Spinner className="h-4 w-4" />
              ) : (
                <TrashIcon className="h-4 w-4" />
              )}
              Revoke invitation
            </button>
          </>
        }
      >
        {revokeTarget ? (
          <div className="space-y-4">
            {revokeError ? (
              <InlineAlert>{revokeError}</InlineAlert>
            ) : null}
            <p className="text-sm leading-6 text-muted-foreground">
              Revoke the pending invitation for{" "}
              <span className="font-semibold text-foreground">
                {revokeTarget.email}
              </span>
              ? You can always send a fresh invitation later.
            </p>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

export default function MembersPage() {
  const { currentOrgId, current, loading, error } = useOrg();

  return (
    <WorkspaceGate
      loading={loading}
      error={error}
      hasOrg={Boolean(currentOrgId)}
    >
      {currentOrgId ? (
        <MembersWorkspace
          key={currentOrgId}
          orgId={currentOrgId}
          isAdmin={current?.role === "ORG_ADMIN"}
        />
      ) : null}
    </WorkspaceGate>
  );
}
