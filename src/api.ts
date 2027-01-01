import { invoke } from "@tauri-apps/api/core";
import { TOKEN_KEY } from "./session";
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
  DeletionPlan,
  LibraryState,
  LoginResult,
  Note,
  SaveNoteInput,
  SearchHit,
  TrashItem,
  TrashedAccount,
  ExportNoteResult,
  Grant,
  NoteExportFormat,
  OllamaStatus,
  TransferResult,
} from "./types";

/** คำสั่งที่แตะโน้ต แนบ token ให้หลังบ้านรู้ว่าเป็นคลังของใคร */
function asMe<T>(command: string, args: Record<string, unknown> = {}) {
  return invoke<T>(command, { ...args, token: sessionStorage.getItem(TOKEN_KEY) ?? "" });
}

export const api = {
  loadLibrary: () => asMe<LibraryState>("load_library"),
  ollamaStatus: () => asMe<OllamaStatus>("ollama_status"),
  pickVault: () => asMe<LibraryState>("pick_vault"),
  getNote: (path: string) => asMe<Note>("get_note", { path }),
  saveNote: (input: SaveNoteInput) => asMe<Note>("save_note", { input }),
  deleteNote: (path: string) => asMe<void>("delete_note", { path }),
  createCategory: (name: string) => asMe<string>("create_category", { name }),
  deleteCategory: (name: string) => asMe<void>("delete_category", { name }),
  searchNotes: (query: string) => asMe<SearchHit[]>("search_notes", { query }),
  seedExamples: () => asMe<LibraryState>("seed_examples"),
  aiModelBoard: () => invoke<AiModelBoard>("ai_model_board"),
  setAiModel: (id: string) => invoke<string>("set_ai_model", { id }),
  pullAiModel: (id: string) => invoke<string>("pull_ai_model", { id }),
  askCase: (query: string) => asMe<AskResult>("ask_case", { query }),
  chatCase: (messages: ChatTurn[]) => asMe<AskResult>("chat_case", { messages }),
  pickAttachImage: (category: string, notePath?: string | null) =>
    asMe<AttachedImage | null>("pick_attach_image", {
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
    asMe<AttachedImage>("attach_image_bytes", {
      input: {
        category: input.category,
        note_path: input.notePath ?? null,
        filename: input.filename,
        mime: input.mime,
        data_base64: input.dataBase64,
      },
    }),
  readNoteImage: (notePath: string, src: string) =>
    asMe<string>("read_note_image", { notePath, note_path: notePath, src }),
  listTrash: () => asMe<TrashItem[]>("list_trash"),
  restoreTrash: (id: string) => asMe<void>("restore_trash", { id }),
  emptyTrash: () => asMe<number>("empty_trash"),
  purgeTrashItem: (id: string) => asMe<void>("purge_trash_item", { id }),
  renameCategory: (from: string, name: string) =>
    asMe<string>("rename_category", { from, name }),
  moveCategory: (from: string, newParent: string) =>
    asMe<string>("move_category", { from, newParent, new_parent: newParent }),
  renameNote: (path: string, title: string) => asMe<Note>("rename_note", { path, title }),
  moveNote: (path: string, category: string) => asMe<Note>("move_note", { path, category }),
  toggleStarNote: (path: string) => asMe<boolean>("toggle_star_note", { path }),
  toggleStarCategory: (name: string) => asMe<boolean>("toggle_star_category", { name }),
  setCategoryColor: (name: string, color?: string | null) =>
    asMe<string>("set_category_color", { name, color: color ?? null }),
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
  shareItem: (path: string, grants: Record<string, Grant>) => asMe<void>("share_item", { path, grants }),
  copySharedNote: (path: string) => asMe<Note>("copy_shared_note", { path }),
  deletionPlan: (accountId: string) => invoke<DeletionPlan>("deletion_plan", { accountId }),
  deleteAccount: (input: {
    accountId: string;
    password: string;
    confirm: string;
    successorId: string | null;
    expectedMembers: string[];
  }) => invoke<number>("delete_account", input),
  transferAdmin: (token: string, successorId: string, password: string) =>
    invoke<AuthUser>("transfer_admin", { token, successorId, password }),
  listTrashedAccounts: () => invoke<TrashedAccount[]>("list_trashed_accounts"),
  restoreTrashedAccount: (accountId: string, password: string) =>
    invoke<number>("restore_trashed_account", { accountId, password }),
  purgeTrashedAccount: (accountId: string, password: string) =>
    invoke<void>("purge_trashed_account", { accountId, password }),
  emptyAccountTrash: (password: string) => invoke<number>("empty_account_trash", { password }),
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
  }) => asMe<ExportNoteResult>("export_note", { input: { ...input, lang: getLang() } }),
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
