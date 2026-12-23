"use client";

import { useState } from "react";
import Link from "next/link";

import { useAuth } from "@/components/auth-provider";
import {
  ArrowRightIcon,
  MenuIcon,
  XIcon,
} from "@/components/icons";
import { Brand } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";

const navLinks = [
  { href: "#how-it-works", label: "How it works" },
  { href: "#capabilities", label: "Capabilities" },
  { href: "#traceability", label: "Traceability" },
  { href: "#security", label: "Security" },
];

export function SiteHeader() {
  const { status } = useAuth();
  const [open, setOpen] = useState(false);
  const isAuthenticated = status === "authenticated";

  return (
    <header className="sticky top-0 z-50 border-b border-border/70 bg-background/80 backdrop-blur-xl">
      <div className="mx-auto flex h-[72px] w-full max-w-7xl items-center justify-between gap-4 px-5 sm:px-8 lg:px-10">
        <Brand />

        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-1 md:flex"
        >
          {navLinks.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="rounded-full px-3.5 py-2 text-sm text-muted-foreground transition hover:bg-muted hover:text-foreground"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <ThemeToggle />

          <div className="hidden items-center gap-2 sm:flex">
            {isAuthenticated ? (
              <Link
                href="/dashboard"
                className="btn-primary h-10 px-4 text-sm"
              >
                Open workspace
                <ArrowRightIcon className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="btn-ghost h-10 px-3.5 text-sm"
                >
                  Sign in
                </Link>
                <Link
                  href="/register"
                  className="btn-primary h-10 px-4 text-sm"
                >
                  Get started
                  <ArrowRightIcon className="h-4 w-4" />
                </Link>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? "Close menu" : "Open menu"}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-card/80 text-foreground md:hidden"
          >
            {open ? (
              <XIcon className="h-[18px] w-[18px]" />
            ) : (
              <MenuIcon className="h-[18px] w-[18px]" />
            )}
          </button>
        </div>
      </div>

      {open ? (
        <div
          id="mobile-nav"
          className="animate-fade-in border-t border-border/70 bg-background/95 px-5 py-4 backdrop-blur-xl md:hidden"
        >
          <nav
            aria-label="Mobile navigation"
            className="flex flex-col gap-1"
          >
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="rounded-xl px-3 py-2.5 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="mt-4 grid gap-2 border-t border-border/70 pt-4 sm:hidden">
            {isAuthenticated ? (
              <Link
                href="/dashboard"
                onClick={() => setOpen(false)}
                className="btn-primary w-full"
              >
                Open workspace
                <ArrowRightIcon className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link
                  href="/register"
                  onClick={() => setOpen(false)}
                  className="btn-primary w-full"
                >
                  Get started
                  <ArrowRightIcon className="h-4 w-4" />
                </Link>
                <Link
                  href="/login"
                  onClick={() => setOpen(false)}
                  className="btn-secondary w-full"
                >
                  Sign in
                </Link>
              </>
            )}
          </div>
        </div>
      ) : null}
    </header>
  );
}
