"use client";

import { useId, useState } from "react";

export type CollectionPieDatum = {
  label: string;
  value: number;
  tooltip?: string;
};

const SLICE_FILLS = [
  "var(--accent)",
  "var(--sage)",
  "var(--gold)",
  "color-mix(in srgb, var(--accent) 50%, var(--sage))",
  "color-mix(in srgb, var(--gold) 55%, var(--accent))",
  "color-mix(in srgb, var(--sage) 50%, var(--gold))",
  "var(--muted-foreground)",
];

const PIE_CENTER = 110;
const PIE_RADIUS = 96;

function pointOnPie(angle: number, radius: number): [number, number] {
  return [
    PIE_CENTER + radius * Math.cos(angle),
    PIE_CENTER + radius * Math.sin(angle),
  ];
}

function pieWedgePath(startAngle: number, endAngle: number): string {
  const sweep = endAngle - startAngle;

  if (sweep >= Math.PI * 2 - 0.0001) {
    const top = pointOnPie(-Math.PI / 2, PIE_RADIUS);
    const bottom = pointOnPie(Math.PI / 2, PIE_RADIUS);

    return [
      `M ${top[0]} ${top[1]}`,
      `A ${PIE_RADIUS} ${PIE_RADIUS} 0 1 1 ${bottom[0]} ${bottom[1]}`,
      `A ${PIE_RADIUS} ${PIE_RADIUS} 0 1 1 ${top[0]} ${top[1]}`,
      "Z",
    ].join(" ");
  }

  const start = pointOnPie(startAngle, PIE_RADIUS);
  const end = pointOnPie(endAngle, PIE_RADIUS);

  return [
    `M ${PIE_CENTER} ${PIE_CENTER}`,
    `L ${start[0]} ${start[1]}`,
    `A ${PIE_RADIUS} ${PIE_RADIUS} 0 ${sweep > Math.PI ? 1 : 0} 1 ${end[0]} ${end[1]}`,
    "Z",
  ].join(" ");
}

function formatValue(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

function sharePercent(value: number, total: number): string {
  if (total <= 0) {
    return "0";
  }

  const percent = (value / total) * 100;

  if (percent > 0 && percent < 0.1) {
    return "<0.1";
  }

  return percent.toFixed(percent >= 10 ? 0 : 1).replace(/\.0$/, "");
}

export function CollectionPieChart({
  data,
  valueNoun = "documents",
  ariaLabel = "Documents grouped by collection",
  emptyLabel = "Upload a document to see your library take shape.",
  wide = false,
  className = "",
}: {
  data: CollectionPieDatum[];
  valueNoun?: string;
  ariaLabel?: string;
  emptyLabel?: string;
  wide?: boolean;
  className?: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const sheenId = `pie-sheen-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  const slices = data
    .filter((entry) => entry.value > 0)
    .map((entry, index) => ({
      ...entry,
      fill: SLICE_FILLS[index % SLICE_FILLS.length],
    }));
  const total = slices.reduce((sum, entry) => sum + entry.value, 0);

  if (slices.length === 0 || total <= 0) {
    return (
      <div
        data-collection-pie
        data-collection-pie-empty="true"
        className="flex min-h-56 flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-background/40 px-5 py-8 text-center"
      >
        <span
          aria-hidden="true"
          className="flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-card text-accent"
        >
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none">
            <path
              d="M12 3a9 9 0 1 0 9 9h-9V3Z"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <path
              d="M14.5 3.4A9 9 0 0 1 20.6 9.5h-6.1V3.4Z"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
          </svg>
        </span>
        <p className="mt-3 text-sm font-medium text-foreground">
          Nothing to chart yet
        </p>
        <p className="mt-1 max-w-xs text-xs leading-5 text-muted-foreground">
          {emptyLabel}
        </p>
      </div>
    );
  }

  const wedges = slices.map((slice, index) => {
    const previousTotal = slices
      .slice(0, index)
      .reduce((sum, entry) => sum + entry.value, 0);
    const startAngle =
      -Math.PI / 2 + (previousTotal / total) * Math.PI * 2;
    const sweep = (slice.value / total) * Math.PI * 2;

    return {
      path: pieWedgePath(startAngle, startAngle + sweep),
      percent: sharePercent(slice.value, total),
    };
  });
  const largest = [...slices].sort(
    (first, second) => second.value - first.value
  )[0];
  const largestPercent = sharePercent(largest.value, total);
  const activeIndex =
    active !== null && active < slices.length ? active : null;
  const activeSlice = activeIndex !== null ? slices[activeIndex] : null;

  const summary = (
    <div
      data-pie-summary
      className="rounded-2xl border border-border bg-background/50 px-4 py-3.5"
    >
      <div className="flex items-baseline justify-between gap-3">
        <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
          Total {valueNoun}
        </p>
        <p className="font-display text-3xl leading-none tracking-[-0.02em] text-foreground">
          {formatValue(total)}
        </p>
      </div>
      <dl className="mt-3 space-y-2 border-t border-border/80 pt-3">
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-[11px] text-muted-foreground">Collections</dt>
          <dd className="font-mono text-[11px] font-medium tabular-nums text-foreground">
            {slices.length}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-[11px] text-muted-foreground">
            Largest share
          </dt>
          <dd
            className="min-w-0 truncate text-right text-[11px] font-medium text-foreground"
            title={`${largest.label} · ${largestPercent}%`}
          >
            {largest.label} · {largestPercent}%
          </dd>
        </div>
      </dl>
    </div>
  );

  return (
    <div
      data-collection-pie
      data-collection-pie-wide={wide ? "true" : "false"}
      className={`grid grid-cols-1 items-center gap-5 sm:grid-cols-[minmax(0,260px)_minmax(0,1fr)] sm:gap-6 ${
        wide
          ? "lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)_minmax(0,0.72fr)]"
          : ""
      } ${className}`}
    >
      <div
        data-pie-chart
        className="relative mx-auto w-full max-w-[260px] lg:max-w-[300px]"
      >
        <svg
          viewBox="0 0 220 220"
          className="h-auto w-full overflow-visible drop-shadow-[0_12px_24px_rgba(15,23,32,0.12)]"
          role="img"
          aria-label={ariaLabel}
        >
          <defs>
            <radialGradient
              id={sheenId}
              cx="34%"
              cy="28%"
              r="78%"
            >
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.26" />
              <stop offset="46%" stopColor="#ffffff" stopOpacity="0.06" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0.1" />
            </radialGradient>
          </defs>
          <circle
            cx={PIE_CENTER}
            cy={PIE_CENTER}
            r="104"
            fill="none"
            stroke="var(--border)"
            strokeOpacity="0.55"
            strokeWidth="1"
          />
          {slices.map((slice, index) => {
            const isActive = activeIndex === index;
            const isDimmed = activeIndex !== null && !isActive;

            return (
              <path
                key={`${slice.label}-${index}`}
                data-pie-slice={slice.label}
                d={wedges[index].path}
                fill={slice.fill}
                stroke="var(--card)"
                strokeWidth={isActive ? 3.4 : 2.2}
                strokeLinejoin="round"
                className="cursor-pointer outline-none transition-[opacity,transform] duration-200 ease-out"
                style={{
                  opacity: isDimmed ? 0.4 : 1,
                  transform: isActive ? "scale(1.035)" : "scale(1)",
                  transformOrigin: "110px 110px",
                  transformBox: "view-box",
                }}
                onPointerEnter={() => setActive(index)}
                onPointerLeave={() =>
                  setActive((current) =>
                    current === index ? null : current
                  )
                }
              />
            );
          })}
          <circle
            cx={PIE_CENTER}
            cy={PIE_CENTER}
            r={PIE_RADIUS}
            fill={`url(#${sheenId})`}
            pointerEvents="none"
          />
        </svg>

        {activeSlice ? (
          <div
            data-pie-tooltip
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-1/2 z-10 w-max max-w-[190px] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-card/95 px-3 py-2 text-center shadow-[var(--shadow-card)] backdrop-blur-sm"
          >
            <p
              className="truncate text-[11px] font-semibold text-foreground"
              title={activeSlice.tooltip ?? activeSlice.label}
            >
              {activeSlice.label}
            </p>
            <p className="mt-0.5 font-mono text-[10px] tabular-nums text-muted-foreground">
              {formatValue(activeSlice.value)} {valueNoun} ·{" "}
              {wedges[activeIndex ?? 0].percent}%
            </p>
          </div>
        ) : null}
      </div>

      <div className="min-w-0">
        <ul className="-mx-2 space-y-1" aria-label={ariaLabel}>
          {slices.map((slice, index) => {
            const isActive = activeIndex === index;

            return (
              <li
                key={`${slice.label}-${index}`}
                data-pie-legend-item={slice.label}
                className="min-w-0"
              >
                <button
                  type="button"
                  aria-label={`${slice.label}: ${formatValue(
                    slice.value
                  )} ${valueNoun}, ${wedges[index].percent}%`}
                  onPointerEnter={() => setActive(index)}
                  onPointerLeave={() =>
                    setActive((current) =>
                      current === index ? null : current
                    )
                  }
                  onFocus={() => setActive(index)}
                  onBlur={() =>
                    setActive((current) =>
                      current === index ? null : current
                    )
                  }
                  className={`group flex w-full min-w-0 items-center gap-2.5 rounded-xl px-2 py-2 text-left outline-none transition focus-visible:ring-2 focus-visible:ring-accent/35 ${
                    isActive ? "bg-muted/65" : "hover:bg-muted/45"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-card"
                    style={{ backgroundColor: slice.fill }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span
                        className="truncate text-xs font-medium text-foreground"
                        title={slice.label}
                      >
                        {slice.label}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground">
                        {formatValue(slice.value)} ·{" "}
                        {wedges[index].percent}%
                      </span>
                    </span>
                    <span
                      aria-hidden="true"
                      className="mt-1.5 block h-1 w-full overflow-hidden rounded-full bg-muted"
                    >
                      <span
                        className="block h-full rounded-full transition-[width] duration-500"
                        style={{
                          width: `${(slice.value / total) * 100}%`,
                          backgroundColor: slice.fill,
                        }}
                      />
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        {!wide ? <div className="mt-3">{summary}</div> : null}
      </div>

      {wide ? <div className="min-w-0">{summary}</div> : null}
    </div>
  );
}
