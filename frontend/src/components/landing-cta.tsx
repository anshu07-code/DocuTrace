"use client";

import Link from "next/link";

import { useAuth } from "@/components/auth-provider";
import { ArrowRightIcon } from "@/components/icons";

export function LandingPrimaryCta({
  className = "",
}: {
  className?: string;
}) {
  const { status } = useAuth();
  const isAuthenticated = status === "authenticated";

  return (
    <Link
      href={isAuthenticated ? "/dashboard" : "/register"}
      className={`btn-primary ${className}`}
    >
      {isAuthenticated ? "Open workspace" : "Create your account"}
      <ArrowRightIcon className="h-4 w-4" />
    </Link>
  );
}
