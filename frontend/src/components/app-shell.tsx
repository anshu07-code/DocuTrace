"use client";

import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

import { Avatar } from "@/components/avatar";
import { useAuth } from "@/components/auth-provider";
import {
  ActivityIcon,
  BarChartIcon,
  ChevronRightIcon,
  FileTextIcon,
  FolderIcon,
  LayoutDashboardIcon,
  LogOutIcon,
  MenuIcon,
  MessageSquareIcon,
  ScrollTextIcon,
  SearchIcon,
  SettingsIcon,
  UsersIcon,
  XIcon,
} from "@/components/icons";
import { Brand } from "@/components/logo";
import { OrgSwitcher } from "@/components/org-switcher";
import { useOrg } from "@/components/org-provider";
import { ThemeToggle } from "@/components/theme-toggle";

type NavItem = {
  label: string;
  href: string;
  icon: typeof LayoutDashboardIcon;
  exact?: boolean;
};

const navGroups: Array<{ label: string; items: NavItem[] }> = [
  {
    label: "Overview",
    items: [
      {
        label: "Dashboard",
        href: "/dashboard",
        icon: LayoutDashboardIcon,
        exact: true,
      },
    ],
  },
  {
    label: "Library",
    items: [
      { label: "Documents", href: "/documents", icon: FileTextIcon },
      { label: "Collections", href: "/collections", icon: FolderIcon },
    ],
  },
  {
    label: "Intelligence",
    items: [
      { label: "Search", href: "/search", icon: SearchIcon },
      { label: "Chat", href: "/chat", icon: MessageSquareIcon },
    ],
  },
  {
    label: "Governance",
    items: [
      { label: "Insights", href: "/insights", icon: BarChartIcon },
      { label: "Members", href: "/members", icon: UsersIcon },
      { label: "Audit log", href: "/audit-log", icon: ScrollTextIcon },
    ],
  },
];

const pageTitleRules: Array<{
  match: (pathname: string) => boolean;
  title: string;
}> = [
  { match: (p) => p === "/dashboard", title: "Overview" },
  { match: (p) => p === "/documents", title: "Documents" },
  {
    match: (p) =>
      p.startsWith("/documents/") && p !== "/documents/upload",
    title: "Document detail",
  },
  { match: (p) => p.startsWith("/documents/upload"), title: "Upload document" },
  { match: (p) => p.startsWith("/collections"), title: "Collections" },
  { match: (p) => p.startsWith("/search"), title: "Search" },
  { match: (p) => p.startsWith("/chat"), title: "Chat" },
  { match: (p) => p.startsWith("/insights"), title: "Insights" },
  { match: (p) => p.startsWith("/members"), title: "Members" },
  { match: (p) => p.startsWith("/audit-log"), title: "Audit log" },
  { match: (p) => p.startsWith("/settings"), title: "Settings" },
];

const SIDEBAR_STORAGE_KEY = "docutrace-sidebar-collapsed";

function getPageTitle(pathname: string): string {
  const rule = pageTitleRules.find((entry) => entry.match(pathname));

  if (rule) {
    return rule.title;
  }

  const segment = pathname.split("/").filter(Boolean).pop() ?? "";

  if (!segment) {
    return "Overview";
  }

  return segment
    .replace(/-/g, " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function isActive(pathname: string, item: NavItem): boolean {
  if (item.exact) {
    return pathname === item.href;
  }

  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

function getOrgInitial(name: string): string {
  const trimmed = name.trim();
  return trimmed ? trimmed.slice(0, 1).toUpperCase() : "W";
}

function ChatWorkspaceBubble({
  onOpenNavigation,
}: {
  onOpenNavigation: () => void;
}) {
  const { current } = useOrg();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const organizationName =
    current?.organization.name ?? "Workspace";

  useEffect(() => {
    if (!open) {
      return;
    }

    function handlePointerDown(event: PointerEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener(
        "pointerdown",
        handlePointerDown
      );
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div
      ref={containerRef}
      data-chat-bubble
      className="fixed right-3 top-2.5 z-40 sm:right-4 sm:top-3"
    >
      <div className="relative flex flex-col items-end">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-label="Workspace and appearance"
          aria-haspopup="dialog"
          aria-expanded={open}
          title="Workspace and appearance"
          className={`flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card/85 shadow-[var(--shadow-card)] backdrop-blur-xl transition hover:border-accent/40 hover:bg-card ${
            open ? "ring-2 ring-accent/25" : ""
          }`}
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-foreground font-display text-[11px] leading-none text-background">
            {getOrgInitial(organizationName)}
          </span>
        </button>

        {open ? (
          <div
            data-chat-bubble-panel
            role="dialog"
            aria-label="Workspace and appearance"
            className="animate-fade-in absolute right-0 top-[calc(100%+8px)] z-50 flex w-max max-w-[calc(100vw-1.5rem)] flex-wrap items-center justify-end gap-2 rounded-2xl border border-border bg-card/95 p-1.5 shadow-[var(--shadow-lift)] backdrop-blur-xl"
          >
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenNavigation();
              }}
              aria-label="Open navigation"
              title="Open navigation"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-background/70 text-foreground transition hover:bg-muted lg:hidden"
            >
              <MenuIcon className="h-4 w-4" />
            </button>
            <OrgSwitcher />
            <ThemeToggle />
          </div>
        ) : null}
      </div>
    </div>
  );
}

function NavLink({
  item,
  pathname,
  collapsed = false,
  onNavigate,
  onChatClick,
}: {
  item: NavItem;
  pathname: string;
  collapsed?: boolean;
  onNavigate?: () => void;
  onChatClick?: () => void;
}) {
  const Icon = item.icon;
  const active = isActive(pathname, item);

  return (
    <Link
      href={item.href}
      onClick={() => {
        if (item.href === "/chat") {
          onChatClick?.();
        }
        onNavigate?.();
      }}
      aria-label={collapsed ? item.label : undefined}
      title={collapsed ? item.label : undefined}
      aria-current={active ? "page" : undefined}
      className={`group relative flex items-center rounded-xl text-sm transition ${
        collapsed
          ? "mx-auto h-11 w-11 justify-center"
          : "gap-2.5 px-3 py-2.5"
      } ${
        active
          ? "bg-foreground font-medium text-background shadow-sm"
          : "text-muted-foreground hover:bg-muted hover:text-foreground"
      }`}
    >
      <Icon
        className={`shrink-0 transition-transform duration-200 group-hover:scale-105 ${
          collapsed ? "h-[18px] w-[18px]" : "h-[17px] w-[17px]"
        }`}
      />
      {!collapsed ? <span className="truncate">{item.label}</span> : null}
    </Link>
  );
}

function SidebarContent({
  collapsed = false,
  onNavigate,
  onChatClick,
}: {
  collapsed?: boolean;
  onNavigate?: () => void;
  onChatClick?: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();

  async function handleLogout() {
    await logout();
    onNavigate?.();
    router.replace("/login");
  }

  const settingsItem: NavItem = {
    label: "Settings",
    href: "/settings",
    icon: SettingsIcon,
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div
        className={`flex items-center ${
          collapsed ? "justify-center px-2 py-5" : "px-5 py-5"
        }`}
      >
        <Brand href="/dashboard" compact={collapsed} />
      </div>

      <div
        className={`min-h-0 flex-1 overflow-y-auto pb-4 ${
          collapsed ? "px-2.5" : "px-3"
        }`}
      >
        <nav
          aria-label="Workspace navigation"
          className={collapsed ? "space-y-3" : "space-y-5"}
        >
          {navGroups.map((group, groupIndex) => (
            <div key={group.label}>
              {!collapsed ? (
                <p className="px-3 pb-2 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-muted-foreground/80">
                  {group.label}
                </p>
              ) : groupIndex > 0 ? (
                <div className="mx-auto mb-3 h-px w-7 bg-border" />
              ) : null}
              <div className="space-y-0.5">
                {group.items.map((item) => (
                  <NavLink
                    key={item.label}
                    item={item}
                    pathname={pathname}
                    collapsed={collapsed}
                    onNavigate={onNavigate}
                    onChatClick={onChatClick}
                  />
                ))}
              </div>
            </div>
          ))}

          <div
            className={`border-t border-border ${
              collapsed ? "mx-auto w-8 pt-3" : "pt-4"
            }`}
          >
            <NavLink
              item={settingsItem}
              pathname={pathname}
              collapsed={collapsed}
              onNavigate={onNavigate}
              onChatClick={onChatClick}
            />
          </div>
        </nav>

        {!collapsed ? (
          <div className="mt-6 rounded-2xl border border-border bg-background/60 p-4">
            <div className="flex items-center gap-2">
              <ActivityIcon className="h-4 w-4 text-accent" />
              <p className="text-xs font-medium text-foreground">
                Traceable by default
              </p>
            </div>
            <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
              Every answer carries its source. Every action
              leaves an audit event.
            </p>
          </div>
        ) : null}
      </div>

      {user ? (
        <div
          className={`border-t border-border ${
            collapsed ? "p-2.5" : "p-3"
          }`}
        >
          {collapsed ? (
            <div className="flex flex-col items-center gap-1.5">
              <Avatar
                name={user.displayName}
                src={user.avatarUrl}
                className="h-9 w-9"
                textClassName="text-xs"
                title={`${user.displayName} · ${user.email}`}
              />
              <button
                type="button"
                onClick={handleLogout}
                aria-label="Sign out"
                title="Sign out"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground"
              >
                <LogOutIcon className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-3 rounded-xl px-2 py-2">
              <Avatar
                name={user.displayName}
                src={user.avatarUrl}
                className="h-9 w-9"
                textClassName="text-xs"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground">
                  {user.displayName}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {user.email}
                </p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                aria-label="Sign out"
                title="Sign out"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground"
              >
                <LogOutIcon className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { current } = useOrg();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [headerMerged, setHeaderMerged] = useState(false);
  const previousPathRef = useRef<string | null>(null);
  const isChat = pathname.startsWith("/chat");

  function updateCollapsed(next: boolean) {
    setCollapsed(next);

    try {
      window.localStorage.setItem(
        SIDEBAR_STORAGE_KEY,
        next ? "1" : "0"
      );
    } catch {
      // Storage can be unavailable in private contexts.
    }
  }

  useEffect(() => {
    let active = true;

    void Promise.resolve().then(() => {
      if (!active) {
        return;
      }

      try {
        const stored = window.localStorage.getItem(
          SIDEBAR_STORAGE_KEY
        );

        if (stored === "1") {
          setCollapsed(true);
        }
      } catch {
        // Keep the expanded sidebar if storage is unavailable.
      }
    });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const previousPath = previousPathRef.current;
    previousPathRef.current = pathname;

    if (pathname.startsWith("/chat")) {
      if (previousPath === pathname) {
        return;
      }

      void Promise.resolve().then(() => {
        setCollapsed(true);

        try {
          window.localStorage.setItem(SIDEBAR_STORAGE_KEY, "1");
        } catch {
          // Storage can be unavailable in private contexts.
        }
      });
    } else if (previousPath !== null && previousPath !== pathname) {
      void Promise.resolve().then(() => {
        setHeaderMerged(false);
      });
    }
  }, [pathname]);

  useEffect(() => {
    const handleHeaderVisibility = (event: Event) => {
      const detail = (
        event as CustomEvent<{ visible?: boolean }>
      ).detail;

      if (detail && typeof detail.visible === "boolean") {
        setHeaderMerged(!detail.visible);
      }
    };

    window.addEventListener(
      "docutrace:page-header-visibility",
      handleHeaderVisibility
    );

    return () =>
      window.removeEventListener(
        "docutrace:page-header-visibility",
        handleHeaderVisibility
      );
  }, []);

  useEffect(() => {
    if (!mobileOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileOpen]);

  const title = getPageTitle(pathname);
  const merged = isChat ? true : headerMerged;
  const orgName = current?.organization.name ?? "Workspace";

  return (
    <div className="min-h-screen bg-background text-foreground">
      <aside
        data-app-sidebar
        className={`fixed inset-y-0 left-0 z-40 hidden border-r border-border bg-card/70 backdrop-blur-xl transition-[width] duration-300 ease-out lg:block ${
          collapsed ? "w-[4.75rem]" : "w-64"
        }`}
      >
        <SidebarContent
          collapsed={collapsed}
          onChatClick={() => updateCollapsed(true)}
        />
        <button
          type="button"
          onClick={() => updateCollapsed(!collapsed)}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="absolute -right-3 top-7 z-10 hidden h-6 w-6 items-center justify-center rounded-full border border-border bg-card text-muted-foreground shadow-sm transition hover:border-border-strong hover:text-foreground lg:inline-flex"
        >
          <ChevronRightIcon
            className={`h-3.5 w-3.5 transition-transform duration-300 ${
              collapsed ? "" : "rotate-180"
            }`}
          />
        </button>
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
            className="animate-fade-in absolute inset-0 bg-black/50 backdrop-blur-sm"
          />
          <aside className="animate-slide-in absolute inset-y-0 left-0 flex w-[84%] max-w-xs flex-col border-r border-border bg-card shadow-2xl">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation"
              className="absolute right-3 top-4 z-10 inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-background/80 text-foreground"
            >
              <XIcon className="h-4 w-4" />
            </button>
            <SidebarContent
              onNavigate={() => setMobileOpen(false)}
              onChatClick={() => updateCollapsed(true)}
            />
          </aside>
        </div>
      ) : null}

      <div
        className={`flex min-w-0 flex-col transition-[padding] duration-300 ease-out ${
          isChat ? "h-dvh" : "min-h-screen"
        } ${collapsed ? "lg:pl-[4.75rem]" : "lg:pl-64"}`}
      >
        {!isChat ? (
          <header
            data-shell-header
            data-shell-merged={merged ? "true" : "false"}
            className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-border bg-background/80 px-4 backdrop-blur-xl sm:px-6 lg:px-8"
          >
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-card/80 text-foreground lg:hidden"
              >
                <MenuIcon className="h-[18px] w-[18px]" />
              </button>
              <div className="relative flex h-10 min-w-0 flex-col justify-center">
                <p
                  data-shell-org
                  className={`truncate font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground transition-transform duration-300 ease-out ${
                    merged ? "translate-y-0" : "translate-y-[8px]"
                  }`}
                >
                  {orgName}
                </p>
                <p
                  data-shell-title
                  aria-hidden={!merged}
                  className={`truncate text-sm font-medium text-foreground transition-all duration-300 ease-out ${
                    merged
                      ? "translate-y-0 opacity-100"
                      : "pointer-events-none -translate-y-0.5 opacity-0"
                  }`}
                >
                  {title}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <OrgSwitcher />
              <ThemeToggle />
            </div>
          </header>
        ) : null}

        {isChat ? (
          <ChatWorkspaceBubble
            onOpenNavigation={() => setMobileOpen(true)}
          />
        ) : null}

        <main
          className={
            isChat
              ? "flex min-h-0 w-full flex-1 flex-col overflow-hidden"
              : "mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-9"
          }
        >
          {children}
        </main>
      </div>
    </div>
  );
}
