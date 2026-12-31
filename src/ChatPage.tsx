import { ClipboardEvent, DragEvent, FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { api } from "./api";
import {
  CHAT_ACCEPT,
  buildChatPayload,
  extractAttachText,
  revokePending,
  toPending,
  validateChatFiles,
  type PendingAttach,
} from "./chatAttach";
import { OcrDialog } from "./OcrDialog";
import type { ChatTurn, NoteSummary, OllamaStatus } from "./types";
import { localizeBackend, useI18n } from "./i18n";

type BubbleAttach = {
  name: string;
  kind: "image" | "file";
  previewUrl?: string;
};

type Bubble = {
  role: "user" | "assistant";
  content: string;
  display?: string;
  attachments?: BubbleAttach[];
  related?: NoteSummary[];
  meta?: string;
};

export function ChatPage({
  ollama,
  onOpenNote,
  hidden,
  allowOcr = true,
  onOpenOllamaGuide,
}: {
  ollama: OllamaStatus;
  onOpenNote: (path: string) => void;
  hidden?: boolean;
  allowOcr?: boolean;
  onOpenOllamaGuide?: () => void;
}) {
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Bubble[]>([]);
  const [pending, setPending] = useState<PendingAttach[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ocrOpen, setOcrOpen] = useState(false);
  const [over, setOver] = useState(false);
  const [status, setStatus] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pendingRef = useRef<PendingAttach[]>([]);
  pendingRef.current = pending;
  const { t } = useI18n();

  useEffect(() => {
    if (hidden) return;
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy, hidden, status]);

  useEffect(() => {
    return () => revokePending(pendingRef.current);
  }, []);

  function addFiles(files: File[]) {
    const { ok, error: err } = validateChatFiles(files, pending.length);
    if (err) {
      setError(err);
      return;
    }
    setError(null);
    setPending((prev) => [...prev, ...ok.map(toPending)]);
  }

  function removePending(id: string) {
    setPending((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
  }

  async function send(e?: FormEvent) {
    e?.preventDefault();
    const text = input.trim();
    if (busy || (!text && pending.length === 0)) return;
    const attachments = pending;
    setBusy(true);
    setError(null);
    try {
      const extracted = [];
      for (const item of attachments) {
        extracted.push({
          name: item.name,
          kind: item.kind,
          text: await extractAttachText(item, setStatus),
        });
      }
      setStatus("");
      const content = buildChatPayload(text, extracted);
      const shown = attachments.map((item) => ({
        name: item.name,
        kind: item.kind,
        previewUrl: item.previewUrl,
      }));
      const nextUser: Bubble = {
        role: "user",
        content,
        display: text || (attachments.length ? t("chat.askAttach") : ""),
        attachments: shown,
      };
      const history: ChatTurn[] = [...messages, nextUser].map((m) => ({
        role: m.role,
        content: m.content,
      }));
      setInput("");
      setPending([]);
      setMessages((prev) => [...prev, nextUser]);
      const result = await api.chatCase(history);
      const meta = [
        attachments.length ? t("chat.attached", { count: attachments.length }) : null,
        result.used_embeddings ? t("chat.embed") : t("chat.text"),
        result.ollama_ok ? null : t("chat.ollamaDown"),
        result.related.length ? t("chat.relatedCount", { count: result.related.length }) : t("chat.none"),
      ]
        .filter(Boolean)
        .join(" · ");
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: result.answer || t("chat.emptyAnswer"),
          related: result.related,
          meta,
        },
      ]);
    } catch (err) {
      setError(String(err));
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: t("chat.sendFail", { error: localizeBackend(String(err)) }),
        },
      ]);
    } finally {
      setBusy(false);
      setStatus("");
      boxRef.current?.focus();
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send();
    }
  }

  function onPaste(e: ClipboardEvent<HTMLTextAreaElement>) {
    const files = Array.from(e.clipboardData.files);
    const items = Array.from(e.clipboardData.items)
      .filter((item) => item.kind === "file")
      .map((item) => item.getAsFile())
      .filter((file): file is File => Boolean(file));
    const incoming = files.length ? files : items;
    if (incoming.length === 0) return;
    e.preventDefault();
    addFiles(incoming);
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setOver(false);
    addFiles(Array.from(e.dataTransfer.files));
  }

  return (
    <section
      className={`chat-page${hidden ? " is-hidden" : ""}`}
      aria-hidden={hidden}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
    >
      <div className="chat-head">
        <div>
          <h2>{t("chat.title")}</h2>
          <p>
            {t("chat.lead")} {ollama.chat_model ? `· ${ollama.chat_model}` : t("chat.noModel")}
          </p>
        </div>
        <button
          type="button"
          className="secondary"
          disabled={busy || (messages.length === 0 && pending.length === 0)}
          onClick={() => {
            revokePending(pending);
            for (const m of messages) {
              for (const a of m.attachments ?? []) {
                if (a.previewUrl) URL.revokeObjectURL(a.previewUrl);
              }
            }
            setPending([]);
            setMessages([]);
            setError(null);
          }}
        >
          {t("chat.new")}
        </button>
      </div>

      <div className={`chat-thread${over ? " drop-over" : ""}`}>
        {messages.length === 0 && (
          <div className="chat-empty">
            <p>{t("chat.empty")}</p>
            <p className="meta">{t("chat.emptyMeta")}</p>
            {!ollama.reachable && (
              <>
                <p className="settings-error">{t("chat.needOllama")}</p>
                {onOpenOllamaGuide && (
                  <button type="button" className="secondary" onClick={onOpenOllamaGuide}>
                    {t("chat.openGuide")}
                  </button>
                )}
              </>
            )}
          </div>
        )}
        {messages.map((m, i) => (
          <article key={i} className={`chat-bubble ${m.role}`}>
            <div className="chat-role">{m.role === "user" ? t("chat.you") : t("chat.ai")}</div>
            {m.attachments && m.attachments.length > 0 && (
              <div className="chat-attach-preview">
                {m.attachments.map((a) =>
                  a.kind === "image" && a.previewUrl ? (
                    <img key={a.name + a.previewUrl} src={a.previewUrl} alt={a.name} />
                  ) : (
                    <span key={a.name} className="chat-file-chip">
                      {a.name}
                    </span>
                  ),
                )}
              </div>
            )}
            {m.role === "assistant" ? (
              <div className="markdown chat-md">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
              </div>
            ) : (
              <p className="chat-text">{m.display ?? m.content}</p>
            )}
            {m.related && m.related.length > 0 && (
              <div className="chat-related">
                {m.related.map((r) => (
                  <button key={r.path} type="button" className="related-link" onClick={() => onOpenNote(r.path)}>
                    {t("chat.open", { title: r.title, category: r.category })}
                  </button>
                ))}
              </div>
            )}
            {m.meta && <div className="meta">{m.meta}</div>}
          </article>
        ))}
        {busy && (
          <div className="chat-bubble assistant pending">
            {status || t("chat.pending")}
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {error && <p className="chat-error">{localizeBackend(error)}</p>}

      <form className="chat-compose" onSubmit={(e) => void send(e)}>
        {pending.length > 0 && (
          <div className="chat-pending">
            {pending.map((item) => (
              <span key={item.id} className="chat-pending-item">
                {item.kind === "image" && item.previewUrl ? (
                  <img src={item.previewUrl} alt="" />
                ) : null}
                <span>{item.name}</span>
                <button type="button" className="ghost" onClick={() => removePending(item.id)} disabled={busy}>
                  {t("chat.remove")}
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="chat-compose-row">
          <textarea
            ref={boxRef}
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            placeholder={t("chat.placeholder")}
            disabled={busy}
          />
          <div className="chat-compose-actions">
            <button type="button" className="secondary" onClick={() => fileRef.current?.click()} disabled={busy}>
              {t("chat.attach")}
            </button>
            {allowOcr && (
              <button type="button" className="secondary" onClick={() => setOcrOpen(true)} disabled={busy}>
                {t("chat.ocr")}
              </button>
            )}
            <button type="submit" disabled={busy || (!input.trim() && pending.length === 0)}>
              {busy ? t("chat.sending") : t("chat.send")}
            </button>
          </div>
        </div>
        <input
          ref={fileRef}
          type="file"
          hidden
          multiple
          accept={CHAT_ACCEPT}
          onChange={(e) => {
            addFiles(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
      </form>
      {ocrOpen && (
        <OcrDialog
          insertLabel={t("chat.insert")}
          onInsert={(ocrText) => {
            setInput((prev) => (prev.trim() ? `${prev.trimEnd()}\n\n${ocrText}` : ocrText));
            requestAnimationFrame(() => boxRef.current?.focus());
          }}
          onClose={() => setOcrOpen(false)}
        />
      )}
    </section>
  );
}
