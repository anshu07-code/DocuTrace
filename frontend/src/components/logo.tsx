import Link from "next/link";

export function BrandMark({
  className = "h-9 w-9",
  inverted = false,
}: {
  className?: string;
  inverted?: boolean;
}) {
  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[11px] shadow-sm ${
        inverted
          ? "bg-panel-foreground text-panel"
          : "bg-foreground text-background"
      } ${className}`}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className="h-[58%] w-[58%]"
        aria-hidden="true"
      >
        <path
          d="M7 3.75h6.4L17.25 7.6v12.65H7a1.5 1.5 0 0 1-1.5-1.5V5.25A1.5 1.5 0 0 1 7 3.75Z"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M13.2 3.9v3.9h3.85M8.75 11.4h5.5M8.75 14.5h4"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M8.75 17.6h3"
          stroke="var(--accent)"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      </svg>
      <span
        className={`absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full ${
          inverted ? "bg-panel-accent" : "bg-accent"
        }`}
      />
    </span>
  );
}

export function Brand({
  href = "/",
  compact = false,
  inverted = false,
  className = "",
}: {
  href?: string;
  compact?: boolean;
  inverted?: boolean;
  className?: string;
}) {
  return (
    <Link
      href={href}
      aria-label="DocuTrace home"
      className={`group inline-flex items-center gap-2.5 rounded-lg ${className}`}
    >
      <BrandMark
        inverted={inverted}
        className="h-9 w-9 transition-transform duration-300 group-hover:-rotate-3"
      />
      {!compact ? (
        <span
          className={`text-[15px] font-semibold tracking-[-0.03em] ${
            inverted ? "text-panel-foreground" : "text-foreground"
          }`}
        >
          Docu
          <span
            className={
              inverted ? "text-panel-muted" : "text-muted-foreground"
            }
          >
            Trace
          </span>
        </span>
      ) : null}
    </Link>
  );
}
