"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";

import { AppShell } from "@/components/app-shell";
import { useAuth } from "@/components/auth-provider";
import { LoaderIcon } from "@/components/icons";
import { BrandMark } from "@/components/logo";

function SessionSplash({
  redirecting = false,
}: {
  redirecting?: boolean;
}) {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-5 text-foreground">
      <div className="bg-grid-soft pointer-events-none absolute inset-0 opacity-70 [mask-image:radial-gradient(ellipse_at_center,black_10%,transparent_70%)]" />
      <div className="pointer-events-none absolute left-1/2 top-1/2 h-72 w-72 -translate-x-1/2 -translate-y-1/2 animate-pulse-soft rounded-full bg-accent/10 blur-3xl" />

      <div className="relative flex flex-col items-center text-center">
        <BrandMark className="h-12 w-12" />
        <p className="mt-5 text-sm font-medium text-foreground">
          {redirecting
            ? "Redirecting to sign in"
            : "Restoring your workspace"}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          {redirecting
            ? "Your session has ended."
            : "Checking your session securely…"}
        </p>
        <LoaderIcon className="mt-5 h-4 w-4 animate-spin text-accent" />
      </div>
    </div>
  );
}

export default function AppLayout({
  children,
}: {
  children: ReactNode;
}) {
  const router = useRouter();
  const { user, status } = useAuth();

  useEffect(() => {
    if (status === "guest") {
      router.replace("/login");
    }
  }, [status, router]);

  if (status === "loading") {
    return <SessionSplash />;
  }

  if (status !== "authenticated" || !user) {
    return <SessionSplash redirecting />;
  }

  return <AppShell>{children}</AppShell>;
}
