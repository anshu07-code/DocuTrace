"use client";

import { MoonIcon, SunIcon } from "@/components/icons";
import { useTheme } from "@/components/theme-provider";

export function ThemeToggle({
  className = "",
}: {
  className?: string;
}) {
  const { theme, toggleTheme } = useTheme();
  const nextLabel =
    theme === "dark"
      ? "Switch to light mode"
      : "Switch to dark mode";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={nextLabel}
      title={nextLabel}
      className={`inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-card/80 text-foreground shadow-sm backdrop-blur transition hover:border-border-strong hover:bg-muted focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/20 ${className}`}
    >
      <MoonIcon className="h-[17px] w-[17px] dark:hidden" />
      <SunIcon className="hidden h-[17px] w-[17px] dark:block" />
    </button>
  );
}
