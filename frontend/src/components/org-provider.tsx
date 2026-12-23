"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { useAuth } from "@/components/auth-provider";
import { apiFetch } from "@/lib/api";

export type MembershipRole = "ORG_ADMIN" | "MANAGER" | "EMPLOYEE";

export type OrganizationMembership = {
  role: MembershipRole;
  organization: {
    id: string;
    name: string;
    slug: string;
    suspendedAt: string | null;
  };
};

type OrgContextValue = {
  organizations: OrganizationMembership[];
  current: OrganizationMembership | null;
  currentOrgId: string | null;
  loading: boolean;
  error: string | null;
  select: (orgId: string) => void;
  reload: () => void;
};

const STORAGE_KEY = "docutrace-org";

const OrgContext = createContext<OrgContextValue | null>(null);

function readStoredOrg(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStoredOrg(orgId: string | null): void {
  try {
    if (orgId === null) {
      window.localStorage.removeItem(STORAGE_KEY);
    } else {
      window.localStorage.setItem(STORAGE_KEY, orgId);
    }
  } catch {
    // Storage can be blocked; selection just won't persist.
  }
}

export function OrgProvider({
  children,
}: {
  children: ReactNode;
}) {
  const { status } = useAuth();

  const [organizations, setOrganizations] = useState<
    OrganizationMembership[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currentOrgId, setCurrentOrgId] = useState<
    string | null
  >(null);
  const [reloadKey, setReloadKey] = useState(0);

  const authenticated = status === "authenticated";

  useEffect(() => {
    let active = true;

    if (!authenticated) {
      // Defer to a microtask so the effect body itself performs
      // no synchronous state updates.
      void Promise.resolve().then(() => {
        if (!active) {
          return;
        }

        setOrganizations([]);
        setCurrentOrgId(null);
        setError(null);
        setLoading(false);
      });

      return () => {
        active = false;
      };
    }

    void Promise.resolve().then(() => {
      if (active) {
        setLoading(true);
      }
    });

    apiFetch<{ organizations: OrganizationMembership[] }>(
      "/organizations"
    )
      .then((result) => {
        if (!active) {
          return;
        }

        setOrganizations(result.organizations);
        setError(null);

        const stored = readStoredOrg();
        const stillVisible = result.organizations.some(
          (entry) => entry.organization.id === stored
        );

        if (stillVisible && stored) {
          setCurrentOrgId(stored);
        } else {
          const first = result.organizations[0];
          const next = first
            ? first.organization.id
            : null;
          setCurrentOrgId(next);
          writeStoredOrg(next);
        }
      })
      .catch((err: unknown) => {
        if (!active) {
          return;
        }

        setError(
          err instanceof Error
            ? err.message
            : "We couldn't load your organizations."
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
  }, [authenticated, reloadKey]);

  const select = useCallback((orgId: string) => {
    setCurrentOrgId(orgId);
    writeStoredOrg(orgId);
  }, []);

  const reload = useCallback(() => {
    setReloadKey((value) => value + 1);
  }, []);

  const current = useMemo(
    () =>
      organizations.find(
        (entry) => entry.organization.id === currentOrgId
      ) ?? null,
    [organizations, currentOrgId]
  );

  const value = useMemo<OrgContextValue>(
    () => ({
      organizations,
      current,
      currentOrgId,
      loading,
      error,
      select,
      reload,
    }),
    [
      organizations,
      current,
      currentOrgId,
      loading,
      error,
      select,
      reload,
    ]
  );

  return (
    <OrgContext.Provider value={value}>
      {children}
    </OrgContext.Provider>
  );
}

export function useOrg(): OrgContextValue {
  const context = useContext(OrgContext);

  if (!context) {
    throw new Error("useOrg must be used inside OrgProvider");
  }

  return context;
}
