export type NoteSummary = {
  path: string;
  slug: string;
  title: string;
  category: string;
  tags: string[];
  updated: string;
  snippet?: string | null;
};

export type Note = {
  path: string;
  slug: string;
  title: string;
  category: string;
  tags: string[];
  related: string[];
  updated: string;
  body: string;
};

export type Category = {
  name: string;
  count: number;
};

export type OllamaStatus = {
  reachable: boolean;
  chat_model: string | null;
  embed_model: string | null;
  models: string[];
  message: string;
};

export type MachineSpec = {
  ram_gb: number;
  available_ram_gb: number;
  cpu_cores: number;
  checked: boolean;
};

export type AiModelCard = {
  id: string;
  kind: "chat" | "embed" | string;
  params: string;
  min_ram_gb: number;
  size_gb: number;
  installed: boolean;
  active: boolean;
  verdict: "ok" | "tight" | "no" | "unknown" | string;
  verdict_reason: string;
};

export type AiModelBoard = {
  machine: MachineSpec;
  ollama_ok: boolean;
  ollama_message: string;
  active_chat: string | null;
  active_embed: string | null;
  models: AiModelCard[];
};

export type LibraryState = {
  vault_path: string;
  categories: Category[];
  notes: NoteSummary[];
  trash_count: number;
  starred_notes: string[];
  starred_categories: string[];
  category_colors: Record<string, string>;
  shared_notes: SharedNote[];
  shared_categories: SharedCategory[];
  shares: Shares;
};

/** มีชื่ออยู่ในรายการแปลว่าอ่านได้ ที่เหลือคือสิทธิ์เพิ่ม */
export type Grant = { edit: boolean; export: boolean };

/** โน้ตหรือหมวดของฉัน -> รหัสบัญชี -> สิทธิ์ */
export type Shares = Record<string, Record<string, Grant>>;

type SharedAccess = { owner_name: string; can_edit: boolean; can_export: boolean };
export type SharedNote = NoteSummary & SharedAccess;
/** path เป็นแบบ shared://<เจ้าของ>/<หมวด> */
export type SharedCategory = { path: string; name: string } & SharedAccess;

export type SearchHit = {
  path: string;
  slug: string;
  title: string;
  category: string;
  tags: string[];
  snippet: string;
};

export type AskResult = {
  answer: string;
  related: NoteSummary[];
  ollama_ok: boolean;
  used_embeddings: boolean;
  error: string | null;
};

export type ChatTurn = {
  role: "user" | "assistant";
  content: string;
};

export type SaveNoteInput = {
  path?: string | null;
  title: string;
  category: string;
  tags: string[];
  related: string[];
  body: string;
};

export type AttachedImage = {
  markdown: string;
  rel_src: string;
};

export type TrashItem = {
  id: string;
  kind: string;
  title: string;
  original_path: string;
  deleted_at: string;
  expires_at: string;
  note_count: number;
};

export type LoginDirectory = {
  password_required: boolean;
  accounts: LoginAccount[];
};

export type LoginAccount = {
  id: string;
  username: string;
  display_name: string;
  role: "admin" | "agent" | string;
  disabled: boolean;
};

export type TrashedAccount = {
  id: string;
  username: string;
  display_name: string;
  role: "admin" | "agent" | string;
  deleted_at: string;
  expires_at: string;
};

export type AuthUser = {
  id: string;
  username: string;
  display_name: string;
  role: "admin" | "agent" | string;
  enabled_extensions: string[];
  disabled: boolean;
  created_at: string;
};

export type AuthStatus = {
  needs_setup: boolean;
  user: AuthUser | null;
};

export type ExportNoteResult = {
  cancelled: boolean;
  message: string;
};

export type NoteExportFormat = "pdf" | "jpg" | "png" | "md" | "html" | "doc";

export type TransferResult = {
  cancelled: boolean;
  message: string;
  kind: string;
  still_signed_in: boolean;
  user: AuthUser | null;
};

export type LoginResult = {
  token: string;
  user: AuthUser;
};

export type DeletionPlan = {
  is_admin: boolean;
  last_admin: boolean;
  members: LoginAccount[];
  successors: LoginAccount[];
  own_notes: number;
  member_notes: number;
  confirm_text: string;
};
