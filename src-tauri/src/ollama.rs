use crate::db::{self, StoredEmbedding};
use crate::models::{Note, NoteSummary, OllamaStatus};
use serde::Deserialize;
use crate::space::SharedNote;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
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
struct ChatApiResponse {
    message: Option<ChatApiMessage>,
}

#[derive(Deserialize)]
struct ChatApiMessage {
    content: Option<String>,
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
    let chat = pick_chat_model(&models, preferred_chat);
    let embed = pick_model(&models, preferred_embed, &["nomic-embed-text", "bge-m3", "mxbai-embed"]);
    let message = if chat.is_none() {
        "เจอ Ollama แล้ว แต่ยังไม่มีโมเดลคุย — ไปที่แท็บ โมเดล AI เพื่อติดตั้ง".into()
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

fn pick_chat_model(models: &[String], preferred: Option<&str>) -> Option<String> {
    pick_model(
        models,
        preferred,
        &["qwen2.5", "llama3.2", "llama3.1", "llama3", "mistral", "phi", "gemma"],
    )
}

fn pick_model(models: &[String], preferred: Option<&str>, hints: &[&str]) -> Option<String> {
    if let Some(pref) = preferred {
        if let Some(found) = models.iter().find(|m| *m == pref).cloned() {
            return Some(found);
        }
        if let Some(found) = models.iter().find(|m| m.starts_with(&format!("{pref}:"))).cloned() {
            return Some(found);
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
        // พอร์ตในเครื่องต่อได้ทันที ถ้า Ollama ปิดอยู่ Windows จะลองซ้ำราว 2 วินาที
        .connect_timeout(Duration::from_millis(500))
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

pub async fn chat(model: &str, messages: &[serde_json::Value]) -> Result<String, String> {
    let client = client();
    let payload = serde_json::json!({
        "model": model,
        "messages": messages,
        "stream": false,
        "options": { "temperature": 0.1 }
    });
    let res = client
        .post(format!("{OLLAMA}/api/chat"))
        .json(&payload)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let body: ChatApiResponse = res.json().await.map_err(|e| e.to_string())?;
    Ok(body
        .message
        .and_then(|m| m.content)
        .unwrap_or_default()
        .trim()
        .to_string())
}

pub async fn answer_in_thai(
    model: &str,
    system: &str,
    user_query: &str,
) -> Result<String, String> {
    let messages = vec![
        serde_json::json!({ "role": "system", "content": system }),
        serde_json::json!({
            "role": "user",
            "content": format!(
                "{user_query}\n\nReply in Thai only. Do not use Chinese. Technical English terms are allowed."
            )
        }),
    ];
    chat(model, &messages).await
}

static INDEXING: AtomicBool = AtomicBool::new(false);

/// ทำดัชนีความหมายเบื้องหลัง ทีละงาน ที่ตกค้างแชทจะทำต่อก่อนตอบ
pub fn index_in_background(vault: PathBuf, model: String) {
    if INDEXING.swap(true, Ordering::SeqCst) {
        return;
    }
    tauri::async_runtime::spawn(async move {
        let _ = index_embeddings(&vault, &model).await;
        INDEXING.store(false, Ordering::SeqCst);
    });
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
                // ระหว่างรอโมเดล โน้ตอาจถูกแก้หรือลบไปแล้ว
                if db::note_mtime(&conn, &path)? != Some(mtime) {
                    continue;
                }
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

fn expand_terms(terms: &[String]) -> Vec<String> {
    const SYN: &[(&str, &[&str])] = &[
        ("รหัสผ่าน", &["password", "พาสเวิร์ด"]),
        ("password", &["รหัสผ่าน", "พาสเวิร์ด"]),
        ("ไวไฟ", &["wifi", "wi-fi"]),
        ("wifi", &["wi-fi", "ไวไฟ"]),
        ("wi-fi", &["wifi", "ไวไฟ"]),
        ("อีเมล", &["email", "e-mail"]),
        ("email", &["อีเมล", "e-mail"]),
        ("ประชุม", &["meeting"]),
        ("meeting", &["ประชุม"]),
        ("นัด", &["นัดหมาย", "appointment"]),
        ("appointment", &["นัด", "นัดหมาย"]),
        ("เบอร์", &["เบอร์โทร", "โทรศัพท์", "phone"]),
        ("phone", &["เบอร์", "โทรศัพท์"]),
        ("ลิงก์", &["link", "url"]),
        ("link", &["ลิงก์", "url"]),
        ("สูตร", &["recipe"]),
        ("recipe", &["สูตร"]),
    ];
    let mut out = terms.to_vec();
    let mut seen: std::collections::HashSet<String> =
        terms.iter().map(|t| t.to_lowercase()).collect();
    for term in terms {
        let key = term.to_lowercase();
        for (src, extras) in SYN {
            if key == *src {
                for extra in *extras {
                    if seen.insert((*extra).to_string()) {
                        out.push((*extra).to_string());
                    }
                }
            }
        }
    }
    out
}

pub async fn retrieve(
    vault: &Path,
    shared: &[SharedNote],
    shared_vectors: Vec<StoredEmbedding>,
    query: &str,
    embed_model: Option<&str>,
) -> Result<(Vec<NoteSummary>, bool), String> {
    let terms = expand_terms(&db::query_terms(query));
    let mut ranked: Vec<(f32, String)> = Vec::new();
    {
        let mut sources = vec![db::open_db(vault)?];
        if !shared.is_empty() {
            sources.push(db::memory_db(shared.iter().map(|s| &s.note))?);
        }
        for conn in &sources {
            for (i, hit) in db::search_notes(conn, query)?.iter().take(12).enumerate() {
                ranked.push((2.4 - (i as f32 * 0.08), hit.path.clone()));
            }
            for (i, (score, path)) in db::rank_notes_by_terms(conn, &terms)?.into_iter().take(12).enumerate() {
                ranked.push((score + 1.5 - (i as f32 * 0.05), path));
            }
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
                .chain(shared_vectors)
                .map(|e| (cosine(&qvec, &e.vector), e.path))
                .collect();
            scored.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
            let min_keep = if ranked.is_empty() { 0.08 } else { 0.22 };
            for (i, (score, path)) in scored.into_iter().take(8).enumerate() {
                if score < min_keep && i >= 2 {
                    continue;
                }
                if score < 0.12 {
                    continue;
                }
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
        if let Some(item) = shared.iter().find(|s| s.note.path == path) {
            related.push(NoteSummary::from(&item.note));
        } else if let Some(note) = db::get_note(&conn, &path)? {
            related.push(NoteSummary::from(&note));
        }
        if related.len() >= 5 {
            break;
        }
    }
    Ok((related, used_embeddings))
}

pub fn build_system_prompt(notes: &[Note]) -> String {
    let mut ctx = String::new();
    if notes.is_empty() {
        ctx.push_str("(ยังไม่พบโน้ตที่ตรงกับคำถามในคลัง)\n");
    } else {
        for note in notes {
            let mut body = note.body.clone();
            if body.chars().count() > 4500 {
                body = body.chars().take(4500).collect();
            }
            ctx.push_str(&format!(
                "### {} (หมวด: {}, ไฟล์: {})\n{}\n\n",
                note.title, note.category, note.path, body
            ));
        }
    }
    format!(
        "คุณเป็นผู้ช่วยในแอปจดโน้ต Noted หน้าที่คือตอบคำถามเจ้าของโน้ตจากสิ่งที่เขาจดไว้\n\
Language rule (must follow): Reply in Thai only. Never reply in Chinese. Never use CJK ideographs.\n\
ชื่อเฉพาะและศัพท์ภาษาอังกฤษที่อยู่ในโน้ตใช้ตามเดิมได้\n\
คุยต่อเนื่องได้ ถามกลับได้ถ้าข้อมูลไม่พอ\n\
ใช้เฉพาะโน้ตด้านล่าง ห้ามแต่งข้อมูลที่ไม่มีในโน้ต\n\
ตัวเลข วันที่ ชื่อ และรหัส ให้คัดลอกตามโน้ตทุกตัวอักษร\n\
ถ้าในโน้ตไม่มีคำตอบ ให้บอกตรงๆ และชี้โน้ตที่ใกล้เคียงถ้ามี\n\
ท้ายคำตอบลิสต์ชื่อโน้ตที่ใช้ เป็นภาษาไทย\n\n\
โน้ตที่ค้นเจอครั้งนี้:\n{ctx}"
    )
}
