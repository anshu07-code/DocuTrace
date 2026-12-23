"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import Link from "next/link";
import { createPortal } from "react-dom";

import {
  Badge,
  ErrorBanner,
  InlineAlert,
  Modal,
  Skeleton,
  Spinner,
  WorkspaceGate,
} from "@/components/app-ui";
import {
  AlertCircleIcon,
  ArrowUpRightIcon,
  CopyIcon,
  MessageSquareIcon,
  MoreHorizontalIcon,
  PanelLeftIcon,
  PencilIcon,
  PlusIcon,
  QuoteIcon,
  SearchIcon,
  SendIcon,
  ShareIcon,
  ShieldCheckIcon,
  SparklesIcon,
  TrashIcon,
  XIcon,
} from "@/components/icons";
import { BrandMark } from "@/components/logo";
import { useOrg } from "@/components/org-provider";
import { Select } from "@/components/select";
import { apiFetch } from "@/lib/api";
import {
  errorMessage,
  formatMs,
  formatNumber,
  formatRelative,
  formatTime,
} from "@/lib/format";

type ConversationRecord = {
  id: string;
  orgId: string;
  userId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
};

type Citation = {
  documentId: string;
  documentVersionId: string;
  documentTitle: string;
  chunkId: string;
  pageStart: number | null;
  pageEnd: number | null;
  quote: string;
  headingPath: string[] | null;
  sourceRemoved: boolean;
};

type ChatMessage = {
  id: string;
  orgId: string;
  conversationId: string;
  role: "USER" | "ASSISTANT";
  content: string;
  citations: Citation[] | null;
  abstained: boolean;
  latencyMs: number | null;
  promptTokens: number | null;
  completionTokens: number | null;
  totalTokens: number | null;
  model: string | null;
  promptVersion: string | null;
  retrievalConfigHash: string | null;
  status: "COMPLETED" | "FAILED";
  errorCode: string | null;
  createdAt: string;
};

type ChatResponse = {
  conversation: ConversationRecord;
  conversationId: string;
  conversationTitle: string;
  userMessage: ChatMessage;
  assistantMessage: ChatMessage;
  answer: string;
  citations: Citation[];
  abstained: boolean;
  generatorModel: string | null;
  latencyMs: number | null;
  usage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
  rewrittenQuestion: string | null;
};

const EXAMPLE_QUESTIONS = [
  "Summarize the remote work policy in three bullet points.",
  "What approvals are required before signing a vendor contract?",
  "Which security controls apply to customer data?",
];

function getCitations(message: ChatMessage): Citation[] {
  if (!Array.isArray(message.citations)) {
    return [];
  }

  return message.citations.filter(
    (entry): entry is Citation =>
      Boolean(entry) &&
      typeof entry === "object" &&
      typeof (entry as Citation).documentTitle === "string"
  );
}

function citationPage(citation: Citation): string | null {
  if (
    citation.pageStart === null &&
    citation.pageEnd === null
  ) {
    return null;
  }

  if (
    citation.pageStart !== null &&
    citation.pageEnd !== null &&
    citation.pageStart !== citation.pageEnd
  ) {
    return `pp. ${citation.pageStart}–${citation.pageEnd}`;
  }

  return `p. ${citation.pageStart ?? citation.pageEnd}`;
}

function MessageBubble({
  message,
}: {
  message: ChatMessage;
}) {
  const isUser = message.role === "USER";
  const citations = isUser ? [] : getCitations(message);

  if (isUser) {
    return (
      <div className="flex flex-col items-end">
        <div className="max-w-[88%] rounded-[1.35rem] rounded-br-md bg-foreground px-4 py-3 text-sm leading-6 text-background shadow-sm sm:max-w-[78%]">
          <p className="whitespace-pre-wrap break-words">
            {message.content}
          </p>
        </div>
        <p className="mt-1.5 pr-1 font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
          You · {formatTime(message.createdAt)}
        </p>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-accent/20 bg-accent-soft text-accent shadow-sm">
        <SparklesIcon className="h-4 w-4" />
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-foreground">
            DocuTrace
          </span>
          {message.abstained ? (
            <Badge tone="gold">No grounded answer</Badge>
          ) : citations.length > 0 ? (
            <Badge tone="sage">
              {citations.length}{" "}
              {citations.length === 1 ? "source" : "sources"}
            </Badge>
          ) : null}
          <span className="ml-auto font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
            {formatTime(message.createdAt)}
          </span>
        </div>

        <div className="mt-2">
          <p className="whitespace-pre-wrap break-words text-[15px] leading-7 text-foreground">
            {message.content}
          </p>

          {message.status === "FAILED" ? (
            <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs leading-5 text-red-700 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-300">
              This answer failed to generate
              {message.errorCode
                ? ` (${message.errorCode})`
                : ""}
              . Try asking again.
            </p>
          ) : null}
        </div>

        {citations.length > 0 ? (
          <div className="mt-4">
            <p className="eyebrow mb-2 text-[10px]">Sources</p>
            <ol className="space-y-2">
              {citations.map((citation, citationIndex) => {
                const page = citationPage(citation);
                const headings = citation.headingPath ?? [];

                return (
                  <li
                    key={`${citation.chunkId}-${citationIndex}`}
                    className="rounded-2xl border border-border/80 bg-card/85 px-3.5 py-3 transition hover:border-border-strong"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-foreground px-1 font-mono text-[10px] font-semibold text-background">
                        {citationIndex + 1}
                      </span>
                      <Link
                        href={`/documents/${citation.documentId}`}
                        className="min-w-0 truncate text-xs font-semibold text-foreground underline decoration-border underline-offset-4 transition hover:decoration-accent"
                      >
                        {citation.documentTitle}
                      </Link>
                      {page ? <Badge>{page}</Badge> : null}
                      {citation.sourceRemoved ? (
                        <Badge tone="gold">Source removed</Badge>
                      ) : null}
                      {headings.length > 0 ? (
                        <span className="min-w-0 truncate text-[11px] text-muted-foreground">
                          {headings.join(" › ")}
                        </span>
                      ) : null}
                    </div>
                    {citation.quote ? (
                      <p className="mt-2 flex items-start gap-2 border-l-2 border-accent/50 pl-3 text-xs leading-5 text-muted-foreground">
                        <QuoteIcon className="mt-0.5 h-3 w-3 shrink-0 text-accent" />
                        <span className="italic">
                          “{citation.quote}”
                        </span>
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          </div>
        ) : null}

        {!isUser &&
        (message.model || message.latencyMs !== null) ? (
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 px-1 font-mono text-[10px] text-muted-foreground">
            {message.model ? <span>{message.model}</span> : null}
            {message.latencyMs !== null ? (
              <span>{formatMs(message.latencyMs)}</span>
            ) : null}
            {message.totalTokens !== null ? (
              <span>
                {formatNumber(message.totalTokens)} tokens
              </span>
            ) : null}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function ConversationPanel({
  conversations,
  filteredConversations,
  listLoading,
  listError,
  listSearch,
  onSearchChange,
  selectedId,
  onSelect,
  onNew,
  onRetry,
  onCollapse,
  onCloseMobile,
  onShare,
  onRename,
  onDelete,
}: {
  conversations: ConversationRecord[];
  filteredConversations: ConversationRecord[];
  listLoading: boolean;
  listError: string | null;
  listSearch: string;
  onSearchChange: (value: string) => void;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
  onRetry: () => void;
  onCollapse: () => void;
  onCloseMobile: () => void;
  onShare: (conversation: ConversationRecord) => void;
  onRename: (conversation: ConversationRecord) => void;
  onDelete: (conversation: ConversationRecord) => void;
}) {
  const [menuState, setMenuState] = useState<{
    id: string;
    top: number;
    left: number;
  } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuState) {
      return;
    }

    function handlePointerDown(event: PointerEvent) {
      const target = event.target as Node | null;

      if (
        menuRef.current &&
        target &&
        menuRef.current.contains(target)
      ) {
        return;
      }

      if (
        target instanceof Element &&
        target.closest("[data-conversation-menu-trigger]")
      ) {
        return;
      }

      setMenuState(null);
    }

    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopPropagation();
        setMenuState(null);
      }
    }

    function handleDismiss() {
      setMenuState(null);
    }

    document.addEventListener(
      "pointerdown",
      handlePointerDown,
      true
    );
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleDismiss);
    window.addEventListener("scroll", handleDismiss, true);

    return () => {
      document.removeEventListener(
        "pointerdown",
        handlePointerDown,
        true
      );
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleDismiss);
      window.removeEventListener("scroll", handleDismiss, true);
    };
  }, [menuState]);

  function toggleMenu(id: string, trigger: HTMLButtonElement) {
    setMenuState((current) => {
      if (current?.id === id) {
        return null;
      }

      const rect = trigger.getBoundingClientRect();
      const width = 184;
      const height = 132;
      const left = Math.max(
        12,
        Math.min(window.innerWidth - width - 12, rect.right - width)
      );
      let top = rect.bottom + 6;

      if (top + height > window.innerHeight - 12) {
        top = Math.max(12, rect.top - height - 6);
      }

      return { id, top, left };
    });
  }

  const menuConversation = menuState
    ? filteredConversations.find(
        (entry) => entry.id === menuState.id
      ) ??
      conversations.find((entry) => entry.id === menuState.id) ??
      null
    : null;

  return (
    <>
      <div className="flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden">
        <div className="flex h-14 min-w-0 shrink-0 items-center justify-between gap-2 border-b border-border/70 px-4">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-background text-accent">
              <MessageSquareIcon className="h-3.5 w-3.5" />
            </span>
            <p className="truncate text-sm font-semibold tracking-[-0.01em] text-foreground">
              Conversations
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={onCollapse}
              aria-label="Hide conversation list"
              title="Hide conversation list"
              className="hidden h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground lg:inline-flex"
            >
              <PanelLeftIcon className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close conversation list"
              title="Close"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground lg:hidden"
            >
              <XIcon className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="min-w-0 shrink-0 px-3 pb-3 pt-3">
          <button
            type="button"
            onClick={onNew}
            className="flex w-full min-w-0 items-center gap-2.5 rounded-xl border border-border bg-card px-3 py-2.5 text-left text-sm font-medium text-foreground shadow-sm transition hover:border-border-strong hover:bg-muted"
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-foreground text-background">
              <PlusIcon className="h-3.5 w-3.5" />
            </span>
            <span className="truncate">New conversation</span>
          </button>
          <div className="relative mt-2.5 min-w-0">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              placeholder="Search conversations"
              value={listSearch}
              onChange={(event) =>
                onSearchChange(event.target.value)
              }
              aria-label="Filter conversations"
              className="field-input chat-search-input min-w-0 max-w-full"
            />
          </div>
        </div>

        <div className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-2 pb-2">
          {listLoading && conversations.length === 0 ? (
            <div className="min-w-0 space-y-2 p-1">
              {[0, 1, 2, 3].map((item) => (
                <div
                  key={item}
                  className="flex min-w-0 items-start gap-2.5 rounded-xl px-2 py-2.5"
                >
                  <Skeleton className="h-6 w-6 shrink-0 rounded-md" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <Skeleton className="h-3.5 w-4/5" />
                    <Skeleton className="h-3 w-1/3" />
                  </div>
                </div>
              ))}
            </div>
          ) : listError ? (
            <div className="min-w-0 p-2">
              <InlineAlert>{listError}</InlineAlert>
              <button
                type="button"
                onClick={onRetry}
                className="btn-secondary mt-3 w-full text-xs"
              >
                Try again
              </button>
            </div>
          ) : filteredConversations.length === 0 ? (
            <div className="px-3 py-10 text-center">
              <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-background text-muted-foreground">
                <MessageSquareIcon className="h-4 w-4" />
              </span>
              <p className="mt-3 text-sm font-medium text-foreground">
                {conversations.length === 0
                  ? "No conversations yet"
                  : "No matches"}
              </p>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                {conversations.length === 0
                  ? "Start a thread to see it listed here."
                  : "Try a different search term."}
              </p>
            </div>
          ) : (
            <div className="min-w-0 space-y-0.5">
              {filteredConversations.map((conversation) => {
                const selected = conversation.id === selectedId;
                const menuOpen = menuState?.id === conversation.id;

                return (
                  <div
                    key={conversation.id}
                    className={`group flex min-w-0 items-center gap-0.5 rounded-xl pr-1 transition ${
                      selected
                        ? "bg-card text-foreground shadow-[var(--shadow-card)] ring-1 ring-border"
                        : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelect(conversation.id)}
                      aria-current={selected ? "true" : undefined}
                      className="flex min-w-0 flex-1 items-start gap-2.5 rounded-xl px-3 py-2.5 text-left"
                    >
                      <span
                        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition ${
                          selected
                            ? "border-accent/30 bg-accent-soft text-accent"
                            : "border-border bg-background text-muted-foreground"
                        }`}
                      >
                        <MessageSquareIcon className="h-3 w-3" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span
                          title={conversation.title}
                          className={`block truncate text-[13px] ${
                            selected
                              ? "font-semibold text-foreground"
                              : "font-medium"
                          }`}
                        >
                          {conversation.title}
                        </span>
                        <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                          {formatRelative(conversation.updatedAt)}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      data-conversation-menu-trigger
                      onClick={(event) =>
                        toggleMenu(
                          conversation.id,
                          event.currentTarget
                        )
                      }
                      aria-label={`Conversation actions for ${conversation.title}`}
                      aria-haspopup="menu"
                      aria-expanded={menuOpen}
                      title="Conversation actions"
                      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground ${
                        menuOpen ? "bg-muted text-foreground" : "opacity-70"
                      }`}
                    >
                      <MoreHorizontalIcon className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="min-w-0 shrink-0 border-t border-border/70 px-4 py-3">
          <p className="flex items-start gap-2 text-[11px] leading-5 text-muted-foreground">
            <ShieldCheckIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sage" />
            <span>
              Answers use only documents you can access and cite
              their sources.
            </span>
          </p>
        </div>
      </div>

      {menuState &&
      menuConversation &&
      typeof document !== "undefined"
        ? createPortal(
            <div
              ref={menuRef}
              data-conversation-menu
              role="menu"
              aria-label={`Actions for ${menuConversation.title}`}
              className="animate-fade-in fixed z-[120] overflow-hidden rounded-2xl border border-border bg-card p-1.5 shadow-[var(--shadow-lift)] backdrop-blur-xl"
              style={{
                top: menuState.top,
                left: menuState.left,
                width: 184,
              }}
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuState(null);
                  onShare(menuConversation);
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-foreground transition hover:bg-muted"
              >
                <ShareIcon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                Share
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuState(null);
                  onRename(menuConversation);
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-foreground transition hover:bg-muted"
              >
                <PencilIcon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                Rename
              </button>
              <div className="my-1 h-px bg-border" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuState(null);
                  onDelete(menuConversation);
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-red-600 transition hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/40"
              >
                <TrashIcon className="h-3.5 w-3.5 shrink-0" />
                Delete
              </button>
            </div>,
            document.body
          )
        : null}
    </>
  );
}

function ChatWorkspace({ orgId }: { orgId: string }) {
  const [conversations, setConversations] = useState<
    ConversationRecord[]
  >([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(
    null
  );
  const [listReloadKey, setListReloadKey] = useState(0);
  const [listSearch, setListSearch] = useState("");

  const [selectedId, setSelectedId] = useState<string | null>(
    null
  );
  const [detailConversation, setDetailConversation] =
    useState<ConversationRecord | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messagesLoading, setMessagesLoading] =
    useState(false);
  const [messagesError, setMessagesError] = useState<
    string | null
  >(null);

  const [question, setQuestion] = useState("");
  const [topK, setTopK] = useState(4);
  const [sending, setSending] = useState(false);
  const [pendingQuestion, setPendingQuestion] = useState<
    string | null
  >(null);
  const [chatError, setChatError] = useState<string | null>(
    null
  );

  const [renameOpen, setRenameOpen] = useState(false);
  const [renameTargetId, setRenameTargetId] = useState<
    string | null
  >(null);
  const [renameValue, setRenameValue] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [renameError, setRenameError] = useState<
    string | null
  >(null);

  const [shareOpen, setShareOpen] = useState(false);
  const [copied, setCopied] = useState<
    "link" | "transcript" | null
  >(null);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{
    id: string;
    title: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<
    string | null
  >(null);

  const [panelCollapsed, setPanelCollapsed] = useState(false);
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);

  const loadedConversationRef = useRef<string | null>(null);
  const deepLinkRef = useRef(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!mobilePanelOpen) {
      return;
    }

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobilePanelOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobilePanelOpen]);

  useEffect(() => {
    const node = composerRef.current;

    if (!node) {
      return;
    }

    node.style.height = "auto";
    node.style.height = `${Math.min(node.scrollHeight, 144)}px`;
  }, [question]);

  useEffect(() => {
    let active = true;

    void Promise.resolve().then(() => {
      if (active) {
        setListLoading(true);
        setListError(null);
      }
    });

    const params = new URLSearchParams();
    params.set("orgId", orgId);
    params.set("limit", "100");

    apiFetch<{
      conversations: ConversationRecord[];
      total: number;
      limit: number;
      offset: number;
    }>(`/conversations?${params.toString()}`)
      .then((result) => {
        if (active) {
          setConversations(result.conversations);
        }
      })
      .catch((err: unknown) => {
        if (!active) {
          return;
        }

        setListError(
          errorMessage(
            err,
            "We couldn't load your conversations. Please try again."
          )
        );
      })
      .finally(() => {
        if (active) {
          setListLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [orgId, listReloadKey]);

  useEffect(() => {
    if (deepLinkRef.current) {
      return;
    }

    deepLinkRef.current = true;

    const linked = new URLSearchParams(
      window.location.search
    ).get("conversation");

    if (linked) {
      void Promise.resolve().then(() => {
        setSelectedId(linked);
      });
    }
  }, []);

  useEffect(() => {
    if (!selectedId) {
      return;
    }

    if (loadedConversationRef.current === selectedId) {
      return;
    }

    let active = true;
    setMessagesLoading(true);
    setMessagesError(null);
    loadedConversationRef.current = null;

    const params = new URLSearchParams();
    params.set("orgId", orgId);

    apiFetch<{
      conversation: ConversationRecord;
      messages: ChatMessage[];
    }>(`/conversations/${selectedId}?${params.toString()}`)
      .then((result) => {
        if (!active) {
          return;
        }

        loadedConversationRef.current = selectedId;
        setDetailConversation(result.conversation);
        setMessages(result.messages);
        setConversations((previous) => {
          if (
            previous.some(
              (entry) => entry.id === result.conversation.id
            )
          ) {
            return previous;
          }

          return [result.conversation, ...previous];
        });
      })
      .catch((err: unknown) => {
        if (!active) {
          return;
        }

        setMessagesError(
          errorMessage(
            err,
            "We couldn't open this conversation. It may have been deleted."
          )
        );
        setMessages([]);
      })
      .finally(() => {
        if (active) {
          setMessagesLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [selectedId, orgId]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const url = new URL(window.location.href);

    if (selectedId) {
      url.searchParams.set("conversation", selectedId);
    } else {
      url.searchParams.delete("conversation");
    }

    window.history.replaceState(
      null,
      "",
      `${url.pathname}${url.search}`
    );
  }, [selectedId]);

  useEffect(() => {
    const node = messagesEndRef.current;

    if (node && typeof node.scrollIntoView === "function") {
      node.scrollIntoView({
        behavior: "smooth",
        block: "end",
      });
    }
  }, [messages, pendingQuestion, messagesLoading]);

  const activeConversation = useMemo(
    () =>
      conversations.find((entry) => entry.id === selectedId) ??
      detailConversation,
    [conversations, selectedId, detailConversation]
  );

  const filteredConversations = useMemo(() => {
    const query = listSearch.trim().toLowerCase();

    if (!query) {
      return conversations;
    }

    return conversations.filter((conversation) =>
      conversation.title.toLowerCase().includes(query)
    );
  }, [conversations, listSearch]);

  const activeTitle = selectedId
    ? activeConversation?.title ?? "Conversation"
    : "New conversation";

  const selectedTarget = selectedId
    ? { id: selectedId, title: activeTitle }
    : null;

  function startNewConversation() {
    loadedConversationRef.current = null;
    setSelectedId(null);
    setDetailConversation(null);
    setMessages([]);
    setMessagesError(null);
    setChatError(null);
    setQuestion("");
    setMobilePanelOpen(false);
    composerRef.current?.focus();
  }

  function selectConversation(id: string) {
    setMobilePanelOpen(false);

    if (id === selectedId) {
      return;
    }

    setSelectedId(id);
    setMessages([]);
    setMessagesError(null);
    setChatError(null);
    setPendingQuestion(null);
  }

  function openShareFor(conversation: {
    id: string;
    title: string;
  }) {
    if (selectedId !== conversation.id) {
      selectConversation(conversation.id);
    }

    setCopied(null);
    setShareOpen(true);
  }

  function openRenameFor(conversation: {
    id: string;
    title: string;
  }) {
    setRenameTargetId(conversation.id);
    setRenameValue(conversation.title);
    setRenameError(null);
    setRenameOpen(true);
  }

  function openDeleteFor(conversation: {
    id: string;
    title: string;
  }) {
    setDeleteTarget({
      id: conversation.id,
      title: conversation.title,
    });
    setDeleteError(null);
    setDeleteOpen(true);
  }

  function handleToggleConversations() {
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(min-width: 1024px)").matches
    ) {
      setPanelCollapsed((value) => !value);
    } else {
      setMobilePanelOpen(true);
    }
  }

  async function ask(rawQuestion: string) {
    const trimmed = rawQuestion.trim();

    if (!trimmed || sending) {
      return;
    }

    setChatError(null);
    setQuestion("");
    setPendingQuestion(trimmed);
    setSending(true);

    const previousSelectedId = selectedId;

    try {
      const body: Record<string, unknown> = {
        orgId,
        question: trimmed,
        topK,
      };

      if (previousSelectedId) {
        body.conversationId = previousSelectedId;
      }

      const response = await apiFetch<ChatResponse>("/chat", {
        method: "POST",
        body,
      });

      const conversationId = response.conversationId;
      loadedConversationRef.current = conversationId;

      const fallbackConversation: ConversationRecord = {
        id: conversationId,
        orgId,
        userId: "",
        title: response.conversationTitle ?? "New conversation",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      const nextConversation: ConversationRecord = {
        ...(response.conversation ?? fallbackConversation),
        title:
          response.conversationTitle ??
          response.conversation?.title ??
          "New conversation",
      };

      setDetailConversation(nextConversation);
      setSelectedId(conversationId);
      setMessages((previous) =>
        previousSelectedId === conversationId
          ? [
              ...previous,
              response.userMessage,
              response.assistantMessage,
            ]
          : [response.userMessage, response.assistantMessage]
      );
      setConversations((previous) => [
        nextConversation,
        ...previous.filter(
          (entry) => entry.id !== conversationId
        ),
      ]);
    } catch (err) {
      setChatError(
        errorMessage(
          err,
          "We couldn't get an answer right now. Your question is still in the box — try again."
        )
      );
      setQuestion((current) => current || trimmed);
    } finally {
      setPendingQuestion(null);
      setSending(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void ask(question);
  }

  function handleComposerKeyDown(
    event: KeyboardEvent<HTMLTextAreaElement>
  ) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void ask(question);
    }
  }

  async function handleRename(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    setRenameError(null);

    const targetId = renameTargetId ?? selectedId;

    if (!targetId) {
      return;
    }

    const title = renameValue.trim();

    if (!title) {
      setRenameError("Title is required.");
      return;
    }

    setRenaming(true);

    try {
      const result = await apiFetch<{
        conversation: ConversationRecord;
      }>(`/conversations/${targetId}`, {
        method: "PATCH",
        body: { orgId, title },
      });

      const updated = result.conversation;

      setConversations((previous) =>
        previous.map((entry) =>
          entry.id === updated.id ? updated : entry
        )
      );
      if (
        selectedId === updated.id ||
        detailConversation?.id === updated.id
      ) {
        setDetailConversation(updated);
      }
      setRenameOpen(false);
      setRenameTargetId(null);
    } catch (err) {
      setRenameError(
        errorMessage(
          err,
          "We couldn't rename this conversation. Please try again."
        )
      );
    } finally {
      setRenaming(false);
    }
  }

  async function handleDelete() {
    const target =
      deleteTarget ??
      (selectedId
        ? { id: selectedId, title: activeTitle }
        : null);

    if (!target) {
      return;
    }

    setDeleteError(null);
    setDeleting(true);

    try {
      const params = new URLSearchParams();
      params.set("orgId", orgId);

      await apiFetch(
        `/conversations/${target.id}?${params.toString()}`,
        { method: "DELETE" }
      );

      setConversations((previous) =>
        previous.filter((entry) => entry.id !== target.id)
      );

      if (selectedId === target.id) {
        loadedConversationRef.current = null;
        setSelectedId(null);
        setDetailConversation(null);
        setMessages([]);
        setMessagesError(null);
      }

      setDeleteOpen(false);
      setDeleteTarget(null);
    } catch (err) {
      setDeleteError(
        errorMessage(
          err,
          "We couldn't delete this conversation. Please try again."
        )
      );
    } finally {
      setDeleting(false);
    }
  }

  async function copyText(
    text: string,
    kind: "link" | "transcript"
  ) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      window.setTimeout(() => {
        setCopied((current) => (current === kind ? null : current));
      }, 2000);
    } catch {
      setCopied(null);
    }
  }

  const shareUrl =
    typeof window !== "undefined" && selectedId
      ? `${window.location.origin}/chat?conversation=${selectedId}`
      : "";

  const transcript = useMemo(
    () =>
      messages
        .map((message) => {
          const speaker =
            message.role === "USER" ? "You" : "DocuTrace";
          return `${speaker}: ${message.content}`;
        })
        .join("\n\n"),
    [messages]
  );

  const topKOptions = [2, 4, 6, 8, 10].map((value) => ({
    value: String(value),
    label: `Top ${value} passages`,
  }));

  const conversationPanel = (
    <ConversationPanel
      conversations={conversations}
      filteredConversations={filteredConversations}
      listLoading={listLoading}
      listError={listError}
      listSearch={listSearch}
      onSearchChange={setListSearch}
      selectedId={selectedId}
      onSelect={selectConversation}
      onNew={startNewConversation}
      onRetry={() => setListReloadKey((value) => value + 1)}
      onCollapse={() => setPanelCollapsed(true)}
      onCloseMobile={() => setMobilePanelOpen(false)}
      onShare={openShareFor}
      onRename={openRenameFor}
      onDelete={openDeleteFor}
    />
  );

  return (
    <div
      data-chat-root
      className="chat-canvas relative flex h-full min-h-0 w-full overflow-hidden"
    >
      <h1 className="sr-only">Chat</h1>
      <aside
        className={`h-full w-[292px] max-w-[292px] min-w-0 shrink-0 overflow-hidden border-r border-border/75 bg-card/55 backdrop-blur-xl ${
          panelCollapsed ? "hidden" : "hidden lg:flex"
        }`}
      >
        {conversationPanel}
      </aside>

      {mobilePanelOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Close conversations"
            onClick={() => setMobilePanelOpen(false)}
            className="animate-fade-in absolute inset-0 bg-black/50 backdrop-blur-sm"
          />
          <aside className="animate-slide-in absolute inset-y-0 left-0 flex w-[86%] max-w-[320px] min-w-0 flex-col overflow-hidden border-r border-border bg-card shadow-2xl">
            {conversationPanel}
          </aside>
        </div>
      ) : null}

      <section className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border/70 bg-background/65 pl-3 pr-14 backdrop-blur-xl sm:pl-4 sm:pr-16">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={handleToggleConversations}
              aria-label="Toggle conversations"
              title="Toggle conversations"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-transparent text-muted-foreground transition hover:border-border hover:bg-card hover:text-foreground"
            >
              <PanelLeftIcon className="h-[18px] w-[18px]" />
            </button>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold tracking-[-0.01em] text-foreground">
                {activeTitle}
              </p>
              <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                {selectedId
                  ? `${messages.length} ${
                      messages.length === 1
                        ? "message"
                        : "messages"
                    } · grounded in your permitted documents`
                  : "New thread · answers cite their sources"}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
            <button
              type="button"
              onClick={startNewConversation}
              aria-label="New conversation"
              title="New conversation"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground"
            >
              <PlusIcon className="h-4 w-4" />
            </button>

            {selectedTarget ? (
              <>
                <button
                  type="button"
                  onClick={() => openShareFor(selectedTarget)}
                  aria-label="Share conversation"
                  title="Share conversation"
                  className="hidden h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground sm:inline-flex"
                >
                  <ShareIcon className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => openRenameFor(selectedTarget)}
                  aria-label="Rename conversation"
                  title="Rename conversation"
                  className="hidden h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground sm:inline-flex"
                >
                  <PencilIcon className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => openDeleteFor(selectedTarget)}
                  aria-label="Delete conversation"
                  title="Delete conversation"
                  className="hidden h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-300 sm:inline-flex"
                >
                  <TrashIcon className="h-4 w-4" />
                </button>
              </>
            ) : null}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col px-4 py-6 sm:px-6 sm:py-8">
            {messagesLoading ? (
              <div className="space-y-7">
                <div className="flex justify-end">
                  <Skeleton className="h-12 w-2/3 max-w-sm rounded-[1.35rem]" />
                </div>
                <div className="flex gap-3">
                  <Skeleton className="h-8 w-8 shrink-0 rounded-xl" />
                  <div className="min-w-0 flex-1 space-y-2.5">
                    <Skeleton className="h-3.5 w-24" />
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-5/6" />
                    <Skeleton className="h-20 w-full rounded-2xl" />
                  </div>
                </div>
              </div>
            ) : messagesError ? (
              <ErrorBanner
                title="Conversation couldn't be opened"
                message={messagesError}
              />
            ) : messages.length === 0 && !pendingQuestion ? (
              <div className="flex flex-1 flex-col items-center justify-center px-2 py-10 text-center">
                <BrandMark className="h-14 w-14 rounded-2xl shadow-[var(--shadow-card)]" />
                <p className="eyebrow mt-5">Grounded intelligence</p>
                <h2 className="mt-2 font-display text-3xl tracking-[-0.025em] text-foreground sm:text-4xl">
                  Ask your documents
                </h2>
                <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-muted-foreground">
                  DocuTrace retrieves only the passages you are
                  allowed to read, answers from them, and cites
                  each source. If the evidence isn&apos;t there,
                  it will tell you.
                </p>

                <div className="mt-7 grid w-full max-w-2xl gap-2.5">
                  {EXAMPLE_QUESTIONS.map((example) => (
                    <button
                      key={example}
                      type="button"
                      onClick={() => {
                        setQuestion(example);
                        composerRef.current?.focus();
                      }}
                      className="group flex items-center gap-3 rounded-2xl border border-border bg-card/80 px-4 py-3.5 text-left text-sm text-foreground shadow-[var(--shadow-card)] transition duration-200 hover:-translate-y-0.5 hover:border-accent/40 hover:bg-card hover:shadow-[var(--shadow-lift)]"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-border bg-background text-muted-foreground transition group-hover:border-accent/30 group-hover:bg-accent-soft group-hover:text-accent">
                        <SparklesIcon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1 leading-6">
                        {example}
                      </span>
                      <ArrowUpRightIcon className="h-4 w-4 shrink-0 text-muted-foreground/50 transition group-hover:text-accent" />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-7">
                {messages.map((message, index) => (
                  <MessageBubble
                    key={message.id || `${message.role}-${index}`}
                    message={message}
                  />
                ))}

                {pendingQuestion ? (
                  <>
                    <div className="flex flex-col items-end">
                      <div className="max-w-[88%] rounded-[1.35rem] rounded-br-md bg-foreground px-4 py-3 text-sm leading-6 text-background shadow-sm sm:max-w-[78%]">
                        <p className="whitespace-pre-wrap break-words">
                          {pendingQuestion}
                        </p>
                      </div>
                      <p className="mt-1.5 pr-1 font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
                        You · sending
                      </p>
                    </div>

                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-accent/20 bg-accent-soft text-accent shadow-sm">
                        <SparklesIcon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                          DocuTrace
                        </div>
                        <div className="mt-2 flex items-center gap-2.5 text-xs text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-accent [animation-delay:-0.2s]" />
                            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-accent [animation-delay:-0.1s]" />
                            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-accent" />
                          </span>
                          Searching your permitted sources and
                          drafting a cited answer…
                        </div>
                      </div>
                    </div>
                  </>
                ) : null}
                <div ref={messagesEndRef} />
              </div>
            )}
          </div>
        </div>

        <div className="shrink-0 border-t border-border/70 bg-background/70 px-3 pb-2.5 pt-2 backdrop-blur-xl sm:px-6 sm:pb-4 sm:pt-3">
          <div className="mx-auto w-full max-w-3xl">
            {chatError ? (
              <div
                role="alert"
                className="mb-2.5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm leading-5 text-red-700 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-300"
              >
                <AlertCircleIcon className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{chatError}</span>
              </div>
            ) : null}

            <form
              onSubmit={handleSubmit}
              className="rounded-[1.3rem] border border-border bg-card p-1.5 shadow-[var(--shadow-card)] transition focus-within:border-accent/60 focus-within:shadow-[var(--shadow-lift)] sm:p-2"
            >
              <label htmlFor="chat-composer" className="sr-only">
                Message
              </label>
              <textarea
                id="chat-composer"
                ref={composerRef}
                rows={1}
                maxLength={2000}
                placeholder={
                  selectedId
                    ? "Ask a follow-up question…"
                    : "Ask a question about your documents…"
                }
                value={question}
                onChange={(event) =>
                  setQuestion(event.target.value)
                }
                onKeyDown={handleComposerKeyDown}
                disabled={sending}
                className="block max-h-36 min-h-[2.5rem] w-full resize-none overflow-y-auto border-0 bg-transparent px-2.5 py-2 text-sm leading-6 text-foreground outline-none placeholder:text-muted-foreground/70 disabled:opacity-60"
              />

              <div className="mt-1 flex items-center justify-between gap-2 px-1 pb-0.5">
                <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
                  <span className="shrink-0 font-medium">
                    Sources
                  </span>
                  <Select
                    value={topK}
                    onChange={(next) => setTopK(Number(next))}
                    options={topKOptions}
                    disabled={sending}
                    size="sm"
                    className="w-[9rem]"
                    ariaLabel="Number of sources to retrieve"
                  />
                  <span className="hidden lg:inline">
                    · Enter to send
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={sending || !question.trim()}
                  className="btn-primary chat-send-btn shrink-0"
                >
                  {sending ? (
                    <>
                      <Spinner className="h-3.5 w-3.5" />
                      Thinking…
                    </>
                  ) : (
                    <>
                      <SendIcon className="h-3.5 w-3.5" />
                      Send
                    </>
                  )}
                </button>
              </div>
            </form>
            <p className="mt-1.5 hidden text-center text-[11px] text-muted-foreground sm:block">
              DocuTrace answers only from documents you can access.
              Always verify cited passages before acting on them.
            </p>
          </div>
        </div>
      </section>

      <Modal
        open={renameOpen}
        onClose={() => {
          if (!renaming) {
            setRenameOpen(false);
            setRenameTargetId(null);
          }
        }}
        title="Rename conversation"
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setRenameOpen(false);
                setRenameTargetId(null);
              }}
              disabled={renaming}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="rename-conversation-form"
              disabled={renaming}
              className="btn-primary"
            >
              {renaming ? (
                <>
                  <Spinner />
                  Saving…
                </>
              ) : (
                "Save title"
              )}
            </button>
          </>
        }
      >
        <form
          id="rename-conversation-form"
          onSubmit={handleRename}
          className="space-y-4"
        >
          <label className="block">
            <span className="field-label">
              Conversation title
            </span>
            <input
              type="text"
              required
              maxLength={120}
              autoFocus
              value={renameValue}
              onChange={(event) =>
                setRenameValue(event.target.value)
              }
              className="field-input"
            />
          </label>
          {renameError ? (
            <InlineAlert>{renameError}</InlineAlert>
          ) : null}
        </form>
      </Modal>

      <Modal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        title="Share conversation"
        description="Send a direct link or copy the full transcript."
      >
        <div className="space-y-5">
          <div>
            <span className="field-label">Direct link</span>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                readOnly
                value={shareUrl}
                onFocus={(event) => event.target.select()}
                aria-label="Conversation link"
                className="field-input min-w-0 flex-1 font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => copyText(shareUrl, "link")}
                className="btn-secondary shrink-0"
              >
                <CopyIcon className="h-4 w-4" />
                {copied === "link" ? "Copied" : "Copy link"}
              </button>
            </div>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              Anyone who can sign in to this workspace and read
              the cited documents can open this link. The
              conversation is still filtered by their own
              permissions.
            </p>
          </div>

          <div className="border-t border-border pt-4">
            <span className="field-label">
              Transcript
            </span>
            <div className="rounded-2xl border border-border bg-background/60 px-4 py-3 text-xs leading-6 text-muted-foreground">
              {messagesLoading
                ? "Loading transcript…"
                : messages.length === 0
                  ? "No messages in this conversation yet."
                  : `${messages.length} ${
                      messages.length === 1
                        ? "message"
                        : "messages"
                    } ready to copy, including answer text.`}
            </div>
            <button
              type="button"
              onClick={() => copyText(transcript, "transcript")}
              disabled={messagesLoading || messages.length === 0}
              className="btn-secondary mt-3 w-full"
            >
              <CopyIcon className="h-4 w-4" />
              {copied === "transcript"
                ? "Transcript copied"
                : "Copy transcript"}
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={deleteOpen}
        onClose={() => {
          if (!deleting) {
            setDeleteOpen(false);
            setDeleteTarget(null);
          }
        }}
        title="Delete conversation?"
        description={`"${deleteTarget?.title ?? activeTitle}" and all of its messages will be permanently removed.`}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setDeleteOpen(false);
                setDeleteTarget(null);
              }}
              disabled={deleting}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleDelete}
              disabled={deleting}
              className="btn-primary"
              style={{ background: "#b91c1c", color: "#fff" }}
            >
              {deleting ? (
                <>
                  <Spinner />
                  Deleting…
                </>
              ) : (
                <>
                  <TrashIcon className="h-4 w-4" />
                  Delete conversation
                </>
              )}
            </button>
          </>
        }
      >
        <p className="text-sm leading-6 text-muted-foreground">
          This cannot be undone. The deletion is recorded in the
          audit log.
        </p>
        {deleteError ? (
          <div className="mt-4">
            <InlineAlert>{deleteError}</InlineAlert>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

export default function ChatPage() {
  const { currentOrgId, loading, error } = useOrg();

  return (
    <WorkspaceGate
      loading={loading}
      error={error}
      hasOrg={Boolean(currentOrgId)}
    >
      {currentOrgId ? (
        <ChatWorkspace key={currentOrgId} orgId={currentOrgId} />
      ) : null}
    </WorkspaceGate>
  );
}
