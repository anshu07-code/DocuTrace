"use client";

import {
  useEffect,
  useMemo,
  useState,
  type DragEvent,
  type FormEvent,
} from "react";
import Link from "next/link";

import {
  Badge,
  EmptyState,
  ErrorBanner,
  InlineAlert,
  Modal,
  PageHeader,
  Skeleton,
  Spinner,
  WorkspaceGate,
} from "@/components/app-ui";
import {
  AlertCircleIcon,
  ChevronRightIcon,
  FileTextIcon,
  FolderIcon,
  PlusIcon,
  RefreshIcon,
  TrashIcon,
  UploadIcon,
} from "@/components/icons";
import { useOrg } from "@/components/org-provider";
import { Select } from "@/components/select";
import { apiFetch } from "@/lib/api";
import {
  documentStatusMeta,
  isDocumentProcessing,
  type CollectionRecord,
  type DocumentRecord,
} from "@/lib/documents";
import {
  errorMessage,
  formatBytes,
  formatDate,
} from "@/lib/format";

const PAGE_SIZE = 20;

function deriveDocumentTitle(fileName: string): string {
  const base = fileName
    .replace(/\.(pdf|docx)$/i, "")
    .replace(/[_-]+/g, " ")
    .trim()
    .slice(0, 200);

  return base.length >= 2 ? base : "Untitled document";
}

const MAX_UPLOAD_BATCH = 10;

type QueuedUpload = {
  id: string;
  file: File;
  status: "pending" | "uploading" | "done" | "error";
  error: string | null;
};

function fileKey(file: File): string {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

function UploadDocumentModal({
  orgId,
  collections,
  open,
  onClose,
  onUploaded,
}: {
  orgId: string;
  collections: CollectionRecord[];
  open: boolean;
  onClose: () => void;
  onUploaded: (close: boolean) => void;
}) {
  const activeCollections = useMemo(
    () => collections.filter((item) => !item.archivedAt),
    [collections]
  );

  const [queue, setQueue] = useState<QueuedUpload[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [language, setLanguage] = useState("en");
  const [collectionId, setCollectionId] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }

    let active = true;

    void Promise.resolve().then(() => {
      if (!active) {
        return;
      }

      setCollectionId((previous) => {
        if (
          previous &&
          activeCollections.some(
            (item) => item.id === previous
          )
        ) {
          return previous;
        }

        return activeCollections[0]?.id ?? "";
      });
    });

    return () => {
      active = false;
    };
  }, [open, activeCollections]);

  function acceptFiles(incoming: File[]) {
    if (incoming.length === 0) {
      return;
    }

    let message: string | null = null;
    const keys = new Set(queue.map((entry) => fileKey(entry.file)));
    const additions: QueuedUpload[] = [];

    for (const next of incoming) {
      if (!/\.(pdf|docx)$/i.test(next.name)) {
        message = "Only PDF and DOCX files are allowed.";
        continue;
      }

      const key = fileKey(next);

      if (keys.has(key)) {
        continue;
      }

      if (queue.length + additions.length >= MAX_UPLOAD_BATCH) {
        message = `You can upload up to ${MAX_UPLOAD_BATCH} files at a time.`;
        break;
      }

      keys.add(key);
      additions.push({
        id: `${key}:${Math.random().toString(36).slice(2, 8)}`,
        file: next,
        status: "pending",
        error: null,
      });
    }

    setError(message);

    if (additions.length === 0) {
      return;
    }

    const total = queue.length + additions.length;
    setQueue((previous) => [...previous, ...additions]);

    if (total === 1) {
      setTitle((previous) =>
        previous.trim()
          ? previous
          : deriveDocumentTitle(additions[0].file.name)
      );
    }
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragOver(false);
    acceptFiles(Array.from(event.dataTransfer.files ?? []));
  }

  function removeQueued(id: string) {
    const remaining = queue.filter((entry) => entry.id !== id);
    setQueue(remaining);

    if (remaining.length === 1 && !title.trim()) {
      setTitle(deriveDocumentTitle(remaining[0].file.name));
    }

    if (remaining.length === 0) {
      setTitle("");
    }
  }

  function resetForm() {
    setQueue([]);
    setTitle("");
    setDescription("");
    setLanguage("en");
    setSourceUrl("");
    setError(null);
    setDragOver(false);
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (queue.length === 0) {
      setError(
        "Choose one or more PDF or DOCX files to upload."
      );
      return;
    }

    if (queue.length === 1 && title.trim().length < 2) {
      setError("Title must be at least 2 characters.");
      return;
    }

    if (!collectionId) {
      setError(
        "Select a collection. Create one first if none exist."
      );
      return;
    }

    const targets = queue.filter(
      (entry) => entry.status !== "done"
    );

    if (targets.length === 0) {
      return;
    }

    const singleFile = queue.length === 1;

    setError(null);
    setSubmitting(true);

    let successCount = 0;
    let failureCount = 0;

    try {
      for (const target of targets) {
        setQueue((previous) =>
          previous.map((entry) =>
            entry.id === target.id
              ? {
                  ...entry,
                  status: "uploading",
                  error: null,
                }
              : entry
          )
        );

        try {
          const formData = new FormData();
          formData.append("file", target.file);
          formData.append(
            "title",
            singleFile && title.trim().length >= 2
              ? title.trim()
              : deriveDocumentTitle(target.file.name)
          );
          formData.append(
            "language",
            language.trim() || "en"
          );
          formData.append("collectionId", collectionId);

          if (singleFile) {
            if (description.trim()) {
              formData.append(
                "description",
                description.trim()
              );
            }

            if (sourceUrl.trim()) {
              formData.append("sourceUrl", sourceUrl.trim());
            }
          }

          await apiFetch(
            `/organizations/${orgId}/documents`,
            {
              method: "POST",
              body: formData,
            }
          );

          successCount += 1;
          setQueue((previous) =>
            previous.map((entry) =>
              entry.id === target.id
                ? { ...entry, status: "done", error: null }
                : entry
            )
          );
        } catch (err: unknown) {
          failureCount += 1;
          const message = errorMessage(
            err,
            "We couldn't upload this document. Please try again."
          );

          setQueue((previous) =>
            previous.map((entry) =>
              entry.id === target.id
                ? { ...entry, status: "error", error: message }
                : entry
            )
          );
        }
      }

      if (failureCount === 0) {
        resetForm();
        onUploaded(true);
      } else {
        setError(
          `${failureCount} of ${targets.length} upload${
            targets.length === 1 ? "" : "s"
          } failed. Review the messages below and try again.`
        );

        if (successCount > 0) {
          onUploaded(false);
        }
      }
    } finally {
      setSubmitting(false);
    }
  }

  const pendingCount = queue.filter(
    (entry) => entry.status !== "done"
  ).length;
  const hasFailed = queue.some(
    (entry) => entry.status === "error"
  );

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!submitting) {
          onClose();
        }
      }}
      title="Upload documents"
      description="Add one or more PDF or DOCX files. Each document is parsed, chunked, and indexed for cited search."
      size="lg"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="btn-secondary"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="upload-document-form"
            disabled={
              submitting || activeCollections.length === 0
            }
            className="btn-primary"
          >
            {submitting ? (
              <>
                <Spinner />
                Uploading…
              </>
            ) : (
              <>
                <UploadIcon className="h-4 w-4" />
                {pendingCount > 1
                  ? `Upload ${pendingCount} files`
                  : hasFailed
                    ? "Retry upload"
                    : "Upload & index"}
              </>
            )}
          </button>
        </>
      }
    >
      <form
        id="upload-document-form"
        onSubmit={handleSubmit}
        className="space-y-4"
      >
        {activeCollections.length === 0 ? (
          <InlineAlert tone="info">
            You need at least one active collection before
            uploading. Create one on the{" "}
            <Link
              href="/collections"
              className="font-medium text-foreground underline decoration-border underline-offset-4"
            >
              Collections
            </Link>{" "}
            page first.
          </InlineAlert>
        ) : null}

        <div>
          <span className="field-label">Files</span>
          <label
            htmlFor="upload-document-file"
            onDragOver={(event) => {
              event.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed px-4 py-7 text-center transition ${
              dragOver
                ? "border-accent bg-accent-soft/60"
                : "border-border-strong bg-background/60 hover:border-accent/60"
            }`}
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-border bg-card text-accent">
              <UploadIcon className="h-5 w-5" />
            </span>
            {queue.length > 0 ? (
              <>
                <span className="mt-3 max-w-full truncate text-sm font-medium text-foreground">
                  {queue.length}{" "}
                  {queue.length === 1 ? "file" : "files"}{" "}
                  selected
                </span>
                <span className="mt-0.5 text-xs text-muted-foreground">
                  Click or drop to add more · PDF or DOCX, up to{" "}
                  {MAX_UPLOAD_BATCH} files
                </span>
              </>
            ) : (
              <>
                <span className="mt-3 text-sm font-medium text-foreground">
                  Drop files here or click to browse
                </span>
                <span className="mt-0.5 text-xs text-muted-foreground">
                  PDF or DOCX · single or batch, up to{" "}
                  {MAX_UPLOAD_BATCH} files
                </span>
              </>
            )}
            <input
              id="upload-document-file"
              type="file"
              multiple
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={(event) => {
                const chosen = Array.from(
                  event.target.files ?? []
                );
                event.target.value = "";
                acceptFiles(chosen);
              }}
              className="sr-only"
            />
          </label>
        </div>

        {queue.length > 0 ? (
          <ul className="space-y-2">
            {queue.map((entry) => (
              <li
                key={entry.id}
                className="flex items-start gap-3 rounded-xl border border-border bg-background/55 px-3.5 py-3"
              >
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-accent">
                  <FileTextIcon className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p
                      className="min-w-0 truncate text-xs font-semibold text-foreground"
                      title={entry.file.name}
                    >
                      {entry.file.name}
                    </p>
                    <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                      {formatBytes(entry.file.size)}
                    </span>
                  </div>
                  {entry.status === "error" && entry.error ? (
                    <p className="mt-1 text-[11px] leading-5 text-red-700 dark:text-red-300">
                      {entry.error}
                    </p>
                  ) : queue.length > 1 ? (
                    <p className="mt-1 truncate text-[11px] text-muted-foreground">
                      Title:{" "}
                      {deriveDocumentTitle(entry.file.name)}
                    </p>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {entry.status === "uploading" ? (
                    <Spinner className="h-4 w-4" />
                  ) : null}
                  {entry.status === "done" ? (
                    <Badge tone="sage">Uploaded</Badge>
                  ) : null}
                  {entry.status === "error" ? (
                    <Badge tone="danger">Failed</Badge>
                  ) : null}
                  {entry.status === "pending" ? (
                    <Badge tone="neutral">
                      {queue.length > 1 ? "Ready" : "Selected"}
                    </Badge>
                  ) : null}
                  {!submitting &&
                  entry.status !== "uploading" &&
                  entry.status !== "done" ? (
                    <button
                      type="button"
                      onClick={() => removeQueued(entry.id)}
                      aria-label={`Remove ${entry.file.name}`}
                      title="Remove file"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground"
                    >
                      <TrashIcon className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        ) : null}

        {queue.length > 1 ? (
          <InlineAlert tone="info">
            Batch mode: each document is titled from its file
            name. Add descriptions or source URLs per document
            after the upload finishes.
          </InlineAlert>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          {queue.length <= 1 ? (
            <label className="block sm:col-span-2">
              <span className="field-label">Title</span>
              <input
                type="text"
                required
                minLength={2}
                maxLength={200}
                placeholder="Employee Handbook 2026"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                className="field-input"
              />
            </label>
          ) : null}

          <label className="block">
            <span className="field-label">Collection</span>
            <Select
              value={collectionId}
              onChange={setCollectionId}
              disabled={activeCollections.length === 0}
              placeholder={
                activeCollections.length === 0
                  ? "No active collections"
                  : "Select a collection"
              }
              options={activeCollections.map((collection) => ({
                value: collection.id,
                label: collection.name,
              }))}
            />
          </label>

          <label className="block">
            <span className="field-label">Language</span>
            <input
              type="text"
              required
              minLength={2}
              maxLength={20}
              placeholder="en"
              value={language}
              onChange={(event) =>
                setLanguage(event.target.value)
              }
              className="field-input"
            />
          </label>

          {queue.length <= 1 ? (
            <>
              <label className="block sm:col-span-2">
                <span className="field-label">
                  Description{" "}
                  <span className="font-normal text-muted-foreground">
                    (optional)
                  </span>
                </span>
                <textarea
                  rows={3}
                  maxLength={2000}
                  placeholder="What this document covers and who should use it."
                  value={description}
                  onChange={(event) =>
                    setDescription(event.target.value)
                  }
                  className="field-input resize-y"
                />
              </label>

              <label className="block sm:col-span-2">
                <span className="field-label">
                  Source URL{" "}
                  <span className="font-normal text-muted-foreground">
                    (optional)
                  </span>
                </span>
                <input
                  type="url"
                  maxLength={2048}
                  placeholder="https://intranet.example.com/handbook"
                  value={sourceUrl}
                  onChange={(event) =>
                    setSourceUrl(event.target.value)
                  }
                  className="field-input"
                />
              </label>
            </>
          ) : null}
        </div>

        {error ? <InlineAlert>{error}</InlineAlert> : null}
      </form>
    </Modal>
  );
}

function DocumentsWorkspace({ orgId }: { orgId: string }) {
  const [documents, setDocuments] = useState<DocumentRecord[]>(
    []
  );
  const [total, setTotal] = useState(0);
  const [collections, setCollections] = useState<
    CollectionRecord[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(
    null
  );
  const [reloadKey, setReloadKey] = useState(0);
  const [collectionFilter, setCollectionFilter] = useState("");
  const [offset, setOffset] = useState(0);
  const [uploadOpen, setUploadOpen] = useState(false);

  useEffect(() => {
    let active = true;

    apiFetch<{ collections: CollectionRecord[] }>(
      `/organizations/${orgId}/collections`
    )
      .then((result) => {
        if (active) {
          setCollections(result.collections);
        }
      })
      .catch(() => {
        // The filter and upload form simply stay without options.
      });

    return () => {
      active = false;
    };
  }, [orgId, reloadKey]);

  useEffect(() => {
    let active = true;

    void Promise.resolve().then(() => {
      if (active) {
        setLoading(true);
        setLoadError(null);
      }
    });

    const params = new URLSearchParams();
    params.set("limit", String(PAGE_SIZE));
    params.set("offset", String(offset));

    if (collectionFilter) {
      params.set("collectionId", collectionFilter);
    }

    apiFetch<{
      documents: DocumentRecord[];
      total: number;
      limit: number;
      offset: number;
    }>(`/organizations/${orgId}/documents?${params.toString()}`)
      .then((result) => {
        if (!active) {
          return;
        }

        setDocuments(result.documents);
        setTotal(result.total);
      })
      .catch((err: unknown) => {
        if (!active) {
          return;
        }

        setLoadError(
          errorMessage(
            err,
            "We couldn't load your documents. Please try again."
          )
        );
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [orgId, collectionFilter, offset, reloadKey]);

  const hasProcessing = documents.some((document) =>
    isDocumentProcessing(document.activeVersion?.status)
  );

  useEffect(() => {
    if (!hasProcessing || loading) {
      return;
    }

    const timer = window.setTimeout(() => {
      setReloadKey((value) => value + 1);
    }, 5000);

    return () => window.clearTimeout(timer);
  }, [hasProcessing, loading, documents]);

  const pageStart = total === 0 ? 0 : offset + 1;
  const pageEnd = Math.min(offset + PAGE_SIZE, total);
  const hasPrevious = offset > 0;
  const hasNext = offset + PAGE_SIZE < total;

  return (
    <div>
      <PageHeader
        eyebrow="Library"
        title="Documents"
        description="Every uploaded file, its indexing status, and the active version behind every answer."
        actions={
          <>
            <button
              type="button"
              onClick={() => setReloadKey((value) => value + 1)}
              disabled={loading}
              className="btn-secondary"
              title="Refresh documents"
            >
              <RefreshIcon
                className={`h-4 w-4 ${
                  loading ? "animate-spin" : ""
                }`}
              />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="btn-primary"
            >
              <PlusIcon className="h-4 w-4" />
              Upload document
            </button>
          </>
        }
      />

      <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
          <FolderIcon className="h-4 w-4 shrink-0 text-accent" />
          <span className="shrink-0">Collection</span>
          <Select
            value={collectionFilter}
            onChange={(next) => {
              setCollectionFilter(next);
              setOffset(0);
            }}
            className="min-w-0 flex-1 sm:w-[230px] sm:flex-none"
            ariaLabel="Filter by collection"
            options={[
              { value: "", label: "All collections" },
              ...collections.map((collection) => ({
                value: collection.id,
                label: `${collection.name}${
                  collection.archivedAt ? " (archived)" : ""
                }`,
              })),
            ]}
          />
        </div>

        <p className="text-xs text-muted-foreground">
          {loading && documents.length === 0
            ? "Loading…"
            : `${total} ${
                total === 1 ? "document" : "documents"
              }${collectionFilter ? " in this collection" : ""}`}
        </p>
      </div>

      {loadError ? (
        <div className="mt-5">
          <ErrorBanner
            title="Documents couldn't be loaded"
            message={loadError}
            onRetry={() => setReloadKey((value) => value + 1)}
          />
        </div>
      ) : null}

      {loading && !loadError && documents.length === 0 ? (
        <div className="surface-card mt-5 divide-y divide-border overflow-hidden">
          {[0, 1, 2, 3].map((item) => (
            <div
              key={item}
              className="flex items-center gap-4 px-4 py-4 sm:px-5"
            >
              <Skeleton className="h-10 w-10 shrink-0 rounded-xl" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-4 w-1/2 max-w-xs" />
                <Skeleton className="h-3 w-1/3 max-w-[180px]" />
              </div>
              <Skeleton className="h-6 w-20 rounded-full" />
            </div>
          ))}
        </div>
      ) : null}

      {!loading && !loadError && documents.length === 0 ? (
        collectionFilter ? (
          <div className="mt-5">
            <EmptyState
              icon={<FolderIcon className="h-5 w-5" />}
              title="No documents in this collection"
              copy="Nothing has been uploaded to the selected collection yet. Clear the filter to see everything else."
              action={
                <button
                  type="button"
                  onClick={() => {
                    setCollectionFilter("");
                    setOffset(0);
                  }}
                  className="btn-secondary"
                >
                  Clear filter
                </button>
              }
            />
          </div>
        ) : (
          <div className="mt-5">
            <EmptyState
              icon={<FileTextIcon className="h-5 w-5" />}
              title="No documents yet"
              copy="Upload your first PDF or DOCX. DocuTrace will extract text, build chunks with page references, and index it for cited answers."
              action={
                <button
                  type="button"
                  onClick={() => setUploadOpen(true)}
                  className="btn-primary"
                >
                  <PlusIcon className="h-4 w-4" />
                  Upload document
                </button>
              }
            />
          </div>
        )
      ) : null}

      {!loadError && documents.length > 0 ? (
        <div className="surface-card mt-5 overflow-hidden">
          <ul className="divide-y divide-border">
            {documents.map((document) => {
              const version = document.activeVersion;
              const status = version?.status ?? null;
              const meta = status
                ? documentStatusMeta[status]
                : null;

              return (
                <li key={document.id}>
                  <Link
                    href={`/documents/${document.id}`}
                    className="group flex items-center gap-4 px-4 py-4 transition hover:bg-muted/60 sm:px-5"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-background text-accent">
                      <FileTextIcon className="h-[18px] w-[18px]" />
                    </span>

                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold tracking-[-0.01em] text-foreground">
                        {document.title}
                      </span>
                      <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <FolderIcon className="h-3 w-3" />
                          {document.collection.name}
                        </span>
                        {version ? (
                          <>
                            <span className="h-1 w-1 rounded-full bg-border-strong" />
                            <span>v{version.versionNumber}</span>
                            <span className="h-1 w-1 rounded-full bg-border-strong" />
                            <span>
                              {formatBytes(version.sizeBytes)}
                            </span>
                          </>
                        ) : null}
                        <span className="h-1 w-1 rounded-full bg-border-strong" />
                        <span>
                          Updated {formatDate(document.updatedAt)}
                        </span>
                      </span>
                    </span>

                    <span className="flex shrink-0 items-center gap-3">
                      {meta ? (
                        <Badge tone={meta.tone}>
                          {status === "PROCESSING" ||
                          status === "QUEUED" ||
                          status === "UPLOADED" ? (
                            <Spinner className="h-3 w-3" />
                          ) : (
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                meta.tone === "sage"
                                  ? "bg-sage"
                                  : meta.tone === "danger"
                                    ? "bg-red-500"
                                    : meta.tone === "gold"
                                      ? "bg-gold"
                                      : meta.tone === "accent"
                                        ? "bg-accent"
                                        : "bg-muted-foreground"
                              }`}
                            />
                          )}
                          {meta.label}
                        </Badge>
                      ) : (
                        <Badge>No version</Badge>
                      )}
                      <ChevronRightIcon className="hidden h-4 w-4 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-foreground sm:block" />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>

          {total > PAGE_SIZE ? (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-background/40 px-4 py-3 sm:px-5">
              <p className="text-xs text-muted-foreground">
                Showing {pageStart}–{pageEnd} of {total}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!hasPrevious}
                  onClick={() =>
                    setOffset((value) =>
                      Math.max(0, value - PAGE_SIZE)
                    )
                  }
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={!hasNext}
                  onClick={() =>
                    setOffset((value) => value + PAGE_SIZE)
                  }
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  Next
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {hasProcessing ? (
        <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
          <AlertCircleIcon className="h-3.5 w-3.5 text-gold" />
          Some documents are still being indexed. Status
          refreshes automatically every few seconds.
        </p>
      ) : null}

      <UploadDocumentModal
        orgId={orgId}
        collections={collections}
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={(close) => {
          if (close) {
            setUploadOpen(false);
          }
          setOffset(0);
          setReloadKey((value) => value + 1);
        }}
      />
    </div>
  );
}

export default function DocumentsPage() {
  const { currentOrgId, loading, error } = useOrg();

  return (
    <WorkspaceGate
      loading={loading}
      error={error}
      hasOrg={Boolean(currentOrgId)}
    >
      {currentOrgId ? (
        <DocumentsWorkspace key={currentOrgId} orgId={currentOrgId} />
      ) : null}
    </WorkspaceGate>
  );
}
