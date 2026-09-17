import { invoke } from "@tauri-apps/api/core";
import type {
  AskResult,
  AttachedImage,
  ChatTurn,
  LibraryState,
  Note,
  SaveNoteInput,
  SearchHit,
  TrashItem,
} from "./types";

export const api = {
  loadLibrary: () => invoke<LibraryState>("load_library"),
  pickVault: () => invoke<LibraryState>("pick_vault"),
  getNote: (path: string) => invoke<Note>("get_note", { path }),
  saveNote: (input: SaveNoteInput) => invoke<Note>("save_note", { input }),
  deleteNote: (path: string) => invoke<void>("delete_note", { path }),
  createCategory: (name: string) => invoke<string>("create_category", { name }),
  deleteCategory: (name: string) => invoke<void>("delete_category", { name }),
  searchNotes: (query: string) => invoke<SearchHit[]>("search_notes", { query }),
  supportTemplate: () => invoke<string>("support_template"),
  seedExamples: () => invoke<LibraryState>("seed_examples"),
  askCase: (query: string) => invoke<AskResult>("ask_case", { query }),
  chatCase: (messages: ChatTurn[]) => invoke<AskResult>("chat_case", { messages }),
  pickAttachImage: (category: string, notePath?: string | null) =>
    invoke<AttachedImage | null>("pick_attach_image", {
      category,
      notePath: notePath ?? null,
      note_path: notePath ?? null,
    }),
  attachImageBytes: (input: {
    category: string;
    notePath?: string | null;
    filename: string;
    mime: string;
    dataBase64: string;
  }) =>
    invoke<AttachedImage>("attach_image_bytes", {
      input: {
        category: input.category,
        note_path: input.notePath ?? null,
        filename: input.filename,
        mime: input.mime,
        data_base64: input.dataBase64,
      },
    }),
  readNoteImage: (notePath: string, src: string) =>
    invoke<string>("read_note_image", { notePath, note_path: notePath, src }),
  listTrash: () => invoke<TrashItem[]>("list_trash"),
  restoreTrash: (id: string) => invoke<void>("restore_trash", { id }),
  emptyTrash: () => invoke<number>("empty_trash"),
  purgeTrashItem: (id: string) => invoke<void>("purge_trash_item", { id }),
  renameCategory: (from: string, name: string) =>
    invoke<string>("rename_category", { from, name }),
  moveCategory: (from: string, newParent: string) =>
    invoke<string>("move_category", { from, newParent, new_parent: newParent }),
  renameNote: (path: string, title: string) => invoke<Note>("rename_note", { path, title }),
  moveNote: (path: string, category: string) => invoke<Note>("move_note", { path, category }),
  toggleStarNote: (path: string) => invoke<boolean>("toggle_star_note", { path }),
  toggleStarCategory: (name: string) => invoke<boolean>("toggle_star_category", { name }),
};
