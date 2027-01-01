use crate::db;
use crate::models::{
    AppConfig, AttachImageBytes, AttachedImage, Category, LibraryState, Note, NoteSummary,
    SaveNoteInput,
};
use crate::note_parse::{self, abs_note_path, category_dir, sanitize_category, slugify};
use crate::seed;
use chrono::Local;
use rusqlite::Connection;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};
use walkdir::WalkDir;

pub fn config_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    Ok(dir.join("config.json"))
}

pub fn load_config(app: &AppHandle) -> AppConfig {
    let Ok(path) = config_path(app) else {
        return AppConfig::default();
    };
    fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

pub fn save_config(app: &AppHandle, cfg: &AppConfig) -> Result<(), String> {
    let path = config_path(app)?;
    fs::write(
        &path,
        serde_json::to_string_pretty(cfg).map_err(|e| e.to_string())?,
    )
    .map_err(|e| format!("{}: {e}", path.display()))
}

fn ensure_dir(path: &Path) -> Result<(), String> {
    fs::create_dir_all(path).map_err(|e| format!("{}: {e}", path.display()))
}

fn push_unique(paths: &mut Vec<PathBuf>, path: PathBuf) {
    if !paths.iter().any(|existing| existing == &path) {
        paths.push(path);
    }
}

pub fn default_vault(app: &AppHandle) -> Result<PathBuf, String> {
    let mut candidates = Vec::new();
    if let Ok(docs) = app.path().document_dir() {
        push_unique(&mut candidates, docs.join("Noted"));
    }
    if let Ok(home) = app.path().home_dir() {
        push_unique(&mut candidates, home.join("Documents").join("Noted"));
    }
    if let Ok(local) = app.path().app_local_data_dir() {
        push_unique(&mut candidates, local.join("vault"));
    }
    if candidates.is_empty() {
        return Err("หาโฟลเดอร์สำหรับเก็บคลังไม่เจอ".into());
    }

    let mut errors = Vec::new();
    for path in &candidates {
        match ensure_dir(path) {
            Ok(()) => return Ok(path.clone()),
            Err(err) => errors.push(err),
        }
    }
    Err(format!("สร้างโฟลเดอร์คลังไม่สำเร็จ\n{}", errors.join("\n")))
}

/// โฟลเดอร์คลังหลักของเครื่อง คลังของแต่ละโปรไฟล์ดูที่ `space::resolve`
pub fn resolve_root(app: &AppHandle) -> Result<PathBuf, String> {
    let cfg = load_config(app);
    if let Some(saved) = cfg.vault_path {
        let path = PathBuf::from(&saved);
        if path.is_dir() || ensure_dir(&path).is_ok() {
            return Ok(path);
        }
    }
    let path = default_vault(app)?;
    let mut cfg = load_config(app);
    let stored = path.to_string_lossy().to_string();
    if cfg.vault_path.as_deref() != Some(stored.as_str()) {
        cfg.vault_path = Some(stored);
        save_config(app, &cfg)?;
    }
    Ok(path)
}

pub fn ensure_vault_ready(vault: &Path) -> Result<(), String> {
    ensure_dir(vault)?;
    crate::space::prune_shares(vault)?;
    let has_md = WalkDir::new(vault)
        .into_iter()
        .filter_entry(|e| !e.file_name().eq_ignore_ascii_case(crate::space::PROFILES_DIR))
        .filter_map(|e| e.ok())
        .any(|e| e.path().extension().and_then(|s| s.to_str()) == Some("md"));
    if !has_md {
        seed_examples(vault)?;
    }
    Ok(())
}

pub fn seed_examples(vault: &Path) -> Result<usize, String> {
    let mut count = 0;
    for sample in seed::samples() {
        let dir = category_dir(vault, sample.category);
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let path = dir.join(format!("{}.md", sample.slug));
        if path.exists() {
            continue;
        }
        let note = Note {
            path: format!("{}/{}.md", sample.category, sample.slug),
            slug: sample.slug.into(),
            title: sample.title.into(),
            category: sample.category.into(),
            tags: sample.tags.iter().map(|s| (*s).to_string()).collect(),
            related: sample.related.iter().map(|s| (*s).to_string()).collect(),
            updated: Local::now().format("%Y-%m-%d").to_string(),
            body: sample.body.trim_start().into(),
        };
        fs::write(&path, note_parse::serialize_note(&note)).map_err(|e| e.to_string())?;
        count += 1;
    }
    Ok(count)
}

pub fn rebuild_index(vault: &Path) -> Result<Connection, String> {
    let conn = db::open_db(vault)?;
    let known = db::note_mtimes(&conn)?;
    let mut keep = std::collections::HashSet::new();
    let mut changed = Vec::new();
    for file in note_files(vault) {
        let path = file.as_path();
        let rel = note_parse::relative_md_path(path, vault);
        let mtime = file_mtime(path);
        let same = known.get(&rel) == Some(&mtime);
        keep.insert(rel);
        if same {
            continue;
        }
        let raw = fs::read_to_string(path).map_err(|e| format!("{}: {e}", path.display()))?;
        let note = note_parse::parse_note(&raw, path, vault);
        changed.push((note, mtime));
    }
    let gone: Vec<&String> = known.keys().filter(|path| !keep.contains(*path)).collect();
    if changed.is_empty() && gone.is_empty() {
        return Ok(conn);
    }
    // เขียนรวดเดียว เร็วกว่าบันทึกลงดิสก์ทีละโน้ต
    let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
    for (note, mtime) in &changed {
        db::replace_note(&tx, note, *mtime)?;
    }
    for path in gone {
        db::delete_note_index(&tx, path)?;
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(conn)
}

/// ไฟล์โน้ตทั้งหมดในคลังนี้ ไม่รวมโฟลเดอร์ระบบและคลังของโปรไฟล์อื่น
pub fn note_files(vault: &Path) -> impl Iterator<Item = PathBuf> {
    WalkDir::new(vault)
        .into_iter()
        .filter_entry(|e| e.depth() == 0 || !is_skipped_dir(e.file_name()))
        .filter_map(|e| e.ok())
        .map(|e| e.into_path())
        .filter(|p| p.extension().and_then(|s| s.to_str()) == Some("md"))
}

fn is_skipped_dir(name: &std::ffi::OsStr) -> bool {
    let name = name.to_string_lossy();
    name.starts_with('.') || name.starts_with('_') || name.eq_ignore_ascii_case("images")
}

fn file_mtime(path: &Path) -> i64 {
    path.metadata()
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

pub fn categories(vault: &Path, conn: &Connection) -> Result<Vec<Category>, String> {
    let notes = db::list_summaries(conn, None)?;
    let mut map = std::collections::BTreeMap::<String, usize>::new();
    for n in notes {
        if n.category.is_empty() {
            continue;
        }
        *map.entry(n.category.clone()).or_insert(0) += 1;
        let mut acc = String::new();
        for part in n.category.split('/') {
            if part.is_empty() {
                continue;
            }
            if !acc.is_empty() {
                acc.push('/');
            }
            acc.push_str(part);
            map.entry(acc.clone()).or_insert(0);
        }
    }
    for entry in WalkDir::new(vault)
        .into_iter()
        .filter_entry(|e| e.depth() == 0 || !is_skipped_dir(e.file_name()))
        .filter_map(|e| e.ok())
    {
        let path = entry.path();
        if !path.is_dir() || path == vault {
            continue;
        }
        if let Ok(rel) = path.strip_prefix(vault) {
            let name = rel.to_string_lossy().replace('\\', "/");
            if !name.is_empty() {
                map.entry(name).or_insert(0);
            }
        }
    }
    Ok(map
        .into_iter()
        .map(|(name, count)| Category { name, count })
        .collect())
}

pub fn library_from_conn(vault: &Path, conn: &Connection) -> Result<(Vec<Category>, Vec<NoteSummary>), String> {
    Ok((categories(vault, conn)?, db::list_summaries(conn, None)?))
}

pub fn save_note(vault: &Path, input: SaveNoteInput) -> Result<Note, String> {
    let category = sanitize_category(&input.category);
    let dir = category_dir(vault, &category);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let (dest_rel, slug) = if let Some(existing) = input.path.as_ref() {
        let old = abs_note_path(vault, existing);
        let base = Path::new(existing)
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("note")
            .to_string();
        // ย้ายหมวดแล้วชื่อไฟล์ชนกัน ต้องไม่เขียนทับโน้ตอื่น
        let slug = crate::organize::unique_slug(vault, &category, &base, Some(existing));
        let new_rel = format!("{category}/{slug}.md");
        let new_abs = abs_note_path(vault, &new_rel);
        if old != new_abs {
            if let Some(parent) = new_abs.parent() {
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            if old.exists() {
                fs::rename(&old, &new_abs).map_err(|e| e.to_string())?;
            }
            let conn = db::open_db(vault)?;
            db::delete_note_index(&conn, existing)?;
            crate::organize::apply_path_remap(vault, existing, &new_rel)?;
        }
        (new_rel, slug)
    } else {
        let mut slug = slugify(&input.title);
        let mut rel = format!("{category}/{slug}.md");
        let mut n = 2;
        while abs_note_path(vault, &rel).exists() {
            slug = format!("{}-{}", slugify(&input.title), n);
            rel = format!("{category}/{slug}.md");
            n += 1;
        }
        crate::space::drop_shares(vault, &rel)?;
        (rel, slug)
    };
    let note = Note {
        path: dest_rel.clone(),
        slug,
        title: input.title,
        category,
        tags: input.tags,
        related: input.related,
        updated: Local::now().format("%Y-%m-%d").to_string(),
        body: input.body,
    };
    let abs = abs_note_path(vault, &dest_rel);
    fs::write(&abs, note_parse::serialize_note(&note)).map_err(|e| e.to_string())?;
    let conn = db::open_db(vault)?;
    db::replace_note(&conn, &note, file_mtime(&abs))?;
    Ok(note)
}

pub fn delete_note(vault: &Path, rel: &str) -> Result<(), String> {
    let abs = abs_note_path(vault, rel);
    let title = if abs.exists() {
        fs::read_to_string(&abs)
            .ok()
            .map(|raw| note_parse::parse_note(&raw, &abs, vault).title)
            .unwrap_or_else(|| rel.to_string())
    } else {
        rel.to_string()
    };
    crate::trash::trash_note(vault, rel, &title)?;
    let conn = db::open_db(vault)?;
    db::delete_note_index(&conn, rel)?;
    Ok(())
}

pub fn create_category(vault: &Path, name: &str) -> Result<String, String> {
    let name = sanitize_category(name);
    let dir = category_dir(vault, &name);
    if !dir.exists() {
        crate::space::drop_shares(vault, &name)?;
    }
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    Ok(name)
}

pub fn delete_category(vault: &Path, name: &str) -> Result<(), String> {
    crate::trash::trash_category(vault, name)?;
    rebuild_index(vault)?;
    Ok(())
}

pub fn read_note_file(vault: &Path, rel: &str) -> Result<Note, String> {
    let abs = abs_note_path(vault, rel);
    let raw = fs::read_to_string(&abs).map_err(|e| e.to_string())?;
    Ok(note_parse::parse_note(&raw, &abs, vault))
}

pub fn state_payload(vault: PathBuf) -> Result<LibraryState, String> {
    let conn = rebuild_index(&vault)?;
    let (categories, notes) = library_from_conn(&vault, &conn)?;
    Ok(LibraryState {
        vault_path: vault.to_string_lossy().to_string(),
        categories,
        notes,
        trash_count: crate::trash::trash_count(&vault),
        starred_notes: crate::organize::load_stars(&vault).notes,
        starred_categories: crate::organize::load_stars(&vault).categories,
        category_colors: crate::organize::load_category_colors(&vault),
        shared_notes: Vec::new(),
        shared_categories: Vec::new(),
        shares: crate::space::load_shares(&vault),
    })
}

const MAX_IMAGE_BYTES: usize = 8 * 1024 * 1024;

pub fn attach_image_file(vault: &Path, category: &str, note_path: Option<&str>, src: &Path) -> Result<AttachedImage, String> {
    let bytes = fs::read(src).map_err(|e| e.to_string())?;
    let name = src
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("image.png");
    save_image_bytes(vault, category, note_path, name, &bytes)
}

pub fn attach_image_payload(vault: &Path, input: AttachImageBytes) -> Result<AttachedImage, String> {
    let raw = input.data_base64;
    let raw = raw
        .split(',')
        .next_back()
        .unwrap_or(&raw)
        .trim();
    let bytes = base64::Engine::decode(&base64::engine::general_purpose::STANDARD, raw)
        .map_err(|e| format!("อ่านรูปไม่สำเร็จ: {e}"))?;
    let name = if input.filename.trim().is_empty() {
        default_name_for_mime(&input.mime)
    } else {
        input.filename
    };
    save_image_bytes(
        vault,
        &input.category,
        input.note_path.as_deref(),
        &name,
        &bytes,
    )
}

fn default_name_for_mime(mime: &str) -> String {
    let ext = match mime {
        "image/jpeg" => "jpg",
        "image/gif" => "gif",
        "image/webp" => "webp",
        _ => "png",
    };
    format!("paste.{ext}")
}

fn save_image_bytes(
    vault: &Path,
    category: &str,
    note_path: Option<&str>,
    filename: &str,
    bytes: &[u8],
) -> Result<AttachedImage, String> {
    if bytes.is_empty() {
        return Err("ไฟล์รูปว่าง".into());
    }
    if bytes.len() > MAX_IMAGE_BYTES {
        return Err("รูปใหญ่เกิน 8MB".into());
    }
    let category = sanitize_category(category);
    let dir = if let Some(rel) = note_path.filter(|p| !p.is_empty()) {
        abs_note_path(vault, rel)
            .parent()
            .map(|p| p.to_path_buf())
            .unwrap_or_else(|| category_dir(vault, &category))
    } else {
        category_dir(vault, &category)
    };
    let img_dir = dir.join("images");
    fs::create_dir_all(&img_dir).map_err(|e| e.to_string())?;
    let stamp = Local::now().format("%Y%m%d-%H%M%S");
    let safe = sanitize_filename(filename);
    let dest_name = format!("{stamp}-{safe}");
    let dest = img_dir.join(&dest_name);
    fs::write(&dest, bytes).map_err(|e| e.to_string())?;
    let rel_src = format!("images/{dest_name}");
    let alt = Path::new(&safe)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("image");
    Ok(AttachedImage {
        markdown: format!("![{alt}]({rel_src})"),
        rel_src,
    })
}

fn sanitize_filename(name: &str) -> String {
    let name = Path::new(name)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("image.png");
    let mut out = String::new();
    for ch in name.chars() {
        if ch.is_ascii_alphanumeric() || ch == '.' || ch == '-' || ch == '_' {
            out.push(ch);
        } else if !out.ends_with('-') {
            out.push('-');
        }
    }
    if !out.contains('.') {
        out.push_str(".png");
    }
    if out.trim_matches('-').is_empty() {
        "image.png".into()
    } else {
        out.trim_matches('-').to_string()
    }
}

/// โน้ตที่คนอื่นแก้ได้อาจอ้างไฟล์ใดก็ได้ในคลัง จึงเปิดให้เฉพาะไฟล์รูป ไม่ใช่โน้ตอื่น
pub fn is_image_file(path: &Path) -> bool {
    let ext = path.extension().and_then(|s| s.to_str()).unwrap_or("").to_ascii_lowercase();
    matches!(ext.as_str(), "png" | "jpg" | "jpeg" | "gif" | "webp" | "svg" | "bmp" | "avif" | "ico")
}

pub fn read_note_image(vault: &Path, note_path: &str, src: &str) -> Result<String, String> {
    let src = src.trim();
    if src.starts_with("http://") || src.starts_with("https://") || src.starts_with("data:") {
        return Ok(src.to_string());
    }
    let note_abs = abs_note_path(vault, note_path);
    let base = note_abs
        .parent()
        .map(|p| p.to_path_buf())
        .unwrap_or_else(|| vault.to_path_buf());
    let mut file = base;
    for part in src.replace('\\', "/").split('/') {
        if part.is_empty() || part == "." {
            continue;
        }
        if part == ".." {
            return Err("พาธรูปไม่ถูกต้อง".into());
        }
        file.push(part);
    }
    let vault_c = vault.canonicalize().map_err(|e| e.to_string())?;
    let file_c = file.canonicalize().map_err(|_| "ไม่พบไฟล์รูป".to_string())?;
    if !file_c.starts_with(&vault_c) {
        return Err("พาธรูปอยู่นอกคลัง".into());
    }
    if crate::space::in_profiles(&vault_c, &file_c) {
        return Err("พาธรูปอยู่นอกคลัง".into());
    }
    if !is_image_file(&file_c) {
        return Err("ไม่พบไฟล์รูป".into());
    }
    let bytes = fs::read(&file_c).map_err(|e| e.to_string())?;
    if bytes.len() > MAX_IMAGE_BYTES * 2 {
        return Err("รูปใหญ่เกินกว่าจะแสดง".into());
    }
    let mime = match file_c
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase()
        .as_str()
    {
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        _ => "image/png",
    };
    let b64 = base64::Engine::encode(&base64::engine::general_purpose::STANDARD, &bytes);
    Ok(format!("data:{mime};base64,{b64}"))
}
