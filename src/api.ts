import { invoke } from "@tauri-apps/api/core";
import { getLang } from "./i18n";
import type {
  AiModelBoard,
  AskResult,
  AttachedImage,
  AuthStatus,
  AuthUser,
  LoginAccount,
  LoginDirectory,
  ChatTurn,
  LibraryState,
  LoginResult,
  Note,
  SaveNoteInput,
  SearchHit,
  TrashItem,
  TrashedAccount,
  ExportNoteResult,
  NoteExportFormat,
  TransferResult,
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
  aiModelBoard: () => invoke<AiModelBoard>("ai_model_board"),
  setAiModel: (id: string) => invoke<string>("set_ai_model", { id }),
  pullAiModel: (id: string) => invoke<string>("pull_ai_model", { id }),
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
  setCategoryColor: (name: string, color?: string | null) =>
    invoke<string>("set_category_color", { name, color: color ?? null }),
  authStatus: (token?: string | null) =>
    invoke<AuthStatus>("auth_status", { token: token ?? null }),
  setupAdmin: (username: string, displayName: string, password: string) =>
    invoke<LoginResult>("setup_admin", {
      username,
      displayName,
      display_name: displayName,
      password,
    }),
  login: (username: string, password: string) => invoke<LoginResult>("login", { username, password }),
  listLoginAccounts: () => invoke<LoginDirectory>("list_login_accounts"),
  updateLoginAccount: (accountId: string, displayName: string, password: string) =>
    invoke<LoginAccount>("update_login_account", {
      accountId,
      account_id: accountId,
      displayName,
      display_name: displayName,
      password,
    }),
  trashLoginAccount: (accountId: string, password: string) =>
    invoke<void>("trash_login_account", {
      accountId,
      account_id: accountId,
      password,
    }),
  listTrashedAccounts: () => invoke<TrashedAccount[]>("list_trashed_accounts"),
  restoreTrashedAccount: (accountId: string) =>
    invoke<LoginAccount>("restore_trashed_account", {
      accountId,
      account_id: accountId,
    }),
  purgeTrashedAccount: (accountId: string) =>
    invoke<void>("purge_trashed_account", {
      accountId,
      account_id: accountId,
    }),
  emptyAccountTrash: () => invoke<number>("empty_account_trash"),
  bootstrapImportProfile: () =>
    invoke<TransferResult>("bootstrap_import_profile", { lang: getLang() }),
  setPasswordRequired: (token: string, required: boolean) =>
    invoke<boolean>("set_password_required", { token, required }),
  exportNote: (input: {
    path: string;
    format: NoteExportFormat;
    title: string;
    category: string;
    tags: string[];
    related: string[];
    updated: string;
    body: string;
  }) => invoke<ExportNoteResult>("export_note", { input: { ...input, lang: getLang() } }),
  exportContent: (token: string) => invoke<TransferResult>("export_content", { token, lang: getLang() }),
  exportProfile: (token: string) => invoke<TransferResult>("export_profile", { token, lang: getLang() }),
  importTransfer: (token: string) => invoke<TransferResult>("import_transfer", { token, lang: getLang() }),
  logout: (token: string) => invoke<void>("logout", { token }),
  listUsers: (token: string) => invoke<AuthUser[]>("list_users", { token }),
  createUser: (
    token: string,
    input: { username: string; displayName: string; password: string; role: string }
  ) =>
    invoke<AuthUser>("create_user", {
      token,
      username: input.username,
      displayName: input.displayName,
      display_name: input.displayName,
      password: input.password,
      role: input.role,
    }),
  setUserDisabled: (token: string, userId: string, disabled: boolean) =>
    invoke<AuthUser>("set_user_disabled", {
      token,
      userId,
      user_id: userId,
      disabled,
    }),
  changePassword: (
    token: string,
    input: { userId?: string | null; currentPassword?: string | null; newPassword: string }
  ) =>
    invoke<void>("change_password", {
      token,
      userId: input.userId ?? null,
      user_id: input.userId ?? null,
      currentPassword: input.currentPassword ?? null,
      current_password: input.currentPassword ?? null,
      newPassword: input.newPassword,
      new_password: input.newPassword,
    }),
  setUserExtensions: (token: string, enabledExtensions: string[], userId?: string | null) =>
    invoke<AuthUser>("set_user_extensions", {
      token,
      userId: userId ?? null,
      user_id: userId ?? null,
      enabledExtensions,
      enabled_extensions: enabledExtensions,
    }),
};
