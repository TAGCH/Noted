import { ClipboardEvent, MouseEvent as ReactMouseEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api";
import { useAuth } from "./authContext";
import type { LibraryState, Note, NoteExportFormat, NoteSummary, OllamaStatus, SearchHit, SharedCategory, TrashItem } from "./types";
import { buildCategoryTree, inCategory, type CatNode } from "./categoryTree";
import { ContextMenu, type ContextItem } from "./ContextMenu";
import { CategoryColorPicker, FolderTree, MoreIcon, SharedIcon } from "./FolderTree";
import { ChatPage } from "./ChatPage";
import { beginDrag, endDrag, readDrag } from "./dnd";
import { ShareDialog, type ShareTarget } from "./ShareDialog";
import { sharedCount } from "./shares";
import { ReaderPane, emptyPane, isPaneDirty, isSharedPath, paneFromNote, type PaneState } from "./ReaderPane";
import { ModelsPage } from "./ModelsPage";
import { GuideDialog } from "./GuideDialog";
import { OllamaGuidePage } from "./OllamaGuidePage";
import { SettingsPage } from "./SettingsPage";
import { Brand } from "./Brand";
import { LanguageSwitch, localizeBackend, roleName, useI18n } from "./i18n";
import { Sash, clamp, useStoredBool, useStoredNumber } from "./splitter";

/** ค่าของ category เมื่อดูโน้ตที่คนอื่นแชร์มา ชื่อหมวดจริงมี : ไม่ได้ จึงไม่ชนกัน */
const SHARED_VIEW = "shared://";

const OLLAMA_UNKNOWN: OllamaStatus = { reachable: false, chat_model: null, embed_model: null, models: [], message: "" };

type AppView = "library" | "chat" | "models" | "ollama" | "settings";

function splitList(raw: string): string[] {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function sortNotes(notes: NoteSummary[], starred: Set<string>, locale: string): NoteSummary[] {
  return [...notes].sort((a, b) => {
    const as = starred.has(a.path) ? 0 : 1;
    const bs = starred.has(b.path) ? 0 : 1;
    if (as !== bs) return as - bs;
    return a.title.localeCompare(b.title, locale);
  });
}

function lastSeg(path: string): string {
  return path.split("/").filter(Boolean).pop() ?? path;
}

function remapPath(path: string, from: string, to: string): string {
  if (path === from) return to;
  if (from && path.startsWith(`${from}/`)) return `${to}${path.slice(from.length)}`;
  return path;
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
  const { t, lang } = useI18n();
  const { user, isAdmin, hasExt, logout } = useAuth();
  const allowChat = hasExt("chat-ai");
  const allowOcr = hasExt("ocr");
  const allowSplit = hasExt("split-view");
  const allowSeed = hasExt("seed-examples") && isAdmin;
  const allowAutosave = hasExt("autosave");
  const darkTheme = hasExt("theme-dark");
  const [lib, setLib] = useState<LibraryState | null>(null);
  const [ollama, setOllama] = useState<OllamaStatus | null>(null);
  const refreshSeq = useRef(0);
  const ollamaTimer = useRef<number>();
  const [navOpen, setNavOpen] = useState(false);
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
  const [newPostCategory, setNewPostCategory] = useState<string | null>(null);
  const [catParent, setCatParent] = useState<string | null>(null);
  const [ctx, setCtx] = useState<{ x: number; y: number; items: ContextItem[] } | null>(null);
  const closeCtx = useCallback(() => setCtx(null), []);
  const bodyRef0 = useRef<HTMLTextAreaElement>(null);
  const bodyRef1 = useRef<HTMLTextAreaElement>(null);
  const [sidebarW, setSidebarW] = useStoredNumber("noted-sidebar-w", 260, 180, 480);
  const [listW, setListW] = useStoredNumber("noted-list-w", 300, 180, 520);
  const [splitRatio, setSplitRatio] = useStoredNumber("noted-split-ratio", 0.5, 0.22, 0.78);
  const [colorPicker, setColorPicker] = useState<{ path: string; x: number; y: number } | null>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const editorsRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLElement>(null);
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
  const [guideOpen, setGuideOpen] = useState(false);
  const [exportNote, setExportNote] = useState<Note | null>(null);
  const [shareTarget, setShareTarget] = useState<ShareTarget | null>(null);
  const [prompt, setPrompt] = useState<{
    title: string;
    label: string;
    value: string;
    options?: { value: string; label: string }[];
    submitLabel?: string;
    onSubmit: (value: string) => Promise<void>;
  } | null>(null);
  const [autoSave, setAutoSave] = useStoredBool("noted-autosave", false);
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
    const seq = ++refreshSeq.current;
    const state = next ?? (await api.loadLibrary());
    // ถ้ามีการโหลดที่ใหม่กว่า ไม่เอาผลเก่ามาทับ
    if (seq === refreshSeq.current) {
      setLib(state);
      setError(null);
    }
    window.clearTimeout(ollamaTimer.current);
    ollamaTimer.current = window.setTimeout(() => void checkOllama(), 1500);
    return state;
  }

  /** ตรวจ Ollama แยกจากการโหลดคลัง หลังบ้านจะทำดัชนีโน้ตที่เปลี่ยนให้ AI ค้นไปด้วย */
  async function checkOllama() {
    try {
      setOllama(await api.ollamaStatus());
    } catch {
      /* ออกจากระบบไปแล้ว หรือยังไม่พร้อม รอบหน้าค่อยตรวจใหม่ */
    }
  }

  useEffect(() => {
    refresh().catch((e) => setError(String(e)));
    void checkOllama();
    return () => window.clearTimeout(ollamaTimer.current);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = darkTheme ? "dark" : "light";
  }, [darkTheme]);

  useEffect(() => {
    if ((view === "chat" || view === "models" || view === "ollama") && !allowChat) setView("library");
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
      if (state && !isSharedPath(saved.path) && !state.categories.find((c) => c.name === saved.category)) {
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
      titles: dirty.map((id) => panesRef.current[id].draft?.title || t("untitled")),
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

  async function openNote(path: string, paneId: 0 | 1 = activePane) {
    if (panesRef.current[paneId].path === path) {
      setActivePane(paneId);
      return;
    }
    await requestLeave([paneId], () => loadInto(paneId, path));
  }

  async function openToSide(path: string, from: 0 | 1 = activePane) {
    if (!allowSplit) {
      await openNote(path, from);
      return;
    }
    const other: 0 | 1 = from === 0 ? 1 : 0;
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
    () => buildCategoryTree(lib?.categories ?? [], lib?.starred_categories ?? [], lang),
    [lib, lang]
  );
  const starredNotes = useMemo(() => new Set(lib?.starred_notes ?? []), [lib]);
  const starredCats = useMemo(() => new Set(lib?.starred_categories ?? []), [lib]);
  const categoryColors = lib?.category_colors ?? {};
  const inShared = isSharedPath(category);
  const sharedCategory = lib?.shared_categories.find((c) => c.path === category);
  const inFolder = category !== "all" && !inShared;
  const sharedNotes = useMemo(() => new Map((lib?.shared_notes ?? []).map((n) => [n.path, n])), [lib]);

  function setCategoryColor(path: string, color: string | null) {
    api.setCategoryColor(path, color).then(() => refresh()).catch((e) => setError(String(e)));
  }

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
      return sortNotes(mapped, starredNotes, lang);
    }
    const list =
      isSharedPath(category)
        ? lib.shared_notes.filter((n) => category === SHARED_VIEW || n.path.startsWith(`${category}/`))
        : category === "all"
          ? lib.notes
          : lib.notes.filter((n) => inCategory(n.category, category));
    return sortNotes(list, starredNotes, lang);
  }, [lib, category, hits, starredNotes, lang]);

  useEffect(() => {
    if (category === "all" || isSharedPath(category)) return;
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

  function removeNotePath(path: string, title: string) {
    setConfirm({
      title: t("trash.moveNoteTitle"),
      message: t("trash.moveNote", { title }),
      action: async () => {
        await api.deleteNote(path);
        clearPath(path);
        await refresh();
      },
    });
  }

  function removeNote(id: 0 | 1) {
    const pane = panesRef.current[id];
    if (!pane.note) return;
    removeNotePath(pane.note.path, pane.note.title);
  }

  function removeCategoryPath(target: string) {
    const n = lib?.notes.filter((noteItem) => inCategory(noteItem.category, target)).length ?? 0;
    setConfirm({
      title: t("trash.moveCatTitle"),
      message: t("trash.moveCat", { name: target, count: n }),
      action: async () => {
        await api.deleteCategory(target);
        setPanes((prev) => {
          const next: [PaneState, PaneState] = [prev[0], prev[1]];
          let changed = false;
          for (const id of [0, 1] as const) {
            const cat = prev[id].note?.category;
            if (cat && !isSharedPath(prev[id].path) && inCategory(cat, target)) {
              next[id] = emptyPane();
              changed = true;
            }
          }
          return changed ? next : prev;
        });
        setCategory((cur) => {
          if (cur === "all") return cur;
          if (cur === target || cur.startsWith(`${target}/`)) {
            return target.includes("/") ? target.slice(0, target.lastIndexOf("/")) : "all";
          }
          return cur;
        });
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
    const opts = [{ value: "", label: t("rootVault") }];
    for (const c of lib?.categories ?? []) {
      if (c.name === from || c.name.startsWith(blocked)) continue;
      opts.push({ value: c.name, label: c.name });
    }
    return opts;
  }

  function followCategory(from: string, to: string) {
    setCategory((cur) => {
      if (cur === "all") return cur;
      if (cur === from || cur.startsWith(`${from}/`)) return remapPath(cur, from, to);
      return cur;
    });
    setPanes((prev) => {
      let changed = false;
      const next: [PaneState, PaneState] = [prev[0], prev[1]];
      for (const id of [0, 1] as const) {
        const pane = prev[id];
        if (!pane.path || (pane.path !== from && !pane.path.startsWith(`${from}/`))) continue;
        changed = true;
        const path = remapPath(pane.path, from, to);
        const nextCategory = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : pane.note?.category ?? "";
        next[id] = {
          ...pane,
          path,
          note: pane.note ? { ...pane.note, path, category: nextCategory } : null,
          draft: pane.draft ? { ...pane.draft, path, category: nextCategory } : null,
        };
      }
      return changed ? next : prev;
    });
  }

  function askRenameCategoryPath(target: string) {
    setPrompt({
      title: t("renameCat"),
      label: t("newName"),
      value: lastSeg(target),
      submitLabel: t("saveName"),
      onSubmit: async (name) => {
        const next = await api.renameCategory(target, name);
        followCategory(target, next);
        await refresh();
      },
    });
  }

  function askMoveCategoryPath(target: string) {
    const parent = target.includes("/") ? target.slice(0, target.lastIndexOf("/")) : "";
    setPrompt({
      title: t("moveCat"),
      label: t("moveUnder"),
      value: parent,
      options: categoryMoveOptions(target),
      submitLabel: t("move"),
      onSubmit: async (nextParent) => {
        const next = await api.moveCategory(target, nextParent);
        followCategory(target, next);
        await refresh();
      },
    });
  }

  function adoptNote(oldPath: string, saved: Note) {
    setPanes((prev) => {
      let changed = false;
      const next: [PaneState, PaneState] = [prev[0], prev[1]];
      for (const id of [0, 1] as const) {
        if (prev[id].path !== oldPath) continue;
        changed = true;
        const pane = prev[id];
        if (pane.draft && isPaneDirty(pane)) {
          next[id] = {
            ...pane,
            path: saved.path,
            note: saved,
            draft: {
              ...pane.draft,
              path: saved.path,
              slug: saved.slug,
              title: saved.title,
              category: saved.category,
            },
          };
        } else {
          next[id] = { ...paneFromNote(saved), editing: pane.editing };
        }
      }
      return changed ? next : prev;
    });
  }

  function askRenameNotePath(path: string, title: string) {
    setPrompt({
      title: t("renamePost"),
      label: t("newName"),
      value: title,
      submitLabel: t("saveName"),
      onSubmit: async (nextTitle) => {
        const saved = await api.renameNote(path, nextTitle);
        adoptNote(path, saved);
        await refresh();
      },
    });
  }

  function askRenameNote(id: 0 | 1) {
    const pane = panesRef.current[id];
    if (!pane.note) return;
    askRenameNotePath(pane.note.path, pane.note.title);
  }

  function askMoveNotePath(path: string, fromCategory: string) {
    if (!lib) return;
    setPrompt({
      title: t("movePost"),
      label: t("moveToCat"),
      value: fromCategory,
      options: lib.categories.map((c) => ({ value: c.name, label: c.name })),
      submitLabel: t("move"),
      onSubmit: async (cat) => {
        const saved = await api.moveNote(path, cat);
        adoptNote(path, saved);
        setCategory(saved.category);
        setSearch("");
        setHits(null);
        await refresh();
      },
    });
  }

  function askMoveNote(id: 0 | 1) {
    const pane = panesRef.current[id];
    if (!pane.note) return;
    askMoveNotePath(pane.note.path, pane.note.category);
  }

  async function dropNote(notePath: string, destCategory: string) {
    try {
      const saved = await api.moveNote(notePath, destCategory);
      adoptNote(notePath, saved);
      await refresh();
    } catch (e) {
      setError(String(e));
    }
  }

  async function dropCategory(from: string, newParent: string) {
    try {
      const next = await api.moveCategory(from, newParent);
      followCategory(from, next);
      await refresh();
    } catch (e) {
      setError(String(e));
    }
  }

  function blankParent(): string {
    if (hits || !inFolder) return "";
    return category;
  }

  function beginNewPost(cat?: string) {
    const here = inFolder || sharedCategory?.can_edit;
    const chosen = cat ?? (here ? category : lib?.categories[0]?.name ?? "general");
    void requestLeave([activePane], () => setNewPostCategory(chosen));
  }

  function beginNewCategory(parent: string) {
    setCatParent(parent);
  }

  async function copyText(text: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      setError(t("copyFail"));
    }
  }

  async function editNote(path: string, prefer?: 0 | 1) {
    const panesNow = panesRef.current;
    const holding = ([0, 1] as const).find((id) => panesNow[id].path === path);
    const target: 0 | 1 =
      prefer !== undefined && panesNow[prefer].path === path
        ? prefer
        : holding !== undefined
          ? holding
          : (prefer ?? activePane);
    if (panesNow[target].path === path) {
      setActivePane(target);
      const pane = panesNow[target];
      if (!pane.editing && pane.note) {
        patchPane(target, {
          editing: true,
          tagsText: pane.note.tags.join(", "),
          relatedText: pane.note.related.join(", "),
        });
      }
      return;
    }
    await requestLeave([target], async () => {
      const note = await api.getNote(path);
      setPanes((prev) => {
        const next: [PaneState, PaneState] = [prev[0], prev[1]];
        next[target] = { ...paneFromNote(note), editing: true };
        return next;
      });
      setActivePane(target);
    });
  }

  function toggleNoteStar(path: string) {
    api.toggleStarNote(path).then(() => refresh()).catch((e) => setError(String(e)));
  }

  // ปุ่ม ⋯ เปิดเมนูใต้ปุ่ม ส่วนคลิกขวาเปิดที่ตำแหน่งเมาส์
  function menuPoint(event: ReactMouseEvent) {
    if (event.type !== "click") return { x: event.clientX, y: event.clientY };
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: rect.left, y: rect.bottom + 4 };
  }

  function openMenu(event: ReactMouseEvent, items: ContextItem[]) {
    event.preventDefault();
    event.stopPropagation();
    setCtx({ ...menuPoint(event), items });
  }

  function placeItems(parent: string): ContextItem[] {
    const inCat = parent.length > 0;
    const items: ContextItem[] = [
      { kind: "label", label: inCat ? parent : t("allLibrary") },
      {
        kind: "item",
        label: inCat ? t("newPostHere") : t("newPost"),
        onSelect: () => beginNewPost(inCat ? parent : undefined),
      },
      {
        kind: "item",
        label: inCat ? t("newSubcat") : t("newCat"),
        onSelect: () => beginNewCategory(parent),
      },
    ];
    if (search.trim() || hits) {
      items.push(
        { kind: "sep" },
        {
          kind: "item",
          label: t("clearSearch"),
          onSelect: () => {
            setSearch("");
            setHits(null);
          },
        },
      );
    }
    return items;
  }

  function openPlaceMenu(event: ReactMouseEvent, parent: string) {
    openMenu(event, placeItems(parent));
  }

  function openCategoryMenu(node: CatNode, open: boolean, event: ReactMouseEvent) {
    setCategory(node.path);
    setSearch("");
    setHits(null);
    const point = menuPoint(event);
    const items: ContextItem[] = [
      { kind: "label", label: node.path },
      { kind: "item", label: t("newPostHere"), onSelect: () => beginNewPost(node.path) },
      { kind: "item", label: t("newSubcat"), onSelect: () => beginNewCategory(node.path) },
      { kind: "sep" },
      { kind: "item", label: t("rename"), onSelect: () => askRenameCategoryPath(node.path) },
      { kind: "item", label: t("moveCat"), onSelect: () => askMoveCategoryPath(node.path) },
      {
        kind: "item",
        label: t("cat.color"),
        onSelect: () => setColorPicker({ path: node.path, ...point }),
      },
      {
        kind: "item",
        label: starredCats.has(node.path) ? t("unstar") : t("star"),
        onSelect: () => {
          api.toggleStarCategory(node.path).then(() => refresh()).catch((e) => setError(String(e)));
        },
      },
      {
        kind: "item",
        label: t("share.menu"),
        onSelect: () => setShareTarget({ kind: "category", path: node.path, title: node.path }),
      },
    ];
    if (node.children.length > 0) {
      items.push({
        kind: "item",
        label: open ? t("collapseCat") : t("expandCat"),
        onSelect: () => setExpanded((prev) => ({ ...prev, [node.path]: !open })),
      });
    }
    items.push(
      { kind: "sep" },
      { kind: "item", label: t("copyPath"), onSelect: () => void copyText(node.path) },
      { kind: "sep" },
      { kind: "item", label: t("deleteCat"), danger: true, onSelect: () => removeCategoryPath(node.path) },
    );
    openMenu(event, items);
  }

  function askExport(path: string, paneId?: 0 | 1) {
    const panesNow = panesRef.current;
    const holding =
      paneId !== undefined && panesNow[paneId].path === path
        ? panesNow[paneId]
        : panesNow.find((pane) => pane.path === path && pane.draft);
    if (holding?.draft && holding.path === path) {
      setExportNote({
        ...holding.draft,
        tags: holding.editing ? splitList(holding.tagsText) : holding.draft.tags,
        related: holding.editing ? splitList(holding.relatedText) : holding.draft.related,
      });
      return;
    }
    api.getNote(path).then(setExportNote).catch((e) => setError(String(e)));
  }

  async function copyShared(path: string) {
    try {
      const saved = await api.copySharedNote(path);
      await refresh();
      setSearch("");
      setHits(null);
      setCategory(saved.category);
      await openNote(saved.path);
    } catch (e) {
      setError(String(e));
    }
  }

  function openNoteMenu(event: ReactMouseEvent, note: NoteSummary, fromPane?: 0 | 1) {
    const shared = isSharedPath(note.path);
    const access = sharedNotes.get(note.path);
    const items: ContextItem[] = [
      { kind: "label", label: note.title },
      {
        kind: "item",
        label: t("open"),
        onSelect: () => openNote(note.path, fromPane).catch((e) => setError(String(e))),
      },
    ];
    if (allowSplit) {
      items.push({
        kind: "item",
        label: t("openSide"),
        onSelect: () => openToSide(note.path, fromPane).catch((e) => setError(String(e))),
      });
    }
    if (shared) {
      if (access?.can_edit) {
        items.push({
          kind: "item",
          label: t("edit"),
          onSelect: () => editNote(note.path, fromPane).catch((e) => setError(String(e))),
        });
      }
      items.push({ kind: "sep" }, { kind: "item", label: t("copyTitle"), onSelect: () => void copyText(note.title) });
      if (access?.can_export) {
        items.push(
          { kind: "item", label: t("share.copy"), onSelect: () => void copyShared(note.path) },
          { kind: "item", label: t("exportMenu"), onSelect: () => askExport(note.path, fromPane) },
        );
      }
      openMenu(event, items);
      return;
    }
    items.push(
      {
        kind: "item",
        label: t("edit"),
        onSelect: () => editNote(note.path, fromPane).catch((e) => setError(String(e))),
      },
      { kind: "sep" },
      { kind: "item", label: t("rename"), onSelect: () => askRenameNotePath(note.path, note.title) },
      { kind: "item", label: t("moveOther"), onSelect: () => askMoveNotePath(note.path, note.category) },
      {
        kind: "item",
        label: starredNotes.has(note.path) ? t("unstar") : t("star"),
        onSelect: () => toggleNoteStar(note.path),
      },
      {
        kind: "item",
        label: t("share.menu"),
        onSelect: () => setShareTarget({ kind: "note", path: note.path, title: note.title }),
      },
      { kind: "sep" },
      { kind: "item", label: t("copyTitle"), onSelect: () => void copyText(note.title) },
      { kind: "item", label: t("copyPath"), onSelect: () => void copyText(note.path) },
      { kind: "item", label: t("exportMenu"), onSelect: () => askExport(note.path, fromPane) },
      { kind: "sep" },
      { kind: "item", label: t("delete"), danger: true, onSelect: () => removeNotePath(note.path, note.title) },
    );
    openMenu(event, items);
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
    if ((next === "chat" || next === "models" || next === "ollama") && !allowChat) return;
    if (next === "library") {
      setView("library");
      return;
    }
    void requestLeave([0, 1], () => setView(next));
  }

  if (!lib) {
    return (
      <div className="empty" style={{ padding: 40 }}>
        <LanguageSwitch />
        {error ? t("loadFail", { error: localizeBackend(error) }) : t("loadingLib")}
      </div>
    );
  }

  return (
    <div className={`app${view === "chat" ? " chat-mode" : ""}${view === "settings" || view === "models" || view === "ollama" ? " settings-mode" : ""}`}>
      <header className="topbar">
        {view === "library" && (
          <button
            type="button"
            className="nav-toggle"
            aria-label={t("categories")}
            aria-expanded={navOpen}
            onClick={() => setNavOpen((v) => !v)}
          >
            ☰
          </button>
        )}
        <Brand />
        <div className="view-tabs">
          <button
            type="button"
            className={view === "library" ? "tab on" : "tab"}
            onClick={() => goView("library")}
          >
            {t("nav.library")}
          </button>
          {allowChat && (
            <button
              type="button"
              className={view === "chat" ? "tab on" : "tab"}
              onClick={() => goView("chat")}
            >
              {t("nav.chat")}
            </button>
          )}
          {allowChat && (
            <button
              type="button"
              className={view === "models" ? "tab on" : "tab"}
              onClick={() => goView("models")}
            >
              {t("nav.models")}
            </button>
          )}
          {allowChat && (
            <button
              type="button"
              className={view === "ollama" ? "tab on" : "tab"}
              onClick={() => goView("ollama")}
            >
              {t("nav.ollama")}
            </button>
          )}
          <button
            type="button"
            className={view === "settings" ? "tab on" : "tab"}
            onClick={() => goView("settings")}
          >
            {t("nav.settings")}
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
            placeholder={t("search.placeholder")}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setCategory("all");
            }}
          />
        ) : (
          <div className="chat-top-hint">
            {view === "chat"
              ? t("hint.chat")
              : view === "models"
                ? t("hint.models")
                : view === "ollama"
                  ? t("hint.ollama")
                  : t("hint.settings")}
          </div>
        )}
        <div className="topbar-end">
          <button
            type="button"
            className="help-btn"
            title={t("guide.open")}
            aria-label={t("guide.open")}
            aria-haspopup="dialog"
            onClick={() => setGuideOpen(true)}
          >
            ?
          </button>
          <LanguageSwitch />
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
                <small>{roleName(user.role)}</small>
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
                  {t("accountSettings")}
                </button>
                <button
                  type="button"
                  className="ghost"
                  onClick={() => {
                    setMenuOpen(false);
                    void logout();
                  }}
                >
                  {t("logout")}
                </button>
              </div>
            )}
          </div>
          )}
        </div>
      </header>

      <div className="workspace" ref={workspaceRef}>
      {navOpen && view === "library" && <div className="nav-backdrop" onClick={() => setNavOpen(false)} />}
      <aside
        className={`sidebar${view !== "library" ? " is-hidden" : ""}${navOpen ? " nav-open" : ""}`}
        onClick={(e) => {
          // จอแคบ: เลือกหมวดหรือกดปุ่มแล้วปิดแถบ ยกเว้นปุ่มกางหมวดกับเมนู ⋯
          const button = (e.target as HTMLElement).closest("button");
          if (button && !button.matches(".chevron, .more-btn")) setNavOpen(false);
        }}
        style={{ width: sidebarW, flexBasis: sidebarW }}
        onContextMenu={(e) => {
          const target = e.target as HTMLElement;
          if (target.closest("button, .tree-row, a, input, textarea, select")) return;
          openPlaceMenu(e, blankParent());
        }}
      >
        <div className="col-head">
          <h2>{t("categories")}</h2>
          <button
            type="button"
            className="head-add"
            title={t("newCat")}
            aria-label={t("newCat")}
            onClick={() => beginNewCategory("")}
          >
            +
          </button>
        </div>
        <button
          className={`cat ${category === "all" && !hits ? "active" : ""} ${rootDropOver ? "drop-over" : ""}`}
          onClick={() => {
            setCategory("all");
            setSearch("");
            setHits(null);
          }}
          onContextMenu={(e) => {
            setCategory("all");
            setSearch("");
            setHits(null);
            openMenu(e, [
              { kind: "label", label: t("all") },
              { kind: "item", label: t("newPost"), onSelect: () => beginNewPost() },
              { kind: "item", label: t("newCat"), onSelect: () => beginNewCategory("") },
              { kind: "sep" },
              {
                kind: "item",
                label: lib.trash_count ? t("trashOpenCount", { count: lib.trash_count }) : t("trashOpen"),
                onSelect: () => openTrash().catch((err) => setError(String(err))),
              },
            ]);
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
          <span>{t("all")}</span> <small>{lib.notes.length}</small>
        </button>
        {(lib.shared_notes.length > 0 || lib.shared_categories.length > 0 || inShared) && (
          <button
            className={`cat ${category === SHARED_VIEW && !hits ? "active" : ""}`}
            onClick={() => {
              setCategory(SHARED_VIEW);
              setSearch("");
              setHits(null);
            }}
          >
            <span>{t("share.withMe")}</span> <small>{lib.shared_notes.length}</small>
          </button>
        )}
        {lib.shared_categories.map((c) => (
          <button
            key={c.path}
            className={`cat shared-cat ${category === c.path && !hits ? "active" : ""}`}
            title={`${c.name} · ${t("share.from", { name: c.owner_name })} · ${t(c.can_edit ? "share.edit" : "share.view")}`}
            onClick={() => {
              setCategory(c.path);
              setSearch("");
              setHits(null);
            }}
          >
            <SharedIcon label={t("share.from", { name: c.owner_name })} />
            <span className="cat-name">
              {lastSeg(c.name)} <small>{t("share.from", { name: c.owner_name })}</small>
            </span>
            <small>{lib.shared_notes.filter((n) => n.path.startsWith(`${c.path}/`)).length}</small>
          </button>
        ))}
        <FolderTree
          nodes={folderTree}
          selected={hits ? "" : category}
          expanded={expanded}
          starred={starredCats}
          shares={lib.shares}
          colors={categoryColors}
          onSelect={(path) => {
            setCategory(path);
            setSearch("");
            setHits(null);
          }}
          onToggle={(path, open) => setExpanded((prev) => ({ ...prev, [path]: open }))}
          onEnsureOpen={(path) => setExpanded((prev) => ({ ...prev, [path]: true }))}
          onDropNote={(notePath, dest) => dropNote(notePath, dest)}
          onDropCategory={(from, parent) => dropCategory(from, parent)}
          onContextMenu={openCategoryMenu}
        />
        <div className="side-actions">
          <div className="side-grid">
            <button className="secondary" onClick={() => beginNewPost()}>
              {t("side.post")}
            </button>
            <button className="secondary" onClick={() => beginNewCategory(inFolder ? category : "")}>
              {inFolder ? t("side.subcat") : t("side.cat")}
            </button>
            <button className="secondary side-span" onClick={() => openTrash().catch((e) => setError(String(e)))}>
              {t("trash")}{lib.trash_count ? ` (${lib.trash_count})` : ""}
            </button>
          </div>
          {(isAdmin || allowSeed) && (
          <div className="side-links">
            {isAdmin && (
              <button className="ghost" onClick={() => api.pickVault().then(refresh)}>
                {t("pickVault")}
              </button>
            )}
            {allowSeed && (
              <button className="ghost" onClick={() => api.seedExamples().then(refresh)}>
                {t("seed")}
              </button>
            )}
          </div>
          )}
        </div>
        {ollama ? (
          <div className={`status ${ollama.reachable ? "ok" : "bad"}`}>{localizeBackend(ollama.message)}</div>
        ) : (
          <div className="status">{t("ollama.checking")}</div>
        )}
        {ollama?.chat_model && (
          <div className="status">{t("chatModel", { model: ollama.chat_model })}</div>
        )}
        <div className="vault">{lib.vault_path}</div>
      </aside>

      {view === "library" && (
      <Sash
        label={t("sash.cats")}
        onDrag={(x) => {
          const left = workspaceRef.current?.getBoundingClientRect().left ?? 0;
          setSidebarW(clamp(x - left, 180, 480));
        }}
      />
      )}

      <ChatPage
        hidden={view !== "chat"}
        ollama={ollama ?? OLLAMA_UNKNOWN}
        allowOcr={allowOcr}
        onOpenNote={(path) => openNoteFromChat(path).catch((e) => setError(String(e)))}
        onOpenOllamaGuide={() => goView("ollama")}
      />
      {allowChat && (
        <ModelsPage
          hidden={view !== "models"}
          onChanged={() => void checkOllama()}
          onOpenGuide={() => goView("ollama")}
        />
      )}
      {allowChat && (
        <OllamaGuidePage
          hidden={view !== "ollama"}
          reachable={ollama?.reachable ?? false}
          message={ollama?.message ?? ""}
          onRecheck={checkOllama}
          onOpenModels={() => goView("models")}
        />
      )}
      <SettingsPage
        hidden={view !== "settings"}
        onContentImported={() => {
          refresh().catch((e) => setError(String(e)));
        }}
      />
      <section
        ref={listRef}
        className={`list-col${view !== "library" ? " is-hidden" : ""}`}
        style={{ width: listW, flexBasis: listW }}
        onContextMenu={(e) => {
          const target = e.target as HTMLElement;
          if (target.closest(".note-card, button, a, input, textarea, select")) return;
          openPlaceMenu(e, blankParent());
        }}
      >
        <div className="col-head">
          <h2 title={hits || !inFolder ? sharedCategory?.name : category}>
            {hits
              ? t("searchResults", { count: hits.length })
              : category === "all"
                ? t("allNotes")
                : inShared
                  ? sharedCategory?.name.split("/").join(" › ") ?? t("share.withMe")
                : category.split("/").join(" › ")}
          </h2>
          {!hits && (!inShared || sharedCategory?.can_edit) && (
            <button type="button" className="head-new" onClick={() => beginNewPost()}>
              + {t("side.post")}
            </button>
          )}
        </div>
        {visibleNotes.length === 0 && <div className="empty">{t("emptyList")}</div>}
        {visibleNotes.map((n) => (
          <div
            key={n.path}
            className={`note-card ${panes[activePane].path === n.path ? "active" : panes[0].path === n.path || panes[1].path === n.path ? "open" : ""}`}
            draggable={!isSharedPath(n.path)}
            onDragStart={(e) => beginDrag({ type: "note", path: n.path }, e)}
            onDragEnd={() => endDrag()}
            onContextMenu={(e) => openNoteMenu(e, n)}
          >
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
                {n.title}
              </strong>
              <div className="meta">
                {n.category}
                {sharedNotes.has(n.path) &&
                  ` · ${t("share.from", { name: sharedNotes.get(n.path)?.owner_name ?? "" })} · ${t(sharedNotes.get(n.path)?.can_edit ? "share.edit" : "share.view")}`}
                {sharedCount(n.path, lib.shares) > 0 && ` · ${t("share.count", { count: sharedCount(n.path, lib.shares) })}`}
              </div>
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
              title={t("openBeside")}
              onClick={(e) => {
                e.stopPropagation();
                openToSide(n.path).catch((err) => setError(String(err)));
              }}
            >
              ⊞
            </button>
            )}
            {!isSharedPath(n.path) && (
            <button
              type="button"
              className={`star-btn light ${starredNotes.has(n.path) ? "on" : ""}`}
              draggable={false}
              title={starredNotes.has(n.path) ? t("unstar") : t("starTop")}
              onClick={(e) => {
                e.stopPropagation();
                api.toggleStarNote(n.path).then(() => refresh()).catch((err) => setError(String(err)));
              }}
            >
              {starredNotes.has(n.path) ? "★" : "☆"}
            </button>
            )}
            <button
              type="button"
              className="more-btn light"
              draggable={false}
              title={t("more")}
              aria-label={t("moreNamed", { title: n.title })}
              aria-haspopup="menu"
              onClick={(e) => openNoteMenu(e, n)}
            >
              <MoreIcon />
            </button>
          </div>
        ))}
      </section>

      {view === "library" && (
        <Sash
          label={t("sash.list")}
          onDrag={(x) => {
            const box = listRef.current?.getBoundingClientRect();
            if (!box) return;
            setListW(clamp(x - box.left, 180, 520));
          }}
        />
      )}

      <div
        ref={editorsRef}
        className={`editors${split ? " is-split" : ""}${view !== "library" ? " is-hidden" : ""}`}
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
          onDelete={() => removeNote(0)}
          onExport={() => {
            if (panes[0].path) askExport(panes[0].path, 0);
          }}
          onShare={() => {
            const note = panes[0].note;
            if (note) setShareTarget({ kind: "note", path: note.path, title: note.title });
          }}
          onCopy={() => {
            if (panes[0].path) void copyShared(panes[0].path);
          }}
          onOpenPath={(path) => openNote(path).catch((e) => setError(String(e)))}
          onSplit={() => startSplit(0)}
          onClose={() => closePane(0)}
          onBackChat={() => goView("chat")}
          autoSave={effectiveAutoSave}
          allowOcr={allowOcr}
          allowSplit={allowSplit}
          allowChat={allowChat}
          onSurfaceMenu={(e) => {
            const note = panes[0].note;
            if (note) openNoteMenu(e, note, 0);
            else openPlaceMenu(e, blankParent());
          }}
        />
        </div>
        {split && (
          <>
            <Sash
              label={t("sash.split")}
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
              onDelete={() => removeNote(1)}
              onExport={() => {
                if (panes[1].path) askExport(panes[1].path, 1);
              }}
              onShare={() => {
                const note = panes[1].note;
                if (note) setShareTarget({ kind: "note", path: note.path, title: note.title });
              }}
              onCopy={() => {
                if (panes[1].path) void copyShared(panes[1].path);
              }}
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
              onSurfaceMenu={(e) => {
                const note = panes[1].note;
                if (note) openNoteMenu(e, note, 1);
                else openPlaceMenu(e, blankParent());
              }}
            />
            </div>
          </>
        )}
      </div>
      </div>

      {newPostCategory !== null && (
        <NewPostDialog
          categories={lib.categories.map((c) => c.name)}
          defaultCategory={newPostCategory}
          sharedCategory={lib.shared_categories.find((c) => c.path === newPostCategory)}
          onClose={() => setNewPostCategory(null)}
          onCreate={async (title, cat) => {
            const saved = await api.saveNote({
              title,
              category: cat,
              tags: [],
              related: [],
              body: "",
            });
            await refresh();
            setSearch("");
            setHits(null);
            setCategory(isSharedPath(saved.path) ? cat : saved.category);
            setPanes((prev) => {
              const next: [PaneState, PaneState] = [prev[0], prev[1]];
              next[activePane] = { ...paneFromNote(saved), editing: true };
              return next;
            });
            setNewPostCategory(null);
          }}
        />
      )}
      {catParent !== null && (
        <CategoryDialog
          parentPath={catParent}
          onClose={() => setCatParent(null)}
          onCreate={async (name) => {
            const parent = catParent;
            const typed = name.trim().replace(/\\/g, "/");
            const full = typed.includes("/") || !parent ? typed : `${parent}/${typed}`;
            const created = await api.createCategory(full);
            await refresh();
            setSearch("");
            setHits(null);
            setCategory(created);
            setCatParent(null);
          }}
        />
      )}
      {shareTarget && user && (
        <ShareDialog
          target={shareTarget}
          meId={user.id}
          shares={lib.shares}
          onClose={() => setShareTarget(null)}
          onSaved={() => refresh()}
        />
      )}
      {guideOpen && <GuideDialog onClose={() => setGuideOpen(false)} />}
      {exportNote && (
        <ExportDialog
          note={exportNote}
          onClose={() => setExportNote(null)}
          onExport={(format) =>
            api.exportNote({
              path: exportNote.path,
              format,
              title: exportNote.title,
              category: exportNote.category,
              tags: exportNote.tags,
              related: exportNote.related,
              updated: exportNote.updated,
              body: exportNote.body,
            })
          }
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
            <h2>{t("trash")}</h2>
            <p className="meta">{t("trash.lead")}</p>
            {trashItems.length === 0 && <div className="empty">{t("trash.empty")}</div>}
            {trashItems.map((item) => (
              <div
                key={item.id}
                className="trash-row"
                onContextMenu={(e) =>
                  openMenu(e, [
                    { kind: "label", label: item.title },
                    {
                      kind: "item",
                      label: t("restore"),
                      onSelect: () => {
                        void (async () => {
                          try {
                            await api.restoreTrash(item.id);
                            setTrashItems(await api.listTrash());
                            await refresh();
                          } catch (err) {
                            setError(String(err));
                          }
                        })();
                      },
                    },
                    {
                      kind: "item",
                      label: t("purge"),
                      danger: true,
                      onSelect: () =>
                        setConfirm({
                          title: t("purge"),
                          message: t("purgeMsg", { title: item.title }),
                          confirmLabel: t("purge"),
                          action: async () => {
                            await api.purgeTrashItem(item.id);
                            setTrashItems(await api.listTrash());
                            await refresh();
                          },
                        }),
                    },
                  ])
                }
              >
                <div>
                  <strong>{item.kind === "category" ? t("kind.category") : t("kind.post")}: {item.title}</strong>
                  <div className="meta">{item.original_path}</div>
                  <div className="meta">{t("expires", { when: item.expires_at.slice(0, 16).replace("T", " ") })}</div>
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
                    {t("restore")}
                  </button>
                  <button
                    className="danger"
                    onClick={() =>
                      setConfirm({
                        title: t("purge"),
                        message: t("purgeMsg", { title: item.title }),
                        confirmLabel: t("purge"),
                        action: async () => {
                          await api.purgeTrashItem(item.id);
                          setTrashItems(await api.listTrash());
                          await refresh();
                        },
                      })
                    }
                  >
                    {t("purge")}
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
                      title: t("clearTrash"),
                      message: t("clearTrashMsg"),
                      confirmLabel: t("clearTrash"),
                      action: async () => {
                        await api.emptyTrash();
                        setTrashItems([]);
                        await refresh();
                      },
                    })
                  }
                >
                  {t("clearTrash")}
                </button>
              )}
              <button className="secondary" onClick={() => setShowTrash(false)}>
                {t("close")}
              </button>
            </div>
          </div>
        </div>
      )}
      {unsaved && (
        <div className="modal-bg stacked" onClick={() => setUnsaved(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>{t("unsaved.title")}</h2>
            <p className="meta" style={{ lineHeight: 1.6 }}>
              {t("unsaved.lead")}
              {unsaved.titles.length === 1
                ? t("unsaved.one", { title: unsaved.titles[0] })
                : t("unsaved.many", {
                    titles: unsaved.titles.map((title) => `“${title}”`).join(t("unsaved.and")),
                  })}
              {effectiveAutoSave ? "" : t("unsaved.ask")}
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
                {t("save")}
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
                {t("dontSave")}
              </button>
              <button type="button" className="secondary" onClick={() => setUnsaved(null)}>
                {t("cancel")}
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
                {confirm.confirmLabel || t("confirmTrash")}
              </button>
              <button className="secondary" onClick={() => setConfirm(null)}>
                {t("cancel")}
              </button>
            </div>
          </div>
        </div>
      )}
      {ctx && <ContextMenu x={ctx.x} y={ctx.y} items={ctx.items} onClose={closeCtx} />}
      {colorPicker && (
        <CategoryColorPicker
          x={colorPicker.x}
          y={colorPicker.y}
          value={categoryColors[colorPicker.path]}
          onChange={(color) => {
            setCategoryColor(colorPicker.path, color);
            setColorPicker(null);
          }}
          onClose={() => setColorPicker(null)}
        />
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

function ExportDialog({
  note,
  onClose,
  onExport,
}: {
  note: Note;
  onClose: () => void;
  onExport: (format: NoteExportFormat) => Promise<{ cancelled: boolean; message: string }>;
}) {
  const [format, setFormat] = useState<NoteExportFormat>("pdf");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { t } = useI18n();
  const formats: { id: NoteExportFormat; label: string; hint: string }[] = [
    { id: "pdf", label: t("export.pdf"), hint: t("export.pdfHint") },
    { id: "jpg", label: t("export.jpg"), hint: t("export.jpgHint") },
    { id: "png", label: t("export.png"), hint: t("export.pngHint") },
    { id: "md", label: t("export.md"), hint: t("export.mdHint") },
    { id: "html", label: t("export.html"), hint: t("export.htmlHint") },
    { id: "doc", label: t("export.doc"), hint: t("export.docHint") },
  ];
  return (
    <div className="modal-bg" onClick={busy ? undefined : onClose}>
      <form
        className="modal"
        onClick={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault();
          if (done) {
            onClose();
            return;
          }
          setBusy(true);
          setError(null);
          try {
            const result = await onExport(format);
            if (result.cancelled) onClose();
            else setDone(true);
          } catch (err) {
            setError(localizeBackend(String(err)));
          } finally {
            setBusy(false);
          }
        }}
      >
        <h2>{t("export.title")}</h2>
        <p className="meta">{note.title}</p>
        {done ? (
          <p>{t("export.done", { title: note.title, ext: format })}</p>
        ) : (
          <div className="export-formats" role="radiogroup" aria-label={t("export.kind")}>
            {formats.map((item) => (
              <label key={item.id} className={`export-format${format === item.id ? " on" : ""}`}>
                <span>
                  <input
                    type="radio"
                    name="export-format"
                    value={item.id}
                    checked={format === item.id}
                    onChange={() => setFormat(item.id)}
                  />
                  {item.label}
                </span>
                <small>{item.hint}</small>
              </label>
            ))}
          </div>
        )}
        {error && <p style={{ color: "var(--danger)" }}>{localizeBackend(error)}</p>}
        <div className="toolbar">
          <button type="submit" disabled={busy}>
            {done ? t("close") : busy ? t("export.busy") : t("export.pick")}
          </button>
          {!done && (
            <button type="button" className="secondary" onClick={onClose} disabled={busy}>
              {t("cancel")}
            </button>
          )}
        </div>
      </form>
    </div>
  );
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
  const { t } = useI18n();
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
            {submitLabel || t("ok")}
          </button>
          <button type="button" className="secondary" onClick={onClose}>
            {t("cancel")}
          </button>
        </div>
      </form>
    </div>
  );
}

function NewPostDialog({
  categories,
  defaultCategory,
  sharedCategory,
  onClose,
  onCreate,
}: {
  categories: string[];
  defaultCategory: string;
  /** สร้างในหมวดที่คนอื่นแชร์มา เปลี่ยนหมวดไม่ได้ */
  sharedCategory?: SharedCategory;
  onClose: () => void;
  onCreate: (title: string, category: string) => Promise<void>;
}) {
  const [title, setTitle] = useState("");
  const [cat, setCat] = useState(defaultCategory);
  const [busy, setBusy] = useState(false);
  const { t } = useI18n();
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
        <h2>{t("newPost")}</h2>
        <label className="field">
          {t("noteTitle")}
          <input value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
        </label>
        <label className="field">
          {t("categoryField")}
          {sharedCategory ? (
            <input value={`${sharedCategory.name} (${t("share.from", { name: sharedCategory.owner_name })})`} disabled />
          ) : (
            <input list="new-cats" value={cat} onChange={(e) => setCat(e.target.value)} />
          )}
          <datalist id="new-cats">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
        <div className="toolbar">
          <button type="submit" disabled={busy}>
            {t("createNote")}
          </button>
          <button type="button" className="secondary" onClick={onClose}>
            {t("cancel")}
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
  const { t } = useI18n();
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
        <h2>{parentPath ? t("subcatTitle") : t("catTitle")}</h2>
        <label className="field">
          {parentPath ? t("subcatName", { parent: parentPath }) : t("catName")}
          <input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </label>
        <div className="toolbar">
          <button type="submit">{t("create")}</button>
          <button type="button" className="secondary" onClick={onClose}>
            {t("cancel")}
          </button>
        </div>
      </form>
    </div>
  );
}
