use crate::db::{self, StoredEmbedding};
use crate::models::{Note, NoteSummary, OllamaStatus};
use serde::Deserialize;
use std::path::Path;
use std::time::Duration;

const OLLAMA: &str = "http://127.0.0.1:11434";

#[derive(Deserialize)]
struct TagsResponse {
    models: Option<Vec<TagModel>>,
}

#[derive(Deserialize)]
struct TagModel {
    name: String,
}

#[derive(Deserialize)]
struct EmbedResponse {
    embeddings: Option<Vec<Vec<f32>>>,
    embedding: Option<Vec<f32>>,
}

#[derive(Deserialize)]
struct GenerateResponse {
    response: Option<String>,
}

pub async fn status(preferred_chat: Option<&str>, preferred_embed: Option<&str>) -> OllamaStatus {
    let client = client();
    let Ok(res) = client.get(format!("{OLLAMA}/api/tags")).send().await else {
        return OllamaStatus {
            reachable: false,
            chat_model: None,
            embed_model: None,
            models: vec![],
            message: "ยังเชื่อม Ollama ไม่ได้ — ติดตั้งแล้วเปิดแอป Ollama ทิ้งไว้ (พอร์ต 11434)".into(),
        };
    };
    let Ok(body) = res.json::<TagsResponse>().await else {
        return OllamaStatus {
            reachable: false,
            chat_model: None,
            embed_model: None,
            models: vec![],
            message: "Ollama ตอบกลับมาแต่ อ่านรายการโมเดลไม่สำเร็จ".into(),
        };
    };
    let models: Vec<String> = body
        .models
        .unwrap_or_default()
        .into_iter()
        .map(|m| m.name)
        .collect();
    let chat = pick_model(&models, preferred_chat, &["qwen2.5", "llama3.2", "llama3.1", "llama3", "mistral", "phi"]);
    let embed = pick_model(&models, preferred_embed, &["nomic-embed-text", "bge-m3", "mxbai-embed"]);
    let message = if chat.is_none() {
        "เจอ Ollama แล้ว แต่ยังไม่มีโมเดลคุย — ลอง `ollama pull qwen2.5:7b`".into()
    } else if embed.is_none() {
        "มีโมเดลคุยแล้ว ค้นแบบ AI จะแม่นขึ้นถ้า `ollama pull nomic-embed-text`".into()
    } else {
        "Ollama พร้อมใช้งาน".into()
    };
    OllamaStatus {
        reachable: true,
        chat_model: chat,
        embed_model: embed,
        models,
        message,
    }
}

fn pick_model(models: &[String], preferred: Option<&str>, hints: &[&str]) -> Option<String> {
    if let Some(pref) = preferred {
        if models.iter().any(|m| m == pref || m.starts_with(&format!("{pref}:"))) {
            return models.iter().find(|m| *m == pref).cloned().or_else(|| {
                models
                    .iter()
                    .find(|m| m.starts_with(&format!("{pref}:")))
                    .cloned()
            });
        }
    }
    for hint in hints {
        if let Some(found) = models.iter().find(|m| m.starts_with(hint) || m.contains(hint)) {
            return Some(found.clone());
        }
    }
    None
}

fn client() -> reqwest::Client {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(120))
        .build()
        .expect("http client")
}

pub async fn embed_text(model: &str, text: &str) -> Result<Vec<f32>, String> {
    let client = client();
    let payload = serde_json::json!({ "model": model, "input": text });
    if let Ok(res) = client.post(format!("{OLLAMA}/api/embed")).json(&payload).send().await {
        if let Ok(body) = res.json::<EmbedResponse>().await {
            if let Some(mut batches) = body.embeddings {
                if let Some(first) = batches.pop() {
                    if !first.is_empty() {
                        return Ok(first);
                    }
                }
            }
        }
    }
    let payload = serde_json::json!({ "model": model, "prompt": text });
    let res = client
        .post(format!("{OLLAMA}/api/embeddings"))
        .json(&payload)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let body: EmbedResponse = res.json().await.map_err(|e| e.to_string())?;
    if let Some(vec) = body.embedding {
        return Ok(vec);
    }
    Err("embedding ว่าง".into())
}

pub async fn generate(model: &str, prompt: &str) -> Result<String, String> {
    let client = client();
    let payload = serde_json::json!({
        "model": model,
        "prompt": prompt,
        "stream": false,
        "options": { "temperature": 0.2 }
    });
    let res = client
        .post(format!("{OLLAMA}/api/generate"))
        .json(&payload)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let body: GenerateResponse = res.json().await.map_err(|e| e.to_string())?;
    Ok(body.response.unwrap_or_default().trim().to_string())
}

pub async fn index_embeddings(vault: &Path, model: &str) -> Result<usize, String> {
    let pending: Vec<(String, i64, String)> = {
        let conn = db::open_db(vault)?;
        let notes = db::list_summaries(&conn, None)?;
        let mut pending = Vec::new();
        for summary in notes {
            let mtime = db::get_mtime_for_path(&conn, &summary.path)?;
            if db::embedding_mtime(&conn, &summary.path)?.unwrap_or(-1) == mtime {
                continue;
            }
            if let Some(note) = db::get_note(&conn, &summary.path)? {
                pending.push((note.path.clone(), mtime, embed_input(&note)));
            }
        }
        pending
    };
    let mut updated = 0usize;
    for (path, mtime, text) in pending {
        match embed_text(model, &text).await {
            Ok(vec) => {
                let conn = db::open_db(vault)?;
                db::upsert_embedding(&conn, &path, mtime, &vec)?;
                updated += 1;
            }
            Err(_) => break,
        }
    }
    Ok(updated)
}

fn embed_input(note: &Note) -> String {
    let mut text = format!("{} {}\n{}", note.title, note.tags.join(" "), note.body);
    if text.chars().count() > 6000 {
        text = text.chars().take(6000).collect();
    }
    text
}

pub fn cosine(a: &[f32], b: &[f32]) -> f32 {
    let n = a.len().min(b.len());
    if n == 0 {
        return 0.0;
    }
    let mut dot = 0.0;
    let mut na = 0.0;
    let mut nb = 0.0;
    for i in 0..n {
        dot += a[i] * b[i];
        na += a[i] * a[i];
        nb += b[i] * b[i];
    }
    if na == 0.0 || nb == 0.0 {
        0.0
    } else {
        dot / (na.sqrt() * nb.sqrt())
    }
}

pub async fn retrieve(
    vault: &Path,
    query: &str,
    embed_model: Option<&str>,
) -> Result<(Vec<NoteSummary>, bool), String> {
    let mut ranked: Vec<(f32, String)> = Vec::new();
    {
        let conn = db::open_db(vault)?;
        let fts = db::search_notes(&conn, query)?;
        for (i, hit) in fts.iter().take(10).enumerate() {
            ranked.push((1.2 - (i as f32 * 0.05), hit.path.clone()));
        }
    }

    let mut used_embeddings = false;
    if let Some(model) = embed_model {
        if let Ok(qvec) = embed_text(model, query).await {
            used_embeddings = true;
            let stored: Vec<StoredEmbedding> = {
                let conn = db::open_db(vault)?;
                db::all_embeddings(&conn)?
            };
            let mut scored: Vec<(f32, String)> = stored
                .into_iter()
                .map(|e| (cosine(&qvec, &e.vector), e.path))
                .filter(|(s, _)| *s > 0.25)
                .collect();
            scored.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
            for (score, path) in scored.into_iter().take(10) {
                ranked.push((score + 0.15, path));
            }
        }
    }

    ranked.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
    let conn = db::open_db(vault)?;
    let mut seen = std::collections::HashSet::new();
    let mut related = Vec::new();
    for (_, path) in ranked {
        if !seen.insert(path.clone()) {
            continue;
        }
        if let Some(note) = db::get_note(&conn, &path)? {
            related.push(NoteSummary {
                path: note.path,
                slug: note.slug,
                title: note.title,
                category: note.category,
                tags: note.tags,
                updated: note.updated,
                snippet: None,
            });
        }
        if related.len() >= 5 {
            break;
        }
    }
    Ok((related, used_embeddings))
}

pub fn build_prompt(query: &str, notes: &[Note]) -> String {
    let mut ctx = String::new();
    for note in notes {
        ctx.push_str(&format!(
            "### {} (หมวด: {}, ไฟล์: {})\n{}\n\n",
            note.title, note.category, note.path, note.body
        ));
    }
    format!(
        "คุณเป็นผู้ช่วย Technical Support ด้าน Domain, DNS, Email, SSL, Hosting และ WordPress\n\
ตอบจากคลังความรู้ด้านล่างเท่านั้น ห้ามแต่งขั้นตอนที่ไม่มีในคลัง\n\
ถ้าข้อมูลไม่พอ ให้บอกตรงๆ ว่าคู่มือยังไม่มี และชี้บทความที่ใกล้เคียง\n\
ตอบภาษาไทย กระชับ เป็นขั้นตอน\n\
ท้ายคำตอบให้ลิสต์ชื่อบทความที่ใช้\n\n\
คลังความรู้:\n{ctx}\nเคส/คำค้น:\n{query}\n"
    )
}
