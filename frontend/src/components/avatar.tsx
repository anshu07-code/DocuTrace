"use client";

import { useState, type ReactNode } from "react";

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);

  if (parts.length === 0) {
    return "DT";
  }

  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }

  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function Avatar({
  name,
  src,
  className = "h-9 w-9",
  textClassName = "text-xs",
  icon,
  title,
}: {
  name: string;
  src?: string | null;
  className?: string;
  textClassName?: string;
  icon?: ReactNode;
  title?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = Boolean(src) && failedSrc !== src;

  return (
    <span
      title={title ?? name}
      data-user-avatar
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-muted font-semibold text-foreground ${className}`}
    >
      {showImage && src ? (
        // Data URLs are already resized client-side; next/image cannot optimize them.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={`${name}'s profile photo`}
          className="h-full w-full object-cover"
          onError={() => setFailedSrc(src)}
        />
      ) : icon ? (
        icon
      ) : (
        <span
          aria-hidden="true"
          className={`font-mono font-semibold tracking-[-0.04em] ${textClassName}`}
        >
          {getInitials(name)}
        </span>
      )}
    </span>
  );
}
