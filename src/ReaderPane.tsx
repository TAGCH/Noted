import { ClipboardEvent, Ref, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { OcrDialog } from "./OcrDialog";
import type { LibraryState, Note } from "./types";
import { markdownComponents } from "./VaultImg";

export type PaneState = {
  path: string | null;
  note: Note | null;
  draft: Note | null;
  editing: boolean;
  tagsText: string;
  relatedText: string;
};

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
  onOpenPath,
  onSplit,
  onClose,
  onBackChat,
  autoSave,
  allowOcr = true,
  allowSplit = true,
  allowChat = true,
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
  onOpenPath: (path: string) => void;
  onSplit: () => void;
  onClose: () => void;
  onBackChat: () => void;
  autoSave: boolean;
  allowOcr?: boolean;
  allowSplit?: boolean;
  allowChat?: boolean;
}) {
  const { note, draft, editing } = pane;
  const [ocrOpen, setOcrOpen] = useState(false);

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
    >
      <div className="pane-bar">
        <span className="pane-title" title={note?.path ?? ""}>
          {note ? note.title : "ว่าง"}
        </span>
        <div className="pane-actions">
          {allowSplit && !split && (
            <button type="button" className="secondary" onClick={onSplit} disabled={!note}>
              แยกจอ
            </button>
          )}
          {split && (
            <button type="button" className="secondary" onClick={onClose}>
              ปิดจอ
            </button>
          )}
        </div>
      </div>

      {focused && error && <p style={{ color: "var(--danger)" }}>{error}</p>}

      {!note && (
        <div className="empty">
          คลิกบทความทางซ้ายเพื่อเปิดที่จอนี้
          {allowChat && !split ? " · หรือเปิดแท็บ แชท AI" : ""}
        </div>
      )}

      {note && draft && !editing && (
        <>
          <div className="toolbar">
            {allowChat && (
              <button className="secondary" onClick={onBackChat}>
                กลับไปแชท
              </button>
            )}
            <button
              className="secondary"
              onClick={() => {
                onTags(draft.tags.join(", "));
                onRelated(draft.related.join(", "));
                onEdit();
              }}
            >
              แก้ไข
            </button>
            {allowOcr && (
              <button className="secondary" onClick={() => setOcrOpen(true)}>
                อ่านข้อความจากรูป
              </button>
            )}
            <button className="secondary" onClick={onRename}>
              เปลี่ยนชื่อ
            </button>
            <button className="secondary" onClick={onMove}>
              ย้ายโพสต์
            </button>
            <button className="secondary" onClick={onStar}>
              {starred.has(note.path) ? "เอาดาวออก" : "ติดดาว"}
            </button>
            <button className="danger" onClick={onDelete}>
              ลบ
            </button>
          </div>
          <h1 style={{ marginTop: 0 }}>{note.title}</h1>
          <div className="meta">
            {note.category} · อัปเดต {note.updated || "—"}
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
              <h2>หน้าที่เกี่ยวข้อง</h2>
              {note.related.map((slug) => {
                const target = lib.notes.find((n) => n.slug === slug);
                return (
                  <button
                    key={slug}
                    className="related-link"
                    onClick={() => target && onOpenPath(target.path)}
                    disabled={!target}
                  >
                    {target ? `เปิด: ${target.title}` : slug}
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
              {saving ? "กำลังบันทึก…" : "บันทึก"}
            </button>
            {autoSave && (
              <span className="autosave-hint">{saving ? "กำลัง Auto Save…" : "Auto Save เปิดอยู่"}</span>
            )}
            <button className="secondary" onClick={onCancelEdit}>
              ยกเลิก
            </button>
            <button className="secondary" onClick={onAttach}>
              แนบรูป
            </button>
            {allowOcr && (
              <button className="secondary" onClick={() => setOcrOpen(true)}>
                อ่านข้อความจากรูป
              </button>
            )}
          </div>
          <div className="editor-grid">
            <div>
              <label className="field">
                หัวข้อ
                <input value={draft.title} onChange={(e) => onDraft({ ...draft, title: e.target.value })} />
              </label>
              <label className="field">
                หมวด (ซ้อนได้ เช่น Case/Invoice)
                <input
                  list={`cats-${paneId}`}
                  value={draft.category}
                  onChange={(e) => onDraft({ ...draft, category: e.target.value })}
                />
              </label>
              <datalist id={`cats-${paneId}`}>
                {lib.categories.map((c) => (
                  <option key={c.name} value={c.name} />
                ))}
              </datalist>
              <label className="field">
                แท็ก (คั่นด้วยจุลภาค)
                <input value={pane.tagsText} onChange={(e) => onTags(e.target.value)} />
              </label>
              <label className="field">
                slug หน้าที่เกี่ยวข้อง
                <input value={pane.relatedText} onChange={(e) => onRelated(e.target.value)} />
              </label>
              <label className="field">
                เนื้อหา Markdown (วาง screenshot จากคลิปบอร์ดได้)
                <textarea
                  ref={bodyRef}
                  value={draft.body}
                  onChange={(e) => onDraft({ ...draft, body: e.target.value })}
                  onPaste={onPaste}
                />
              </label>
            </div>
            <div>
              <h2>พรีวิว</h2>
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
          insertLabel="แทรกในบทความ"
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
