use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct FrontMatter {
    pub title: String,
    pub category: String,
    pub tags: Vec<String>,
    pub related: Vec<String>,
    pub updated: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NoteSummary {
    pub path: String,
    pub slug: String,
    pub title: String,
    pub category: String,
    pub tags: Vec<String>,
    pub updated: String,
    pub snippet: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Note {
    pub path: String,
    pub slug: String,
    pub title: String,
    pub category: String,
    pub tags: Vec<String>,
    pub related: Vec<String>,
    pub updated: String,
    pub body: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Category {
    pub name: String,
    pub count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LibraryState {
    pub vault_path: String,
    pub categories: Vec<Category>,
    pub notes: Vec<NoteSummary>,
    pub trash_count: usize,
    pub starred_notes: Vec<String>,
    pub starred_categories: Vec<String>,
    #[serde(default)]
    pub category_colors: BTreeMap<String, String>,
    /// โน้ตที่โปรไฟล์อื่นแชร์มาให้
    pub shared_notes: Vec<SharedSummary>,
    /// หมวดที่โปรไฟล์อื่นแชร์มาให้ทั้งหมวด
    pub shared_categories: Vec<SharedCategory>,
    /// โน้ตและหมวดของฉันที่แชร์อยู่ -> ผู้รับกับสิทธิ์
    pub shares: crate::space::Shares,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SharedSummary {
    #[serde(flatten)]
    pub note: NoteSummary,
    pub owner_name: String,
    pub can_edit: bool,
    pub can_export: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SharedCategory {
    /// shared://<เจ้าของ>/<หมวด>
    pub path: String,
    pub name: String,
    pub owner_name: String,
    pub can_edit: bool,
    pub can_export: bool,
}

impl From<&Note> for NoteSummary {
    fn from(note: &Note) -> Self {
        Self {
            path: note.path.clone(),
            slug: note.slug.clone(),
            title: note.title.clone(),
            category: note.category.clone(),
            tags: note.tags.clone(),
            updated: note.updated.clone(),
            snippet: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OllamaStatus {
    pub reachable: bool,
    pub chat_model: Option<String>,
    pub embed_model: Option<String>,
    pub models: Vec<String>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SearchHit {
    pub path: String,
    pub slug: String,
    pub title: String,
    pub category: String,
    pub tags: Vec<String>,
    pub snippet: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AskResult {
    pub answer: String,
    pub related: Vec<NoteSummary>,
    pub ollama_ok: bool,
    pub used_embeddings: bool,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatTurn {
    pub role: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SaveNoteInput {
    pub path: Option<String>,
    pub title: String,
    pub category: String,
    pub tags: Vec<String>,
    pub related: Vec<String>,
    pub body: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct AppConfig {
    pub vault_path: Option<String>,
    pub chat_model: Option<String>,
    pub embed_model: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AttachImageBytes {
    pub category: String,
    pub note_path: Option<String>,
    pub filename: String,
    pub mime: String,
    pub data_base64: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AttachedImage {
    pub markdown: String,
    pub rel_src: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrashItem {
    pub id: String,
    pub kind: String,
    pub title: String,
    pub original_path: String,
    pub deleted_at: String,
    pub expires_at: String,
    pub note_count: usize,
}
