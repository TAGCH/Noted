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
    pub ollama: OllamaStatus,
    pub trash_count: usize,
    pub starred_notes: Vec<String>,
    pub starred_categories: Vec<String>,
    #[serde(default)]
    pub category_colors: BTreeMap<String, String>,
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
