"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { useOrg } from "@/components/org-provider";
import { CheckIcon, ChevronDownIcon } from "@/components/icons";

function getInitial(name: string): string {
  const trimmed = name.trim();
  return trimmed ? trimmed.slice(0, 1).toUpperCase() : "W";
}

export function OrgSwitcher() {
  const router = useRouter();
  const { organizations, current, select } = useOrg();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    function handlePointerDown(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(
          event.target as Node
        )
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener(
      "mousedown",
      handlePointerDown
    );
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener(
        "mousedown",
        handlePointerDown
      );
      document.removeEventListener(
        "keydown",
        handleKeyDown
      );
    };
  }, [open]);

  if (organizations.length === 0) {
    return (
      <Link
        href="/dashboard"
        className="btn-secondary hidden sm:inline-flex"
      >
        Create workspace
      </Link>
    );
  }

  const currentName =
    current?.organization.name ?? "Select workspace";

  return (
    <div
      ref={containerRef}
      className="relative"
    >
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Switch workspace"
        className="flex max-w-[190px] items-center gap-2 rounded-xl border border-border bg-card px-2.5 py-1.5 text-sm text-foreground transition hover:border-border-strong sm:max-w-[240px]"
      >
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-foreground font-display text-[11px] leading-none text-background">
          {getInitial(currentName)}
        </span>
        <span className="truncate font-medium">
          {currentName}
        </span>
        <ChevronDownIcon
          className={`h-3.5 w-3.5 shrink-0 text-muted-foreground transition ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open ? (
        <div
          role="menu"
          className="animate-fade-in absolute right-0 top-[calc(100%+8px)] z-50 w-72 overflow-hidden rounded-2xl border border-border bg-card shadow-[var(--shadow-lift)]"
        >
          <p className="border-b border-border px-4 py-3 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
            Switch workspace
          </p>

          <div className="max-h-72 overflow-y-auto p-1.5">
            {organizations.map((entry) => {
              const active =
                entry.organization.id ===
                current?.organization.id;

              return (
                <button
                  key={entry.organization.id}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    select(entry.organization.id);
                    setOpen(false);
                    router.push("/dashboard");
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                    active
                      ? "bg-muted"
                      : "hover:bg-muted"
                  }`}
                >
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-semibold ${
                      active
                        ? "bg-foreground text-background"
                        : "border border-border bg-background text-foreground"
                    }`}
                  >
                    {getInitial(entry.organization.name)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-foreground">
                      {entry.organization.name}
                    </span>
                    <span className="mt-0.5 block truncate font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
                      {entry.role.replace("_", " ")}
                      {entry.organization.suspendedAt
                        ? " · Suspended"
                        : ""}
                    </span>
                  </span>
                  {active ? (
                    <CheckIcon className="h-4 w-4 shrink-0 text-accent" />
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="border-t border-border p-1.5">
            <Link
              href="/dashboard"
              onClick={() => setOpen(false)}
              className="block rounded-xl px-3 py-2.5 text-sm text-muted-foreground transition hover:bg-muted hover:text-foreground"
            >
              Manage workspaces
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
