"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from "react";
import Link from "next/link";
import { ArrowRight, Bot, LockKeyhole, Send, X } from "lucide-react";
import englishCopy from "./assistant-locales/en.json";
import {
  ASSISTANT_LANGUAGE_OPTIONS,
  isLabAssistantLocaleId,
  loadLabAssistantCopy,
  type LabAssistantLocaleId,
} from "./assistant-locales";
import type { LabAssistantCopy, LabAssistantTopic } from "./assistant-types";

type GuideAction = { href: string; label: string };
type GuideReply = { text: string; topic?: LabAssistantTopic };
type Message = {
  id: number;
  role: "assistant" | "user";
  text: string;
  action?: GuideAction;
};

const topicPaths: Record<LabAssistantTopic, string> = {
  intake: "/intakes",
  report: "/history",
  analytics: "/dashboard",
  billing: "/billing",
  settings: "/settings",
};

const suggestionTopics: LabAssistantTopic[] = [
  "intake",
  "report",
  "analytics",
  "billing",
  "settings",
];

function getGuideReply(
  question: string,
  copy: LabAssistantCopy,
  forcedTopic?: LabAssistantTopic,
): GuideReply {
  if (forcedTopic) {
    return { text: copy.replies[forcedTopic], topic: forcedTopic };
  }

  const text = question.toLowerCase();
  if (copy.keywords.clinical.some((keyword) => text.includes(keyword.toLowerCase()))) {
    return { text: copy.replies.clinical };
  }

  const topics: LabAssistantTopic[] = ["report", "billing", "analytics", "settings", "intake"];
  const topic = topics.find((candidate) =>
    copy.keywords[candidate].some((keyword) => text.includes(keyword.toLowerCase())),
  );
  return topic
    ? { text: copy.replies[topic], topic }
    : { text: copy.replies.fallback };
}

export default function LabAssistantPanel({
  onClose,
  initialLocale,
  onLocaleChange,
}: {
  onClose: () => void;
  initialLocale: LabAssistantLocaleId;
  onLocaleChange: (
    locale: LabAssistantLocaleId,
    copy: Pick<LabAssistantCopy, "buttonLabel" | "agentName">,
  ) => void;
}) {
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [copy, setCopy] = useState<LabAssistantCopy>(englishCopy);
  const [localeId, setLocaleId] = useState<LabAssistantLocaleId>("en");
  const [isLocaleLoading, setIsLocaleLoading] = useState(false);
  const [localeError, setLocaleError] = useState("");
  const nextId = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const conversationRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (initialLocale === "en" || localeId === initialLocale) return;

    let active = true;
    loadLabAssistantCopy(initialLocale)
      .then((nextCopy) => {
        if (!active) return;
        setCopy(nextCopy);
        setLocaleId(initialLocale);
        onLocaleChange(initialLocale, nextCopy);
      })
      .catch(() => {
        if (active) setLocaleError(copy.languageLoadError);
      });

    return () => {
      active = false;
    };
  }, [copy.languageLoadError, initialLocale, localeId, onLocaleChange]);

  useEffect(() => {
    const handleEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };

    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [onClose]);

  useEffect(() => {
    if (messages.length === 0) return;
    conversationRef.current?.scrollTo({
      top: conversationRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages]);

  const ask = (question: string, forcedTopic?: LabAssistantTopic) => {
    const normalized = question.trim().slice(0, 240);
    if (!normalized) return;

    const reply = getGuideReply(normalized, copy, forcedTopic);
    const action = reply.topic
      ? { href: topicPaths[reply.topic], label: copy.actions[reply.topic] }
      : undefined;
    const userId = nextId.current++;
    const assistantId = nextId.current++;
    setMessages((current) => [
      ...current,
      { id: userId, role: "user", text: normalized },
      { id: assistantId, role: "assistant", text: reply.text, action },
    ]);
    setDraft("");
  };

  const handleLanguageChange = async (event: ChangeEvent<HTMLSelectElement>) => {
    const requestedLocale = event.target.value;
    if (!isLabAssistantLocaleId(requestedLocale)) return;

    setLocaleError("");
    setIsLocaleLoading(true);
    try {
      const nextCopy = await loadLabAssistantCopy(requestedLocale);
      setCopy(nextCopy);
      setLocaleId(requestedLocale);
      setMessages([]);
      setDraft("");
      onLocaleChange(requestedLocale, nextCopy);
    } catch {
      setLocaleError(copy.languageLoadError);
    } finally {
      setIsLocaleLoading(false);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    ask(draft);
  };

  const handleDialogKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Tab") return;
    const dialog = event.currentTarget.querySelector<HTMLElement>('[role="dialog"]');
    const focusable = dialog?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled])',
    );
    if (!focusable?.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];

    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  };

  return (
    <div className="fixed inset-0 z-[110] print:hidden" onKeyDown={handleDialogKeyDown}>
      <button
        type="button"
        className="absolute inset-0 bg-slate-950/40 backdrop-blur-[2px]"
        aria-label={copy.closeLabel}
        onClick={onClose}
      />
      <section
        id="lab-ai-guide-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="lab-ai-guide-title"
        lang={localeId}
        dir={copy.direction === "rtl" ? "rtl" : "ltr"}
        className="absolute inset-y-0 right-0 flex w-full max-w-[440px] flex-col border-l border-slate-200 bg-white shadow-2xl"
      >
        <header className="border-b border-slate-100 px-5 py-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3">
              <div className="rounded-xl bg-teal-50 p-2.5 text-teal-700">
                <Bot size={20} aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 id="lab-ai-guide-title" className="text-base font-bold text-slate-900">
                  {copy.agentName}
                </h2>
                <p className="mt-1 text-xs leading-5 text-slate-500">{copy.subtitle}</p>
                <span className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                  {copy.status}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={copy.closeLabel}
              className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-700"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          <div className="mt-3 flex items-center gap-2">
            <label htmlFor="lab-guide-language" className="text-xs font-semibold text-slate-600">
              {copy.languageLabel}
            </label>
            <select
              id="lab-guide-language"
              value={localeId}
              onChange={handleLanguageChange}
              disabled={isLocaleLoading}
              className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15 disabled:opacity-60"
            >
              {ASSISTANT_LANGUAGE_OPTIONS.map((locale) => (
                <option key={locale.id} value={locale.id}>
                  {locale.name}
                </option>
              ))}
            </select>
            {localeId !== "en" && (
              <span className="rounded-full bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-800">
                {copy.translationDraftLabel}
              </span>
            )}
          </div>
        </header>

        <div className="flex min-w-0 items-center gap-2 border-b border-teal-100 bg-teal-50/70 px-5 py-2.5 text-[11px] leading-5 text-teal-950">
          <LockKeyhole className="shrink-0 text-teal-700" size={14} aria-hidden="true" />
          <p
            className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap"
            title={copy.privacyNotice}
          >
            {copy.privacyNotice}
          </p>
        </div>

        {localeError && (
          <p role="alert" className="border-b border-rose-100 bg-rose-50 px-5 py-2 text-xs text-rose-800">
            {localeError}
          </p>
        )}

        <div
          ref={conversationRef}
          className="flex-1 space-y-4 overflow-y-auto px-5 py-5"
          aria-live="polite"
          aria-relevant="additions"
        >
          <div className="max-w-[92%] rounded-2xl rounded-tl-md border border-slate-200 bg-slate-50 p-4 text-sm leading-6 text-slate-700">
            <div className="mb-2 flex items-center gap-2 text-xs font-bold text-teal-800">
              <Bot size={14} aria-hidden="true" />
              {copy.agentName}
            </div>
            {copy.welcome}
          </div>

          {messages.map((message) => (
            <div
              key={message.id}
              className={`max-w-[92%] rounded-2xl p-4 text-sm leading-6 ${
                message.role === "user"
                  ? "ml-auto rounded-tr-md bg-teal-800 text-white"
                  : "rounded-tl-md border border-slate-200 bg-slate-50 text-slate-700"
              }`}
            >
              <p>{message.text}</p>
              {message.action && (
                <Link
                  href={message.action.href}
                  onClick={onClose}
                  className="mt-3 inline-flex items-center gap-2 text-xs font-bold text-teal-800 underline decoration-teal-300 underline-offset-4 hover:text-teal-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-700"
                >
                  {message.action.label}
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
              )}
            </div>
          ))}

          {messages.length === 0 && (
            <div className="space-y-2 pt-1">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                {copy.suggestedQuestionsLabel}
              </p>
              {suggestionTopics.map((topic) => (
                <button
                  key={topic}
                  type="button"
                  onClick={() => ask(copy.questions[topic], topic)}
                  className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 px-3.5 py-3 text-left text-xs font-semibold text-slate-700 transition hover:border-teal-300 hover:bg-teal-50/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-700"
                >
                  {copy.questions[topic]}
                  <ArrowRight className="shrink-0 text-teal-700" size={14} aria-hidden="true" />
                </button>
              ))}
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className="border-t border-slate-200 bg-white p-4">
          <label htmlFor="lab-ai-guide-question" className="sr-only">
            {copy.inputLabel}
          </label>
          <div className="flex items-center gap-2 rounded-xl border border-slate-300 bg-white p-1.5 shadow-sm focus-within:border-teal-700 focus-within:ring-2 focus-within:ring-teal-700/15">
            <input
              ref={inputRef}
              id="lab-ai-guide-question"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              maxLength={240}
              placeholder={copy.placeholder}
              className="min-w-0 flex-1 bg-transparent px-2 py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400"
              autoComplete="off"
            />
            <button
              type="submit"
              aria-label={copy.sendLabel}
              disabled={!draft.trim()}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-800 text-white transition hover:bg-teal-900 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
            >
              <Send size={15} aria-hidden="true" />
            </button>
          </div>
          <p className="mt-2 text-center text-[10px] text-slate-400">{copy.footerNote}</p>
        </form>
      </section>
    </div>
  );
}
