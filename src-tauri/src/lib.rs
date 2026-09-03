mod db;
mod models;
mod note_parse;
mod ollama;
mod seed;
mod trash;
mod vault;

use models::{
    AskResult, AttachImageBytes, AttachedImage, LibraryState, Note, SaveNoteInput, SearchHit,
    TrashItem,
};
use tauri::{AppHandle, Manager};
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

#[tauri::command]
async fn ask_case(app: AppHandle, query: String) -> Result<AskResult, String> {
    let vault = vault::resolve_vault(&app)?;
    vault::rebuild_index(&vault)?;
    let cfg = vault::load_config(&app);
    let status = ollama::status(cfg.chat_model.as_deref(), cfg.embed_model.as_deref()).await;
    if let Some(embed) = status.embed_model.as_deref() {
        let _ = ollama::index_embeddings(&vault, embed).await;
    }
    let (related, used_embeddings) =
        ollama::retrieve(&vault, &query, status.embed_model.as_deref()).await?;
    let conn = db::open_db(&vault)?;
    if related.is_empty() {
        return Ok(AskResult {
            answer: "ยังไม่พบบทความที่เกี่ยวข้องในคลัง — ลองค้นคำอื่น หรือเพิ่มโพสต์ใหม่ในหมวดที่ถูก".into(),
            related,
            ollama_ok: status.reachable,
            used_embeddings,
            error: None,
        });
    }
    if let Some(model) = status.chat_model.clone() {
        let mut notes = Vec::new();
        for item in &related {
            if let Ok(Some(note)) = db::get_note(&conn, &item.path) {
                notes.push(note);
            }
        }
        let prompt = ollama::build_prompt(&query, &notes);
        match ollama::generate(&model, &prompt).await {
            Ok(answer) => Ok(AskResult {
                answer,
                related,
                ollama_ok: true,
                used_embeddings,
                error: None,
            }),
            Err(err) => Ok(AskResult {
                answer: format!(
                    "เรียกโมเดลไม่สำเร็จ จึงแสดงเฉพาะหน้าที่เกี่ยวข้อง\n\n{err}"
                ),
                related,
                ollama_ok: false,
                used_embeddings,
                error: Some(err),
            }),
        }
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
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
            pick_attach_image,
            attach_image_bytes,
            read_note_image,
            list_trash,
            restore_trash,
            empty_trash,
            purge_trash_item
        ])
        .setup(|app| {
            let _ = app.path().app_config_dir();
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running SupportKB");
}
