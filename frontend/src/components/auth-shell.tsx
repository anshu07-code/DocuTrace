import type { ReactNode } from "react";

import { Brand } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";

export function AuthShell({
  children,
}: {
  children: ReactNode;
}) {
  const year = 2026;

  return (
    <div className="relative flex min-h-screen bg-background text-foreground">
      <aside className="relative hidden w-[46%] max-w-[660px] flex-col justify-between overflow-hidden bg-panel p-10 text-panel-foreground lg:flex xl:p-14">
        <div className="pointer-events-none absolute inset-0 bg-panel-grid opacity-70" />
        <div className="pointer-events-none absolute -right-24 top-1/3 h-96 w-96 animate-pulse-soft rounded-full bg-panel-accent/20 blur-3xl" />
        <div className="pointer-events-none absolute -left-28 bottom-0 h-80 w-80 rounded-full bg-sage/20 blur-3xl" />

        <div className="relative">
          <Brand href="/" inverted />
        </div>

        <div className="relative py-10">
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-panel-accent">
            Traceable document intelligence
          </p>
          <h2 className="mt-5 font-display text-5xl leading-[1.02] tracking-[-0.02em] xl:text-6xl">
            Every answer
            <br />
            <span className="text-panel-accent">
              shows its work.
            </span>
          </h2>
          <p className="mt-5 max-w-md text-sm leading-7 text-panel-muted">
            Ask across your organization&apos;s PDFs and DOCX
            files. Get grounded answers with page-level
            citations, permission-aware retrieval, and an
            audit trail behind every action.
          </p>

          <div className="mt-9 max-w-md rounded-2xl border border-panel-border bg-white/[0.045] p-5 backdrop-blur">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-panel-muted">
              A trace in motion
            </p>
            <div className="mt-4 flex items-start gap-3">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-panel-border bg-white/[0.04] font-mono text-[10px] text-panel-accent">
                Q
              </span>
              <p className="text-sm leading-6 text-panel-foreground">
                What is the remote work approval policy?
              </p>
            </div>
            <div className="my-4 ml-[13px] h-7 border-l border-dashed border-panel-border" />
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-panel-accent font-mono text-[10px] font-semibold text-panel-accent-foreground">
                A
              </span>
              <div>
                <p className="text-sm leading-6 text-panel-foreground">
                  Remote work requires manager approval and is
                  limited to three days per week.
                  <span className="ml-1.5 inline-flex items-center rounded-md border border-panel-accent/30 bg-panel-accent/10 px-1.5 py-0.5 align-middle font-mono text-[10px] text-panel-accent">
                    p. 4
                  </span>
                </p>
                <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.16em] text-panel-muted">
                  Employee Handbook v3 · 2 sources verified
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="relative flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-panel-muted">
          <span>Page-level citations</span>
          <span className="h-1 w-1 rounded-full bg-panel-muted/50" />
          <span>Role-aware access</span>
          <span className="h-1 w-1 rounded-full bg-panel-muted/50" />
          <span>Append-only audit</span>
        </div>
      </aside>

      <main className="relative flex min-h-screen flex-1 flex-col overflow-hidden">
        <div className="pointer-events-none absolute inset-0 bg-grid-soft opacity-60 [mask-image:radial-gradient(ellipse_at_top,black_10%,transparent_70%)]" />

        <header className="relative flex items-center justify-between px-5 py-5 sm:px-8 lg:justify-end">
          <div className="lg:hidden">
            <Brand />
          </div>
          <ThemeToggle />
        </header>

        <div className="relative flex flex-1 items-center justify-center px-5 pb-10 sm:px-8">
          <div className="surface-card w-full max-w-[420px] animate-rise p-6 sm:p-8">
            {children}
          </div>
        </div>

        <footer className="relative px-5 pb-6 text-center text-xs text-muted-foreground sm:px-8">
          © {year} DocuTrace · Built for traceable answers.
        </footer>
      </main>
    </div>
  );
}
