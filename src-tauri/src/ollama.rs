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
        "เจอ Ollama แล้ว แต่ยังไม่มีโมเดลคุย (ปิด Qwen ไว้) — ลอง `ollama pull llama3.2:3b`".into()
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

fn is_qwen(name: &str) -> bool {
    name.to_lowercase().contains("qwen")
}

fn pick_chat_model(models: &[String], preferred: Option<&str>) -> Option<String> {
    pick_model(
        models,
        preferred.filter(|name| !is_qwen(name)),
        &["llama3.2", "llama3.1", "llama3", "mistral", "phi", "gemma"],
    )
    .filter(|name| !is_qwen(name))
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
        if let Some(found) = models
            .iter()
            .find(|m| !is_qwen(m) && (m.starts_with(hint) || m.contains(hint)))
        {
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

fn expand_terms(terms: &[String]) -> Vec<String> {
    const SYN: &[(&str, &[&str])] = &[
        ("ชำระ", &["ชำระเงิน", "จ่ายเงิน", "โอนเงิน", "สลิป", "invoice", "payment", "billing", "pay"]),
        ("จ่าย", &["ชำระ", "โอน"]),
        ("invoice", &["ชำระ", "บิล", "ใบแจ้งหนี้"]),
        ("payment", &["ชำระ", "โอน"]),
        ("billing", &["ชำระ", "บิล"]),
        ("dns", &["ดีเอ็นเอส", "เนมเซิร์ฟเวอร์", "nameserver"]),
        ("ssl", &["ใบรับรอง", "https"]),
        ("email", &["อีเมล", "เมล"]),
        ("อีเมล", &["email", "mail"]),
        ("โดเมน", &["domain"]),
        ("domain", &["โดเมน"]),
        ("wordpress", &["เวิร์ดเพรส", "wp-admin"]),
        ("เวิร์ดเพรส", &["wordpress", "wp-admin"]),
        ("โฮสติ้ง", &["hosting"]),
        ("hosting", &["โฮสติ้ง"]),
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

fn topic_markers(query: &str) -> Vec<&'static str> {
    let q = query.to_lowercase();
    let groups: &[(&[&str], &[&str])] = &[
        (
            &["wordpress", "เวิร์ดเพรส", "wp-admin"],
            &["wordpress", "เวิร์ดเพรส", "wp-admin"],
        ),
        (
            &["invoice", "ชำระ", "สลิป", "billing", "payment"],
            &["invoice", "ชำระ", "สลิป", "billing", "payment", "ใบแจ้งหนี้"],
        ),
        (&["โดเมน", "domain"], &["โดเมน", "domain"]),
        (&["อีเมล", "email", "เมลเด้ง", "spf", "dkim"], &["อีเมล", "email", "spf", "dkim", "เมล"]),
        (&["ssl", "https", "ใบรับรอง"], &["ssl", "https", "ใบรับรอง"]),
        (&["โฮสติ้ง", "hosting"], &["โฮสติ้ง", "hosting"]),
        (&["vps"], &["vps"]),
        (&["dns", "ดีเอ็นเอส", "เนมเซิร์ฟเวอร์"], &["dns", "ดีเอ็นเอส", "เนมเซิร์ฟเวอร์", "nameserver"]),
        (&["template", "เทมเพลต"], &["template", "เทมเพลต"]),
    ];
    let mut markers = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for (needles, note_marks) in groups {
        if needles.iter().any(|n| q.contains(&n.to_lowercase())) {
            for m in *note_marks {
                if seen.insert(*m) {
                    markers.push(*m);
                }
            }
        }
    }
    markers
}

fn note_matches_markers(note: &Note, markers: &[&str]) -> bool {
    if markers.is_empty() {
        return true;
    }
    let hay = format!(
        "{} {} {} {} {}",
        note.title,
        note.category,
        note.tags.join(" "),
        note.path,
        note.body.chars().take(2000).collect::<String>()
    )
    .to_lowercase();
    markers.iter().any(|m| hay.contains(&m.to_lowercase()))
}

pub async fn retrieve(
    vault: &Path,
    query: &str,
    embed_model: Option<&str>,
) -> Result<(Vec<NoteSummary>, bool), String> {
    let terms = expand_terms(&db::query_terms(query));
    let markers = topic_markers(query);
    let mut ranked: Vec<(f32, String)> = Vec::new();
    {
        let conn = db::open_db(vault)?;
        let fts = db::search_notes(&conn, query)?;
        for (i, hit) in fts.iter().take(12).enumerate() {
            ranked.push((2.4 - (i as f32 * 0.08), hit.path.clone()));
        }
        let lexical = db::rank_notes_by_terms(&conn, &terms)?;
        for (i, (score, path)) in lexical.into_iter().take(12).enumerate() {
            ranked.push((score + 1.5 - (i as f32 * 0.05), path));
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
        if let Some(note) = db::get_note(&conn, &path)? {
            if !note_matches_markers(&note, &markers) {
                continue;
            }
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

pub fn build_system_prompt(notes: &[Note]) -> String {
    let mut ctx = String::new();
    if notes.is_empty() {
        ctx.push_str("(ยังไม่พบบทความที่ตรงกับคำถามในคลัง)\n");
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
        "คุณเป็นผู้ช่วย Technical Support ของคลังคู่มือ SupportKB (Domain, DNS, Email, SSL, Hosting, WordPress)\n\
Language rule (must follow): Reply in Thai only. Never reply in Chinese. Never use CJK ideographs.\n\
ศัพท์เทคนิคภาษาอังกฤษใช้ได้ เช่น DNS, SPF, SSL, invoice, template\n\
คุยต่อเนื่องได้ ถามกลับได้ถ้าข้อมูลไม่พอ\n\
ใช้เฉพาะคลังด้านล่าง ห้ามแต่งขั้นตอนที่ไม่มีในคลัง\n\
ถ้าคลังไม่ครอบคลุม ให้บอกตรงๆ และชี้บทความที่ใกล้เคียงถ้ามี\n\
ท้ายคำตอบลิสต์ชื่อบทความที่ใช้ เป็นภาษาไทย\n\n\
คลังความรู้ที่ดึงมาครั้งนี้:\n{ctx}"
    )
}
