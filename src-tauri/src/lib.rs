mod ai_models;
mod auth;
mod db;
mod export_note;
mod models;
mod note_parse;
mod ollama;
mod organize;
mod seed;
mod trash;
mod transfer;
mod vault;

use export_note::ExportNoteInput;
use models::{
    AskResult, AttachImageBytes, AttachedImage, ChatTurn, LibraryState, Note, SaveNoteInput,
    SearchHit, TrashItem,
};
use std::path::PathBuf;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;

#[tauri::command]
async fn load_library(app: AppHandle) -> Result<LibraryState, String> {
    let vault = vault::resolve_vault(&app)?;
    vault::ensure_vault_ready(&vault)?;
    let _ = trash::purge_expired(&vault);
    let cfg = vault::load_config(&app);
    let ollama = ollama::status(cfg.chat_model.as_deref(), cfg.embed_model.as_deref()).await;
    if let Some(model) = ollama.embed_model.clone() {
        let _ = ollama::index_embeddings(&vault, &model).await;
    }
    vault::state_payload(vault, ollama)
}

#[tauri::command]
async fn pick_vault(app: AppHandle) -> Result<LibraryState, String> {
    let app_dialog = app.clone();
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app_dialog
            .dialog()
            .file()
            .set_title("เลือกโฟลเดอร์คลังความรู้")
            .blocking_pick_folder()
    })
    .await
    .map_err(|e| e.to_string())?;
    let Some(file) = picked else {
        return load_library(app).await;
    };
    let path = file.into_path().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&path).map_err(|e| e.to_string())?;
    let mut cfg = vault::load_config(&app);
    cfg.vault_path = Some(path.to_string_lossy().to_string());
    vault::save_config(&app, &cfg)?;
    vault::ensure_vault_ready(&path)?;
    load_library(app).await
}

#[tauri::command]
fn list_notes(app: AppHandle, category: Option<String>) -> Result<Vec<models::NoteSummary>, String> {
    let vault = vault::resolve_vault(&app)?;
    let conn = db::open_db(&vault)?;
    db::list_summaries(&conn, category.as_deref())
}

#[tauri::command]
fn get_note(app: AppHandle, path: String) -> Result<Note, String> {
    let vault = vault::resolve_vault(&app)?;
    vault::read_note_file(&vault, &path)
}

#[tauri::command]
fn save_note(app: AppHandle, input: SaveNoteInput) -> Result<Note, String> {
    let vault = vault::resolve_vault(&app)?;
    vault::save_note(&vault, input)
}

#[tauri::command]
fn delete_note(app: AppHandle, path: String) -> Result<(), String> {
    let vault = vault::resolve_vault(&app)?;
    vault::delete_note(&vault, &path)
}

#[tauri::command]
fn create_category(app: AppHandle, name: String) -> Result<String, String> {
    let vault = vault::resolve_vault(&app)?;
    vault::create_category(&vault, &name)
}

#[tauri::command]
fn delete_category(app: AppHandle, name: String) -> Result<(), String> {
    let vault = vault::resolve_vault(&app)?;
    vault::delete_category(&vault, &name)
}

#[tauri::command]
fn search_notes(app: AppHandle, query: String) -> Result<Vec<SearchHit>, String> {
    let vault = vault::resolve_vault(&app)?;
    let conn = db::open_db(&vault)?;
    db::search_notes(&conn, &query)
}

#[tauri::command]
fn support_template() -> String {
    vault::template_body()
}

#[tauri::command]
async fn seed_examples(app: AppHandle) -> Result<LibraryState, String> {
    let vault = vault::resolve_vault(&app)?;
    vault::seed_examples(&vault)?;
    vault::rebuild_index(&vault)?;
    load_library(app).await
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

fn topic_group(text: &str) -> Option<&'static str> {
    let q = text.to_lowercase();
    let groups: &[(&str, &[&str])] = &[
        ("wp", &["wordpress", "เวิร์ดเพรส", "wp-admin"]),
        ("pay", &["invoice", "ชำระ", "สลิป", "billing", "payment"]),
        ("domain", &["โดเมน", "domain"]),
        ("mail", &["อีเมล", "email", "เมล", "spf", "dkim"]),
        ("ssl", &["ssl", "https", "ใบรับรอง"]),
        ("host", &["โฮสติ้ง", "hosting", "vps"]),
        ("dns", &["dns", "ดีเอ็นเอส", "เนมเซิร์ฟเวอร์"]),
        ("tpl", &["template", "เทมเพลต"]),
    ];
    groups
        .iter()
        .find(|(_, keys)| keys.iter().any(|k| q.contains(k)))
        .map(|(id, _)| *id)
}

fn topic_shifted(messages: &[ChatTurn]) -> bool {
    let users: Vec<&str> = messages
        .iter()
        .filter(|m| m.role == "user")
        .map(|m| m.content.as_str())
        .collect();
    if users.len() < 2 {
        return false;
    }
    match (
        topic_group(users[users.len() - 2]),
        topic_group(users[users.len() - 1]),
    ) {
        (Some(a), Some(b)) => a != b,
        _ => false,
    }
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
    if users.len() == 1 || has_topic_keyword(latest) || !looks_like_followup(latest) {
        return latest.to_string();
    }
    let start = users.len().saturating_sub(2);
    users[start..].join("\n")
}

fn has_topic_keyword(text: &str) -> bool {
    let q = text.to_lowercase();
    [
        "wordpress",
        "เวิร์ดเพรส",
        "wp-admin",
        "invoice",
        "ชำระ",
        "โดเมน",
        "domain",
        "email",
        "อีเมล",
        "ssl",
        "hosting",
        "โฮสติ้ง",
        "vps",
        "dns",
        "เมล",
        "สลิป",
        "template",
        "เทมเพลต",
    ]
    .iter()
    .any(|k| q.contains(k))
}

fn looks_like_followup(text: &str) -> bool {
    let t = text.trim();
    if t.chars().count() <= 18 {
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
async fn ask_case(app: AppHandle, query: String) -> Result<AskResult, String> {
    chat_case(
        app,
        vec![ChatTurn {
            role: "user".into(),
            content: query,
        }],
    )
    .await
}

#[tauri::command]
async fn chat_case(app: AppHandle, messages: Vec<ChatTurn>) -> Result<AskResult, String> {
    let vault = vault::resolve_vault(&app)?;
    let query = retrieval_query(&messages);
    if query.trim().is_empty() {
        return Err("พิมพ์คำถามก่อน".into());
    }
    let cfg = vault::load_config(&app);
    let status = ollama::status(cfg.chat_model.as_deref(), cfg.embed_model.as_deref()).await;
    if let Some(embed) = status.embed_model.as_deref() {
        let _ = ollama::index_embeddings(&vault, embed).await;
    }
    let (related, used_embeddings) =
        ollama::retrieve(&vault, &query, status.embed_model.as_deref()).await?;
    let conn = db::open_db(&vault)?;
    let mut notes = Vec::new();
    for item in &related {
        if let Ok(Some(note)) = db::get_note(&conn, &item.path) {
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
        let start = if topic_shifted(&messages) {
            hist.iter().rposition(|m| m.role == "user").unwrap_or(0)
        } else {
            hist.len().saturating_sub(16)
        };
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
                    format!("เรียกโมเดลไม่สำเร็จ และยังไม่พบบทความที่เกี่ยวข้อง\n\n{err}")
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
                "{}\n\nยังไม่พบบทความที่เกี่ยวข้องในคลัง — ลองค้นคำอื่น หรือเพิ่มโพสต์ในหมวดที่ถูก",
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

#[tauri::command]
async fn pick_attach_image(
    app: AppHandle,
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
    let vault = vault::resolve_vault(&app)?;
    Ok(Some(vault::attach_image_file(
        &vault,
        &category,
        note_path.as_deref(),
        &path,
    )?))
}

#[tauri::command]
fn attach_image_bytes(app: AppHandle, input: AttachImageBytes) -> Result<AttachedImage, String> {
    let vault = vault::resolve_vault(&app)?;
    vault::attach_image_payload(&vault, input)
}

#[tauri::command]
fn read_note_image(app: AppHandle, note_path: String, src: String) -> Result<String, String> {
    let vault = vault::resolve_vault(&app)?;
    vault::read_note_image(&vault, &note_path, &src)
}

#[tauri::command]
fn list_trash(app: AppHandle) -> Result<Vec<TrashItem>, String> {
    let vault = vault::resolve_vault(&app)?;
    trash::list_trash(&vault)
}

#[tauri::command]
fn restore_trash(app: AppHandle, id: String) -> Result<(), String> {
    let vault = vault::resolve_vault(&app)?;
    trash::restore(&vault, &id)?;
    vault::rebuild_index(&vault)?;
    Ok(())
}

#[tauri::command]
fn empty_trash(app: AppHandle) -> Result<usize, String> {
    let vault = vault::resolve_vault(&app)?;
    trash::empty_trash(&vault)
}

#[tauri::command]
fn purge_trash_item(app: AppHandle, id: String) -> Result<(), String> {
    let vault = vault::resolve_vault(&app)?;
    trash::purge_one(&vault, &id)
}

#[tauri::command]
fn rename_category(app: AppHandle, from: String, name: String) -> Result<String, String> {
    let vault = vault::resolve_vault(&app)?;
    organize::rename_category(&vault, &from, &name)
}

#[tauri::command]
fn move_category(app: AppHandle, from: String, new_parent: String) -> Result<String, String> {
    let vault = vault::resolve_vault(&app)?;
    organize::move_category(&vault, &from, &new_parent)
}

#[tauri::command]
fn rename_note(app: AppHandle, path: String, title: String) -> Result<Note, String> {
    let vault = vault::resolve_vault(&app)?;
    organize::rename_note(&vault, &path, &title)
}

#[tauri::command]
fn move_note(app: AppHandle, path: String, category: String) -> Result<Note, String> {
    let vault = vault::resolve_vault(&app)?;
    organize::move_note(&vault, &path, &category)
}

#[tauri::command]
fn toggle_star_note(app: AppHandle, path: String) -> Result<bool, String> {
    let vault = vault::resolve_vault(&app)?;
    organize::toggle_star_note(&vault, &path)
}

#[tauri::command]
fn toggle_star_category(app: AppHandle, name: String) -> Result<bool, String> {
    let vault = vault::resolve_vault(&app)?;
    organize::toggle_star_category(&vault, &name)
}

#[tauri::command]
fn set_category_color(app: AppHandle, name: String, color: Option<String>) -> Result<String, String> {
    let vault = vault::resolve_vault(&app)?;
    organize::set_category_color(&vault, &name, color)
}

#[tauri::command]
async fn export_note(app: AppHandle, input: ExportNoteInput) -> Result<export_note::ExportNoteResult, String> {
    let format = input.format.trim().trim_start_matches('.').to_ascii_lowercase();
    let ext = match format.as_str() {
        "md" | "markdown" => "md",
        "html" | "htm" => "html",
        "doc" | "word" => "doc",
        _ => return Err("เลือกชนิดไฟล์เป็น .md .html หรือ .doc".into()),
    };
    let note = input.to_note();
    if note.path.trim().is_empty() {
        return Err("ไม่พบโพสต์ที่จะส่งออก".into());
    }
    if note.title.trim().is_empty() {
        return Err("โพสต์นี้ยังไม่มีหัวข้อ".into());
    }
    let vault = vault::resolve_vault(&app)?;
    let file_name = export_note::safe_download_name(&note.title, ext);
    let english = input.lang.eq_ignore_ascii_case("en");
    let dialog_title = match (ext, english) {
        ("html", true) => "Export HTML",
        ("html", false) => "ส่งออก HTML",
        ("doc", true) => "Export Word",
        ("doc", false) => "ส่งออก Word",
        (_, true) => "Export Markdown",
        _ => "ส่งออก Markdown",
    };
    let Some(path) = pick_save_path(app, dialog_title, &file_name, ext).await? else {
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
    auth::require_admin_token(&app, &state, &token)?;
    let title = if is_english(lang.as_deref()) { "Export content" } else { "ส่งออกเนื้อหา" };
    let Some(path) = pick_save_path(app.clone(), title, "supportkb-content.zip", "zip").await? else {
        return Ok(transfer::TransferResult::cancelled());
    };
    let count = transfer::write_content_zip(&app, &path)?;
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
    let Some(path) = pick_save_path(app.clone(), title, "supportkb-profile.json", "json").await? else {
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
    auth::require_admin_token(&app, &state, &token)?;
    let title = if is_english(lang.as_deref()) {
        "Import content or profiles"
    } else {
        "นำเข้าเนื้อหาหรือโปรไฟล์"
    };
    let Some(path) = pick_open_path(app.clone(), title).await? else {
        return Ok(transfer::TransferResult::cancelled());
    };
    transfer::import_any(&app, &state, &path, &token)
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
            .add_filter("SupportKB", &["zip", "json"])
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
            pick_vault,
            list_notes,
            get_note,
            save_note,
            delete_note,
            create_category,
            delete_category,
            search_notes,
            support_template,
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
            auth::trash_login_account,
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
            let _ = app.path().app_config_dir();
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_theme(Some(tauri::Theme::Dark));
                #[cfg(windows)]
                win_chrome::tint_titlebar(&window);
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running SupportKB");
}
