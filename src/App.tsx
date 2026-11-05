import { ClipboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api";
import { useAuth } from "./authContext";
import type { LibraryState, NoteSummary, SearchHit, TrashItem } from "./types";
import { buildCategoryTree, inCategory } from "./categoryTree";
import { FolderTree } from "./FolderTree";
import { ChatPage } from "./ChatPage";
import { beginDrag, endDrag, readDrag } from "./dnd";
import { ReaderPane, emptyPane, isPaneDirty, paneFromNote, type PaneState } from "./ReaderPane";
import { SettingsPage } from "./SettingsPage";
import { Sash, clamp, useStoredBool, useStoredNumber } from "./splitter";

type AppView = "library" | "chat" | "settings";

function splitList(raw: string): string[] {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function sortNotes(notes: NoteSummary[], starred: Set<string>): NoteSummary[] {
  return [...notes].sort((a, b) => {
    const as = starred.has(a.path) ? 0 : 1;
    const bs = starred.has(b.path) ? 0 : 1;
    if (as !== bs) return as - bs;
    return a.title.localeCompare(b.title, "th");
  });
}

function lastSeg(path: string): string {
  return path.split("/").filter(Boolean).pop() ?? path;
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
  const { user, isAdmin, hasExt, logout } = useAuth();
  const allowChat = hasExt("chat-ai");
  const allowOcr = hasExt("ocr");
  const allowSplit = hasExt("split-view");
  const allowSeed = hasExt("seed-examples") && isAdmin;
  const allowAutosave = hasExt("autosave");
  const darkTheme = hasExt("theme-dark");
  const [lib, setLib] = useState<LibraryState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<string | "all">("all");
  const [split, setSplit] = useState(false);
  const [activePane, setActivePane] = useState<0 | 1>(0);
  const [panes, setPanes] = useState<[PaneState, PaneState]>(() => [emptyPane(), emptyPane()]);
  const [search, setSearch] = useState("");
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [view, setView] = useState<AppView>("library");
  const [menuOpen, setMenuOpen] = useState(false);
  const [savingPane, setSavingPane] = useState<0 | 1 | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [showCat, setShowCat] = useState(false);
  const bodyRef0 = useRef<HTMLTextAreaElement>(null);
  const bodyRef1 = useRef<HTMLTextAreaElement>(null);
  const [sidebarW, setSidebarW] = useStoredNumber("skb-sidebar-w", 260, 180, 480);
  const [listW, setListW] = useStoredNumber("skb-list-w", 300, 180, 520);
  const [splitRatio, setSplitRatio] = useStoredNumber("skb-split-ratio", 0.5, 0.22, 0.78);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const editorsRef = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [confirm, setConfirm] = useState<{
    title: string;
    message: string;
    confirmLabel?: string;
    action: () => Promise<void>;
  } | null>(null);
  const [showTrash, setShowTrash] = useState(false);
  const [trashItems, setTrashItems] = useState<TrashItem[]>([]);
  const [rootDropOver, setRootDropOver] = useState(false);
  const [prompt, setPrompt] = useState<{
    title: string;
    label: string;
    value: string;
    options?: { value: string; label: string }[];
    submitLabel?: string;
    onSubmit: (value: string) => Promise<void>;
  } | null>(null);
  const [autoSave, setAutoSave] = useStoredBool("skb-autosave", false);
  const effectiveAutoSave = allowAutosave && autoSave;
  const [unsaved, setUnsaved] = useState<{
    titles: string[];
    proceed: () => void | Promise<void>;
    saveIds: (0 | 1)[];
  } | null>(null);
  const panesRef = useRef(panes);
  panesRef.current = panes;
  const autoSaveRef = useRef(effectiveAutoSave);
  autoSaveRef.current = effectiveAutoSave;
  const saveDraftRef = useRef<(id: 0 | 1, stayEditing: boolean) => Promise<void>>(async () => {});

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
    document.documentElement.dataset.theme = darkTheme ? "dark" : "light";
  }, [darkTheme]);

  useEffect(() => {
    if (view === "chat" && !allowChat) setView("library");
  }, [view, allowChat]);

  useEffect(() => {
    if (!allowSplit && split) {
      setSplit(false);
      setPanes((prev) => [prev[0], emptyPane()]);
      setActivePane(0);
    }
  }, [allowSplit, split]);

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

  async function saveDraft(id: 0 | 1, stayEditing = false) {
    const pane = panesRef.current[id];
    if (!pane.draft) return;
    const snap = {
      title: pane.draft.title,
      category: pane.draft.category,
      body: pane.draft.body,
      tagsText: pane.tagsText,
      relatedText: pane.relatedText,
      path: pane.draft.path,
    };
    setSavingPane(id);
    try {
      const saved = await api.saveNote({
        path: snap.path || null,
        title: snap.title,
        category: snap.category,
        tags: splitList(snap.tagsText),
        related: splitList(snap.relatedText),
        body: snap.body,
      });
      const state = await refresh();
      setPanes((prev) => {
        const cur = prev[id];
        if (!cur.draft) return prev;
        const unchanged =
          cur.draft.title === snap.title &&
          cur.draft.category === snap.category &&
          cur.draft.body === snap.body &&
          cur.tagsText === snap.tagsText &&
          cur.relatedText === snap.relatedText;
        const next: [PaneState, PaneState] = [prev[0], prev[1]];
        if (unchanged) {
          const applied = paneFromNote(saved);
          applied.editing = stayEditing;
          next[id] = applied;
        } else {
          next[id] = {
            ...cur,
            note: saved,
            path: saved.path,
            draft: { ...cur.draft, path: saved.path },
          };
        }
        return next;
      });
      if (state && !state.categories.find((c) => c.name === saved.category)) {
        await refresh();
      }
    } catch (e) {
      setError(String(e));
      throw e;
    } finally {
      setSavingPane(null);
    }
  }
  saveDraftRef.current = saveDraft;

  async function requestLeave(ids: (0 | 1)[], proceed: () => void | Promise<void>) {
    const dirty = ids.filter((id) => isPaneDirty(panesRef.current[id]));
    if (!dirty.length) {
      await proceed();
      return;
    }
    if (autoSaveRef.current) {
      try {
        for (const id of dirty) {
          await saveDraftRef.current(id, true);
        }
        await proceed();
      } catch (e) {
        setError(String(e));
      }
      return;
    }
    setUnsaved({
      titles: dirty.map((id) => panesRef.current[id].draft?.title || "โพสต์ที่ยังไม่มีชื่อ"),
      saveIds: dirty,
      proceed,
    });
  }

  async function loadInto(id: 0 | 1, path: string) {
    const current = panesRef.current[id];
    if (current.path === path) {
      setActivePane(id);
      return;
    }
    const n = await api.getNote(path);
    setPanes((prev) => {
      const next: [PaneState, PaneState] = [prev[0], prev[1]];
      next[id] = paneFromNote(n);
      return next;
    });
    setActivePane(id);
  }

  async function openNote(path: string) {
    const id = activePane;
    if (panesRef.current[id].path === path) {
      setActivePane(id);
      return;
    }
    await requestLeave([id], () => loadInto(id, path));
  }

  async function openToSide(path: string) {
    if (!allowSplit) {
      await openNote(path);
      return;
    }
    const other: 0 | 1 = activePane === 0 ? 1 : 0;
    if (panesRef.current[other].path === path) {
      setSplit(true);
      setActivePane(other);
      return;
    }
    await requestLeave([other], async () => {
      setSplit(true);
      await loadInto(other, path);
    });
  }

  function patchPane(id: 0 | 1, patch: Partial<PaneState>) {
    setPanes((prev) => {
      const next: [PaneState, PaneState] = [prev[0], prev[1]];
      next[id] = { ...prev[id], ...patch };
      return next;
    });
  }

  function clearPath(path: string) {
    setPanes((prev) => {
      const next: [PaneState, PaneState] = [prev[0], prev[1]];
      if (next[0].path === path) next[0] = emptyPane();
      if (next[1].path === path) next[1] = emptyPane();
      return next;
    });
  }

  async function openNoteFromChat(path: string) {
    const id = activePane;
    if (panesRef.current[id].path === path) {
      setView("library");
      setActivePane(id);
      return;
    }
    await requestLeave([id], async () => {
      setView("library");
      await loadInto(id, path);
    });
  }

  const folderTree = useMemo(
    () => buildCategoryTree(lib?.categories ?? [], lib?.starred_categories ?? []),
    [lib]
  );
  const starredNotes = useMemo(() => new Set(lib?.starred_notes ?? []), [lib]);
  const starredCats = useMemo(() => new Set(lib?.starred_categories ?? []), [lib]);

  const visibleNotes: NoteSummary[] = useMemo(() => {
    if (!lib) return [];
    if (hits) {
      const mapped = hits.map((h) => ({
        path: h.path,
        slug: h.slug,
        title: h.title,
        category: h.category,
        tags: h.tags,
        updated: "",
        snippet: h.snippet,
      }));
      return sortNotes(mapped, starredNotes);
    }
    const list =
      category === "all" ? lib.notes : lib.notes.filter((n) => inCategory(n.category, category));
    return sortNotes(list, starredNotes);
  }, [lib, category, hits, starredNotes]);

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

  useEffect(() => {
    if (!effectiveAutoSave) return;
    const dirty = ([0, 1] as const).filter((id) => isPaneDirty(panes[id]));
    if (!dirty.length) return;
    const t = window.setTimeout(() => {
      void (async () => {
        for (const id of dirty) {
          if (isPaneDirty(panesRef.current[id])) {
            try {
              await saveDraftRef.current(id, true);
            } catch {
              /* error already stored */
            }
          }
        }
      })();
    }, 900);
    return () => window.clearTimeout(t);
  }, [effectiveAutoSave, panes]);

  function insertMarkdown(id: 0 | 1, snippet: string) {
    const pane = panes[id];
    if (!pane.draft) return;
    const el = id === 0 ? bodyRef0.current : bodyRef1.current;
    const body = pane.draft.body;
    if (!el) {
      patchPane(id, { draft: { ...pane.draft, body: `${body.trimEnd()}\n\n${snippet}\n` } });
      return;
    }
    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    const next = `${body.slice(0, start)}${snippet}${body.slice(end)}`;
    patchPane(id, { draft: { ...pane.draft, body: next } });
    requestAnimationFrame(() => {
      const pos = start + snippet.length;
      el.focus();
      el.setSelectionRange(pos, pos);
    });
  }

  async function attachFromDisk(id: 0 | 1) {
    const pane = panes[id];
    if (!pane.draft) return;
    try {
      const attached = await api.pickAttachImage(pane.draft.category, pane.draft.path || null);
      if (attached) insertMarkdown(id, `\n${attached.markdown}\n`);
    } catch (e) {
      setError(String(e));
    }
  }

  async function attachFromPaste(id: 0 | 1, e: ClipboardEvent<HTMLTextAreaElement>) {
    const pane = panes[id];
    if (!pane.draft) return;
    const items = Array.from(e.clipboardData.items);
    const image = items.find((item) => item.type.startsWith("image/"));
    if (!image) return;
    e.preventDefault();
    const file = image.getAsFile();
    if (!file) return;
    try {
      const dataBase64 = await fileToBase64(file);
      const attached = await api.attachImageBytes({
        category: pane.draft.category,
        notePath: pane.draft.path || null,
        filename: file.name || "paste.png",
        mime: file.type || "image/png",
        dataBase64,
      });
      insertMarkdown(id, `\n${attached.markdown}\n`);
    } catch (err) {
      setError(String(err));
    }
  }

  async function removeNote(id: 0 | 1) {
    const pane = panes[id];
    if (!pane.note) return;
    const target = pane.note;
    setConfirm({
      title: "ย้ายโพสต์ไปถังขยะ",
      message: `ย้าย “${target.title}” ไปถังขยะ กู้คืนได้ภายใน 7 วัน`,
      action: async () => {
        await api.deleteNote(target.path);
        clearPath(target.path);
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
        if (panes[0].note && inCategory(panes[0].note.category, target)) {
          patchPane(0, emptyPane());
        }
        if (panes[1].note && inCategory(panes[1].note.category, target)) {
          patchPane(1, emptyPane());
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

  function categoryMoveOptions(from: string) {
    const blocked = `${from}/`;
    const opts = [{ value: "", label: "รากคลัง (ชั้นบนสุด)" }];
    for (const c of lib?.categories ?? []) {
      if (c.name === from || c.name.startsWith(blocked)) continue;
      opts.push({ value: c.name, label: c.name });
    }
    return opts;
  }

  function askRenameCategory() {
    if (category === "all") return;
    setPrompt({
      title: "เปลี่ยนชื่อหมวด",
      label: "ชื่อใหม่",
      value: lastSeg(category),
      submitLabel: "บันทึกชื่อ",
      onSubmit: async (name) => {
        const next = await api.renameCategory(category, name);
        setCategory(next);
        await refresh();
      },
    });
  }

  function askMoveCategory() {
    if (category === "all") return;
    setPrompt({
      title: "ย้ายหมวด",
      label: "ย้ายไปอยู่ภายใต้",
      value: "",
      options: categoryMoveOptions(category),
      submitLabel: "ย้าย",
      onSubmit: async (parent) => {
        const next = await api.moveCategory(category, parent);
        setCategory(next);
        await refresh();
      },
    });
  }

  function askRenameNote(id: 0 | 1) {
    const pane = panes[id];
    if (!pane.note) return;
    setPrompt({
      title: "เปลี่ยนชื่อโพสต์",
      label: "ชื่อใหม่",
      value: pane.note.title,
      submitLabel: "บันทึกชื่อ",
      onSubmit: async (title) => {
        const saved = await api.renameNote(pane.note!.path, title);
        await refresh();
        await loadInto(id, saved.path);
      },
    });
  }

  function askMoveNote(id: 0 | 1) {
    const pane = panes[id];
    if (!pane.note || !lib) return;
    setPrompt({
      title: "ย้ายโพสต์",
      label: "ย้ายไปหมวด",
      value: pane.note.category,
      options: lib.categories.map((c) => ({ value: c.name, label: c.name })),
      submitLabel: "ย้าย",
      onSubmit: async (cat) => {
        const saved = await api.moveNote(pane.note!.path, cat);
        setCategory(saved.category);
        await refresh();
        await loadInto(id, saved.path);
      },
    });
  }

  async function dropNote(notePath: string, destCategory: string) {
    try {
      const saved = await api.moveNote(notePath, destCategory);
      await refresh();
      if (panes[0].path === notePath) await loadInto(0, saved.path);
      if (panes[1].path === notePath) await loadInto(1, saved.path);
    } catch (e) {
      setError(String(e));
    }
  }

  async function dropCategory(from: string, newParent: string) {
    try {
      const next = await api.moveCategory(from, newParent);
      if (category === from || (typeof category === "string" && category.startsWith(`${from}/`))) {
        setCategory(next);
      }
      await refresh();
    } catch (e) {
      setError(String(e));
    }
  }

  function startSplit(from: 0 | 1) {
    const src = panes[from].note ? from : panes[0].note ? 0 : 1;
    const other: 0 | 1 = src === 0 ? 1 : 0;
    setSplit(true);
    setPanes((prev) => {
      const next: [PaneState, PaneState] = [prev[0], prev[1]];
      next[other] = { ...prev[src] };
      return next;
    });
    setActivePane(other);
  }

  function closePane(id: 0 | 1) {
    void requestLeave([id], () => {
      setSplit(false);
      setPanes((prev) => (id === 0 ? [prev[1], emptyPane()] : [prev[0], emptyPane()]));
      setActivePane(0);
    });
  }

  function goView(next: AppView) {
    if (next === view) return;
    if (next === "chat" && !allowChat) return;
    if (next === "chat" || next === "settings") {
      void requestLeave([0, 1], () => setView(next));
      return;
    }
    setView("library");
  }

  if (!lib) {
    return (
      <div className="empty" style={{ padding: 40 }}>
        {error ? `โหลดไม่สำเร็จ: ${error}` : "กำลังเปิดคลังความรู้…"}
      </div>
    );
  }

  return (
    <div className={`app${view === "chat" ? " chat-mode" : ""}${view === "settings" ? " settings-mode" : ""}`}>
      <header className="topbar">
        <div className="brand">
          Support<span>KB</span>
        </div>
        <div className="view-tabs">
          <button
            type="button"
            className={view === "library" ? "tab on" : "tab"}
            onClick={() => goView("library")}
          >
            คลัง
          </button>
          {allowChat && (
            <button
              type="button"
              className={view === "chat" ? "tab on" : "tab"}
              onClick={() => goView("chat")}
            >
              แชท AI
            </button>
          )}
          <button
            type="button"
            className={view === "settings" ? "tab on" : "tab"}
            onClick={() => goView("settings")}
          >
            ตั้งค่า
          </button>
        </div>
        {allowAutosave && (
          <label className={`autosave-toggle${autoSave ? " on" : ""}`}>
            <input
              type="checkbox"
              checked={autoSave}
              onChange={(e) => setAutoSave(e.target.checked)}
            />
            Auto Save
          </label>
        )}
        {view === "library" ? (
          <input
            className="search"
            placeholder="ค้นหาคู่มือ: keyword, โดเมน, error, แท็ก"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setCategory("all");
            }}
          />
        ) : view === "chat" ? (
          <div className="chat-top-hint">คุยกับคู่มือในเครื่อง · ไม่ส่งออกเน็ต</div>
        ) : (
          <div className="chat-top-hint">บัญชีและส่วนขยายบนเครื่องนี้</div>
        )}
        {user && (
          <div className="user-menu">
            <button
              type="button"
              className="user-chip"
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
            >
              <span className="avatar">{initials(user.display_name)}</span>
              <span className="user-chip-text">
                <strong>{user.display_name}</strong>
                <small>{user.role === "admin" ? "ผู้ดูแลระบบ" : "เจ้าหน้าที่"}</small>
              </span>
            </button>
            {menuOpen && (
              <div className="user-dropdown">
                <button
                  type="button"
                  className="ghost"
                  onClick={() => {
                    setMenuOpen(false);
                    goView("settings");
                  }}
                >
                  ตั้งค่าบัญชี
                </button>
                <button
                  type="button"
                  className="ghost"
                  onClick={() => {
                    setMenuOpen(false);
                    void logout();
                  }}
                >
                  ออกจากระบบ
                </button>
              </div>
            )}
          </div>
        )}
      </header>

      <div className="workspace" ref={workspaceRef}>
      <aside className={`sidebar${view !== "library" ? " is-hidden" : ""}`} style={{ width: sidebarW, flexBasis: sidebarW }}>
        <h2>หมวดหมู่</h2>
        <p className="drag-hint">ลากหมวด (⋮⋮) ไปวางบนหมวดอื่น หรือลากโพสต์จากกลางมาวางที่หมวด</p>
        <button
          className={`cat ${category === "all" && !hits ? "active" : ""} ${rootDropOver ? "drop-over" : ""}`}
          onClick={() => {
            setCategory("all");
            setSearch("");
            setHits(null);
          }}
          onDragEnter={(e) => {
            const item = readDrag(e);
            if (item?.type === "category") {
              e.preventDefault();
              setRootDropOver(true);
            }
          }}
          onDragOver={(e) => {
            const item = readDrag(e);
            if (item?.type === "category") {
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              setRootDropOver(true);
            }
          }}
          onDragLeave={() => setRootDropOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setRootDropOver(false);
            const data = readDrag(e);
            if (data?.type === "category") dropCategory(data.path, "");
          }}
        >
          ทั้งหมด <small>{lib.notes.length}</small>
        </button>
        <FolderTree
          nodes={folderTree}
          selected={hits ? "" : category}
          expanded={expanded}
          starred={starredCats}
          onSelect={(path) => {
            setCategory(path);
            setSearch("");
            setHits(null);
          }}
          onToggle={(path) =>
            setExpanded((prev) => ({ ...prev, [path]: !(prev[path] ?? false) }))
          }
          onEnsureOpen={(path) => setExpanded((prev) => ({ ...prev, [path]: true }))}
          onStar={(path) => {
            api.toggleStarCategory(path).then(() => refresh()).catch((e) => setError(String(e)));
          }}
          onDropNote={(notePath, dest) => dropNote(notePath, dest)}
          onDropCategory={(from, parent) => dropCategory(from, parent)}
        />
        <div className="side-actions">
          <div className="side-group">
            <span className="side-label">สร้าง</span>
            <button className="secondary" onClick={() => {
              void requestLeave([activePane], () => setShowNew(true));
            }}>
              เขียนโพสต์ใหม่
            </button>
            <button className="secondary" onClick={() => setShowCat(true)}>
              {category === "all" ? "เพิ่มหมวด" : "เพิ่มหมวดย่อย"}
            </button>
          </div>
          {category !== "all" && (
            <div className="side-group">
              <span className="side-label">หมวดนี้</span>
              <button className="secondary" onClick={askRenameCategory}>
                เปลี่ยนชื่อหมวด
              </button>
              <button className="secondary" onClick={askMoveCategory}>
                ย้ายหมวด
              </button>
              <button
                className="secondary"
                onClick={() => {
                  api.toggleStarCategory(category).then(() => refresh()).catch((e) => setError(String(e)));
                }}
              >
                {starredCats.has(category) ? "เอาดาวหมวดออก" : "ติดดาวหมวด"}
              </button>
              <button className="danger" onClick={() => removeCategory().catch((e) => setError(String(e)))}>
                ลบหมวดนี้
              </button>
            </div>
          )}
          <div className="side-group">
            <span className="side-label">ระบบ</span>
            <button className="ghost" onClick={() => openTrash().catch((e) => setError(String(e)))}>
              ถังขยะ{lib.trash_count ? ` (${lib.trash_count})` : ""}
            </button>
            {isAdmin && (
              <button className="ghost" onClick={() => api.pickVault().then(refresh)}>
                เลือกโฟลเดอร์คลัง
              </button>
            )}
            {allowSeed && (
              <button className="ghost" onClick={() => api.seedExamples().then(refresh)}>
                ใส่ตัวอย่างคู่มือ
              </button>
            )}
          </div>
        </div>
        <div className={`status ${lib.ollama.reachable ? "ok" : "bad"}`}>{lib.ollama.message}</div>
        {lib.ollama.chat_model && (
          <div className="status">โมเดลคุย: {lib.ollama.chat_model}</div>
        )}
        <div className="vault">{lib.vault_path}</div>
      </aside>

      {view === "library" && (
      <Sash
        label="ขยายแถบหมวดหมู่"
        onDrag={(x) => {
          const left = workspaceRef.current?.getBoundingClientRect().left ?? 0;
          setSidebarW(clamp(x - left, 180, 480));
        }}
      />
      )}

      <ChatPage
        hidden={view !== "chat"}
        ollama={lib.ollama}
        allowOcr={allowOcr}
        onOpenNote={(path) => openNoteFromChat(path).catch((e) => setError(String(e)))}
      />
      <SettingsPage
        hidden={view !== "settings"}
        onContentImported={() => {
          refresh().catch((e) => setError(String(e)));
        }}
      />
      <section
        className={`list-col${view !== "library" ? " is-hidden" : ""}`}
        style={{ width: listW, flexBasis: listW }}
      >
        <h2>
          {hits ? `ผลค้นหา (${hits.length})` : category === "all" ? "บทความ" : category}
        </h2>
        <p className="list-hint">
          {allowSplit
            ? "คลิกเปิดที่จอที่เลือก · ปุ่ม ⊞ หรือคลิกกลางเมาส์เปิดอีกจอ"
            : "คลิกเปิดบทความทางขวา"}
        </p>
        {visibleNotes.length === 0 && <div className="empty">ยังไม่มีบทความในมุมนี้</div>}
        {visibleNotes.map((n) => (
          <div
            key={n.path}
            className={`note-card ${panes[activePane].path === n.path ? "active" : panes[0].path === n.path || panes[1].path === n.path ? "open" : ""}`}
            draggable
            onDragStart={(e) => beginDrag({ type: "note", path: n.path }, e)}
            onDragEnd={() => endDrag()}
          >
            <span className="drag-grip light" title="ลากไปวางที่หมวดซ้ายเพื่อย้าย" aria-hidden>
              ⋮⋮
            </span>
            <div
              className="note-card-main"
              role="button"
              tabIndex={0}
              onClick={() => openNote(n.path).catch((e) => setError(String(e)))}
              onMouseDown={(e) => {
                if (e.button === 1) {
                  e.preventDefault();
                  openToSide(n.path).catch((err) => setError(String(err)));
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  openNote(n.path).catch((err) => setError(String(err)));
                }
              }}
            >
              <strong>
                {starredNotes.has(n.path) ? "★ " : ""}
                {n.title}
              </strong>
              <div className="meta">{n.category}</div>
              {n.tags.length > 0 && (
                <div className="tags compact">
                  {n.tags.slice(0, 4).map((t) => (
                    <span className="tag" key={t}>
                      {t}
                    </span>
                  ))}
                </div>
              )}
              {n.snippet ? <div className="meta">{n.snippet}</div> : null}
            </div>
            {allowSplit && (
            <button
              type="button"
              className="split-side-btn"
              draggable={false}
              title="เปิดด้านข้าง (จอสอง)"
              onClick={(e) => {
                e.stopPropagation();
                openToSide(n.path).catch((err) => setError(String(err)));
              }}
            >
              ⊞
            </button>
            )}
            <button
              type="button"
              className={`star-btn light ${starredNotes.has(n.path) ? "on" : ""}`}
              draggable={false}
              title={starredNotes.has(n.path) ? "เอาดาวออก" : "ติดดาวให้อยู่บนสุด"}
              onClick={(e) => {
                e.stopPropagation();
                api.toggleStarNote(n.path).then(() => refresh()).catch((err) => setError(String(err)));
              }}
            >
              {starredNotes.has(n.path) ? "★" : "☆"}
            </button>
          </div>
        ))}
      </section>

      {view === "library" && (
        <Sash
          label="ขยายแถบรายการบทความ"
          onDrag={(x) => {
            const box = workspaceRef.current?.getBoundingClientRect();
            if (!box) return;
            setListW(clamp(x - box.left - sidebarW - 5, 180, 520));
          }}
        />
      )}

      <div
        ref={editorsRef}
        className={`editors${view !== "library" ? " is-hidden" : ""}`}
      >
        <div
          className="editor-pane"
          style={{ flex: split ? `${splitRatio} 1 0` : "1 1 0" }}
        >
        <ReaderPane
          pane={panes[0]}
          paneId={0}
          focused={activePane === 0}
          split={split}
          lib={lib}
          starred={starredNotes}
          saving={savingPane === 0}
          error={activePane === 0 ? error : null}
          bodyRef={bodyRef0}
          onFocus={() => setActivePane(0)}
          onDraft={(note) => patchPane(0, { draft: note })}
          onTags={(value) => patchPane(0, { tagsText: value })}
          onRelated={(value) => patchPane(0, { relatedText: value })}
          onEdit={() => patchPane(0, { editing: true })}
          onCancelEdit={() => patchPane(0, { editing: false, draft: panes[0].note, tagsText: panes[0].note?.tags.join(", ") ?? "", relatedText: panes[0].note?.related.join(", ") ?? "" })}
          onSave={() => saveDraft(0).catch((e) => setError(String(e)))}
          onAttach={() => attachFromDisk(0).catch((e) => setError(String(e)))}
          onPaste={(e) => attachFromPaste(0, e)}
          onRename={() => askRenameNote(0)}
          onMove={() => askMoveNote(0)}
          onStar={() => {
            if (panes[0].path) {
              api.toggleStarNote(panes[0].path).then(() => refresh()).catch((e) => setError(String(e)));
            }
          }}
          onDelete={() => removeNote(0).catch((e) => setError(String(e)))}
          onOpenPath={(path) => openNote(path).catch((e) => setError(String(e)))}
          onSplit={() => startSplit(0)}
          onClose={() => closePane(0)}
          onBackChat={() => goView("chat")}
          autoSave={effectiveAutoSave}
          allowOcr={allowOcr}
          allowSplit={allowSplit}
          allowChat={allowChat}
        />
        </div>
        {split && (
          <>
            <Sash
              label="ปรับขนาดจอซ้าย-ขวา"
              onDrag={(x) => {
                const box = editorsRef.current?.getBoundingClientRect();
                if (!box || box.width < 1) return;
                setSplitRatio(clamp((x - box.left) / box.width, 0.22, 0.78));
              }}
            />
            <div className="editor-pane" style={{ flex: `${1 - splitRatio} 1 0` }}>
            <ReaderPane
              pane={panes[1]}
              paneId={1}
              focused={activePane === 1}
              split={split}
              lib={lib}
              starred={starredNotes}
              saving={savingPane === 1}
              error={activePane === 1 ? error : null}
              bodyRef={bodyRef1}
              onFocus={() => setActivePane(1)}
              onDraft={(note) => patchPane(1, { draft: note })}
              onTags={(value) => patchPane(1, { tagsText: value })}
              onRelated={(value) => patchPane(1, { relatedText: value })}
              onEdit={() => patchPane(1, { editing: true })}
              onCancelEdit={() =>
                patchPane(1, {
                  editing: false,
                  draft: panes[1].note,
                  tagsText: panes[1].note?.tags.join(", ") ?? "",
                  relatedText: panes[1].note?.related.join(", ") ?? "",
                })
              }
              onSave={() => saveDraft(1).catch((e) => setError(String(e)))}
              onAttach={() => attachFromDisk(1).catch((e) => setError(String(e)))}
              onPaste={(e) => attachFromPaste(1, e)}
              onRename={() => askRenameNote(1)}
              onMove={() => askMoveNote(1)}
              onStar={() => {
                if (panes[1].path) {
                  api.toggleStarNote(panes[1].path).then(() => refresh()).catch((e) => setError(String(e)));
                }
              }}
              onDelete={() => removeNote(1).catch((e) => setError(String(e)))}
              onOpenPath={(path) => {
                void requestLeave([1], () => {
                  setActivePane(1);
                  return loadInto(1, path);
                });
              }}
              onSplit={() => startSplit(1)}
              onClose={() => closePane(1)}
              onBackChat={() => goView("chat")}
              autoSave={effectiveAutoSave}
              allowOcr={allowOcr}
              allowSplit={allowSplit}
              allowChat={allowChat}
            />
            </div>
          </>
        )}
      </div>
      </div>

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
            setPanes((prev) => {
              const next: [PaneState, PaneState] = [prev[0], prev[1]];
              next[activePane] = { ...paneFromNote(saved), editing: true };
              return next;
            });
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
      {prompt && (
        <PromptDialog
          title={prompt.title}
          label={prompt.label}
          value={prompt.value}
          options={prompt.options}
          submitLabel={prompt.submitLabel}
          onClose={() => setPrompt(null)}
          onSubmit={async (value) => {
            try {
              await prompt.onSubmit(value);
              setPrompt(null);
            } catch (e) {
              setError(String(e));
            }
          }}
        />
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
      {unsaved && (
        <div className="modal-bg stacked" onClick={() => setUnsaved(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>บันทึกก่อนเปลี่ยนหน้า?</h2>
            <p className="meta" style={{ lineHeight: 1.6 }}>
              มีการแก้ไขที่ยังไม่ได้บันทึก
              {unsaved.titles.length === 1
                ? ` ใน “${unsaved.titles[0]}”`
                : `: ${unsaved.titles.map((t) => `“${t}”`).join(" และ ")}`}
              {effectiveAutoSave ? "" : " ต้องการบันทึกก่อนไปหน้าอื่นหรือไม่?"}
            </p>
            <div className="toolbar">
              <button
                type="button"
                onClick={async () => {
                  const job = unsaved;
                  setUnsaved(null);
                  try {
                    for (const id of job.saveIds) {
                      await saveDraft(id, false);
                    }
                    await job.proceed();
                  } catch (e) {
                    setError(String(e));
                  }
                }}
              >
                บันทึก
              </button>
              <button
                type="button"
                className="secondary"
                onClick={async () => {
                  const job = unsaved;
                  setUnsaved(null);
                  try {
                    await job.proceed();
                  } catch (e) {
                    setError(String(e));
                  }
                }}
              >
                ไม่บันทึก
              </button>
              <button type="button" className="secondary" onClick={() => setUnsaved(null)}>
                ยกเลิก
              </button>
            </div>
          </div>
        </div>
      )}
      {confirm && (
        <div className="modal-bg stacked" onClick={() => setConfirm(null)}>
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
    </div>
  );
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

function PromptDialog({
  title,
  label,
  value,
  options,
  submitLabel,
  onClose,
  onSubmit,
}: {
  title: string;
  label: string;
  value: string;
  options?: { value: string; label: string }[];
  submitLabel?: string;
  onClose: () => void;
  onSubmit: (value: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState(value);
  const [busy, setBusy] = useState(false);
  return (
    <div className="modal-bg" onClick={onClose}>
      <form
        className="modal"
        onClick={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault();
          if (!options && !draft.trim()) return;
          setBusy(true);
          try {
            await onSubmit(options ? draft : draft.trim());
          } finally {
            setBusy(false);
          }
        }}
      >
        <h2>{title}</h2>
        <label className="field">
          {label}
          {options ? (
            <select value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus>
              {options.map((opt) => (
                <option key={opt.value || "__root"} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          ) : (
            <input value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus />
          )}
        </label>
        <div className="toolbar">
          <button type="submit" disabled={busy}>
            {submitLabel || "ตกลง"}
          </button>
          <button type="button" className="secondary" onClick={onClose}>
            ยกเลิก
          </button>
        </div>
      </form>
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
