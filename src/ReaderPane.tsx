import { ClipboardEvent, MouseEvent, Ref, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { OcrDialog } from "./OcrDialog";
import type { LibraryState, Note } from "./types";
import { markdownComponents } from "./VaultImg";
import { localizeBackend, useI18n } from "./i18n";
import { sharedCount } from "./shares";

export type PaneState = {
  path: string | null;
  note: Note | null;
  draft: Note | null;
  editing: boolean;
  tagsText: string;
  relatedText: string;
};

export const isSharedPath = (path: string | null | undefined) => Boolean(path?.startsWith("shared://"));

export const emptyPane = (): PaneState => ({
  path: null,
  note: null,
  draft: null,
  editing: false,
  tagsText: "",
  relatedText: "",
});

export function paneFromNote(n: Note): PaneState {
  return {
    path: n.path,
    note: n,
    draft: n,
    editing: false,
    tagsText: n.tags.join(", "),
    relatedText: n.related.join(", "),
  };
}

function normList(raw: string): string[] {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function isPaneDirty(pane: PaneState): boolean {
  if (!pane.editing || !pane.draft) return false;
  if (!pane.note) return true;
  const tags = normList(pane.tagsText);
  const related = normList(pane.relatedText);
  return (
    pane.draft.title !== pane.note.title ||
    pane.draft.category !== pane.note.category ||
    pane.draft.body !== pane.note.body ||
    tags.join("\0") !== pane.note.tags.join("\0") ||
    related.join("\0") !== pane.note.related.join("\0")
  );
}

export function ReaderPane({
  pane,
  paneId,
  focused,
  split,
  lib,
  starred,
  saving,
  error,
  bodyRef,
  onFocus,
  onDraft,
  onTags,
  onRelated,
  onEdit,
  onCancelEdit,
  onSave,
  onAttach,
  onPaste,
  onRename,
  onMove,
  onStar,
  onDelete,
  onExport,
  onShare,
  onCopy,
  onOpenPath,
  onSplit,
  onClose,
  onBackChat,
  autoSave,
  allowOcr = true,
  allowSplit = true,
  allowChat = true,
  onSurfaceMenu,
}: {
  pane: PaneState;
  paneId: number;
  focused: boolean;
  split: boolean;
  lib: LibraryState;
  starred: Set<string>;
  saving: boolean;
  error: string | null;
  bodyRef: Ref<HTMLTextAreaElement>;
  onFocus: () => void;
  onDraft: (note: Note) => void;
  onTags: (value: string) => void;
  onRelated: (value: string) => void;
  onEdit: () => void;
  onCancelEdit: () => void;
  onSave: () => void;
  onAttach: () => void;
  onPaste: (e: ClipboardEvent<HTMLTextAreaElement>) => void;
  onRename: () => void;
  onMove: () => void;
  onStar: () => void;
  onDelete: () => void;
  onExport: () => void;
  onShare: () => void;
  onCopy: () => void;
  onOpenPath: (path: string) => void;
  onSplit: () => void;
  onClose: () => void;
  onBackChat: () => void;
  autoSave: boolean;
  allowOcr?: boolean;
  allowSplit?: boolean;
  allowChat?: boolean;
  onSurfaceMenu?: (event: MouseEvent) => void;
}) {
  const { note, draft, editing } = pane;
  const { t } = useI18n();
  const [ocrOpen, setOcrOpen] = useState(false);
  const shared = isSharedPath(note?.path);
  const access = lib.shared_notes.find((n) => n.path === note?.path);
  const owner = access?.owner_name;
  const canEdit = !shared || Boolean(access?.can_edit);
  const canExport = !shared || Boolean(access?.can_export);
  const people = note && !shared ? sharedCount(note.path, lib.shares) : 0;

  function insertText(snippet: string) {
    if (!draft) return;
    const el = bodyRef && typeof bodyRef !== "function" ? bodyRef.current : null;
    const body = draft.body;
    if (!el) {
      onDraft({ ...draft, body: `${body.trimEnd()}\n\n${snippet}\n` });
      return;
    }
    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    const next = `${body.slice(0, start)}${snippet}${body.slice(end)}`;
    onDraft({ ...draft, body: next });
    requestAnimationFrame(() => {
      const pos = start + snippet.length;
      el.focus();
      el.setSelectionRange(pos, pos);
    });
  }

  return (
    <main
      className={`reader${focused ? " focused" : ""}`}
      onMouseDown={onFocus}
      onContextMenu={(e) => {
        if (!onSurfaceMenu) return;
        const target = e.target as HTMLElement;
        if (target.closest("input, textarea, select, a, button")) return;
        onSurfaceMenu(e);
      }}
    >
      <div className="pane-bar">
        <span className="pane-title" title={note?.path ?? ""}>
          {note ? note.title : t("pane.empty")}
        </span>
        <div className="pane-actions">
          {allowSplit && !split && (
            <button type="button" className="secondary" onClick={onSplit} disabled={!note}>
              {t("split")}
            </button>
          )}
          {split && (
            <button type="button" className="secondary" onClick={onClose}>
              {t("closePane")}
            </button>
          )}
        </div>
      </div>

      {focused && error && <p style={{ color: "var(--danger)" }}>{localizeBackend(error)}</p>}

      {!note && (
        <div className="empty">
          {t("reader.empty")}
          {allowChat && !split ? t("reader.orChat") : ""}
        </div>
      )}

      {note && draft && !editing && (
        <>
          <div className="toolbar">
            {allowChat && (
              <button className="secondary" onClick={onBackChat}>
                {t("backChat")}
              </button>
            )}
            {shared && canExport && (
              <button className="secondary" onClick={onCopy}>
                {t("share.copy")}
              </button>
            )}
            {canEdit && (
              <>
                <button
                  className="secondary"
                  onClick={() => {
                    onTags(draft.tags.join(", "));
                    onRelated(draft.related.join(", "));
                    onEdit();
                  }}
                >
                  {t("edit")}
                </button>
                {allowOcr && (
                  <button className="secondary" onClick={() => setOcrOpen(true)}>
                    {t("ocr")}
                  </button>
                )}
              </>
            )}
            {!shared && (
              <>
                <button className="secondary" onClick={onRename}>
                  {t("rename")}
                </button>
                <button className="secondary" onClick={onMove}>
                  {t("movePost")}
                </button>
                <button className="secondary" onClick={onStar}>
                  {starred.has(note.path) ? t("unstar") : t("star")}
                </button>
                <button className="secondary" onClick={onShare}>
                  {t("share.menu")}
                </button>
              </>
            )}
            {canExport && (
              <button className="secondary" onClick={onExport}>
                {t("export")}
              </button>
            )}
            {!shared && (
              <button className="danger" onClick={onDelete}>
                {t("delete")}
              </button>
            )}
          </div>
          <h1 style={{ marginTop: 0 }}>{note.title}</h1>
          <div className="meta">
            {t("updated", { category: note.category, date: note.updated || "—" })}
            {shared && ` · ${t("share.from", { name: owner ?? "" })} · ${t(canEdit ? "share.edit" : "share.view")}`}
            {people > 0 && ` · ${t("share.count", { count: people })}`}
          </div>
          <div className="tags">
            {note.tags.map((t) => (
              <span className="tag" key={t}>
                {t}
              </span>
            ))}
          </div>
          <article className="markdown">
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents(note.path)}>
              {note.body}
            </ReactMarkdown>
          </article>
          {note.related.length > 0 && (
            <div className="ask-panel">
              <h2>{t("related")}</h2>
              {note.related.map((slug) => {
                const target = lib.notes.find((n) => n.slug === slug);
                return (
                  <button
                    key={slug}
                    className="related-link"
                    onClick={() => target && onOpenPath(target.path)}
                    disabled={!target}
                  >
                    {target ? t("openRelated", { title: target.title }) : slug}
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}

      {draft && editing && (
        <>
          <div className="toolbar">
            <button onClick={onSave} disabled={saving}>
              {saving ? t("saving") : t("save")}
            </button>
            {autoSave && (
              <span className="autosave-hint">{saving ? t("autosaveBusy") : t("autosaveOn")}</span>
            )}
            <button className="secondary" onClick={onCancelEdit}>
              {t("cancel")}
            </button>
            <button className="secondary" onClick={onAttach}>
              {t("attach")}
            </button>
            {canExport && (
              <button className="secondary" onClick={onExport}>
                {t("export")}
              </button>
            )}
            {allowOcr && (
              <button className="secondary" onClick={() => setOcrOpen(true)}>
                {t("ocr")}
              </button>
            )}
          </div>
          <div className="editor-grid">
            <div>
              <label className="field">
                {t("title")}
                <input value={draft.title} onChange={(e) => onDraft({ ...draft, title: e.target.value })} />
              </label>
              <label className="field">
                {t("categoryField")}
                <input
                  list={`cats-${paneId}`}
                  value={draft.category}
                  disabled={shared}
                  onChange={(e) => onDraft({ ...draft, category: e.target.value })}
                />
              </label>
              <datalist id={`cats-${paneId}`}>
                {lib.categories.map((c) => (
                  <option key={c.name} value={c.name} />
                ))}
              </datalist>
              <label className="field">
                {t("tags")}
                <input value={pane.tagsText} onChange={(e) => onTags(e.target.value)} />
              </label>
              <label className="field">
                {t("relatedSlugs")}
                <input value={pane.relatedText} onChange={(e) => onRelated(e.target.value)} />
              </label>
              <label className="field">
                {t("body")}
                <textarea
                  ref={bodyRef}
                  value={draft.body}
                  onChange={(e) => onDraft({ ...draft, body: e.target.value })}
                  onPaste={onPaste}
                />
              </label>
            </div>
            <div>
              <h2>{t("preview")}</h2>
              <article className="markdown">
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  components={markdownComponents(draft.path || `${draft.category}/.preview.md`)}
                >
                  {draft.body}
                </ReactMarkdown>
              </article>
            </div>
          </div>
        </>
      )}
      {ocrOpen && (
        <OcrDialog
          insertLabel={t("insertArticle")}
          onInsert={(snippet) => {
            if (!editing) {
              onTags(draft?.tags.join(", ") ?? "");
              onRelated(draft?.related.join(", ") ?? "");
              onEdit();
            }
            insertText(snippet);
          }}
          onClose={() => setOcrOpen(false)}
        />
      )}
    </main>
  );
}
