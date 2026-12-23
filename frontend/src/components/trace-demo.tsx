"use client";

/**
 * How-it-works interactive stage demo.
 *
 * The panel keeps its original dimensions — what changed: steps 0–2 no longer
 * show text detail cards, they play compact live simulations instead:
 *   Scope    → documents lift off a shelf (in-scope ones), locked ones stay put
 *   Retrieve → a scan beam sweeps the corpus, matches light up, passages fly
 *              into an "extracted" tray
 *   Rerank   → ranked rows settle into order while relevance bars grow
 *   Ground   → the grounded answer card composes with citation chips
 * All motion is CSS (globals.css `sim-*` keyframes) and dies under
 * prefers-reduced-motion. Default sample differs from the hero so the two
 * panels never read as duplicates.
 */

import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  BookOpenIcon,
  CheckIcon,
  FileTextIcon,
  GaugeIcon,
  LockIcon,
  ScanIcon,
  SearchIcon,
  ShieldCheckIcon,
} from "@/components/icons";

const samples = [
  {
    question: "When must a security incident be reported?",
    answer:
      "Any suspected security incident must be reported to the Security team within 24 hours of discovery, including severity, systems affected, and current containment status.",
    citations: [
      { doc: "security-incident-response.pdf", page: 2 },
      { doc: "acceptable-use-policy.pdf", page: 4 },
    ],
    scope: "3 collections · 64 permitted documents",
    matches: "18 passages matched across 6 documents",
    // simulation metrics
    permitted: 64,
    excluded: 210,
    passages: 18,
    matchedDocs: 6,
  },
  {
    question: "How many weeks of parental leave are offered?",
    answer:
      "DocuTrace offers 16 weeks of paid parental leave, available to primary and secondary caregivers within 12 months of a child's arrival.",
    citations: [{ doc: "employee-benefits-handbook.docx", page: 8 }],
    scope: "2 collections · 41 permitted documents",
    matches: "14 passages matched across 5 documents",
    permitted: 41,
    excluded: 96,
    passages: 14,
    matchedDocs: 5,
  },
  {
    question: "What is the remote work approval policy?",
    answer:
      "Remote work up to three days per week requires manager approval; anything beyond that needs department head sign-off. Approval is valid for one quarter.",
    citations: [
      { doc: "employee-handbook-2024.pdf", page: 12 },
      { doc: "expense-policy-v3.pdf", page: 3 },
    ],
    scope: "4 collections · 128 permitted documents",
    matches: "31 passages matched across 9 documents",
    permitted: 128,
    excluded: 426,
    passages: 31,
    matchedDocs: 9,
  },
];

type Sample = (typeof samples)[number];

const stages = [
  { label: "Scope", icon: ScanIcon },
  { label: "Retrieve", icon: SearchIcon },
  { label: "Rerank", icon: GaugeIcon },
  { label: "Ground", icon: BookOpenIcon },
] as const;

/** Documents the demo user has permission for (Scope simulation). */
const scopedIndexes = new Set([0, 1, 3, 4]);

/** Corpus tiles that light up as the scan beam passes them (Retrieve). */
const hitDelays: Record<number, number> = { 0: 180, 2: 380, 4: 560 };

/* Each stage is visible ~1100ms (see the timers in TraceDemo) — every
 * animation delay below finishes comfortably inside that window. */

function CorpusTile({ lines = 3 }: { lines?: number }) {
  return (
    <div className="space-y-1">
      {Array.from({ length: lines }).map((_, index) => (
        <div
          key={index}
          className={`h-1 rounded-full bg-border-strong/60 ${
            index === 0 ? "w-full" : index === 1 ? "w-4/5" : "w-3/5"
          }`}
        />
      ))}
    </div>
  );
}

/* ---------- Sim 1 · Scope: documents pulled from the shelf ---------- */

function ScopeSimulation({ sample }: { sample: Sample }) {
  return (
    <div
      role="img"
      aria-label={`Scope: ${sample.permitted} documents in scope lift off the shelf, ${sample.excluded} stay locked`}
      className="flex h-[188px] sm:h-[172px] flex-col overflow-hidden rounded-xl border border-border bg-card/60 p-3.5 sm:p-4"
    >
      <div className="flex shrink-0 items-center justify-between font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
        <span>Permission scope</span>
        <span>
          <span className="text-sage">{sample.permitted} in scope</span>
          <span className="mx-1.5 text-border-strong">·</span>
          {sample.excluded} blocked
        </span>
      </div>

      {/* documents — in-scope ones lift off, locked ones stay on the shelf */}
      <div className="mt-auto flex items-end justify-center gap-2.5 sm:gap-3">
        {[0, 1, 2, 3, 4, 5].map((index) => {
          const allowed = scopedIndexes.has(index);
          return (
            <div
              key={index}
              className={`relative h-12 w-9 rounded-md border p-1.5 ${
                allowed
                  ? "sim-lift border-accent/60 bg-accent-soft"
                  : "border-border bg-background"
              }`}
              style={allowed ? { animationDelay: `${120 + index * 65}ms` } : undefined}
            >
              <CorpusTile />
              {allowed ? (
                <span
                  className="sim-pop absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-sage text-sage-foreground shadow-sm"
                  style={{ animationDelay: `${380 + index * 60}ms` }}
                >
                  <CheckIcon className="h-2.5 w-2.5" strokeWidth={3} />
                </span>
              ) : (
                <span className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full border border-border bg-muted text-muted-foreground">
                  <LockIcon className="h-2.5 w-2.5" />
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* the shelf */}
      <div className="mt-2.5 shrink-0">
        <div className="h-1.5 rounded-full bg-border-strong/80" />
        <div className="mt-1 flex justify-between px-1.5">
          <span className="h-2 w-1.5 rounded-sm bg-border-strong/50" />
          <span className="h-2 w-1.5 rounded-sm bg-border-strong/50" />
        </div>
      </div>
    </div>
  );
}

/* ---------- Sim 2 · Retrieve: scan beam → matches → extracted passages ---------- */

function RetrieveSimulation({ sample }: { sample: Sample }) {
  return (
    <div
      role="img"
      aria-label={`Retrieve: scan finds ${sample.passages} passages across ${sample.matchedDocs} documents`}
      className="flex h-[188px] sm:h-[172px] gap-2.5 overflow-hidden rounded-xl border border-border bg-card/60 p-3.5 sm:p-4"
    >
      {/* corpus grid with a sweeping scan beam */}
      <div className="relative min-w-0 flex-1 overflow-hidden rounded-lg border border-border/70 bg-background/60 p-2">
        <div className="grid grid-cols-3 gap-2">
          {[0, 1, 2, 3, 4, 5].map((index) => (
            <div
              key={index}
              className="relative h-9 rounded-md border border-border/70 bg-card p-1.5 sm:h-10"
            >
              <CorpusTile />
              {index in hitDelays && (
                <span
                  className="sim-pop absolute inset-0 rounded-md border border-accent/60 bg-accent-soft/80"
                  style={{ animationDelay: `${hitDelays[index]}ms` }}
                />
              )}
            </div>
          ))}
        </div>
        <span className="sim-sweep pointer-events-none absolute inset-x-0 top-0 h-6 bg-gradient-to-b from-transparent via-accent/35 to-transparent" />
      </div>

      {/* extracted passages tray */}
      <div className="flex w-[42%] max-w-[150px] shrink-0 flex-col gap-2">
        <span className="shrink-0 font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
          Extracted · {sample.passages}
        </span>
        {[0, 1, 2].map((index) => (
          <div
            key={index}
            className="sim-pop shrink-0 rounded-md border border-accent/30 bg-accent-soft px-2 py-1.5"
            style={{ animationDelay: `${400 + index * 110}ms` }}
          >
            <div className="h-1.5 w-11/12 rounded-full bg-accent/50" />
            <div className="mt-1 h-1.5 w-3/5 rounded-full bg-accent/30" />
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- Sim 3 · Rerank: rows settle into ranked order, score bars grow ---------- */

const rerankedRows = [
  { dy: "16px", score: 94, top: true },
  { dy: "-14px", score: 86, top: false },
  { dy: "10px", score: 72, top: false },
  { dy: "-12px", score: 61, top: false },
];

function RerankSimulation({ sample }: { sample: Sample }) {
  return (
    <div
      role="img"
      aria-label={`Rerank: top 4 of ${sample.passages} passages resorted by relevance score`}
      className="flex h-[188px] sm:h-[172px] flex-col overflow-hidden rounded-xl border border-border bg-card/60 p-3.5 sm:p-4"
    >
      <div className="flex shrink-0 items-center justify-between font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
        <span>Precision rerank</span>
        <span>
          <span className="text-foreground">top 4</span>
          <span className="mx-1.5 text-border-strong">·</span>
          of {sample.passages}
        </span>
      </div>

      <div className="mt-2.5 flex min-h-0 flex-1 flex-col justify-center gap-1">
        {rerankedRows.map((row, index) => (
          <div
            key={row.score}
            className={`sim-settle flex shrink-0 items-center gap-2 rounded-md border px-2 py-1 ${
              row.top ? "border-accent/50 bg-accent-soft" : "border-border bg-background/70"
            }`}
            style={
              {
                animationDelay: `${index * 90}ms`,
                "--dy": row.dy,
              } as CSSProperties
            }
          >
            <span
              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded font-mono text-[9px] font-semibold ${
                row.top ? "bg-accent text-accent-foreground" : "bg-muted text-muted-foreground"
              }`}
            >
              {index + 1}
            </span>
            <div className="min-w-0 flex-1 space-y-1">
              <div
                className={`h-1.5 rounded-full ${row.top ? "bg-accent/50" : "bg-border-strong/60"}`}
                style={{ width: row.top ? "88%" : index === 1 ? "74%" : index === 2 ? "62%" : "52%" }}
              />
              <div className="h-1.5 w-3/5 rounded-full bg-border-strong/40" />
            </div>
            <div className="w-10 shrink-0 sm:w-16">
              <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                <div
                  className="sim-bar h-full rounded-full bg-accent/80"
                  style={
                    {
                      animationDelay: `${160 + index * 70}ms`,
                      "--bar": `${row.score}%`,
                      width: `${row.score}%`,
                    } as CSSProperties
                  }
                />
              </div>
            </div>
            <span className="w-5 shrink-0 text-right font-mono text-[9px] text-muted-foreground">
              {row.score}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- Stage 4 · the grounded answer (composes with citation chips) ---------- */

function GroundedAnswer({ sample }: { sample: Sample }) {
  return (
    <div className="flex h-full flex-col animate-rise overflow-hidden rounded-xl border border-sage/45 bg-sage-soft">
      <div className="flex items-center gap-2 border-b border-border bg-sage/12 px-3 py-2 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-sage">
        <ShieldCheckIcon className="h-3.5 w-3.5" />
        Grounded answer
        <span className="sim-pop ml-auto flex items-center gap-1 text-[9px] text-muted-foreground normal-case tracking-normal">
          <CheckIcon className="h-3 w-3 text-sage" strokeWidth={3} />
          Evidence checked
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden px-3 py-2 sm:py-3">
        <p className="text-[13px] leading-snug text-foreground sm:text-sm sm:leading-relaxed">
          {sample.answer}
        </p>
        <div className="mt-2 flex flex-wrap gap-2 sm:mt-3">
          {sample.citations.map((citation, index) => (
            <span
              key={citation.doc}
              className="sim-pop inline-flex items-center gap-1.5 rounded-full border border-sage/40 bg-card px-2.5 py-1 font-mono text-[10px] text-muted-foreground"
              style={{ animationDelay: `${260 + index * 160}ms` }}
            >
              <FileTextIcon className="h-3 w-3 text-sage" />
              {citation.doc} · p{citation.page}
            </span>
          ))}
        </div>
      </div>
      <div className="hidden flex-wrap items-center gap-x-3 gap-y-1 border-t border-border bg-sage/8 px-3 py-2 font-mono text-[10px] text-muted-foreground sm:flex">
        <span className="flex items-center gap-1">
          <CheckIcon className="h-3 w-3 text-sage" strokeWidth={3} /> No fabrication
        </span>
        <span>·</span>
        <span>Permission-scoped</span>
        <span>·</span>
        <span>Latency 812ms</span>
      </div>
    </div>
  );
}

export function TraceDemo() {
  const [selected, setSelected] = useState(0);
  const [step, setStep] = useState(0);
  const [cycle, setCycle] = useState(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const sample = samples[selected];

  useEffect(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [
      setTimeout(() => setStep(1), 1100),
      setTimeout(() => setStep(2), 2200),
      setTimeout(() => setStep(3), 3300),
      setTimeout(() => {
        setStep(0);
        setCycle((value) => value + 1);
      }, 7800),
    ];
    return () => timers.current.forEach(clearTimeout);
  }, [selected, cycle]);

  const selectSample = (index: number) => {
    setSelected(index);
    setStep(0);
  };

  const progress = step === 0 ? 8 : ((step + 1) / stages.length) * 100;
  const activeStage = stages[Math.min(step, stages.length - 1)];

  return (
    <div className="rounded-3xl border border-border bg-card p-4 shadow-[var(--shadow-card)] sm:p-5">
      <div className="mb-3.5 flex items-center justify-between">
        <span className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-accent">
          Live trace preview
        </span>
        <span className="rounded-full border border-border bg-muted px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
          Illustrative demo
        </span>
      </div>

      {/* stage tabs */}
      <div
        role="tablist"
        aria-label="Sample questions"
        className="-mx-1 mb-3 flex gap-1 overflow-x-auto px-1 pb-0.5"
      >
        {samples.map((item, index) => (
          <button
            key={item.question}
            role="tab"
            aria-selected={selected === index}
            onClick={() => selectSample(index)}
            className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 font-mono text-[10px] transition-colors ${
              selected === index
                ? "bg-accent text-accent-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            {item.question.split(" ").slice(1, 4).join(" ")}
          </button>
        ))}
      </div>

      {/* query */}
      <div className="rounded-xl border border-border bg-background p-3">
        <div className="mb-1.5 flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
          <SearchIcon className="h-3 w-3" />
          Query
        </div>
        <p className="text-sm text-foreground">{sample.question}</p>
      </div>

      {/* progress */}
      <div className="my-3 flex items-center gap-2.5">
        <div className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-accent transition-[width] duration-700 ease-out"
            style={{ width: `${progress}%` }}
          />
        </div>
        <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
          {step === 0 ? "Processing" : activeStage.label}
        </span>
      </div>

      {/* stage chips */}
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
        {stages.map((stage, index) => {
          const Icon = stage.icon;
          const isDone = index < step;
          const isActive = index === step;
          return (
            <div
              key={stage.label}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-2 font-mono text-[10px] transition-colors ${
                isActive
                  ? "border-accent/55 bg-accent-soft text-foreground"
                  : isDone
                    ? "border-sage/45 bg-sage-soft text-foreground"
                    : "border-border bg-background text-muted-foreground"
              }`}
            >
              {isDone ? (
                <CheckIcon className="h-3.5 w-3.5 shrink-0 text-sage" strokeWidth={3} />
              ) : (
                <Icon
                  className={`h-3.5 w-3.5 shrink-0 ${
                    isActive ? "text-accent" : "text-muted-foreground"
                  }`}
                />
              )}
              {stage.label}
            </div>
          );
        })}
      </div>

      {/* stage area — live simulation for steps 0–2, grounded answer at the end */}
      <div
        aria-live="polite"
        data-stage={activeStage.label}
        className="mt-4 h-[188px] overflow-hidden sm:h-[172px]"
      >
        {step < stages.length - 1 ? (
          <div key={`${selected}-${activeStage.label}`}>
            {step === 0 && <ScopeSimulation sample={sample} />}
            {step === 1 && <RetrieveSimulation sample={sample} />}
            {step === 2 && <RerankSimulation sample={sample} />}
          </div>
        ) : (
          <div key={`${selected}-ground`} className="h-full">
            <GroundedAnswer sample={sample} />
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border pt-3 font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
        <span>Version-aware sources</span>
        <span className="text-border-strong">·</span>
        <span>Citations on every claim</span>
        <span className="text-border-strong">·</span>
        <span>Scope enforced pre-retrieval</span>
      </div>
    </div>
  );
}
