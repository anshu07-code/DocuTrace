import Link from "next/link";

import {
  ActivityIcon,
  ArrowRightIcon,
  ArrowUpRightIcon,
  CheckIcon,
  FileTextIcon,
  GaugeIcon,
  HistoryIcon,
  LayersIcon,
  LockIcon,
  QuoteIcon,
  ScrollTextIcon,
  ShieldCheckIcon,
  SparklesIcon,
  TargetIcon,
  UsersIcon,
} from "@/components/icons";
import { CapabilityStack } from "@/components/capability-stack";
import { LandingPrimaryCta } from "@/components/landing-cta";
import { Brand } from "@/components/logo";
import { Reveal } from "@/components/reveal";
import { SiteHeader } from "@/components/site-header";
import { TraceDemo } from "@/components/trace-demo";

const marqueeItems = [
  "PDF & DOCX ingestion",
  "Hybrid retrieval",
  "Cross-encoder reranking",
  "Page-level citations",
  "Version activation & rollback",
  "Collection permissions",
  "Document-level allow / deny",
  "Append-only audit trail",
  "Grounded abstention",
  "Conversation history",
];

const heroProofPoints = [
  "Page-level citations",
  "Role-aware by design",
  "Audit trail included",
];

const heroDocs = [
  {
    title: "Expenses",
    lines: ["Meals capped at", "$40 per day", "Receipts required"],
    pos: "hero-doc1",
  },
  {
    title: "Remote Work",
    lines: ["Up to three days", "per week with", "manager approval"],
    pos: "hero-doc2",
  },
  {
    title: "Security",
    lines: ["MFA required for", "all remote access", "and VPN logins"],
    pos: "hero-doc3",
  },
];

function HeroScannerVisual() {
  return (
    <div className="hero-stage relative mx-auto w-full max-w-[560px]">
      <div className="relative mx-auto h-[236px] w-full min-[380px]:h-[284px] min-[480px]:h-[340px] lg:h-[364px] xl:h-[404px]">
        <div className="hero-model absolute left-1/2 top-1/2 h-[400px] w-[480px] -translate-x-1/2 -translate-y-1/2 scale-[0.58] min-[380px]:scale-[0.7] min-[480px]:scale-[0.84] lg:scale-[0.9] xl:scale-100">
          {/* floor glow */}
          <span aria-hidden="true" className="hero-floor" />

          {/* bread-document slices, far to near */}
          {heroDocs.map((doc, index) => (
            <div key={doc.title} className={`hero-doc ${doc.pos}`}>
              <p className="hero-doc-title">{doc.title}</p>
              {doc.lines.map((line) => (
                <p key={line} className="hero-doc-line">
                  {line}
                </p>
              ))}
              <span
                aria-hidden="true"
                className={`hero-doc-glow hero-doc-glow${index + 1}`}
              />
            </div>
          ))}

          {/* the beam sweeping the slices */}
          <span aria-hidden="true" className="hero-beam" />

          {/* toaster: top face with slot, side wall, front with brand */}
          <div className="hero-top">
            <span className="hero-slot-rim" />
            <span className="hero-slot">
              <span className="hero-slot-heat" />
            </span>
          </div>
          <div className="hero-side" />
          <div className="hero-feet" aria-hidden="true">
            <i />
            <i />
          </div>
          <div className="hero-front">
            <span aria-hidden="true" className="hero-chrome" />
            <span aria-hidden="true" className="hero-gloss" />
            <span aria-hidden="true" className="hero-power" />
            <span className="hero-brand font-display">DocuTrace</span>
            <span aria-hidden="true" className="hero-knob">
              <i />
            </span>
            <span aria-hidden="true" className="hero-lever">
              <span className="hero-lever-knob" />
            </span>
            <span aria-hidden="true" className="hero-tray" />
          </div>

          {/* the answer pops out of the slot like toast */}
          <div className="hero-toast">
            <SparklesIcon
              aria-hidden="true"
              className="h-4 w-4 shrink-0 text-[var(--toast-ink)]"
            />
            <div className="min-w-0">
              <p className="truncate text-[13px] font-semibold text-[var(--toast-ink)]">
                Remote work: 3 days/week
              </p>
              <p className="mt-0.5 truncate font-mono text-[10px] text-[var(--toast-ink)] opacity-70">
                Handbook v3 · p. 4
              </p>
            </div>
            <span className="shrink-0 rounded-md border border-white/60 bg-white/40 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-[var(--toast-ink)]">
              [1]
            </span>
          </div>

          {/* heat motes drifting off the slot */}
          <span aria-hidden="true" className="hero-dust hero-dust1" />
          <span aria-hidden="true" className="hero-dust hero-dust2" />
          <span aria-hidden="true" className="hero-dust hero-dust3" />
        </div>
      </div>

      <div className="pointer-events-none absolute -bottom-3 left-1/2 z-20 hidden -translate-x-1/2 items-center gap-2 rounded-full border border-border bg-card/95 px-3.5 py-2 shadow-[var(--shadow-card)] backdrop-blur sm:flex">
        <FileTextIcon className="h-3.5 w-3.5 text-accent" />
        <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          Scan → extract → cite
        </span>
      </div>
    </div>
  );
}

function TraceViewerMock() {
  return (
    <div className="relative">
      <div className="pointer-events-none absolute -inset-6 rounded-[2.5rem] bg-panel-accent/10 blur-3xl" />

      <div className="relative overflow-hidden rounded-[28px] border border-panel-border bg-white/[0.045] p-3 shadow-2xl backdrop-blur sm:p-4">
        <div className="flex items-center justify-between gap-3 px-1 pb-3">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-panel-accent/70" />
            <span className="h-2 w-2 rounded-full bg-white/20" />
            <span className="h-2 w-2 rounded-full bg-white/15" />
            <span className="ml-2 font-mono text-[10px] uppercase tracking-[0.14em] text-panel-muted">
              Evidence viewer
            </span>
          </div>
          <span className="rounded-full border border-panel-border px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em] text-panel-muted">
            PDF · p. 4 / 42
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-[1.06fr_0.94fr]">
          <div className="relative overflow-hidden rounded-2xl bg-[#f8f5ee] p-5 text-[#1b1f25] sm:p-6">
            <div className="flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.14em] text-[#707783]">
              <span>Employee Handbook</span>
              <span>Page 4</span>
            </div>
            <h3 className="mt-5 font-display text-2xl tracking-[-0.01em] text-[#181c22] sm:text-[1.7rem]">
              4. Remote Work
            </h3>
            <p className="mt-2.5 text-[11px] leading-5 text-[#5b626d]">
              Remote work arrangements are available to
              eligible employees and should support the
              needs of the team.
            </p>

            <div className="relative mt-3 overflow-hidden rounded-lg border-l-2 border-[#bd5631] bg-[#bd5631]/10 p-3 ring-1 ring-[#bd5631]/20">
              <p className="text-xs leading-5 text-[#252a31]">
                Remote work requires manager approval and is
                limited to three days per week. Requests
                should be submitted at least two business
                days in advance.
                <span className="ml-1 inline-flex rounded bg-[#bd5631] px-1 py-0.5 align-middle font-mono text-[8px] font-semibold text-white">
                  [1]
                </span>
              </p>
              <span className="animate-beam pointer-events-none absolute inset-x-0 top-0 h-9 bg-gradient-to-b from-transparent via-[#bd5631]/25 to-transparent" />
            </div>

            <div className="mt-4 space-y-2">
              <div className="h-1.5 w-11/12 rounded-full bg-[#d9d2c5]" />
              <div className="h-1.5 w-full rounded-full bg-[#d9d2c5]" />
              <div className="h-1.5 w-4/5 rounded-full bg-[#d9d2c5]" />
              <div className="h-1.5 w-9/12 rounded-full bg-[#d9d2c5]" />
            </div>

            <div className="mt-5 flex items-center gap-2 border-t border-[#e4ddd1] pt-3">
              <span className="flex h-5 w-5 items-center justify-center rounded-md bg-[#bd5631]/10 text-[#bd5631]">
                <TargetIcon className="h-3 w-3" />
              </span>
              <span className="text-[10px] font-medium text-[#5b626d]">
                Exact passage highlighted in source
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-3">
            <div className="rounded-2xl border border-panel-border bg-panel/75 p-4">
              <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-panel-accent">
                Grounded answer
              </p>
              <p className="mt-2 text-sm leading-6 text-panel-foreground">
                Remote work requires manager approval and is
                limited to three days per week.
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <span className="inline-flex items-center gap-1 rounded-md border border-panel-accent/30 bg-panel-accent/10 px-2 py-1 text-[10px] text-panel-foreground">
                  <span className="font-mono font-semibold text-panel-accent">
                    [1]
                  </span>
                  Handbook v3 · p. 4
                </span>
                <span className="inline-flex items-center gap-1 rounded-md border border-panel-border bg-white/[0.04] px-2 py-1 text-[10px] text-panel-muted">
                  <span className="font-mono font-semibold text-panel-accent">
                    [2]
                  </span>
                  Policy · § 2.1
                </span>
              </div>
            </div>

            <div className="rounded-2xl border border-panel-border bg-white/[0.04] p-4">
              <div className="flex items-center gap-2">
                <LayersIcon className="h-4 w-4 text-panel-accent" />
                <p className="text-xs font-medium text-panel-foreground">
                  Version-locked evidence
                </p>
              </div>
              <p className="mt-1.5 text-xs leading-5 text-panel-muted">
                Citations keep the page, section, and version
                they came from. New uploads never rewrite
                history.
              </p>
            </div>

            <div className="rounded-2xl border border-panel-border bg-white/[0.04] p-4">
              <div className="flex items-center gap-2">
                <ShieldCheckIcon className="h-4 w-4 text-panel-accent" />
                <p className="text-xs font-medium text-panel-foreground">
                  No evidence? No guess.
                </p>
              </div>
              <p className="mt-1.5 text-xs leading-5 text-panel-muted">
                When permitted sources don&apos;t contain the
                answer, DocuTrace says so instead of
                improvising.
              </p>
            </div>
          </div>
        </div>
      </div>

      <p className="mt-3 text-center font-mono text-[10px] uppercase tracking-[0.14em] text-panel-muted/70">
        Illustrative preview · citation on page 4
      </p>
    </div>
  );
}

function SecuritySection() {
  const securityCards = [
    {
      icon: ShieldCheckIcon,
      title: "Permission-aware retrieval",
      description:
        "Checks run before any passage reaches the model's context.",
    },
    {
      icon: UsersIcon,
      title: "Role-based workspace access",
      description:
        "Admin, manager, and employee limits enforced by the API on every request.",
    },
    {
      icon: ScrollTextIcon,
      title: "Append-only audit trail",
      description:
        "Audit event fails — the action rolls back with it.",
    },
    {
      icon: LockIcon,
      title: "Rotating sessions",
      description:
        "Short-lived access tokens and single-use refresh rotation with reuse detection.",
    },
    {
      icon: HistoryIcon,
      title: "Version-safe sources",
      description:
        "Activate, archive, and roll back versions without breaking historical citations.",
    },
    {
      icon: ActivityIcon,
      title: "Request hygiene",
      description:
        "Rate limits, structured validation, and redacted request logs on every endpoint.",
    },
  ];

  const auditEvents = [
    {
      action: "document.version_activated",
      actor: "Maya K. · ORG_ADMIN",
      target: "Remote Work Policy · v2",
      time: "2 min ago",
      color: "bg-accent",
    },
    {
      action: "collection.permissions_updated",
      actor: "Daniel R. · MANAGER",
      target: "Finance · 3 rules changed",
      time: "18 min ago",
      color: "bg-sage",
    },
    {
      action: "search.executed",
      actor: "Priya S. · EMPLOYEE",
      target: "4 permitted documents",
      time: "26 min ago",
      color: "bg-gold",
    },
    {
      action: "member.role_changed",
      actor: "Maya K. · ORG_ADMIN",
      target: "Jordan L. → MANAGER",
      time: "1 hr ago",
      color: "bg-accent",
    },
    {
      action: "document.uploaded",
      actor: "Daniel R. · MANAGER",
      target: "Benefits Addendum 2026 · v1",
      time: "3 hr ago",
      color: "bg-sage",
    },
  ];

  return (
    <section
      id="security"
      className="scroll-mt-24 py-20 sm:py-28 lg:py-32"
    >
      <div className="mx-auto w-full max-w-7xl px-5 sm:px-8 lg:px-10">
        <Reveal className="max-w-3xl">
          <p className="eyebrow">Security &amp; governance</p>
          <h2 className="text-balance mt-4 font-display text-4xl leading-[1.03] tracking-[-0.02em] text-foreground sm:text-5xl lg:text-6xl">
            Built for documents you{" "}
            <span className="text-accent">
              can&apos;t afford to get wrong.
            </span>
          </h2>
          <p className="mt-5 max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg">
            Access checked before retrieval. Actions recorded
            as they happen. Trust is the architecture — not a
            badge.
          </p>
        </Reveal>

        <div className="mt-12 grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[1.05fr_0.95fr] lg:gap-8">
          <Reveal className="grid gap-3 sm:grid-cols-2">
            {securityCards.map((card) => {
              const Icon = card.icon;

              return (
                <article
                  key={card.title}
                  className="group rounded-2xl border border-border bg-card p-5 shadow-[var(--shadow-card)] transition duration-300 hover:-translate-y-0.5 hover:border-border-strong"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-background text-accent">
                    <Icon className="h-4 w-4" />
                  </span>
                  <h3 className="mt-3.5 text-sm font-semibold tracking-[-0.01em] text-foreground">
                    {card.title}
                  </h3>
                  <p className="mt-1.5 text-[13px] leading-5 text-muted-foreground">
                    {card.description}
                  </p>
                </article>
              );
            })}
          </Reveal>

          <Reveal delay={120} className="lg:sticky lg:top-24">
            <div className="surface-card relative overflow-hidden p-4 sm:p-5">
              <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-accent/10 blur-3xl" />

              <div className="relative flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-border bg-background text-accent">
                    <ScrollTextIcon className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-foreground">
                      Audit stream
                    </p>
                    <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                      Append-only · org-scoped
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-sage/25 bg-sage/10 px-2.5 py-1 text-[10px] font-medium text-sage">
                  <span className="h-1.5 w-1.5 rounded-full bg-sage" />
                  Live
                </span>
              </div>

              <div className="relative mt-4 rounded-2xl border border-panel-border bg-panel p-4 text-panel-foreground">
                <div className="space-y-3">
                  {auditEvents.map((event, index) => (
                    <div
                      key={event.action + event.time}
                      className="flex items-start gap-3 rounded-xl border border-panel-border bg-white/[0.035] p-3"
                    >
                      <span className="relative mt-1 flex h-2 w-2 shrink-0">
                        {index === 0 ? (
                          <span
                            className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-50 ${event.color}`}
                          />
                        ) : null}
                        <span
                          className={`relative inline-flex h-2 w-2 rounded-full ${event.color}`}
                        />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                          <p className="truncate font-mono text-[11px] font-medium text-panel-foreground">
                            {event.action}
                          </p>
                          <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-panel-muted">
                            {event.time}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-xs text-panel-muted">
                          {event.target}
                        </p>
                        <p className="mt-1 font-mono text-[10px] text-panel-muted/80">
                          {event.actor}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-4 flex items-center gap-2 border-t border-panel-border pt-3">
                  <LockIcon className="h-3.5 w-3.5 text-panel-accent" />
                  <p className="text-[11px] leading-4 text-panel-muted">
                    Append-only at the database layer.
                    Update and delete are revoked.
                  </p>
                </div>
              </div>

              <p className="relative mt-3 text-center font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                Illustrative events
              </p>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

export default function LandingPage() {
  const year = 2026;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />

      <main>
        {/* Hero */}
        <section className="relative isolate overflow-hidden">
          <div className="bg-grid-soft pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_top,black_18%,transparent_72%)]" />
          <div className="pointer-events-none absolute -left-40 top-0 h-[34rem] w-[34rem] animate-pulse-soft rounded-full bg-accent/15 blur-3xl" />
          <div className="pointer-events-none absolute -right-40 top-10 h-[30rem] w-[30rem] rounded-full bg-sage/10 blur-3xl" />

          <div className="relative mx-auto grid w-full max-w-7xl grid-cols-[minmax(0,1fr)] gap-14 px-5 pb-20 pt-14 sm:px-8 sm:pb-24 sm:pt-20 lg:grid-cols-[1.03fr_0.97fr] lg:items-center lg:gap-10 lg:px-10 lg:pb-28 lg:pt-24">
            <div className="min-w-0 max-w-2xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card/70 px-3 py-1.5 text-xs text-muted-foreground shadow-sm backdrop-blur">
                <span className="relative flex h-1.5 w-1.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-50" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-accent" />
                </span>
                Traceable answers for teams that need receipts
              </div>

              <h1 className="text-balance mt-6 font-display text-[3.2rem] leading-[1.0] tracking-[-0.025em] text-foreground sm:text-6xl lg:text-[4.75rem] xl:text-[5.25rem]">
                Ask your documents.
                <span className="block text-accent">
                  See the proof.
                </span>
              </h1>

              <p className="mt-6 max-w-xl text-base leading-7 text-muted-foreground sm:text-lg">
                DocuTrace turns scattered PDFs and DOCX into
                grounded answers — every claim cited to the
                exact page and version.
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                <LandingPrimaryCta className="h-12 px-5 text-[15px]" />
                <Link
                  href="#trace-demo"
                  className="btn-secondary h-12 px-5 text-[15px]"
                >
                  See how a trace works
                  <ArrowRightIcon className="h-4 w-4" />
                </Link>
              </div>

              <ul className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2.5 text-xs text-muted-foreground sm:text-[13px]">
                {heroProofPoints.map((point) => (
                  <li
                    key={point}
                    className="inline-flex items-center gap-1.5"
                  >
                    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-sage/15 text-sage">
                      <CheckIcon
                        className="h-2.5 w-2.5"
                        strokeWidth={2.6}
                      />
                    </span>
                    {point}
                  </li>
                ))}
              </ul>
            </div>

            <div className="relative min-w-0 animate-rise lg:pl-2">
              <HeroScannerVisual />
            </div>
          </div>

          <div className="relative border-y border-border/70 bg-card/45 py-4 backdrop-blur">
            <div className="mask-fade-x overflow-hidden">
              <div className="animate-marquee flex w-max items-center">
                {[0, 1].map((group) => (
                  <div
                    key={group}
                    className="flex shrink-0 items-center gap-7 pr-7"
                    aria-hidden={group === 1}
                  >
                    {marqueeItems.map((item) => (
                      <span
                        key={`${group}-${item}`}
                        className="inline-flex items-center gap-7 whitespace-nowrap text-xs font-medium uppercase tracking-[0.13em] text-muted-foreground"
                      >
                        {item}
                        <span className="h-1 w-1 rounded-full bg-accent/60" />
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* How it works + live trace */}
        <section
          id="trace-demo"
          className="scroll-mt-24 py-20 sm:py-28 lg:py-32"
        >
          <div className="mx-auto grid w-full max-w-7xl grid-cols-[minmax(0,1fr)] gap-12 px-5 sm:px-8 lg:grid-cols-[0.82fr_1.18fr] lg:items-center lg:gap-14 lg:px-10">
            <Reveal>
              <p
                id="how-it-works"
                className="eyebrow scroll-mt-24"
              >
                How it works
              </p>
              <h2 className="text-balance mt-4 font-display text-4xl leading-[1.03] tracking-[-0.02em] text-foreground sm:text-5xl lg:text-[3.4rem]">
                From question to cited answer in one visible{" "}
                <span className="text-accent">trace.</span>
              </h2>
              <p className="mt-5 text-base leading-7 text-muted-foreground sm:text-[17px]">
                Scope retrieval to what you&apos;re allowed to
                see, find the strongest passages, and answer
                only when the evidence holds up.
              </p>

              <ol className="mt-8 space-y-4">
                {[
                  {
                    number: "01",
                    title: "Scope the search",
                    copy: "Roles, collections, and document permissions apply first — never after.",
                    icon: ShieldCheckIcon,
                  },
                  {
                    number: "02",
                    title: "Retrieve and rerank",
                    copy: "Keyword and semantic search find candidates; a reranking pass keeps the strongest.",
                    icon: LayersIcon,
                  },
                  {
                    number: "03",
                    title: "Answer with evidence",
                    copy: "Every answer carries citations to the exact page, tied to the active version.",
                    icon: QuoteIcon,
                  },
                ].map((item) => {
                  const Icon = item.icon;

                  return (
                    <li
                      key={item.number}
                      className="flex gap-4 rounded-2xl border border-transparent p-1 transition hover:border-border hover:bg-card/50 sm:p-2"
                    >
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-accent shadow-sm">
                        <Icon className="h-[18px] w-[18px]" />
                      </span>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-accent">
                            {item.number}
                          </span>
                          <h3 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
                            {item.title}
                          </h3>
                        </div>
                        <p className="mt-1 text-sm leading-6 text-muted-foreground">
                          {item.copy}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>

              <div className="mt-8 flex items-center gap-2.5 rounded-2xl border border-dashed border-border bg-card/50 px-4 py-3">
                <TargetIcon className="h-4 w-4 shrink-0 text-accent" />
                <p className="text-xs leading-5 text-muted-foreground">
                  Sample questions are illustrative — the
                  pipeline is real.
                </p>
              </div>
            </Reveal>

            <Reveal delay={120}>
              <TraceDemo />
            </Reveal>
          </div>
        </section>

        {/* Capabilities bento */}
        <section
          id="capabilities"
          className="scroll-mt-24 border-y border-border/70 bg-muted/35 py-20 sm:py-28 lg:py-32"
        >
          <div className="mx-auto w-full max-w-7xl px-5 sm:px-8 lg:px-10">
            <Reveal className="max-w-3xl">
              <p className="eyebrow">Capabilities</p>
              <h2 className="text-balance mt-4 font-display text-4xl leading-[1.03] tracking-[-0.02em] text-foreground sm:text-5xl lg:text-[3.4rem]">
                Not a black box.{" "}
                <span className="text-accent">
                  A visible chain of evidence.
                </span>
              </h2>
              <p className="mt-5 max-w-2xl text-base leading-7 text-muted-foreground sm:text-[17px]">
                Ask harder questions of your documents — and
                trust the answers.
              </p>
            </Reveal>

            <CapabilityStack />
          </div>
        </section>

        {/* Traceability dark band */}
        <section
          id="traceability"
          className="relative scroll-mt-24 overflow-hidden bg-panel py-20 text-panel-foreground sm:py-28 lg:py-32"
        >
          <div className="bg-panel-grid pointer-events-none absolute inset-0 opacity-70" />
          <div className="pointer-events-none absolute -right-32 top-1/4 h-[28rem] w-[28rem] animate-pulse-soft rounded-full bg-panel-accent/15 blur-3xl" />
          <div className="pointer-events-none absolute -left-24 bottom-0 h-80 w-80 rounded-full bg-sage/15 blur-3xl" />

          <div className="relative mx-auto grid w-full max-w-7xl grid-cols-[minmax(0,1fr)] gap-12 px-5 sm:px-8 lg:grid-cols-[0.86fr_1.14fr] lg:items-center lg:gap-16 lg:px-10">
            <Reveal>
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-panel-accent">
                Proof, not just prose
              </p>
              <h2 className="text-balance mt-4 font-display text-4xl leading-[1.02] tracking-[-0.02em] text-panel-foreground sm:text-5xl lg:text-[3.75rem]">
                Click a citation.
                <br />
                <span className="text-panel-accent">
                  Land on the page.
                </span>
              </h2>
              <p className="mt-5 max-w-lg text-base leading-7 text-panel-muted sm:text-[17px]">
                Every claim keeps its exact page, section, and
                version attached — review an answer in seconds,
                not a scavenger hunt.
              </p>

              <ul className="mt-8 space-y-3.5">
                {[
                  "Citations link back to the exact passage.",
                  "Evidence stays version-locked after newer uploads.",
                  "Clean abstention when sources don't contain the answer.",
                  "Permission checks run before retrieval, not as an afterthought.",
                ].map((item) => (
                  <li
                    key={item}
                    className="flex items-start gap-3 text-sm leading-6 text-panel-foreground/90"
                  >
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-panel-accent/15 text-panel-accent">
                      <CheckIcon
                        className="h-3 w-3"
                        strokeWidth={2.4}
                      />
                    </span>
                    {item}
                  </li>
                ))}
              </ul>

              <div className="mt-8 border-l-2 border-panel-accent/60 pl-4">
                <p className="font-display text-xl leading-8 text-panel-foreground sm:text-2xl">
                  &ldquo;If the evidence isn&apos;t there,
                  DocuTrace says so.&rdquo;
                </p>
                <p className="mt-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-panel-muted">
                  Grounded by default
                </p>
              </div>
            </Reveal>

            <Reveal delay={140}>
              <TraceViewerMock />
            </Reveal>
          </div>
        </section>

        <SecuritySection />

        {/* Closing CTA */}
        <section className="pb-20 sm:pb-28 lg:pb-32">
          <div className="mx-auto w-full max-w-7xl px-5 sm:px-8 lg:px-10">
            <Reveal>
              <div className="relative overflow-hidden rounded-[2rem] border border-border bg-card px-6 py-12 shadow-[var(--shadow-card)] sm:px-12 sm:py-16 lg:px-16 lg:py-20">
                <div className="bg-grid-soft pointer-events-none absolute inset-0 opacity-70 [mask-image:radial-gradient(ellipse_at_right,black_5%,transparent_75%)]" />
                <div className="pointer-events-none absolute -right-20 -top-24 h-96 w-96 animate-pulse-soft rounded-full bg-accent/15 blur-3xl" />
                <div className="pointer-events-none absolute -bottom-32 left-1/3 h-72 w-72 rounded-full bg-sage/10 blur-3xl" />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-12 right-4 hidden select-none font-display text-[13rem] leading-none opacity-40 lg:block"
                  style={{ color: "var(--border)" }}
                >
                  Trace
                </span>

                <div className="relative max-w-2xl">
                  <p className="eyebrow">Start your first trace</p>
                  <h2 className="text-balance mt-4 font-display text-4xl leading-[1.02] tracking-[-0.02em] text-foreground sm:text-5xl lg:text-[3.7rem]">
                    Bring your documents.{" "}
                    <span className="text-accent">
                      Keep the receipts.
                    </span>
                  </h2>
                  <p className="mt-5 max-w-xl text-base leading-7 text-muted-foreground sm:text-[17px]">
                    Create a workspace, upload a handbook, ask
                    a question — then follow the trace back to
                    the page.
                  </p>

                  <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                    <LandingPrimaryCta className="h-12 px-5 text-[15px]" />
                    <Link
                      href="/login"
                      className="btn-secondary h-12 px-5 text-[15px]"
                    >
                      Sign in to your workspace
                      <ArrowUpRightIcon className="h-4 w-4" />
                    </Link>
                  </div>

                  <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      <LockIcon className="h-3.5 w-3.5 text-accent" />
                      Permission-aware from day one
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <GaugeIcon className="h-3.5 w-3.5 text-accent" />
                      Page-level citations
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <ScrollTextIcon className="h-3.5 w-3.5 text-accent" />
                      Audit trail included
                    </span>
                  </div>
                </div>
              </div>
            </Reveal>
          </div>
        </section>
      </main>

      <footer className="border-t border-border/70">
        <div className="mx-auto w-full max-w-7xl px-5 py-10 sm:px-8 lg:px-10">
          <div className="flex flex-col gap-8 sm:flex-row sm:items-start sm:justify-between">
            <div className="max-w-sm">
              <Brand />
              <p className="mt-3 text-sm leading-6 text-muted-foreground">
                Traceable answers from your
                organization&apos;s documents — grounded,
                permission-aware, recorded.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-8 text-sm sm:flex sm:gap-12 lg:gap-16">
              <div>
                <p className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
                  Product
                </p>
                <ul className="mt-3 space-y-2.5 text-muted-foreground">
                  <li>
                    <a
                      href="#how-it-works"
                      className="transition hover:text-foreground"
                    >
                      How it works
                    </a>
                  </li>
                  <li>
                    <a
                      href="#capabilities"
                      className="transition hover:text-foreground"
                    >
                      Capabilities
                    </a>
                  </li>
                  <li>
                    <a
                      href="#traceability"
                      className="transition hover:text-foreground"
                    >
                      Traceability
                    </a>
                  </li>
                  <li>
                    <a
                      href="#security"
                      className="transition hover:text-foreground"
                    >
                      Security
                    </a>
                  </li>
                </ul>
              </div>

              <div>
                <p className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
                  Account
                </p>
                <ul className="mt-3 space-y-2.5 text-muted-foreground">
                  <li>
                    <Link
                      href="/login"
                      className="transition hover:text-foreground"
                    >
                      Sign in
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/register"
                      className="transition hover:text-foreground"
                    >
                      Create account
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/dashboard"
                      className="transition hover:text-foreground"
                    >
                      Dashboard
                    </Link>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <div className="mt-8 flex flex-col gap-2 border-t border-border/70 pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
            <p>© {year} DocuTrace. All rights reserved.</p>
            <p className="font-mono text-[10px] uppercase tracking-[0.14em]">
              Answers with sources. Actions with receipts.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
