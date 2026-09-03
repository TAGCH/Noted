import { ClipboardEvent, FormEvent, useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { api } from "./api";
import type { AskResult, LibraryState, Note, NoteSummary, SearchHit, TrashItem } from "./types";
import { markdownImage } from "./VaultImg";
import { buildCategoryTree, inCategory } from "./categoryTree";
import { FolderTree } from "./FolderTree";

function splitList(raw: string): string[] {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export default function App() {
  const [lib, setLib] = useState<LibraryState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<string | "all">("all");
  const [selected, setSelected] = useState<string | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Note | null>(null);
  const [search, setSearch] = useState("");
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [ask, setAsk] = useState("");
  const [askResult, setAskResult] = useState<AskResult | null>(null);
  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showCat, setShowCat] = useState(false);
  const [tagsText, setTagsText] = useState("");
  const [relatedText, setRelatedText] = useState("");
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [confirm, setConfirm] = useState<{
    title: string;
    message: string;
    confirmLabel?: string;
    action: () => Promise<void>;
  } | null>(null);
  const [showTrash, setShowTrash] = useState(false);
  const [trashItems, setTrashItems] = useState<TrashItem[]>([]);

  async function refresh(next?: LibraryState) {
    const state = next ?? (await api.loadLibrary());
    setLib(state);
    setError(null);
    return state;
  }

  useEffect(() => {
    refresh().catch((e) => setError(String(e)));
  }, []);

  useEffect(() => {
    const q = search.trim();
    if (!q) {
      setHits(null);
      return;
    }
    const t = setTimeout(() => {
      api.searchNotes(q).then(setHits).catch((e) => setError(String(e)));
    }, 180);
    return () => clearTimeout(t);
  }, [search]);

  async function openNote(path: string) {
    const n = await api.getNote(path);
    setSelected(path);
    setNote(n);
    setDraft(n);
    setTagsText(n.tags.join(", "));
    setRelatedText(n.related.join(", "));
    setEditing(false);
    setAskResult(null);
  }

  const visibleNotes: NoteSummary[] = useMemo(() => {
    if (!lib) return [];
    if (hits) {
      return hits.map((h) => ({
        path: h.path,
        slug: h.slug,
        title: h.title,
        category: h.category,
        tags: h.tags,
        updated: "",
        snippet: h.snippet,
      }));
    }
    if (category === "all") return lib.notes;
    return lib.notes.filter((n) => inCategory(n.category, category));
  }, [lib, category, hits]);

  const folderTree = useMemo(() => buildCategoryTree(lib?.categories ?? []), [lib]);

  useEffect(() => {
    if (category === "all") return;
    setExpanded((prev) => {
      const next = { ...prev };
      let acc = "";
      for (const part of category.split("/")) {
        acc = acc ? `${acc}/${part}` : part;
        next[acc] = true;
      }
      return next;
    });
  }, [category]);

  async function saveDraft() {
    if (!draft) return;
    setSaving(true);
    try {
      const saved = await api.saveNote({
        path: draft.path || null,
        title: draft.title,
        category: draft.category,
        tags: splitList(tagsText),
        related: splitList(relatedText),
        body: draft.body,
      });
      const state = await refresh();
      setNote(saved);
      setDraft(saved);
      setTagsText(saved.tags.join(", "));
      setRelatedText(saved.related.join(", "));
      setSelected(saved.path);
      setEditing(false);
      if (state && !state.categories.find((c) => c.name === saved.category)) {
        await refresh();
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setSaving(false);
    }
  }

  function insertMarkdown(snippet: string) {
    if (!draft) return;
    const el = bodyRef.current;
    const body = draft.body;
    if (!el) {
      setDraft({ ...draft, body: `${body.trimEnd()}\n\n${snippet}\n` });
      return;
    }
    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    const next = `${body.slice(0, start)}${snippet}${body.slice(end)}`;
    setDraft({ ...draft, body: next });
    requestAnimationFrame(() => {
      const pos = start + snippet.length;
      el.focus();
      el.setSelectionRange(pos, pos);
    });
  }

  async function attachFromDisk() {
    if (!draft) return;
    try {
      const attached = await api.pickAttachImage(draft.category, draft.path || null);
      if (attached) insertMarkdown(`\n${attached.markdown}\n`);
    } catch (e) {
      setError(String(e));
    }
  }

  async function attachFromPaste(e: ClipboardEvent<HTMLTextAreaElement>) {
    if (!draft) return;
    const items = Array.from(e.clipboardData.items);
    const image = items.find((item) => item.type.startsWith("image/"));
    if (!image) return;
    e.preventDefault();
    const file = image.getAsFile();
    if (!file) return;
    try {
      const dataBase64 = await fileToBase64(file);
      const attached = await api.attachImageBytes({
        category: draft.category,
        notePath: draft.path || null,
        filename: file.name || "paste.png",
        mime: file.type || "image/png",
        dataBase64,
      });
      insertMarkdown(`\n${attached.markdown}\n`);
    } catch (err) {
      setError(String(err));
    }
  }

  async function removeNote() {
    if (!note) return;
    const target = note;
    setConfirm({
      title: "ย้ายโพสต์ไปถังขยะ",
      message: `ย้าย “${target.title}” ไปถังขยะ กู้คืนได้ภายใน 7 วัน`,
      action: async () => {
        await api.deleteNote(target.path);
        setNote(null);
        setDraft(null);
        setSelected(null);
        await refresh();
      },
    });
  }

  async function removeCategory() {
    if (category === "all") return;
    const target = category;
    const n = lib?.notes.filter((noteItem) => inCategory(noteItem.category, target)).length ?? 0;
    setConfirm({
      title: "ย้ายหมวดไปถังขยะ",
      message: `ย้ายหมวด “${target}” รวมโฟลเดอร์ย่อย บทความ ${n} เรื่อง และรูปในโฟลเดอร์นี้ไปถังขยะ กู้คืนได้ภายใน 7 วัน`,
      action: async () => {
        await api.deleteCategory(target);
        if (note && inCategory(note.category, target)) {
          setNote(null);
          setDraft(null);
          setSelected(null);
        }
        const parent = target.includes("/") ? target.slice(0, target.lastIndexOf("/")) : "all";
        setCategory(parent);
        setSearch("");
        setHits(null);
        await refresh();
      },
    });
  }

  async function openTrash() {
    setShowTrash(true);
    try {
      setTrashItems(await api.listTrash());
    } catch (e) {
      setError(String(e));
    }
  }

  async function submitAsk(e: FormEvent) {
    e.preventDefault();
    if (!ask.trim()) return;
    setAsking(true);
    try {
      setAskResult(await api.askCase(ask.trim()));
    } catch (err) {
      setError(String(err));
    } finally {
      setAsking(false);
    }
  }

  if (!lib) {
    return (
      <div className="empty" style={{ padding: 40 }}>
        {error ? `โหลดไม่สำเร็จ: ${error}` : "กำลังเปิดคลังความรู้…"}
      </div>
    );
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          Support<span>KB</span>
        </div>
        <input
          className="search"
          placeholder="ค้นหาปกติ: keyword, โดเมน, error, แท็ก"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setCategory("all");
          }}
        />
        <form className="ask-wrap" onSubmit={submitAsk}>
          <input
            className="ask-input"
            placeholder="ถามเคส / อาการที่ลูกค้าแจ้ง — AI ในเครื่อง"
            value={ask}
            onChange={(e) => setAsk(e.target.value)}
          />
          <button type="submit" disabled={asking}>
            {asking ? "กำลังหา…" : "ถามเคส"}
          </button>
        </form>
      </header>

      <aside className="sidebar">
        <h2>หมวดหมู่</h2>
        <button
          className={`cat ${category === "all" && !hits ? "active" : ""}`}
          onClick={() => {
            setCategory("all");
            setSearch("");
            setHits(null);
          }}
        >
          ทั้งหมด <small>{lib.notes.length}</small>
        </button>
        <FolderTree
          nodes={folderTree}
          selected={hits ? "" : category}
          expanded={expanded}
          onSelect={(path) => {
            setCategory(path);
            setSearch("");
            setHits(null);
          }}
          onToggle={(path) =>
            setExpanded((prev) => ({ ...prev, [path]: !(prev[path] ?? false) }))
          }
        />
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 16 }}>
          <button className="secondary" onClick={() => setShowNew(true)}>
            เขียนโพสต์ใหม่
          </button>
          <button className="secondary" onClick={() => setShowCat(true)}>
            {category === "all" ? "เพิ่มหมวด" : "เพิ่มหมวดย่อย"}
          </button>
          {category !== "all" && (
            <button className="danger" onClick={() => removeCategory().catch((e) => setError(String(e)))}>
              ลบหมวดนี้
            </button>
          )}
          <button className="ghost" onClick={() => openTrash().catch((e) => setError(String(e)))}>
            ถังขยะ{lib.trash_count ? ` (${lib.trash_count})` : ""}
          </button>
          <button className="ghost" onClick={() => api.pickVault().then(refresh)}>
            เลือกโฟลเดอร์คลัง
          </button>
          <button className="ghost" onClick={() => api.seedExamples().then(refresh)}>
            ใส่ตัวอย่างคู่มือ
          </button>
        </div>
        <div className={`status ${lib.ollama.reachable ? "ok" : "bad"}`}>{lib.ollama.message}</div>
        {lib.ollama.chat_model && (
          <div className="status">โมเดลคุย: {lib.ollama.chat_model}</div>
        )}
        <div className="vault">{lib.vault_path}</div>
      </aside>

      <section className="list-col">
        <h2>{hits ? `ผลค้นหา (${hits.length})` : category === "all" ? "บทความ" : category}</h2>
        {visibleNotes.length === 0 && <div className="empty">ยังไม่มีบทความในมุมนี้</div>}
        {visibleNotes.map((n) => (
          <button
            key={n.path}
            className={`note-card ${selected === n.path ? "active" : ""}`}
            onClick={() => openNote(n.path).catch((e) => setError(String(e)))}
          >
            <strong>{n.title}</strong>
            <div className="meta">
              {n.category}
              {n.tags.length ? ` · ${n.tags.join(", ")}` : ""}
            </div>
            {n.snippet ? <div className="meta">{n.snippet}</div> : null}
          </button>
        ))}
      </section>

      <main className="reader">
        {error && <p style={{ color: "var(--danger)" }}>{error}</p>}
        {askResult && (
          <div className="ask-panel">
            <h2>คำตอบจากคลัง</h2>
            <pre>{askResult.answer}</pre>
            {askResult.related.map((r) => (
              <button key={r.path} className="related-link" onClick={() => openNote(r.path)}>
                เปิด: {r.title} ({r.category})
              </button>
            ))}
            <div className="meta">
              {askResult.used_embeddings ? "ใช้ embedding ในเครื่อง" : "ใช้การค้นหาข้อความ"}
              {askResult.ollama_ok ? "" : " · Ollama ยังไม่พร้อม"}
            </div>
          </div>
        )}

        {!note && !askResult && (
          <div className="empty">
            เลือกบทความทางซ้าย หรือพิมพ์เคสด้านบนเพื่อให้ AI ชี้หน้าที่เกี่ยวข้อง
          </div>
        )}

        {note && draft && !editing && (
          <>
            <div className="toolbar">
              <button
                className="secondary"
                onClick={() => {
                  setTagsText(draft.tags.join(", "));
                  setRelatedText(draft.related.join(", "));
                  setEditing(true);
                }}
              >
                แก้ไข
              </button>
              <button className="danger" onClick={() => removeNote().catch((e) => setError(String(e)))}>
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
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{ img: markdownImage(note.path) }}
              >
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
                      onClick={() => target && openNote(target.path)}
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
              <button onClick={() => saveDraft()} disabled={saving}>
                {saving ? "กำลังบันทึก…" : "บันทึก"}
              </button>
              <button className="secondary" onClick={() => setEditing(false)}>
                ยกเลิก
              </button>
              <button className="secondary" onClick={() => attachFromDisk().catch((e) => setError(String(e)))}>
                แนบรูป
              </button>
            </div>
            <div className="editor-grid">
              <div>
                <label className="field">
                  หัวข้อ
                  <input
                    value={draft.title}
                    onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  />
                </label>
                <label className="field">
                  หมวด (ซ้อนได้ เช่น Case/Invoice)
                  <input
                    list="cats"
                    value={draft.category}
                    onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                  />
                </label>
                <datalist id="cats">
                  {lib.categories.map((c) => (
                    <option key={c.name} value={c.name} />
                  ))}
                </datalist>
                <label className="field">
                  แท็ก (คั่นด้วยจุลภาค)
                  <input value={tagsText} onChange={(e) => setTagsText(e.target.value)} />
                </label>
                <label className="field">
                  slug หน้าที่เกี่ยวข้อง
                  <input value={relatedText} onChange={(e) => setRelatedText(e.target.value)} />
                </label>
                <label className="field">
                  เนื้อหา Markdown (วาง screenshot จากคลิปบอร์ดได้)
                  <textarea
                    ref={bodyRef}
                    value={draft.body}
                    onChange={(e) => setDraft({ ...draft, body: e.target.value })}
                    onPaste={(e) => attachFromPaste(e)}
                  />
                </label>
              </div>
              <div>
                <h2>พรีวิว</h2>
                <article className="markdown">
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{ img: markdownImage(draft.path || `${draft.category}/.preview.md`) }}
                  >
                    {draft.body}
                  </ReactMarkdown>
                </article>
              </div>
            </div>
          </>
        )}
      </main>

      {showNew && (
        <NewPostDialog
          categories={lib.categories.map((c) => c.name)}
          defaultCategory={category === "all" ? lib.categories[0]?.name ?? "general" : category}
          onClose={() => setShowNew(false)}
          onCreate={async (title, cat) => {
            const body = await api.supportTemplate();
            const saved = await api.saveNote({
              title,
              category: cat,
              tags: [],
              related: [],
              body,
            });
            await refresh();
            await openNote(saved.path);
            setEditing(true);
            setShowNew(false);
          }}
        />
      )}
      {showCat && (
        <CategoryDialog
          parentPath={category === "all" ? "" : category}
          onClose={() => setShowCat(false)}
          onCreate={async (name) => {
            const typed = name.trim().replace(/\\/g, "/");
            const full =
              typed.includes("/") || category === "all" ? typed : `${category}/${typed}`;
            const created = await api.createCategory(full);
            await refresh();
            setSearch("");
            setHits(null);
            setCategory(created);
            setShowCat(false);
          }}
        />
      )}
      {confirm && (
        <div className="modal-bg" onClick={() => setConfirm(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>{confirm.title}</h2>
            <p className="meta" style={{ lineHeight: 1.6 }}>{confirm.message}</p>
            <div className="toolbar">
              <button
                className="danger"
                onClick={async () => {
                  const job = confirm.action;
                  setConfirm(null);
                  try {
                    await job();
                  } catch (e) {
                    setError(String(e));
                  }
                }}
              >
                {confirm.confirmLabel || "ยืนยัน ย้ายไปถังขยะ"}
              </button>
              <button className="secondary" onClick={() => setConfirm(null)}>
                ยกเลิก
              </button>
            </div>
          </div>
        </div>
      )}
      {showTrash && (
        <div className="modal-bg" onClick={() => setShowTrash(false)}>
          <div className="modal trash-modal" onClick={(e) => e.stopPropagation()}>
            <h2>ถังขยะ</h2>
            <p className="meta">รายการอยู่ในนี้ 7 วัน แล้วจะถูกลบถาวร — กู้คืนหรือเคลียร์ได้เอง</p>
            {trashItems.length === 0 && <div className="empty">ถังขยะว่าง</div>}
            {trashItems.map((item) => (
              <div key={item.id} className="trash-row">
                <div>
                  <strong>{item.kind === "category" ? "หมวด" : "โพสต์"}: {item.title}</strong>
                  <div className="meta">{item.original_path}</div>
                  <div className="meta">หมดอายุ {item.expires_at.slice(0, 16).replace("T", " ")}</div>
                </div>
                <div className="toolbar">
                  <button
                    className="secondary"
                    onClick={async () => {
                      try {
                        await api.restoreTrash(item.id);
                        setTrashItems(await api.listTrash());
                        await refresh();
                      } catch (e) {
                        setError(String(e));
                      }
                    }}
                  >
                    กู้คืน
                  </button>
                  <button
                    className="danger"
                    onClick={() =>
                      setConfirm({
                        title: "ลบถาวร",
                        message: `ลบ “${item.title}” ออกจากถังขยะถาวร ย้อนกลับไม่ได้`,
                        confirmLabel: "ลบถาวร",
                        action: async () => {
                          await api.purgeTrashItem(item.id);
                          setTrashItems(await api.listTrash());
                          await refresh();
                        },
                      })
                    }
                  >
                    ลบถาวร
                  </button>
                </div>
              </div>
            ))}
            <div className="toolbar" style={{ marginTop: 16 }}>
              {trashItems.length > 0 && (
                <button
                  className="danger"
                  onClick={() =>
                    setConfirm({
                      title: "เคลียร์ถังขยะ",
                      message: "ลบทุกรายการในถังขยะถาวร ย้อนกลับไม่ได้",
                      confirmLabel: "เคลียร์ถังขยะ",
                      action: async () => {
                        await api.emptyTrash();
                        setTrashItems([]);
                        await refresh();
                      },
                    })
                  }
                >
                  เคลียร์ถังขยะ
                </button>
              )}
              <button className="secondary" onClick={() => setShowTrash(false)}>
                ปิด
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function NewPostDialog({
  categories,
  defaultCategory,
  onClose,
  onCreate,
}: {
  categories: string[];
  defaultCategory: string;
  onClose: () => void;
  onCreate: (title: string, category: string) => Promise<void>;
}) {
  const [title, setTitle] = useState("");
  const [cat, setCat] = useState(defaultCategory);
  const [busy, setBusy] = useState(false);
  return (
    <div className="modal-bg" onClick={onClose}>
      <form
        className="modal"
        onClick={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault();
          if (!title.trim()) return;
          setBusy(true);
          await onCreate(title.trim(), cat.trim() || "general");
          setBusy(false);
        }}
      >
        <h2>เขียนโพสต์ใหม่</h2>
        <label className="field">
          หัวข้อเคส
          <input value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
        </label>
        <label className="field">
          หมวด (ซ้อนได้ เช่น Case/Invoice)
          <input list="new-cats" value={cat} onChange={(e) => setCat(e.target.value)} />
          <datalist id="new-cats">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
        <div className="toolbar">
          <button type="submit" disabled={busy}>
            สร้างจากเทมเพลต Support
          </button>
          <button type="button" className="secondary" onClick={onClose}>
            ยกเลิก
          </button>
        </div>
      </form>
    </div>
  );
}

function CategoryDialog({
  parentPath,
  onClose,
  onCreate,
}: {
  parentPath: string;
  onClose: () => void;
  onCreate: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState("");
  return (
    <div className="modal-bg" onClick={onClose}>
      <form
        className="modal"
        onClick={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim()) return;
          await onCreate(name.trim());
        }}
      >
        <h2>{parentPath ? "เพิ่มหมวดย่อย" : "เพิ่มหมวดหมู่"}</h2>
        <label className="field">
          {parentPath
            ? `ชื่อหมวดย่อยภายใต้ ${parentPath} เช่น Invoice หรือพิมพ์ทั้งเส้นทาง Case/Invoice`
            : "ชื่อหมวด เช่น Case หรือ Case/Invoice"}
          <input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </label>
        <div className="toolbar">
          <button type="submit">สร้าง</button>
          <button type="button" className="secondary" onClick={onClose}>
            ยกเลิก
          </button>
        </div>
      </form>
    </div>
  );
}
