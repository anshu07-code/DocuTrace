"use client";

import {
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import Link from "next/link";

import {
  Badge,
  PageHeader,
  Spinner,
  WorkspaceGate,
} from "@/components/app-ui";
import {
  AlertCircleIcon,
  FileTextIcon,
  FilterIcon,
  FolderIcon,
  SearchIcon,
  SparklesIcon,
} from "@/components/icons";
import { useOrg } from "@/components/org-provider";
import { Select } from "@/components/select";
import { apiFetch } from "@/lib/api";
import type { CollectionRecord } from "@/lib/documents";
import { errorMessage, formatNumber } from "@/lib/format";

type SearchHit = {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  collectionId: string;
  collectionName: string;
  activeVersionId: string;
  ordinal: number;
  text: string;
  tokenCount: number | null;
  pageStart: number | null;
  pageEnd: number | null;
  headingPath: string[] | null;
  blockIds: string[] | null;
  score: number;
  rank: number;
};

type SearchResponse = {
  question: string;
  topK: number;
  hits: SearchHit[];
  meta: {
    accessibleDocumentCount: number;
    searchableDocumentCount: number;
    hitCount: number;
  };
};

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "that",
  "this",
  "from",
  "what",
  "when",
  "where",
  "which",
  "who",
  "how",
  "are",
  "was",
  "were",
  "does",
  "did",
  "into",
  "about",
  "have",
  "has",
  "been",
  "will",
  "your",
  "our",
  "their",
  "its",
  "not",
  "but",
  "can",
  "could",
  "should",
  "would",
  "under",
  "over",
  "per",
  "within",
]);

const EXAMPLE_QUESTIONS = [
  "What is the remote work approval policy?",
  "How many days of annual leave do employees get?",
  "What are the information security requirements?",
];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildQueryTerms(question: string): string[] {
  const words = question.toLowerCase().match(/[a-z0-9]{3,}/g) ?? [];
  const unique = Array.from(
    new Set(words.filter((word) => !STOP_WORDS.has(word)))
  );

  unique.sort((a, b) => b.length - a.length);

  return unique.slice(0, 8);
}

function HighlightedText({
  text,
  terms,
}: {
  text: string;
  terms: string[];
}) {
  const content = useMemo<ReactNode>(() => {
    if (terms.length === 0) {
      return text;
    }

    const pattern = new RegExp(
      `(${terms.map(escapeRegExp).join("|")})`,
      "gi"
    );
    const parts = text.split(pattern);

    return parts.map((part, index) =>
      index % 2 === 1 ? (
        <mark
          key={index}
          className="rounded bg-accent/15 px-0.5 text-foreground"
        >
          {part}
        </mark>
      ) : (
        <span key={index}>{part}</span>
      )
    );
  }, [text, terms]);

  return <>{content}</>;
}

function pageLabel(hit: SearchHit): string | null {
  if (hit.pageStart === null && hit.pageEnd === null) {
    return null;
  }

  if (
    hit.pageStart !== null &&
    hit.pageEnd !== null &&
    hit.pageStart !== hit.pageEnd
  ) {
    return `pp. ${hit.pageStart}–${hit.pageEnd}`;
  }

  return `p. ${hit.pageStart ?? hit.pageEnd}`;
}

function SearchWorkspace({ orgId }: { orgId: string }) {
  const [collections, setCollections] = useState<
    CollectionRecord[]
  >([]);
  const [question, setQuestion] = useState("");
  const [topK, setTopK] = useState(5);
  const [collectionId, setCollectionId] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [showFilters, setShowFilters] = useState(false);

  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SearchResponse | null>(
    null
  );

  useEffect(() => {
    let active = true;

    apiFetch<{ collections: CollectionRecord[] }>(
      `/organizations/${orgId}/collections`
    )
      .then((response) => {
        if (active) {
          setCollections(response.collections);
        }
      })
      .catch(() => {
        // Filters degrade gracefully without collection options.
      });

    return () => {
      active = false;
    };
  }, [orgId]);

  const filterCount =
    (collectionId ? 1 : 0) +
    (topK !== 5 ? 1 : 0) +
    (dateFrom ? 1 : 0) +
    (dateTo ? 1 : 0);

  async function runSearch(
    event?: FormEvent<HTMLFormElement>
  ) {
    event?.preventDefault();
    setError(null);

    const trimmed = question.trim();

    if (!trimmed) {
      setError("Enter a question to search your documents.");
      return;
    }

    if (dateFrom && dateTo && dateFrom > dateTo) {
      setError(
        "The start date must be on or before the end date."
      );
      return;
    }

    setSearching(true);

    try {
      const body: Record<string, unknown> = {
        orgId,
        question: trimmed,
        topK,
      };

      if (collectionId) {
        body.collectionId = collectionId;
      }

      if (dateFrom) {
        body.dateFrom = new Date(
          `${dateFrom}T00:00:00`
        ).toISOString();
      }

      if (dateTo) {
        body.dateTo = new Date(
          `${dateTo}T23:59:59.999`
        ).toISOString();
      }

      const response = await apiFetch<SearchResponse>(
        "/search",
        {
          method: "POST",
          body,
        }
      );

      setResult(response);
    } catch (err) {
      setError(
        errorMessage(
          err,
          "Search failed. Please check your connection and try again."
        )
      );
    } finally {
      setSearching(false);
    }
  }

  function handleQuestionKeyDown(
    event: KeyboardEvent<HTMLTextAreaElement>
  ) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  const terms = useMemo(
    () =>
      result ? buildQueryTerms(result.question) : [],
    [result]
  );

  return (
    <div>
      <PageHeader
        eyebrow="Intelligence"
        title="Search"
        description="Find the exact passages that matter. Every hit respects your permissions and points back to a page in the active document version."
      />

      <form
        onSubmit={runSearch}
        className="surface-card mt-8 p-4 sm:p-5"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="min-w-0 flex-1">
            <span className="field-label">Question</span>
            <textarea
              rows={2}
              maxLength={2000}
              placeholder="Ask a question about your organization's documents…"
              value={question}
              onChange={(event) =>
                setQuestion(event.target.value)
              }
              onKeyDown={handleQuestionKeyDown}
              className="field-input resize-none"
            />
          </label>
          <button
            type="submit"
            disabled={searching}
            className="btn-primary shrink-0 sm:mb-[1px]"
          >
            {searching ? (
              <>
                <Spinner />
                Searching…
              </>
            ) : (
              <>
                <SearchIcon className="h-4 w-4" />
                Search
              </>
            )}
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowFilters((value) => !value)}
              aria-expanded={showFilters}
              className={`btn-ghost px-3 py-1.5 text-xs ${
                showFilters || filterCount > 0
                  ? "text-foreground"
                  : ""
              }`}
            >
              <FilterIcon className="h-3.5 w-3.5" />
              Refine search
              {filterCount > 0 ? (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold text-accent-foreground">
                  {filterCount}
                </span>
              ) : null}
            </button>
            {filterCount > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setTopK(5);
                  setCollectionId("");
                  setDateFrom("");
                  setDateTo("");
                }}
                className="text-xs text-muted-foreground underline decoration-border underline-offset-4 transition hover:text-foreground"
              >
                Clear filters
              </button>
            ) : null}
          </div>
          <p className="text-[11px] text-muted-foreground">
            Press Enter to search · Shift + Enter for a new line
          </p>
        </div>

        {showFilters ? (
          <div className="mt-4 grid gap-3 border-t border-border pt-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block">
              <span className="field-label">Collection</span>
              <Select
                value={collectionId}
                onChange={setCollectionId}
                options={[
                  { value: "", label: "All collections" },
                  ...collections.map((collection) => ({
                    value: collection.id,
                    label: collection.name,
                  })),
                ]}
              />
            </label>

            <label className="block">
              <span className="field-label">
                Results to return
              </span>
              <Select
                value={topK}
                onChange={(next) => setTopK(Number(next))}
                options={[3, 5, 8, 10, 20].map((value) => ({
                  value: String(value),
                  label: `Top ${value}`,
                }))}
              />
            </label>

            <label className="block">
              <span className="field-label">
                Uploaded from
              </span>
              <input
                type="date"
                value={dateFrom}
                onChange={(event) =>
                  setDateFrom(event.target.value)
                }
                className="field-input"
              />
            </label>

            <label className="block">
              <span className="field-label">Uploaded to</span>
              <input
                type="date"
                value={dateTo}
                onChange={(event) =>
                  setDateTo(event.target.value)
                }
                className="field-input"
              />
            </label>
          </div>
        ) : null}

        {error ? (
          <div className="mt-4">
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm leading-5 text-red-700 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-300"
            >
              <AlertCircleIcon className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          </div>
        ) : null}
      </form>

      {!result && !searching ? (
        <div className="mt-6 grid gap-4 lg:grid-cols-[1.05fr_0.95fr]">
          <div className="surface-card relative overflow-hidden p-6 sm:p-8">
            <div className="bg-grid-soft pointer-events-none absolute inset-0 opacity-50" />
            <div className="relative">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-foreground text-background">
                <SparklesIcon className="h-5 w-5" />
              </span>
              <h2 className="mt-5 font-display text-2xl leading-[1.08] tracking-[-0.02em] text-foreground">
                Search the exact passages,
                <br />
                not just the documents.
              </h2>
              <p className="mt-3 max-w-lg text-sm leading-7 text-muted-foreground">
                DocuTrace embeds each chunk with its page
                references and headings, then ranks the best
                matches inside the documents you are allowed to
                read. Use it to verify a policy, locate a clause,
                or jump straight to the source before asking chat.
              </p>
            </div>
          </div>

          <div className="surface-card min-w-0 p-6 sm:p-8">
            <p className="eyebrow">Try a question</p>
            <div className="mt-4 space-y-2.5">
              {EXAMPLE_QUESTIONS.map((example) => (
                <button
                  key={example}
                  type="button"
                  onClick={() => setQuestion(example)}
                  className="group flex w-full items-center gap-3 rounded-2xl border border-border bg-background/60 px-4 py-3 text-left text-sm text-foreground transition hover:border-border-strong hover:bg-muted/70"
                >
                  <SearchIcon className="h-4 w-4 shrink-0 text-muted-foreground transition group-hover:text-accent" />
                  <span className="min-w-0 flex-1">
                    {example}
                  </span>
                </button>
              ))}
            </div>
            <p className="mt-5 text-xs leading-5 text-muted-foreground">
              Search is permission-aware: restricted collections
              and document deny rules are excluded before any
              ranking happens.
            </p>
          </div>
        </div>
      ) : null}

      {searching ? (
        <div className="mt-6 space-y-3" aria-live="polite">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Spinner className="h-4 w-4 text-accent" />
            Searching across your permitted documents…
          </div>
          {[0, 1, 2].map((item) => (
            <div
              key={item}
              className="surface-card space-y-3 p-5"
            >
              <div className="flex items-center gap-2">
                <div className="h-6 w-16 animate-pulse rounded-full bg-muted" />
                <div className="h-4 w-48 animate-pulse rounded-full bg-muted" />
              </div>
              <div className="h-3 w-full animate-pulse rounded-full bg-muted" />
              <div className="h-3 w-5/6 animate-pulse rounded-full bg-muted" />
            </div>
          ))}
        </div>
      ) : null}

      {result && !searching ? (
        <div className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
                Results for “{result.question}”
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {formatNumber(result.hits.length)}{" "}
                {result.hits.length === 1
                  ? "passage"
                  : "passages"}{" "}
                from{" "}
                {formatNumber(
                  result.meta.searchableDocumentCount
                )}{" "}
                searchable{" "}
                {result.meta.searchableDocumentCount === 1
                  ? "document"
                  : "documents"}{" "}
                · {formatNumber(
                  result.meta.accessibleDocumentCount
                )}{" "}
                accessible to you
              </p>
            </div>
            {result.hits.length > 0 ? (
              <Badge tone="accent">
                Ranked by hybrid relevance
              </Badge>
            ) : null}
          </div>

          {result.hits.length === 0 ? (
            <div className="surface-card mt-4 px-6 py-10 text-center">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-background text-accent">
                <SearchIcon className="h-5 w-5" />
              </span>
              <h3 className="mt-4 font-display text-xl tracking-[-0.015em] text-foreground">
                No matching passages found
              </h3>
              <p className="mx-auto mt-1.5 max-w-md text-sm leading-6 text-muted-foreground">
                Try rephrasing the question with different
                keywords, widen the collection or date filters,
                or make sure the relevant documents have finished
                indexing.
              </p>
            </div>
          ) : (
            <ol className="mt-4 space-y-3">
              {result.hits.map((hit) => {
                const page = pageLabel(hit);
                const headings = hit.headingPath ?? [];

                return (
                  <li
                    key={hit.chunkId}
                    className="surface-card min-w-0 p-4 sm:p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-3">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-foreground font-mono text-[11px] font-semibold text-background">
                          {hit.rank}
                        </span>
                        <div className="min-w-0">
                          <Link
                            href={`/documents/${hit.documentId}`}
                            className="inline-flex max-w-full items-center gap-1.5 truncate text-sm font-semibold tracking-[-0.01em] text-foreground underline decoration-border underline-offset-4 transition hover:decoration-accent"
                          >
                            <FileTextIcon className="h-3.5 w-3.5 shrink-0 text-accent" />
                            <span className="truncate">
                              {hit.documentTitle}
                            </span>
                          </Link>
                          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                            <span className="inline-flex items-center gap-1">
                              <FolderIcon className="h-3 w-3" />
                              {hit.collectionName}
                            </span>
                            {page ? (
                              <>
                                <span className="h-1 w-1 rounded-full bg-border-strong" />
                                <span>{page}</span>
                              </>
                            ) : null}
                            {headings.length > 0 ? (
                              <>
                                <span className="h-1 w-1 rounded-full bg-border-strong" />
                                <span className="truncate">
                                  {headings.join(" › ")}
                                </span>
                              </>
                            ) : null}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <Badge tone="accent">
                          score {hit.score.toFixed(3)}
                        </Badge>
                        {page ? <Badge>{page}</Badge> : null}
                      </div>
                    </div>

                    <p className="mt-3 border-t border-border pt-3 text-sm leading-6 text-foreground/90">
                      <HighlightedText
                        text={hit.text}
                        terms={terms}
                      />
                    </p>

                    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] text-muted-foreground">
                      <span>chunk #{hit.ordinal}</span>
                      {hit.tokenCount !== null ? (
                        <span>{hit.tokenCount} tokens</span>
                      ) : null}
                      <span className="truncate">
                        {hit.chunkId}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      ) : null}
    </div>
  );
}

export default function SearchPage() {
  const { currentOrgId, loading, error } = useOrg();

  return (
    <WorkspaceGate
      loading={loading}
      error={error}
      hasOrg={Boolean(currentOrgId)}
    >
      {currentOrgId ? (
        <SearchWorkspace key={currentOrgId} orgId={currentOrgId} />
      ) : null}
    </WorkspaceGate>
  );
}
