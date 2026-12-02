"use client";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { translator, type Language } from "@/lib/i18n";

type Msg = {
  id: number;
  role: "user" | "ai";
  text: string;
  time: string;
  retry?: string;
  question?: string;
  vote?: "up" | "down";
};

type PromptSuggestion = {
  label: string;
  icon: "trend" | "users" | "chart" | "alert" | "building";
};

function suggestionsForPath(pathname: string): PromptSuggestion[] {
  if (pathname.startsWith("/v2")) {
    return [
      { label: "Top selling brand this month", icon: "trend" },
      { label: "Compare this month sales vs last month", icon: "chart" },
      { label: "Top 5 customers by YTD sales", icon: "users" },
      { label: "Which brand grew fastest vs last month?", icon: "alert" },
    ];
  }
  if (pathname.startsWith("/finance")) {
    return [
      { label: "Overdue receivables over 90 days", icon: "alert" },
      { label: "Which company has the highest net profit?", icon: "trend" },
      { label: "Show revenue vs cost by year", icon: "chart" },
    ];
  }
  if (pathname.startsWith("/hr")) {
    return [
      { label: "Active employee headcount by company", icon: "users" },
      { label: "Recent joiners and leavers", icon: "trend" },
      { label: "Total settlement payments this year", icon: "chart" },
    ];
  }
  if (pathname.startsWith("/real-estate")) {
    return [
      { label: "Which building has the highest occupancy?", icon: "building" },
      { label: "Contracts ending in the next 60 days", icon: "alert" },
      { label: "Compare revenue vs cost by property type", icon: "chart" },
    ];
  }
  if (pathname.startsWith("/logistics")) {
    return [
      { label: "Late shipments and short deliveries", icon: "alert" },
      { label: "Top drivers by delivery count", icon: "trend" },
      { label: "FMCG warehouse stock summary", icon: "chart" },
    ];
  }
  return [
    { label: "Top selling brand this month", icon: "trend" },
    { label: "Which customer group grew fastest?", icon: "users" },
    { label: "Show monthly sales vs cost", icon: "chart" },
  ];
}

function followUpsForPath(pathname: string, askedTexts: Set<string>): string[] {
  const pool = pathname.startsWith("/v2")
    ? [
        "Break down top 5 brands this month",
        "Compare sales and cost by month",
        "Show top 5 customers YTD",
        "Which brand dropped vs last month?",
      ]
    : pathname.startsWith("/real-estate")
      ? [
          "What is the latest occupancy rate?",
          "Show average daily rate",
          "Break down revenue by source",
        ]
      : [
          "Compare this month vs last month",
          "Show top 5 brands",
          "Show top 5 customers YTD",
          "Summarize monthly sales trend",
        ];
  return pool.filter((q) => !askedTexts.has(q.toLowerCase())).slice(0, 3);
}

function readDocLanguage(): Language {
  if (typeof document !== "undefined" && document.documentElement.lang === "ar") return "ar";
  return "en";
}

function nowTime(): string {
  return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function SuggestionIcon({ icon }: { icon: PromptSuggestion["icon"] }) {
  if (icon === "trend") {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 17l6-6 4 4 8-8M15 7h6v6" />
      </svg>
    );
  }
  if (icon === "users") {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.87" />
      </svg>
    );
  }
  if (icon === "alert") {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v4M12 16h.01" />
      </svg>
    );
  }
  if (icon === "building") {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6" />
      </svg>
    );
  }
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </svg>
  );
}

/** Highlights **bold** text and QAR / percentage numbers inside AI replies. */
function renderInline(text: string): ReactNode[] {
  const tokenPattern = /(\*\*[^*]+\*\*|QAR\s?[+-]?[\d,.]+(?:\s?[KMB])?|[+-]?[\d,.]+\s?QAR|[+-]?\d+(?:\.\d+)?%)/g;
  const parts = text.split(tokenPattern);
  return parts.map((part, idx) => {
    if (!part) return null;
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    if (/^(?:QAR\s?[+-]?[\d,.]+(?:\s?[KMB])?|[+-]?[\d,.]+\s?QAR|[+-]?\d+(?:\.\d+)?%)$/.test(part)) {
      return (
        <span key={idx} className="ai-metric">
          {part}
        </span>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

function FormattedAnswer({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let listItems: string[] = [];
  let listOrdered = false;

  const flushList = (keyBase: number) => {
    if (!listItems.length) return;
    const Tag = listOrdered ? "ol" : "ul";
    blocks.push(
      <Tag key={`list-${keyBase}`} className="ai-list">
        {listItems.map((item, i) => (
          <li key={i}>{renderInline(item)}</li>
        ))}
      </Tag>,
    );
    listItems = [];
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    const bulletMatch = /^[-*•]\s+(.+)$/.exec(line);
    const orderedMatch = /^\d+[.)]\s+(.+)$/.exec(line);

    if (bulletMatch) {
      if (listItems.length && listOrdered) flushList(idx);
      listOrdered = false;
      listItems.push(bulletMatch[1]);
    } else if (orderedMatch) {
      if (listItems.length && !listOrdered) flushList(idx);
      listOrdered = true;
      listItems.push(orderedMatch[1]);
    } else {
      flushList(idx);
      if (line) {
        blocks.push(
          <p key={`p-${idx}`} className="ai-para">
            {renderInline(line)}
          </p>,
        );
      }
    }
  });
  flushList(lines.length);

  return <div className="ai-formatted">{blocks}</div>;
}

export function AskAI({ variant }: { variant?: "default" | "v2" } = {}) {
  const pathname = usePathname();
  const isV2 = variant === "v2" || (variant === undefined && pathname.startsWith("/v2"));
  const [language, setLanguage] = useState<Language>("en");
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const nextId = useRef(1);
  const body = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const closePanel = () => {
    setOpen(false);
    requestAnimationFrame(() => triggerRef.current?.focus());
  };

  useEffect(() => {
    setLanguage(readDocLanguage());
    const observer = new MutationObserver(() => setLanguage(readDocLanguage()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => {
          const next = !prev;
          if (next) requestAnimationFrame(() => inputRef.current?.focus());
          return next;
        });
        return;
      }
      if (open && e.key === "Escape") closePanel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const translate = translator(language);
  const suggestions = suggestionsForPath(pathname);
  const askedSet = new Set(msgs.filter((m) => m.role === "user").map((m) => m.text.trim().toLowerCase()));
  const followUps = followUpsForPath(pathname, askedSet);
  const lastMsg = msgs.at(-1);
  const scroll = () => requestAnimationFrame(() => body.current?.scrollTo({ top: 1e9, behavior: "smooth" }));

  async function send(text: string) {
    const clean = text.trim();
    if (!clean || busy) return;
    const userMsg: Msg = { id: nextId.current++, role: "user", text: clean, time: nowTime() };
    setMsgs((m) => [...m, userMsg]);
    setQ("");
    if (inputRef.current) inputRef.current.style.height = "auto";
    setBusy(true);
    scroll();
    try {
      const r = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: clean }),
      });
      const j = await r.json();
      setMsgs((m) => [
        ...m,
        {
          id: nextId.current++,
          role: "ai",
          text: j.answer ?? j.error ?? translate("No answer"),
          time: nowTime(),
          question: clean,
          retry: !r.ok ? clean : undefined,
        },
      ]);
    } catch {
      setMsgs((m) => [
        ...m,
        {
          id: nextId.current++,
          role: "ai",
          text: translate("Request failed — try again."),
          time: nowTime(),
          question: clean,
          retry: clean,
        },
      ]);
    }
    setBusy(false);
    scroll();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send(q);
    }
  }

  function onInputChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    setQ(e.target.value);
    e.target.style.height = "auto";
    e.target.style.height = `${Math.min(120, e.target.scrollHeight)}px`;
  }

  async function copyAnswer(text: string, id: number) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1600);
    } catch {}
  }

  function toggleVote(id: number, vote: "up" | "down") {
    setMsgs((prev) =>
      prev.map((m) => (m.id === id ? { ...m, vote: m.vote === vote ? undefined : vote } : m)),
    );
  }

  // Free-floating: drag the panel header or button; offset is relative to the default corner.
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const dragged = useRef(false);

  useEffect(() => {
    const onResize = () => {
      const el = box.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      setPos((cur) => {
        if (!cur.x && !cur.y) return cur;
        let dx = 0, dy = 0;
        if (rect.left < 8) dx = 8 - rect.left;
        else if (rect.right > window.innerWidth - 8) dx = window.innerWidth - 8 - rect.right;
        if (rect.top < 8) dy = 8 - rect.top;
        else if (rect.bottom > window.innerHeight - 8) dy = window.innerHeight - 8 - rect.bottom;
        return dx || dy ? { x: cur.x + dx, y: cur.y + dy } : cur;
      });
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  function startDrag(e: React.PointerEvent) {
    if ((e.target as HTMLElement).closest(".ai-widget-close, .ai-widget-icon-btn")) return;
    const el = box.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const startX = e.clientX, startY = e.clientY, from = pos;
    dragged.current = false;
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - startX, dy = ev.clientY - startY;
      if (!dragged.current && Math.hypot(dx, dy) < 5) return;
      dragged.current = true;
      const x = Math.min(Math.max(dx, -rect.left), window.innerWidth - rect.right) + from.x;
      const y = Math.min(Math.max(dy, -rect.top), window.innerHeight - rect.bottom) + from.y;
      setPos({ x, y });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  return (
    <div
      ref={box}
      className={`ask-ai-container${isV2 ? " ask-ai-v2" : ""}`}
      style={pos.x || pos.y ? { transform: `translate(${pos.x}px, ${pos.y}px)` } : undefined}
    >
      {open && (
        <div
          className={`panel ask-ai-panel ai-widget${expanded ? " expanded" : ""}`}
          role="dialog"
          aria-label={translate("Ask AI")}
        >
          <header className="ai-widget-head" onPointerDown={startDrag} style={{ cursor: "grab", touchAction: "none" }}>
            <div className="ai-widget-brand">
              <span className="ai-widget-badge" aria-hidden="true">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 2l1.8 5.4L19 9l-5.2 1.6L12 16l-1.8-5.4L5 9l5.2-1.6L12 2z" />
                </svg>
              </span>
              <div className="ai-widget-titles">
                <span className="ai-widget-title">{translate("Ask AI")}</span>
                <span className="ai-widget-status">
                  <span className="ai-status-dot" />
                  {isV2 ? "Trading & Live Data" : translate("Live analytics")}
                </span>
              </div>
            </div>
            <span className="ai-widget-actions">
              <button
                type="button"
                className="ai-widget-icon-btn"
                onClick={() => setExpanded((e) => !e)}
                aria-label={expanded ? translate("Compact view") : translate("Expand view")}
                title={expanded ? translate("Compact view") : translate("Expand view")}
              >
                {expanded ? (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7" />
                  </svg>
                ) : (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
                  </svg>
                )}
              </button>
              {msgs.length > 0 && (
                <button
                  type="button"
                  className="ai-widget-icon-btn"
                  onClick={() => {
                    setMsgs([]);
                    setCopiedId(null);
                  }}
                  aria-label={translate("Clear chat")}
                  title={translate("Clear chat")}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
                  </svg>
                </button>
              )}
              <button type="button" className="ai-widget-close" onClick={closePanel} aria-label={translate("Close")} title={translate("Close")}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </span>
          </header>

          <div className="ai-widget-body" ref={body}>
            {!msgs.length && !busy && (
              <div className="ai-widget-empty">
                <div className="ai-empty-hero">
                  <p className="ai-empty-lead">
                    {isV2
                      ? "Ask anything about Trading sales, brands, or customers."
                      : translate("Ask anything about sales, brands or customers.")}
                  </p>
                  <span className="ai-empty-sub">{translate("Pick a quick question or type your own below.")}</span>
                </div>
                <div className="ai-widget-suggestions">
                  {suggestions.map((s) => {
                    const label = translate(s.label);
                    return (
                      <button key={s.label} type="button" onClick={() => send(label)}>
                        <span className="ai-sug-icon">
                          <SuggestionIcon icon={s.icon} />
                        </span>
                        <span className="ai-sug-text">{label}</span>
                        <span className="ai-sug-arrow" aria-hidden="true">→</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {msgs.map((m) => (
              <div key={m.id} className={`ai-bubble-wrap ${m.role}`}>
                <div className={`ai-bubble ${m.role}`}>
                  {m.role === "ai" ? <FormattedAnswer text={m.text} /> : m.text}
                </div>
                <div className="ai-msg-meta">
                  <span className="ai-msg-time">{m.time}</span>
                  {m.role === "ai" && (
                    <div className="ai-msg-actions">
                      {m.retry && (
                        <button
                          type="button"
                          className="ai-copy-btn"
                          disabled={busy}
                          onClick={() => send(m.retry!)}
                        >
                          {translate("Retry")}
                        </button>
                      )}
                      {!m.retry && m.question && (
                        <button
                          type="button"
                          className="ai-copy-btn"
                          disabled={busy}
                          onClick={() => send(m.question!)}
                          title={translate("Ask again")}
                        >
                          ↻
                        </button>
                      )}
                      <button
                        type="button"
                        className={`ai-copy-btn${copiedId === m.id ? " active" : ""}`}
                        onClick={() => copyAnswer(m.text, m.id)}
                        aria-label={translate(copiedId === m.id ? "Copied" : "Copy")}
                      >
                        {copiedId === m.id ? `✓ ${translate("Copied")}` : translate("Copy")}
                      </button>
                      <button
                        type="button"
                        className={`ai-copy-btn ai-vote-btn${m.vote === "up" ? " active" : ""}`}
                        onClick={() => toggleVote(m.id, "up")}
                        aria-label="Helpful"
                        aria-pressed={m.vote === "up"}
                        title="Helpful"
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill={m.vote === "up" ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M7 10v12M15 5.88L14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88z" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        className={`ai-copy-btn ai-vote-btn${m.vote === "down" ? " active-bad" : ""}`}
                        onClick={() => toggleVote(m.id, "down")}
                        aria-label="Not helpful"
                        aria-pressed={m.vote === "down"}
                        title="Not helpful"
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill={m.vote === "down" ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M17 14V2M9 18.12L10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88z" />
                        </svg>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}

            {!busy && lastMsg?.role === "ai" && followUps.length > 0 && (
              <div className="ai-followups" aria-label="Suggested follow-ups">
                {followUps.map((f) => {
                  const label = translate(f);
                  return (
                    <button key={f} type="button" className="ai-followup-chip" onClick={() => send(label)}>
                      {label}
                    </button>
                  );
                })}
              </div>
            )}

            {busy && (
              <div className="ai-bubble ai ai-thinking" aria-live="polite" aria-label={translate("Thinking")}>
                <span className="ai-thinking-dots">
                  <i /><i /><i />
                </span>
                <span className="ai-thinking-label">{translate("Analyzing live data…")}</span>
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(q);
            }}
            className="ai-widget-input"
          >
            <div className="ai-input-shell">
              <textarea
                ref={inputRef}
                value={q}
                onChange={onInputChange}
                onKeyDown={onKeyDown}
                maxLength={1000}
                rows={1}
                placeholder={translate("Message Ask AI…")}
                autoFocus
              />
              {q.length > 700 && (
                <span className="ai-char-count">{q.length}/1000</span>
              )}
            </div>
            <button type="submit" disabled={busy || !q.trim()} aria-label={translate("Send")} title={translate("Send")}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" />
              </svg>
            </button>
          </form>
        </div>
      )}

      <button
        ref={triggerRef}
        type="button"
        className="btn primary ask-ai-btn"
        onPointerDown={startDrag}
        onClick={() => {
          if (!dragged.current) setOpen(!open);
        }}
        aria-expanded={open}
        style={{ cursor: "pointer", touchAction: "none" }}
      >
        <span className="ask-ai-spark" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 2l1.8 5.4L19 9l-5.2 1.6L12 16l-1.8-5.4L5 9l5.2-1.6L12 2z" />
            <path d="M19 14l.9 2.7L22.5 17.5l-2.6.8L19 21l-.9-2.7L15.5 17.5l2.6-.8L19 14z" opacity=".78" />
          </svg>
        </span>
        <span className="ask-ai-btn-label">{open ? translate("Close") : translate("Ask AI")}</span>
        {!open && <kbd className="ask-ai-kbd" aria-hidden="true">Ctrl K</kbd>}
      </button>
    </div>
  );
}
