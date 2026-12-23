"use client";

import { Children, useEffect, useRef, type ReactNode } from "react";

import {
  ArrowRightIcon,
  BarChartIcon,
  BookOpenIcon,
  CheckIcon,
  FileTextIcon,
  HistoryIcon,
  LockIcon,
  QuoteIcon,
  ScrollTextIcon,
  SearchIcon,
  ShieldCheckIcon,
  SparklesIcon,
} from "@/components/icons";

type IconComponent = typeof FileTextIcon;

/* Sticky deck geometry: cards pin below the 72px site header and fan
   16px apart. The in-flow spacer at the end of the stack extends the
   sticky containing block — sticky is bounded by the parent's *content*
   box, so padding-bottom would NOT create hold space. */
const STACK_TOP = 88;
const STACK_STEP = 16;

const CARD_HEIGHT = "h-[470px] sm:h-[520px]";

const SEARCH_HITS: Record<number, { hit: string; label: string; labelCls: string }> = {
  1: { hit: "cap-hit1", label: "Handbook", labelCls: "cap-label1" },
  5: { hit: "cap-hit2", label: "Policy", labelCls: "cap-label2" },
  7: { hit: "cap-hit3", label: "Expenses", labelCls: "cap-label3" },
};

const VERSIONS = [
  { version: "v3", label: "Current" },
  { version: "v2", label: "Superseded" },
  { version: "v1", label: "Archived" },
];

/* Short mono diff lines: the mobile column is ~63px wide, so every
   line stays ≤ 10 characters. */
const DIFFS: Array<Array<{ sign: string; text: string }>> = [
  [
    { sign: "+", text: "2d notice" },
    { sign: "+", text: "§2.1 cited" },
    { sign: "-", text: "was 3d" },
    { sign: "~", text: "FT only" },
    { sign: "+", text: "eff. Jan" },
    { sign: "~", text: "owner HR" },
  ],
  [
    { sign: "+", text: "workflow" },
    { sign: "-", text: "discretion" },
    { sign: "+", text: "no retro" },
    { sign: "~", text: "Jan 1" },
    { sign: "-", text: "open door" },
    { sign: "+", text: "mgr ok" },
  ],
  [
    { sign: "·", text: "upload" },
    { sign: "·", text: "42 pages" },
    { sign: "·", text: "0 edits" },
    { sign: "·", text: "9f2c…" },
    { sign: "·", text: "sha ok" },
    { sign: "·", text: "v1 tag" },
  ],
];

type PermissionRow =
  | { name: string; docs: string; allowed: true; check: string }
  | {
      name: string;
      docs: string;
      allowed: false;
      row: string;
      lock: string;
    };

const PERMISSIONS: PermissionRow[] = [
  { name: "Finance collection", docs: "12 docs", allowed: true, check: "cap-check1" },
  {
    name: "Board minutes",
    docs: "4 docs",
    allowed: false,
    row: "cap-denied cap-shake1",
    lock: "cap-lock",
  },
  { name: "People Handbook", docs: "31 docs", allowed: true, check: "cap-check3" },
  {
    name: "Payroll ledger",
    docs: "9 docs",
    allowed: false,
    row: "cap-denied2 cap-shake2",
    lock: "cap-lock2",
  },
  { name: "Legal opinions", docs: "6 docs", allowed: true, check: "cap-check5" },
];

const AUDIT_LINES = [
  { t: "09:41:12", who: "ana", ev: "version_activated" },
  { t: "09:41:09", who: "sam", ev: "permissions_updated" },
  { t: "09:40:58", who: "ana", ev: "role_changed" },
  { t: "09:40:41", who: "sys", ev: "query_logged" },
  { t: "09:40:22", who: "sam", ev: "member_invited" },
  { t: "09:40:07", who: "sys", ev: "event_appended" },
  { t: "09:39:55", who: "ana", ev: "document_uploaded" },
];

const OUTLINE = [
  { depth: 0, label: "1. Introduction" },
  { depth: 1, label: "1.1 Purpose" },
  { depth: 1, label: "1.2 Scope" },
  { depth: 0, label: "2. Remote Work", active: true },
  { depth: 1, label: "2.1 Eligibility" },
  { depth: 1, label: "2.2 Approval" },
  { depth: 0, label: "3. Expenses" },
];

const BARS = [38, 56, 44, 72, 58, 84, 66];

/* ---------- Scroll stack ---------- */

function ScrollStack({ children }: { children: ReactNode }) {
  const cardRefs = useRef<Array<HTMLDivElement | null>>([]);
  const innerRefs = useRef<Array<HTMLDivElement | null>>([]);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    let frame = 0;

    const update = () => {
      frame = 0;
      const cards = cardRefs.current;

      for (let i = 0; i < cards.length; i += 1) {
        const card = cards[i];
        const inner = innerRefs.current[i];
        const next = cards[i + 1];

        if (!card || !inner) {
          continue;
        }

        if (!next) {
          /* Topmost card never gets covered — it stays crisp. */
          inner.style.transform = "none";
          inner.style.opacity = "1";
          continue;
        }

        const rect = card.getBoundingClientRect();
        const nextTop = next.getBoundingClientRect().top;
        const overlap = Math.min(
          rect.height,
          Math.max(0, rect.top + rect.height - nextTop)
        );
        const progress = rect.height > 0 ? overlap / rect.height : 0;

        inner.style.transform = `scale(${(1 - 0.06 * progress).toFixed(4)})`;
        inner.style.opacity = (1 - 0.75 * progress).toFixed(3);
      }
    };

    const onScroll = () => {
      if (!frame) {
        frame = window.requestAnimationFrame(update);
      }
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);

    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) {
        window.cancelAnimationFrame(frame);
      }
    };
  }, []);

  return (
    <div className="relative">
      {Children.toArray(children).map((child, index) => (
        <div
          key={index}
          ref={(el) => {
            cardRefs.current[index] = el;
          }}
          className="sticky mb-6"
          data-stack-card={index}
          style={{
            top: STACK_TOP + index * STACK_STEP,
            zIndex: index + 1,
          }}
        >
          <div
            ref={(el) => {
              innerRefs.current[index] = el;
            }}
            className="origin-top"
          >
            {child}
          </div>
        </div>
      ))}
      {/* In-flow hold space: part of the sticky parent's content box. */}
      <div aria-hidden className="h-[14vh]" />
    </div>
  );
}

/* ---------- Card shells ---------- */

function MiniWindow({
  icon: Icon,
  title,
  children,
}: {
  icon: IconComponent;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl border border-panel-border bg-panel shadow-[0_12px_28px_-20px_rgba(0,0,0,0.6)]">
      <div className="flex shrink-0 items-center gap-2 border-b border-panel-border px-3 py-2.5">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-white/[0.06] text-panel-accent">
          <Icon className="h-3.5 w-3.5" />
        </span>
        <p className="min-w-0 flex-1 truncate text-[12px] font-semibold tracking-[-0.01em] text-panel-foreground">
          {title}
        </p>
        <span className="flex shrink-0 gap-1" aria-hidden="true">
          <span className="h-1.5 w-1.5 rounded-full bg-white/25" />
          <span className="h-1.5 w-1.5 rounded-full bg-white/25" />
        </span>
      </div>
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </div>
  );
}

function StackShell({
  icon: Icon,
  title,
  right,
  children,
}: {
  icon: IconComponent;
  title: string;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      className={`flex flex-col overflow-hidden rounded-3xl border border-border bg-card p-4 shadow-[var(--shadow-card)] sm:p-5 ${CARD_HEIGHT}`}
    >
      <div className="flex shrink-0 items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-background text-accent shadow-sm">
          <Icon className="h-4 w-4" />
        </span>
        <h3 className="min-w-0 flex-1 truncate text-[15px] font-semibold leading-snug tracking-[-0.015em] text-foreground sm:text-lg">
          {title}
        </h3>
        {right}
      </div>
      <div className="mt-3.5 flex min-h-0 flex-1 flex-col sm:mt-4">{children}</div>
    </div>
  );
}

/* ---------- Sim 1 — hybrid retrieval over real documents ---------- */

function SearchSim() {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5 p-3.5">
      <div className="flex shrink-0 items-center gap-2 rounded-lg border border-white/[0.08] bg-white/[0.04] px-2.5 py-2">
        <SearchIcon className="h-3.5 w-3.5 shrink-0 text-panel-accent" />
        <span className="min-w-0 flex-1 truncate font-mono text-[10px] text-panel-foreground sm:text-[10.5px]">
          <span className="cap-query">remote policy</span>
        </span>
        <span className="hidden shrink-0 rounded border border-white/10 px-1 py-px font-mono text-[8px] text-panel-muted sm:block">
          enter
        </span>
      </div>

      <div className="relative min-h-0 flex-1">
        <div className="grid h-full grid-cols-3 grid-rows-3 gap-px overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.07]">
          {Array.from({ length: 9 }, (_, tile) => {
            const hit = SEARCH_HITS[tile];

            return (
              <div
                key={tile}
                className={`relative flex flex-col items-center justify-center gap-1.5 bg-white/[0.04] ${hit?.hit ?? ""}`}
              >
                <FileTextIcon className="h-3 w-3 text-white/30" />
                <span className="h-1 w-7 max-w-[70%] rounded-full bg-white/20" />
                <span className="h-1 w-4 max-w-[45%] rounded-full bg-white/10" />
                {hit && (
                  <span
                    className={`absolute inset-x-0 bottom-1 truncate rounded bg-black/55 px-0.5 text-center font-mono text-[7.5px] leading-[13px] text-panel-accent ${hit.labelCls}`}
                  >
                    {hit.label}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        <div className="cap-glass pointer-events-none absolute left-0 top-0 flex h-1/3 w-1/3 items-center justify-center">
          <span className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-accent bg-panel shadow-[0_0_0_4px_var(--accent-soft)] sm:h-8 sm:w-8">
            <SearchIcon className="h-3.5 w-3.5 text-accent" />
          </span>
        </div>

        <span className="cap-pill pointer-events-none absolute bottom-2 left-1/2 whitespace-nowrap rounded-full border border-accent/40 bg-black/60 px-2.5 py-1 font-mono text-[9px] font-semibold uppercase tracking-[0.1em] text-accent shadow-sm">
          3 relevant
        </span>
      </div>

      <div className="cap-status flex shrink-0 items-center justify-between font-mono text-[9px] text-panel-muted">
        <span className="truncate">9 docs scanned</span>
        <span className="shrink-0 pl-2 text-panel-accent">3 kept</span>
      </div>
    </div>
  );
}

/* ---------- Sim 2 — version timeline with live diff ---------- */

function VersionSim() {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 p-3.5">
      <div className="h-1 shrink-0 overflow-hidden rounded-full bg-white/[0.07]">
        <div className="cap-verbar h-full w-full rounded-full bg-sage/80" />
      </div>

      <div className="relative h-[144px] shrink-0">
        <span className="cap-mark absolute left-0 top-0 h-8 w-1 rounded-full bg-accent" />
        <span className="cap-verbadge absolute right-1 top-0 flex h-6 items-center gap-1 rounded-full bg-sage/15 px-2 font-mono text-[9px] font-semibold text-sage">
          <span className="h-1.5 w-1.5 rounded-full bg-sage sm:hidden" />
          <span className="hidden sm:inline">Active</span>
        </span>
        <div className="flex h-full flex-col gap-1.5 pl-3.5">
          {VERSIONS.map((row, index) => (
            <div
              key={row.version}
              className={`flex h-11 items-center gap-2 rounded-lg border px-2.5 pr-10 sm:pr-14 ${
                index === 0
                  ? "cap-ver1"
                  : index === 1
                    ? "cap-ver2"
                    : "cap-ver3"
              }`}
            >
              <span className="flex h-6 w-8 shrink-0 items-center justify-center rounded bg-white/[0.07] font-mono text-[10px] font-semibold text-panel-foreground">
                {row.version}
              </span>
              <span className="hidden min-w-0 flex-1 truncate text-[11px] text-panel-foreground sm:block">
                {row.label}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-white/[0.07] bg-black/30 p-2.5">
        <p className="shrink-0 font-mono text-[8px] uppercase tracking-[0.16em] text-panel-muted">
          changes
        </p>
        <div className="relative mt-1.5 min-h-0 flex-1">
          {DIFFS.map((layer, layerIndex) => (
            <div
              key={layerIndex}
              className="absolute inset-x-0 top-1/2 -translate-y-1/2"
            >
              <div
                className={`cap-diff${layerIndex + 1} space-y-1.5 font-mono text-[9.5px] leading-4 sm:text-[10px]`}
              >
                {layer.map((line, lineIndex) => (
                  <p
                    key={lineIndex}
                    className={`flex gap-1.5 ${
                      line.sign === "+"
                        ? "text-sage"
                        : line.sign === "-"
                          ? "text-panel-accent"
                          : "text-panel-muted"
                    }`}
                  >
                    <span className="w-2 shrink-0 opacity-70">{line.sign}</span>
                    <span className="min-w-0 truncate">{line.text}</span>
                  </p>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ---------- Sim 3 — permission scan with denials ---------- */

function PermissionSim() {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5 p-3.5">
      <div className="hidden shrink-0 items-center justify-end gap-2 sm:flex sm:justify-between">
        <span className="hidden min-w-0 items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-1 font-mono text-[9px] text-panel-muted sm:flex">
          as{" "}
          <b className="truncate font-semibold text-panel-foreground">
            Employee
          </b>
        </span>
        <span className="cap-counter shrink-0 rounded-md bg-white/[0.04] px-2 py-1 font-mono text-[9px] text-panel-muted">
          <b className="font-semibold text-sage">3</b>
          <span className="hidden sm:inline"> ok</span> ·{" "}
          <b className="font-semibold text-panel-accent">2</b> denied
        </span>
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col gap-1.5">
        <span className="cap-scan absolute inset-x-0 top-0 h-px bg-accent shadow-[0_0_6px_1px_var(--accent)]" />
        {PERMISSIONS.map((row) => (
          <div
            key={row.name}
            className={`flex min-h-0 flex-1 items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 ${
              row.allowed ? "" : row.row
            }`}
          >
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="truncate text-[11px] font-medium leading-tight text-panel-foreground">
                {row.name}
              </span>
              <span className="truncate font-mono text-[8.5px] leading-tight text-panel-muted">
                {row.docs}
              </span>
            </div>
            {row.allowed ? (
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sage/15 text-sage ${row.check}`}
              >
                <CheckIcon className="h-3 w-3" strokeWidth={2.6} />
              </span>
            ) : (
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent-soft/25 text-accent ${row.lock}`}
              >
                <LockIcon className="h-3 w-3" />
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- Sim 4 — append-only audit stream ---------- */

function AuditSim() {
  const lines = [
    ...AUDIT_LINES,
    ...AUDIT_LINES,
    ...AUDIT_LINES,
    ...AUDIT_LINES,
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-panel-border bg-panel p-3">
      <div className="flex shrink-0 items-center justify-between">
        <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-panel-muted">
          audit · live
        </span>
        <span className="cap-blink h-1.5 w-1.5 rounded-full bg-sage" />
      </div>
      <div
        className="relative mt-2 min-h-0 flex-1 overflow-hidden"
        style={{
          maskImage:
            "linear-gradient(to bottom, transparent, black 12%, black 88%, transparent)",
          WebkitMaskImage:
            "linear-gradient(to bottom, transparent, black 12%, black 88%, transparent)",
        }}
      >
        <div className="cap-log flex flex-col font-mono text-[9px] leading-4">
          {lines.map((line, index) => (
            <p key={index} className="flex gap-1.5 py-1 text-panel-muted">
              <span className="hidden shrink-0 text-panel-accent/70 sm:inline">
                {line.t}
              </span>
              <span className="shrink-0 font-semibold text-panel-accent">
                {line.who}
              </span>
              <span className="min-w-0 truncate">{line.ev}</span>
            </p>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ---------- Sim 5 — two-turn chat with citations ---------- */

function ChatSim() {
  return (
    <div className="flex min-h-0 flex-1 flex-col rounded-2xl border border-panel-border bg-panel p-3.5 sm:p-4">
      <div className="flex min-h-0 flex-1 flex-col justify-center gap-2 overflow-hidden">
        <div className="cap-q flex flex-col items-end gap-1">
          <div className="max-w-[85%] rounded-2xl rounded-br-sm border border-white/[0.08] bg-white/[0.05] px-3.5 py-2 text-[12.5px] leading-5 text-panel-foreground">
            How many days notice for remote work?
          </div>
          <span className="font-mono text-[8.5px] text-panel-muted">09:41</span>
        </div>

        <div className="cap-a flex items-start gap-2.5">
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.05] text-panel-accent">
            <SparklesIcon className="h-3.5 w-3.5" />
          </span>
          <div className="relative min-w-0 rounded-2xl rounded-tl-sm border border-white/[0.08] bg-white/[0.04] px-3.5 py-2.5">
            <span className="cap-dots absolute left-3.5 top-3 flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-white/40" />
              <span className="h-1.5 w-1.5 rounded-full bg-white/40" />
              <span className="h-1.5 w-1.5 rounded-full bg-white/40" />
            </span>

            <p className="text-[12.5px] leading-5 text-panel-foreground">
              <span className="cap-type1 inline-block whitespace-nowrap">
                Two business days&rsquo; notice.
              </span>
            </p>
            <p className="text-[12.5px] leading-5 text-panel-foreground">
              <span className="cap-type2 inline-block whitespace-nowrap">
                Policy §2.1, remote chapter.
                <span className="cap-cursor ml-0.5 inline-block h-3.5 w-[2px] translate-y-[2px] bg-panel-accent" />
              </span>
            </p>

            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <span className="cap-chip1 inline-flex items-center gap-1.5 rounded-lg border border-accent/30 bg-accent/10 px-2 py-1 text-[10.5px] text-panel-foreground">
                <span className="font-mono text-[9px] font-semibold text-accent">
                  1
                </span>
                Handbook v3 · p. 4
              </span>
              <span className="cap-chip2 inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.05] px-2 py-1 text-[10.5px] text-panel-muted">
                <span className="font-mono text-[9px] font-semibold text-accent">
                  2
                </span>
                Policy §2.1
              </span>
            </div>
          </div>
        </div>

        <div className="cap-u2 flex flex-col items-end gap-1">
          <div className="max-w-[85%] rounded-2xl rounded-br-sm border border-white/[0.08] bg-white/[0.05] px-3.5 py-2 text-[12.5px] leading-5 text-panel-foreground">
            Does it apply to contractors?
          </div>
          <span className="font-mono text-[8.5px] text-panel-muted">09:42</span>
        </div>

        <div className="cap-a2 flex items-start gap-2.5">
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.05] text-panel-accent">
            <SparklesIcon className="h-3.5 w-3.5" />
          </span>
          <div className="relative min-w-0 rounded-2xl rounded-tl-sm border border-white/[0.08] bg-white/[0.04] px-3.5 py-2.5">
            <span className="cap-dots2 absolute left-3.5 top-3 flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-white/40" />
              <span className="h-1.5 w-1.5 rounded-full bg-white/40" />
              <span className="h-1.5 w-1.5 rounded-full bg-white/40" />
            </span>

            <p className="text-[12.5px] leading-5 text-panel-foreground">
              <span className="cap-type3 inline-block whitespace-nowrap">
                Only full-time staff.
                <span className="cap-cursor ml-0.5 inline-block h-3.5 w-[2px] translate-y-[2px] bg-panel-accent" />
              </span>
            </p>

            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <span className="cap-chip3 inline-flex items-center gap-1.5 rounded-lg border border-accent/30 bg-accent/10 px-2 py-1 text-[10.5px] text-panel-foreground">
                <span className="font-mono text-[9px] font-semibold text-accent">
                  1
                </span>
                Handbook §1.4
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-3 flex shrink-0 items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2">
        <span className="min-w-0 flex-1 truncate text-[12px] text-panel-muted">
          Ask a follow-up…
        </span>
        <span className="cap-send flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
          <ArrowRightIcon className="h-3.5 w-3.5" />
        </span>
      </div>
    </div>
  );
}

/* ---------- Sim 6 — DOCX outline builder ---------- */

function OutlineSim() {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-panel-border bg-panel p-3.5 sm:p-4">
      <div className="flex shrink-0 items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2 text-xs font-semibold text-panel-foreground">
          <BookOpenIcon className="h-4 w-4 shrink-0 text-panel-accent" />
          <span className="truncate">DOCX outline</span>
        </span>
        <span className="hidden shrink-0 rounded bg-white/[0.05] px-1.5 py-0.5 font-mono text-[9px] text-panel-muted sm:block">
          42 pages
        </span>
      </div>
      <div className="mt-3 flex min-h-0 flex-1 flex-col justify-center gap-1 overflow-hidden">
        {OUTLINE.map((row, index) => (
          <div
            key={row.label}
            className={`cap-out flex h-8 shrink-0 items-center rounded-md pr-2 font-mono text-[10px] sm:h-9 ${
              row.active
                ? "bg-accent-soft/20 font-medium text-panel-foreground"
                : "text-panel-muted"
            }`}
            style={{
              paddingLeft: 8 + row.depth * 14,
              animationDelay: `${index * 340}ms`,
            }}
          >
            <span className="min-w-0 truncate">{row.label}</span>
          </div>
        ))}
      </div>
      <div className="mt-3 flex shrink-0 items-center gap-2">
        <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/[0.08]">
          <div className="cap-outbar h-full w-full rounded-full bg-panel-accent" />
        </div>
        <span className="shrink-0 font-mono text-[9px] text-panel-muted">
          7 headings
        </span>
      </div>
    </div>
  );
}

/* ---------- Sim 7 — insights ---------- */

function InsightsSim() {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-panel-border bg-panel p-3.5 sm:p-4">
      <div className="flex shrink-0 items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2 text-xs font-semibold text-panel-foreground">
          <BarChartIcon className="h-4 w-4 shrink-0 text-panel-accent" />
          <span className="truncate">Insights</span>
        </span>
        <span className="hidden shrink-0 rounded bg-white/[0.05] px-1.5 py-0.5 font-mono text-[9px] text-panel-muted sm:block">
          7 days
        </span>
      </div>
      <div className="mt-3 flex shrink-0 gap-1.5">
        <span className="cap-kpi1 min-w-0 flex-1 truncate rounded-lg border border-white/[0.08] bg-white/[0.04] px-2 py-1 text-[10px] text-panel-muted">
          <b className="font-mono font-semibold text-panel-foreground">128</b>
          <span className="hidden sm:inline"> queries</span>
        </span>
        <span className="cap-kpi2 min-w-0 flex-1 truncate rounded-lg border border-white/[0.08] bg-white/[0.04] px-2 py-1 text-[10px] text-panel-muted">
          <b className="font-mono font-semibold text-sage">94%</b>
          <span className="hidden sm:inline"> grounded</span>
        </span>
      </div>
      <div className="mt-3 flex min-h-0 flex-1 items-end gap-1.5">
        {BARS.map((height, index) => (
          <span
            key={index}
            className="cap-bar flex-1 origin-bottom rounded-t bg-accent/70"
            style={{ height: `${height}%`, animationDelay: `${index * 90}ms` }}
          />
        ))}
      </div>
      <div className="mt-1.5 flex shrink-0 justify-between font-mono text-[8px] text-panel-muted">
        {["M", "T", "W", "T", "F", "S", "S"].map((day, index) => (
          <span key={index}>{day}</span>
        ))}
      </div>
      <div className="cap-draw mt-2 h-7 shrink-0">
        <svg
          className="h-full w-full"
          viewBox="0 0 100 32"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <polyline
            points="0,27 14,21 28,24 42,15 57,18 71,10 85,13 100,5"
            fill="none"
            stroke="var(--sage)"
            strokeWidth="1.5"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      </div>
      <div className="mt-1.5 hidden shrink-0 items-center gap-3 font-mono text-[8.5px] text-panel-muted sm:flex">
        <span className="flex items-center gap-1">
          <span className="h-1.5 w-1.5 rounded-full bg-accent" />
          queries
        </span>
        <span className="flex items-center gap-1">
          <span className="h-1.5 w-1.5 rounded-full bg-sage" />
          grounded
        </span>
      </div>
    </div>
  );
}

/* ---------- Section export ---------- */

export function CapabilityStack() {
  return (
    <ScrollStack>
      <div
        className={`grid grid-cols-2 gap-3 overflow-hidden rounded-3xl border border-border bg-card p-4 shadow-[var(--shadow-card)] sm:p-5 ${CARD_HEIGHT}`}
      >
        <MiniWindow icon={SearchIcon} title="Hybrid retrieval">
          <SearchSim />
        </MiniWindow>
        <MiniWindow icon={HistoryIcon} title="Version intelligence">
          <VersionSim />
        </MiniWindow>
      </div>

      <div
        className={`grid grid-cols-2 gap-3 overflow-hidden rounded-3xl border border-border bg-card p-4 shadow-[var(--shadow-card)] sm:p-5 ${CARD_HEIGHT}`}
      >
        <MiniWindow icon={ShieldCheckIcon} title="Permission-aware">
          <PermissionSim />
        </MiniWindow>
        <MiniWindow icon={ScrollTextIcon} title="Accountable">
          <AuditSim />
        </MiniWindow>
      </div>

      <StackShell
        icon={QuoteIcon}
        title="Answers with receipts"
        right={
          <span className="flex shrink-0 items-center gap-1.5 rounded-full border border-sage/30 bg-sage/10 px-2.5 py-1 text-[10px] font-medium text-sage">
            <span className="h-1.5 w-1.5 rounded-full bg-sage" />
            grounded
          </span>
        }
      >
        <ChatSim />
      </StackShell>

      <StackShell
        icon={FileTextIcon}
        title="Built for real document workflows"
      >
        <div className="grid min-h-0 flex-1 grid-cols-2 gap-3">
          <OutlineSim />
          <InsightsSim />
        </div>
      </StackShell>
    </ScrollStack>
  );
}
