import { ApiError } from "@/lib/api";

export function formatDate(
  value?: string | null,
  options?: Intl.DateTimeFormatOptions
): string {
  if (!value) {
    return "—";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat(
    "en",
    options ?? { month: "short", day: "numeric", year: "numeric" }
  ).format(date);
}

export function formatDateTime(value?: string | null): string {
  if (!value) {
    return "—";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function formatTime(value?: string | null): string {
  if (!value) {
    return "—";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat("en", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function formatRelative(value?: string | null): string {
  if (!value) {
    return "—";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  const diffSeconds = Math.round((Date.now() - date.getTime()) / 1000);
  const abs = Math.abs(diffSeconds);

  if (abs < 45) {
    return diffSeconds >= 0 ? "just now" : "in a moment";
  }

  const formatter = new Intl.RelativeTimeFormat("en", {
    numeric: "auto",
  });

  if (abs < 3600) {
    return formatter.format(-Math.round(diffSeconds / 60), "minute");
  }

  if (abs < 86400) {
    return formatter.format(-Math.round(diffSeconds / 3600), "hour");
  }

  if (abs < 86400 * 30) {
    return formatter.format(-Math.round(diffSeconds / 86400), "day");
  }

  return formatDate(value);
}

export function formatBytes(bytes?: number | null): string {
  if (bytes === null || bytes === undefined || Number.isNaN(bytes)) {
    return "—";
  }

  if (bytes < 1024) {
    return `${bytes} B`;
  }

  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unitIndex = 0;

  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }

  return `${value >= 10 ? value.toFixed(0) : value.toFixed(1)} ${units[unitIndex]}`;
}

export function formatNumber(
  value?: number | null,
  maximumFractionDigits = 0
): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "—";
  }

  return new Intl.NumberFormat("en", {
    maximumFractionDigits,
  }).format(value);
}

export function formatPercent(
  value?: number | null,
  maximumFractionDigits = 0
): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "—";
  }

  return `${value.toFixed(maximumFractionDigits)}%`;
}

export function formatUsd(value?: number | null): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "—";
  }

  if (value > 0 && value < 0.01) {
    return `$${value.toFixed(4)}`;
  }

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: value >= 100 ? 0 : 2,
  }).format(value);
}

export function formatMs(value?: number | null): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "—";
  }

  if (value >= 1000) {
    return `${(value / 1000).toFixed(value >= 10000 ? 1 : 2)} s`;
  }

  return `${Math.round(value)} ms`;
}

export function errorMessage(
  err: unknown,
  fallback: string
): string {
  if (err instanceof ApiError) {
    return err.message || fallback;
  }

  if (err instanceof Error && err.message) {
    return err.message;
  }

  return fallback;
}

export function titleCase(value: string): string {
  return value
    .toLowerCase()
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map(
      (part) => part.slice(0, 1).toUpperCase() + part.slice(1)
    )
    .join(" ");
}
