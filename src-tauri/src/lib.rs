mod ai_models;
mod auth;
mod db;
mod export_note;
mod models;
mod note_parse;
mod ollama;
mod organize;
#[cfg(test)]
mod qa_tests;
mod render;
mod seed;
mod space;
mod trash;
mod transfer;
mod vault;

use export_note::ExportNoteInput;
use models::{
    AskResult, AttachImageBytes, AttachedImage, ChatTurn, LibraryState, Note, NoteSummary,
    SaveNoteInput, SearchHit, SharedSummary, TrashItem,
};
use std::path::PathBuf;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;

/// คลังของคนที่เข้าสู่ระบบ พร้อมตรวจว่าเส้นทางที่ส่งมาอยู่ในคลังนั้นจริง
fn own_vault(app: &AppHandle, state: &auth::AuthState, token: &str, paths: &[&str]) -> Result<PathBuf, String> {
    for path in paths {
        space::check_rel(path)?;
    }
    Ok(auth::open_space(app, state, token)?.vault)
}

fn is_shared(path: &str) -> bool {
    path.starts_with(space::SHARED_PREFIX)
}

#[tauri::command]
async fn load_library(
    app: AppHandle,
    state: State<'_, auth::AuthState>,
    token: String,
) -> Result<LibraryState, String> {
    let auth::Space { root, vault, me, users } = auth::open_space(&app, &state, &token)?;
    vault::ensure_vault_ready(&vault).map_err(|e| format!("เตรียมคลังไม่ได้: {e}"))?;
    let _ = trash::purge_expired(&vault);
    let mut library = vault::state_payload(vault).map_err(|e| format!("โหลดดัชนีไม่ได้: {e}"))?;
    library.shared_notes = space::shared_with(&root, &me.id, &users)
        .iter()
        .map(|item| SharedSummary {
            note: NoteSummary::from(&item.note),
            owner_name: item.owner_name.clone(),
            can_edit: item.grant.edit,
            can_export: item.grant.export,
        })
        .collect();
    library.shared_categories = space::shared_categories(&root, &me.id, &users);
    // โปรไฟล์ที่ถูกลบแล้วไม่นับเป็นผู้รับ
    for grants in library.shares.values_mut() {
        grants.retain(|id, _| users.iter().any(|u| &u.id == id));
    }
    library.shares.retain(|_, grants| !grants.is_empty());
    Ok(library)
}

/// แยกจาก load_library เพราะต้องรอเครือข่าย ถ้ารวมกันทุกการสร้างหรือลบจะช้าตาม
#[tauri::command]
async fn ollama_status(
    app: AppHandle,
    state: State<'_, auth::AuthState>,
    token: String,
) -> Result<models::OllamaStatus, String> {
    let vault = own_vault(&app, &state, &token, &[])?;
    let cfg = vault::load_config(&app);
    let status = ollama::status(cfg.chat_model.as_deref(), cfg.embed_model.as_deref()).await;
    if let Some(model) = status.embed_model.clone() {
        ollama::index_in_background(vault, model);
    }
    Ok(status)
}

#[tauri::command]
async fn pick_vault(
    app: AppHandle,
    state: State<'_, auth::AuthState>,
    token: String,
) -> Result<LibraryState, String> {
    auth::require_admin_token(&app, &state, &token)?;
    let me = auth::open_space(&app, &state, &token)?.me;
    let app_dialog = app.clone();
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app_dialog
            .dialog()
            .file()
            .set_title("เลือกโฟลเดอร์คลังโน้ต")
            .blocking_pick_folder()
    })
    .await
    .map_err(|e| e.to_string())?;
    let Some(file) = picked else {
        return load_library(app, state, token).await;
    };
    let path = file.into_path().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&path).map_err(|e| e.to_string())?;
    space::claim_picked(&path, &me.id)?;
    let mut cfg = vault::load_config(&app);
    cfg.vault_path = Some(path.to_string_lossy().to_string());
    vault::save_config(&app, &cfg)?;
    load_library(app, state, token).await
}

#[tauri::command]
fn get_note(app: AppHandle, state: State<'_, auth::AuthState>, token: String, path: String) -> Result<Note, String> {
    if is_shared(&path) {
        let space = auth::open_space(&app, &state, &token)?;
        let (_, mut note) = space::open_shared(&space.root, &space.me.id, &space.users, &path)?;
        note.path = path;
        return Ok(note);
    }
    let vault = own_vault(&app, &state, &token, &[&path])?;
    vault::read_note_file(&vault, &path)
}

/// แชร์โน้ตหรือทั้งหมวดของตัวเองให้โปรไฟล์อื่น พร้อมสิทธิ์ของแต่ละคน
#[tauri::command]
fn share_item(
    app: AppHandle,
    state: State<'_, auth::AuthState>,
    token: String,
    path: String,
    grants: space::Grants,
) -> Result<(), String> {
    let space = auth::open_space(&app, &state, &token)?;
    let grants = grants
        .into_iter()
        .filter(|(id, _)| *id != space.me.id && space.users.iter().any(|u| &u.id == id))
        .collect();
    space::set_share(&space.vault, &path, grants)
}

#[tauri::command]
fn copy_shared_note(
    app: AppHandle,
    state: State<'_, auth::AuthState>,
    token: String,
    path: String,
) -> Result<Note, String> {
    let space = auth::open_space(&app, &state, &token)?;
    let (source, note) = space::open_shared(&space.root, &space.me.id, &space.users, &path)?;
    source.require_export()?;
    space::copy_note(&source.vault, &note, &space.vault)
}

#[tauri::command]
fn save_note(
    app: AppHandle,
    state: State<'_, auth::AuthState>,
    token: String,
    input: SaveNoteInput,
) -> Result<Note, String> {
    let target = input.path.as_deref().unwrap_or(&input.category);
    if is_shared(target) {
        let space = auth::open_space(&app, &state, &token)?;
        return space::save_shared(&space.root, &space.me.id, &space.users, input);
    }
    let paths: Vec<&str> = input.path.iter().map(String::as_str).collect();
    let vault = own_vault(&app, &state, &token, &paths)?;
    vault::save_note(&vault, input)
}

#[tauri::command]
fn delete_note(
    app: AppHandle,
    state: State<'_, auth::AuthState>,
    token: String,
    path: String,
) -> Result<(), String> {
    let vault = own_vault(&app, &state, &token, &[&path])?;
    vault::delete_note(&vault, &path)
}

#[tauri::command]
fn create_category(
    app: AppHandle,
    state: State<'_, auth::AuthState>,
    token: String,
    name: String,
) -> Result<String, String> {
    let vault = own_vault(&app, &state, &token, &[])?;
    vault::create_category(&vault, &name)
}

#[tauri::command]
fn delete_category(
    app: AppHandle,
    state: State<'_, auth::AuthState>,
    token: String,
    name: String,
) -> Result<(), String> {
    let vault = own_vault(&app, &state, &token, &[])?;
    vault::delete_category(&vault, &name)
}

#[tauri::command]
fn search_notes(
    app: AppHandle,
    state: State<'_, auth::AuthState>,
    token: String,
    query: String,
) -> Result<Vec<SearchHit>, String> {
    let space = auth::open_space(&app, &state, &token)?;
    let mut hits = db::search_notes(&db::open_db(&space.vault)?, &query)?;
    let shared = space::shared_with(&space.root, &space.me.id, &space.users);
    if !shared.is_empty() {
        hits.extend(db::search_notes(&db::memory_db(shared.iter().map(|s| &s.note))?, &query)?);
    }
    Ok(hits)
}

#[tauri::command]
async fn seed_examples(
    app: AppHandle,
    state: State<'_, auth::AuthState>,
    token: String,
) -> Result<LibraryState, String> {
    let vault = own_vault(&app, &state, &token, &[])?;
    vault::seed_examples(&vault)?;
    vault::rebuild_index(&vault)?;
    load_library(app, state, token).await
}

fn contains_cjk(text: &str) -> bool {
    text.chars().any(|c| {
        let u = c as u32;
        (0x4E00..=0x9FFF).contains(&u) || (0x3400..=0x4DBF).contains(&u)
    })
}

fn drop_cjk_lines(text: &str) -> String {
    let kept: Vec<&str> = text
        .lines()
        .filter(|line| !contains_cjk(line))
        .collect();
    kept.join("\n").trim().to_string()
}

fn strip_cjk_chars(text: &str) -> String {
    text.chars()
        .filter(|c| {
            let u = *c as u32;
            !(0x4E00..=0x9FFF).contains(&u) && !(0x3400..=0x4DBF).contains(&u)
        })
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn force_thai_text(text: &str) -> String {
    if !contains_cjk(text) {
        return text.to_string();
    }
    let lines = drop_cjk_lines(text);
    if !lines.is_empty() && !contains_cjk(&lines) {
        return lines;
    }
    let stripped = strip_cjk_chars(text);
    if stripped.chars().any(|c| ('\u{0E00}'..='\u{0E7F}').contains(&c)) && stripped.chars().count() >= 12
    {
        return stripped;
    }
    "โมเดลตอบผิดภาษา กรุณาพิมพ์คำถามอีกครั้งเป็นภาษาไทย".into()
}

fn retrieval_query(messages: &[ChatTurn]) -> String {
    let users: Vec<&str> = messages
        .iter()
        .filter(|m| m.role == "user")
        .map(|m| m.content.as_str())
        .collect();
    let Some(latest) = users.last().copied() else {
        return String::new();
    };
    if users.len() == 1 || !looks_like_followup(latest) {
        return latest.to_string();
    }
    let start = users.len().saturating_sub(2);
    users[start..].join("\n")
}

fn looks_like_followup(text: &str) -> bool {
    let t = text.trim();
    if t.chars().count() <= 10 {
        return true;
    }
    [
        "แล้ว",
        "ต่อจาก",
        "อันนั้น",
        "อันนี้",
        "ขั้นตอน",
        "ข้อที่",
        "ทำยังไง",
        "เพิ่มเติม",
        "หมายถึง",
        "ข้างบน",
        "ที่ว่า",
        "อีกที",
    ]
    .iter()
    .any(|c| t.contains(c))
}

#[tauri::command]
async fn ask_case(
    app: AppHandle,
    state: State<'_, auth::AuthState>,
    token: String,
    query: String,
) -> Result<AskResult, String> {
    chat_case(
        app,
        state,
        token,
        vec![ChatTurn {
            role: "user".into(),
            content: query,
        }],
    )
    .await
}

#[tauri::command]
async fn chat_case(
    app: AppHandle,
    state: State<'_, auth::AuthState>,
    token: String,
    messages: Vec<ChatTurn>,
) -> Result<AskResult, String> {
    let auth::Space { root, vault, me, users } = auth::open_space(&app, &state, &token)?;
    let query = retrieval_query(&messages);
    if query.trim().is_empty() {
        return Err("พิมพ์คำถามก่อน".into());
    }
    let cfg = vault::load_config(&app);
    let status = ollama::status(cfg.chat_model.as_deref(), cfg.embed_model.as_deref()).await;
    if let Some(embed) = status.embed_model.as_deref() {
        let _ = ollama::index_embeddings(&vault, embed).await;
    }
    let shared = space::shared_with(&root, &me.id, &users);
    let vectors = space::shared_embeddings(&root, &shared);
    let (related, used_embeddings) =
        ollama::retrieve(&vault, &shared, vectors, &query, status.embed_model.as_deref()).await?;
    let mut notes = Vec::new();
    let conn = db::open_db(&vault)?;
    for item in &related {
        if let Some(found) = shared.iter().find(|s| s.note.path == item.path) {
            notes.push(found.note.clone());
        } else if let Ok(Some(note)) = db::get_note(&conn, &item.path) {
            notes.push(note);
        }
    }
    if let Some(model) = status.chat_model.clone() {
        let system_prompt = ollama::build_system_prompt(&notes);
        let mut payload = vec![serde_json::json!({
            "role": "system",
            "content": system_prompt
        })];
        let hist: Vec<&ChatTurn> = messages
            .iter()
            .filter(|m| m.role == "user" || m.role == "assistant")
            .collect();
        let start = hist.len().saturating_sub(16);
        for (i, m) in hist[start..].iter().enumerate() {
            let role = if m.role == "assistant" {
                "assistant"
            } else {
                "user"
            };
            if role == "assistant" && contains_cjk(&m.content) {
                continue;
            }
            let mut content = m.content.clone();
            if role == "user" && i + start == hist.len() - 1 {
                content.push_str(
                    "\n\nReply in Thai only. Do not use Chinese. Technical English terms are allowed.",
                );
            }
            payload.push(serde_json::json!({ "role": role, "content": content }));
        }
        match ollama::chat(&model, &payload).await {
            Ok(mut answer) => {
                if contains_cjk(&answer) {
                    if let Ok(retry) = ollama::answer_in_thai(&model, &system_prompt, &query).await {
                        if !retry.trim().is_empty() {
                            answer = retry;
                        }
                    }
                }
                answer = force_thai_text(&answer);
                Ok(AskResult {
                    answer,
                    related,
                    ollama_ok: true,
                    used_embeddings,
                    error: None,
                })
            }
            Err(err) => Ok(AskResult {
                answer: if related.is_empty() {
                    format!("เรียกโมเดลไม่สำเร็จ และยังไม่พบโน้ตที่เกี่ยวข้อง\n\n{err}")
                } else {
                    format!(
                        "เรียกโมเดลไม่สำเร็จ จึงแสดงเฉพาะหน้าที่เกี่ยวข้อง\n\n{err}"
                    )
                },
                related,
                ollama_ok: false,
                used_embeddings,
                error: Some(err),
            }),
        }
    } else if related.is_empty() {
        Ok(AskResult {
            answer: format!(
                "{}\n\nยังไม่พบโน้ตที่เกี่ยวข้องในคลัง — ลองค้นคำอื่น หรือจดโน้ตเรื่องนี้เพิ่ม",
                status.message
            ),
            related,
            ollama_ok: status.reachable,
            used_embeddings,
            error: None,
        })
    } else {
        let titles: Vec<String> = related.iter().map(|n| format!("- {}", n.title)).collect();
        Ok(AskResult {
            answer: format!(
                "{}\n\nหน้าที่น่าจะเกี่ยวข้อง:\n{}",
                status.message,
                titles.join("\n")
            ),
            related,
            ollama_ok: status.reachable,
            used_embeddings,
            error: None,
        })
    }
}

/// คลังและโน้ตที่จะแนบรูปลงไป ถ้าเป็นโน้ตที่แชร์มาต้องมีสิทธิ์แก้ไข
fn attach_target(
    app: &AppHandle,
    state: &auth::AuthState,
    token: &str,
    note_path: Option<String>,
) -> Result<(PathBuf, Option<String>), String> {
    let note_path = note_path.filter(|p| !p.is_empty());
    if let Some(path) = note_path.as_deref().filter(|p| is_shared(p)) {
        let space = auth::open_space(app, state, token)?;
        let (opened, _) = space::open_shared(&space.root, &space.me.id, &space.users, path)?;
        opened.require_edit()?;
        return Ok((opened.vault, Some(opened.rel)));
    }
    let paths: Vec<&str> = note_path.iter().map(String::as_str).collect();
    Ok((own_vault(app, state, token, &paths)?, note_path))
}

#[tauri::command]
async fn pick_attach_image(
    app: AppHandle,
    state: State<'_, auth::AuthState>,
    token: String,
    category: String,
    note_path: Option<String>,
) -> Result<Option<AttachedImage>, String> {
    let app_dialog = app.clone();
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app_dialog
            .dialog()
            .file()
            .set_title("เลือกไฟล์รูป")
            .add_filter("Images", &["png", "jpg", "jpeg", "gif", "webp"])
            .blocking_pick_file()
    })
    .await
    .map_err(|e| e.to_string())?;
    let Some(file) = picked else {
        return Ok(None);
    };
    let path = file.into_path().map_err(|e| e.to_string())?;
    let (vault, note_path) = attach_target(&app, &state, &token, note_path)?;
    Ok(Some(vault::attach_image_file(
        &vault,
        &category,
        note_path.as_deref(),
        &path,
    )?))
}

#[tauri::command]
fn attach_image_bytes(
    app: AppHandle,
    state: State<'_, auth::AuthState>,
    token: String,
    mut input: AttachImageBytes,
) -> Result<AttachedImage, String> {
    let (vault, note_path) = attach_target(&app, &state, &token, input.note_path.take())?;
    input.note_path = note_path;
    vault::attach_image_payload(&vault, input)
}

#[tauri::command]
fn read_note_image(
    app: AppHandle,
    state: State<'_, auth::AuthState>,
    token: String,
    note_path: String,
    src: String,
) -> Result<String, String> {
    if is_shared(&note_path) {
        let space = auth::open_space(&app, &state, &token)?;
        let (opened, note) = space::open_shared(&space.root, &space.me.id, &space.users, &note_path)?;
        // เปิดได้เฉพาะรูปที่อยู่ในโน้ตที่แชร์ ไม่ใช่รูปอื่นในคลังของเจ้าของ
        // คนที่แก้ไขได้ต้องเห็นรูปที่เพิ่งแนบก่อนบันทึกด้วย
        let just_attached = opened.grant.edit
            && src.trim().strip_prefix("images/").is_some_and(|name| !name.contains(['/', '\\']));
        if !just_attached && !export_note::image_srcs(&note.body).iter().any(|s| s.trim() == src.trim()) {
            return Err("ไม่พบไฟล์รูป".into());
        }
        return vault::read_note_image(&opened.vault, &note.path, &src);
    }
    let vault = own_vault(&app, &state, &token, &[])?;
    space::check_rel(note_path.trim_end_matches("/.preview.md"))?;
    vault::read_note_image(&vault, &note_path, &src)
}

#[tauri::command]
fn list_trash(
    app: AppHandle,
    state: State<'_, auth::AuthState>,
    token: String,
) -> Result<Vec<TrashItem>, String> {
    let vault = own_vault(&app, &state, &token, &[])?;
    trash::list_trash(&vault)
}

#[tauri::command]
fn restore_trash(
    app: AppHandle,
    state: State<'_, auth::AuthState>,
    token: String,
    id: String,
) -> Result<(), String> {
    let vault = own_vault(&app, &state, &token, &[])?;
    trash::restore(&vault, &id)?;
    vault::rebuild_index(&vault)?;
    Ok(())
}

#[tauri::command]
fn empty_trash(
    app: AppHandle,
    state: State<'_, auth::AuthState>,
    token: String,
) -> Result<usize, String> {
    let vault = own_vault(&app, &state, &token, &[])?;
    trash::empty_trash(&vault)
}

#[tauri::command]
fn purge_trash_item(
    app: AppHandle,
    state: State<'_, auth::AuthState>,
    token: String,
    id: String,
) -> Result<(), String> {
    let vault = own_vault(&app, &state, &token, &[])?;
    trash::purge_one(&vault, &id)
}

#[tauri::command]
fn rename_category(
    app: AppHandle,
    state: State<'_, auth::AuthState>,
    token: String,
    from: String,
    name: String,
) -> Result<String, String> {
    let vault = own_vault(&app, &state, &token, &[])?;
    organize::rename_category(&vault, &from, &name)
}

#[tauri::command]
fn move_category(
    app: AppHandle,
    state: State<'_, auth::AuthState>,
    token: String,
    from: String,
    new_parent: String,
) -> Result<String, String> {
    let vault = own_vault(&app, &state, &token, &[])?;
    organize::move_category(&vault, &from, &new_parent)
}

#[tauri::command]
fn rename_note(
    app: AppHandle,
    state: State<'_, auth::AuthState>,
    token: String,
    path: String,
    title: String,
) -> Result<Note, String> {
    let vault = own_vault(&app, &state, &token, &[&path])?;
    organize::rename_note(&vault, &path, &title)
}

#[tauri::command]
fn move_note(
    app: AppHandle,
    state: State<'_, auth::AuthState>,
    token: String,
    path: String,
    category: String,
) -> Result<Note, String> {
    let vault = own_vault(&app, &state, &token, &[&path])?;
    organize::move_note(&vault, &path, &category)
}

#[tauri::command]
fn toggle_star_note(
    app: AppHandle,
    state: State<'_, auth::AuthState>,
    token: String,
    path: String,
) -> Result<bool, String> {
    let vault = own_vault(&app, &state, &token, &[&path])?;
    organize::toggle_star_note(&vault, &path)
}

#[tauri::command]
fn toggle_star_category(
    app: AppHandle,
    state: State<'_, auth::AuthState>,
    token: String,
    name: String,
) -> Result<bool, String> {
    let vault = own_vault(&app, &state, &token, &[])?;
    organize::toggle_star_category(&vault, &name)
}

#[tauri::command]
fn set_category_color(
    app: AppHandle,
    state: State<'_, auth::AuthState>,
    token: String,
    name: String,
    color: Option<String>,
) -> Result<String, String> {
    let vault = own_vault(&app, &state, &token, &[])?;
    organize::set_category_color(&vault, &name, color)
}

#[tauri::command]
async fn export_note(
    app: AppHandle,
    state: State<'_, auth::AuthState>,
    token: String,
    input: ExportNoteInput,
) -> Result<export_note::ExportNoteResult, String> {
    let format = input.format.trim().trim_start_matches('.').to_ascii_lowercase();
    let ext = match format.as_str() {
        "md" | "markdown" => "md",
        "html" | "htm" => "html",
        "doc" | "word" => "doc",
        "pdf" => "pdf",
        "jpg" | "jpeg" => "jpg",
        "png" => "png",
        _ => return Err("เลือกชนิดไฟล์เป็น .pdf .jpg .png .md .html หรือ .doc".into()),
    };
    let mut note = input.to_note();
    let vault = if is_shared(&note.path) {
        let space = auth::open_space(&app, &state, &token)?;
        // ใช้เนื้อหาจากไฟล์จริงของเจ้าของ ไม่ใช่ที่หน้าจอส่งมา
        let (opened, shared) = space::open_shared(&space.root, &space.me.id, &space.users, &note.path)?;
        opened.require_export()?;
        note = shared;
        opened.vault
    } else {
        own_vault(&app, &state, &token, &[&note.path])?
    };
    if note.path.trim().is_empty() {
        return Err("ไม่พบโน้ตที่จะส่งออก".into());
    }
    if note.title.trim().is_empty() {
        return Err("โน้ตนี้ยังไม่มีหัวข้อ".into());
    }
    let file_name = export_note::safe_download_name(&note.title, ext);
    let english = input.lang.eq_ignore_ascii_case("en");
    let dialog_title = match (ext, english) {
        ("html", true) => "Export HTML",
        ("html", false) => "ส่งออก HTML",
        ("doc", true) => "Export Word",
        ("doc", false) => "ส่งออก Word",
        ("pdf", true) => "Export PDF",
        ("pdf", false) => "ส่งออก PDF",
        ("jpg" | "png", true) => "Export image",
        ("jpg" | "png", false) => "ส่งออกรูปภาพ",
        (_, true) => "Export Markdown",
        _ => "ส่งออก Markdown",
    };
    let Some(path) = pick_save_path(app.clone(), dialog_title, &file_name, ext).await? else {
        return Ok(export_note::ExportNoteResult {
            cancelled: true,
            message: String::new(),
        });
    };
    let bytes = match ext {
        "md" => {
            let text = note_parse::serialize_note(&note);
            export_note::copy_local_images(&vault, &note.path, &note.body, &path)?;
            text.into_bytes()
        }
        "html" => export_note::to_html(&vault, &note, false).into_bytes(),
        "pdf" | "jpg" | "png" => {
            let format = match ext {
                "pdf" => render::RenderFormat::Pdf,
                "jpg" => render::RenderFormat::Jpeg,
                _ => render::RenderFormat::Png,
            };
            render::render(app, export_note::to_html(&vault, &note, false), format).await?
        }
        _ => export_note::to_html(&vault, &note, true).into_bytes(),
    };
    std::fs::write(&path, bytes).map_err(|e| e.to_string())?;
    Ok(export_note::ExportNoteResult {
        cancelled: false,
        message: format!("ส่งออก “{}” เป็น .{ext} แล้ว", note.title),
    })
}

#[tauri::command]
async fn export_content(
    app: AppHandle,
    state: State<'_, auth::AuthState>,
    token: String,
    lang: Option<String>,
) -> Result<transfer::TransferResult, String> {
    let vault = own_vault(&app, &state, &token, &[])?;
    let title = if is_english(lang.as_deref()) { "Export content" } else { "ส่งออกเนื้อหา" };
    let Some(path) = pick_save_path(app.clone(), title, "noted-content.zip", "zip").await? else {
        return Ok(transfer::TransferResult::cancelled());
    };
    let count = transfer::write_content_zip(&vault, &path)?;
    Ok(transfer::TransferResult {
        cancelled: false,
        message: format!("ส่งออกเนื้อหา {count} ไฟล์แล้ว"),
        kind: "content".into(),
        still_signed_in: true,
        user: None,
    })
}

#[tauri::command]
async fn export_profile(
    app: AppHandle,
    state: State<'_, auth::AuthState>,
    token: String,
    lang: Option<String>,
) -> Result<transfer::TransferResult, String> {
    auth::require_admin_token(&app, &state, &token)?;
    let title = if is_english(lang.as_deref()) { "Export profiles" } else { "ส่งออกโปรไฟล์" };
    let Some(path) = pick_save_path(app.clone(), title, "noted-profile.json", "json").await? else {
        return Ok(transfer::TransferResult::cancelled());
    };
    let (json, count) = auth::profile_export_json(&app)?;
    std::fs::write(&path, json).map_err(|e| e.to_string())?;
    Ok(transfer::TransferResult {
        cancelled: false,
        message: format!("ส่งออกโปรไฟล์ {count} บัญชีแล้ว"),
        kind: "profile".into(),
        still_signed_in: true,
        user: None,
    })
}

#[tauri::command]
async fn import_transfer(
    app: AppHandle,
    state: State<'_, auth::AuthState>,
    token: String,
    lang: Option<String>,
) -> Result<transfer::TransferResult, String> {
    let vault = own_vault(&app, &state, &token, &[])?;
    let title = if is_english(lang.as_deref()) {
        "Import content or profiles"
    } else {
        "นำเข้าเนื้อหาหรือโปรไฟล์"
    };
    let Some(path) = pick_open_path(app.clone(), title).await? else {
        return Ok(transfer::TransferResult::cancelled());
    };
    transfer::import_any(&app, &state, &vault, &path, &token)
}

#[tauri::command]
async fn bootstrap_import_profile(
    app: AppHandle,
    lang: Option<String>,
) -> Result<transfer::TransferResult, String> {
    let title = if is_english(lang.as_deref()) {
        "Import profiles"
    } else {
        "นำเข้าโปรไฟล์"
    };
    let Some(path) = pick_open_profile_path(app.clone(), title).await? else {
        return Ok(transfer::TransferResult::cancelled());
    };
    transfer::bootstrap_import_profile(&app, &path)
}

async fn pick_save_path(app: AppHandle, title: &str, file_name: &str, ext: &str) -> Result<Option<PathBuf>, String> {
    let title = title.to_string();
    let file_name = file_name.to_string();
    let ext_owned = ext.to_string();
    let ext_filter = ext_owned.clone();
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_title(&title)
            .set_file_name(&file_name)
            .add_filter(&ext_filter.to_uppercase(), &[ext_filter.as_str()])
            .blocking_save_file()
    })
    .await
    .map_err(|e| e.to_string())?;
    match picked {
        Some(file) => {
            let path = file.into_path().map_err(|e| e.to_string())?;
            Ok(Some(ensure_extension(path, &ext_owned)))
        }
        None => Ok(None),
    }
}

fn is_english(lang: Option<&str>) -> bool {
    lang.is_some_and(|value| value.eq_ignore_ascii_case("en"))
}

async fn pick_open_path(app: AppHandle, title: &str) -> Result<Option<PathBuf>, String> {
    let title = title.to_string();
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_title(&title)
            .add_filter("Noted", &["zip", "json"])
            .blocking_pick_file()
    })
    .await
    .map_err(|e| e.to_string())?;
    match picked {
        Some(file) => Ok(Some(file.into_path().map_err(|e| e.to_string())?)),
        None => Ok(None),
    }
}

async fn pick_open_profile_path(app: AppHandle, title: &str) -> Result<Option<PathBuf>, String> {
    let title = title.to_string();
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_title(&title)
            .add_filter("JSON", &["json"])
            .blocking_pick_file()
    })
    .await
    .map_err(|e| e.to_string())?;
    match picked {
        Some(file) => Ok(Some(file.into_path().map_err(|e| e.to_string())?)),
        None => Ok(None),
    }
}

fn ensure_extension(path: PathBuf, ext: &str) -> PathBuf {
    let current = path.extension().and_then(|s| s.to_str()).unwrap_or("");
    if current.eq_ignore_ascii_case(ext) {
        path
    } else {
        path.with_extension(ext)
    }
}

#[tauri::command]
async fn ai_model_board(app: AppHandle) -> Result<ai_models::AiModelBoard, String> {
    ai_models::board(&app).await
}

#[tauri::command]
fn set_ai_model(app: AppHandle, id: String) -> Result<String, String> {
    ai_models::set_model(&app, &id)
}

#[tauri::command]
async fn pull_ai_model(id: String) -> Result<String, String> {
    ai_models::pull_model(&id).await
}

/// ขนาดหน้าต่างตอนเปิด จากพื้นที่จอที่ใช้ได้ (หน่วย logical ไม่รวมแถบงาน) จอเล็กให้เต็มจอ
fn window_fit(width: f64, height: f64) -> (f64, f64, bool) {
    let w = (width * 0.86).clamp(640.0, 1680.0).min(width);
    let h = (height * 0.88).clamp(480.0, 1080.0).min(height);
    (w.round(), h.round(), width < 1440.0 || height < 760.0)
}

fn fit_to_screen(window: &tauri::WebviewWindow) {
    let monitor = window.current_monitor().ok().flatten().or_else(|| window.primary_monitor().ok().flatten());
    let Some(monitor) = monitor else { return };
    let area = monitor.work_area().size.to_logical::<f64>(monitor.scale_factor());
    let (width, height, maximize) = window_fit(area.width, area.height);
    let _ = window.set_size(tauri::LogicalSize::new(width, height));
    let _ = window.center();
    if maximize {
        let _ = window.maximize();
    }
}

#[cfg(test)]
mod tests {
    use super::window_fit;

    #[test]
    fn window_always_fits_the_screen() {
        for (w, h) in [(1280.0, 680.0), (1366.0, 728.0), (1536.0, 816.0), (1920.0, 1032.0), (2560.0, 1392.0), (3840.0, 2112.0), (600.0, 400.0)] {
            let (width, height, _) = window_fit(w, h);
            assert!(width <= w && height <= h, "{w}x{h}");
        }
        assert!(window_fit(1366.0, 728.0).2);
        assert_eq!(window_fit(1536.0, 816.0), (1321.0, 718.0, false));
        assert_eq!(window_fit(3840.0, 2112.0), (1680.0, 1080.0, false));
    }
}

#[cfg(windows)]
mod win_chrome {
    #[link(name = "dwmapi")]
    extern "system" {
        fn DwmSetWindowAttribute(
            hwnd: *mut std::ffi::c_void,
            attr: u32,
            value: *const std::ffi::c_void,
            size: u32,
        ) -> i32;
    }

    /// Match the always-dark app chrome (`#0b1220`) on the native Windows caption.
    pub fn tint_titlebar(window: &tauri::WebviewWindow) {
        let Ok(hwnd) = window.hwnd() else {
            return;
        };
        let hwnd = hwnd.0 as *mut std::ffi::c_void;
        const DWMWA_USE_IMMERSIVE_DARK_MODE: u32 = 20;
        const DWMWA_BORDER_COLOR: u32 = 34;
        const DWMWA_CAPTION_COLOR: u32 = 35;
        const DWMWA_TEXT_COLOR: u32 = 36;
        // COLORREF is 0x00BBGGRR — app topbar / sidebar `#0b1220`
        const CAPTION: u32 = 0x0020_120B;
        const TEXT: u32 = 0x00FF_FFFF;
        set(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, 1);
        set(hwnd, DWMWA_CAPTION_COLOR, CAPTION);
        set(hwnd, DWMWA_TEXT_COLOR, TEXT);
        set(hwnd, DWMWA_BORDER_COLOR, CAPTION);
    }

    fn set(hwnd: *mut std::ffi::c_void, attr: u32, value: u32) {
        unsafe {
            DwmSetWindowAttribute(hwnd, attr, (&value as *const u32).cast(), 4);
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(auth::AuthState::default())
        .invoke_handler(tauri::generate_handler![
            load_library,
            ollama_status,
            pick_vault,
            get_note,
            share_item,
            copy_shared_note,
            save_note,
            delete_note,
            create_category,
            delete_category,
            search_notes,
            seed_examples,
            ask_case,
            chat_case,
            pick_attach_image,
            attach_image_bytes,
            read_note_image,
            list_trash,
            restore_trash,
            empty_trash,
            purge_trash_item,
            rename_category,
            move_category,
            rename_note,
            move_note,
            toggle_star_note,
            toggle_star_category,
            set_category_color,
            auth::auth_status,
            auth::setup_admin,
            auth::login,
            auth::list_login_accounts,
            auth::set_password_required,
            auth::logout,
            auth::list_users,
            auth::create_user,
            auth::set_user_disabled,
            auth::change_password,
            auth::set_user_extensions,
            auth::update_login_account,
            auth::deletion_plan,
            auth::delete_account,
            auth::transfer_admin,
            auth::list_trashed_accounts,
            auth::restore_trashed_account,
            auth::purge_trashed_account,
            auth::empty_account_trash,
            export_note,
            export_content,
            export_profile,
            import_transfer,
            bootstrap_import_profile,
            ai_model_board,
            set_ai_model,
            pull_ai_model
        ])
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_theme(Some(tauri::Theme::Dark));
                #[cfg(windows)]
                win_chrome::tint_titlebar(&window);
                fit_to_screen(&window);
                let _ = window.show();
                let _ = window.set_focus();
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Noted");
}
