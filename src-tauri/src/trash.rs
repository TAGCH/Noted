use crate::models::TrashItem;
use crate::note_parse::{abs_note_path, category_dir, sanitize_category};
use chrono::{Duration, Local};
use std::fs;
use std::path::{Path, PathBuf};

const RETENTION_DAYS: i64 = 7;

pub fn trash_root(vault: &Path) -> PathBuf {
    vault.join("_trash")
}

fn item_dir(vault: &Path, id: &str) -> PathBuf {
    trash_root(vault).join(id)
}

/// รหัสมาจากหน้าจอ ต้องไม่ชี้ออกนอกถังขยะ
fn existing_item(vault: &Path, id: &str) -> Result<PathBuf, String> {
    let dir = item_dir(vault, id);
    let safe = !id.is_empty() && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
    if !safe || !dir.exists() {
        return Err("ไม่พบรายการในถังขยะ".into());
    }
    Ok(dir)
}

fn new_id() -> String {
    Local::now().format("%Y%m%d-%H%M%S-%f").to_string()
}

fn now_rfc3339() -> String {
    Local::now().to_rfc3339()
}

fn expires_rfc3339() -> String {
    (Local::now() + Duration::days(RETENTION_DAYS)).to_rfc3339()
}

fn write_meta(dir: &Path, item: &TrashItem) -> Result<(), String> {
    fs::write(
        dir.join("meta.json"),
        serde_json::to_string_pretty(item).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())
}

fn read_meta(dir: &Path) -> Result<TrashItem, String> {
    let raw = fs::read_to_string(dir.join("meta.json")).map_err(|e| e.to_string())?;
    serde_json::from_str(&raw).map_err(|e| e.to_string())
}

fn is_expired(item: &TrashItem) -> bool {
    chrono::DateTime::parse_from_rfc3339(&item.expires_at)
        .map(|dt| Local::now().timestamp() > dt.timestamp())
        .unwrap_or(false)
}

pub fn purge_expired(vault: &Path) -> Result<usize, String> {
    let root = trash_root(vault);
    if !root.exists() {
        return Ok(0);
    }
    let mut n = 0usize;
    for entry in fs::read_dir(&root).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let expired = read_meta(&path).map(|m| is_expired(&m)).unwrap_or(true);
        if expired {
            let _ = fs::remove_dir_all(&path);
            n += 1;
        }
    }
    Ok(n)
}

pub fn list_trash(vault: &Path) -> Result<Vec<TrashItem>, String> {
    purge_expired(vault)?;
    let root = trash_root(vault);
    if !root.exists() {
        return Ok(Vec::new());
    }
    let mut items = Vec::new();
    for entry in fs::read_dir(&root).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if path.is_dir() {
            if let Ok(meta) = read_meta(&path) {
                if !is_expired(&meta) {
                    items.push(meta);
                }
            }
        }
    }
    items.sort_by(|a, b| b.deleted_at.cmp(&a.deleted_at));
    Ok(items)
}

pub fn trash_count(vault: &Path) -> usize {
    list_trash(vault).map(|v| v.len()).unwrap_or(0)
}

fn count_md(path: &Path) -> usize {
    let mut n = 0usize;
    if let Ok(walker) = fs::read_dir(path) {
        for entry in walker.flatten() {
            let p = entry.path();
            if p.is_dir() {
                n += count_md(&p);
            } else if p.extension().and_then(|s| s.to_str()) == Some("md") {
                n += 1;
            }
        }
    }
    n
}

pub fn trash_note(vault: &Path, rel: &str, title: &str) -> Result<TrashItem, String> {
    let abs = abs_note_path(vault, rel);
    if !abs.exists() {
        return Err("ไม่พบโน้ตนี้".into());
    }
    let id = new_id();
    let dir = item_dir(vault, &id);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let dest = dir.join("item.md");
    fs::rename(&abs, &dest).or_else(|_| {
        fs::copy(&abs, &dest).and_then(|_| fs::remove_file(&abs))
    }).map_err(|e| e.to_string())?;
    let item = TrashItem {
        id: id.clone(),
        kind: "note".into(),
        title: if title.is_empty() {
            rel.to_string()
        } else {
            title.to_string()
        },
        original_path: rel.to_string(),
        deleted_at: now_rfc3339(),
        expires_at: expires_rfc3339(),
        note_count: 1,
    };
    write_meta(&dir, &item)?;
    crate::space::drop_shares(vault, rel)?;
    Ok(item)
}

pub fn trash_category(vault: &Path, name: &str) -> Result<TrashItem, String> {
    let name = sanitize_category(name);
    if name.is_empty() {
        return Err("ไม่ระบุหมวดที่จะลบ".into());
    }
    let dir = category_dir(vault, &name);
    let vault_c = vault.canonicalize().map_err(|e| e.to_string())?;
    if !dir.exists() {
        return Err("ไม่พบหมวดนี้".into());
    }
    let dir_c = dir.canonicalize().map_err(|e| e.to_string())?;
    if dir_c == vault_c || !dir_c.starts_with(&vault_c) {
        return Err("ไม่สามารถลบโฟลเดอร์คลังหลัก".into());
    }
    let notes = count_md(&dir_c);
    let id = new_id();
    let trash_dir = item_dir(vault, &id);
    fs::create_dir_all(&trash_dir).map_err(|e| e.to_string())?;
    let tree = trash_dir.join("tree");
    fs::rename(&dir_c, &tree).or_else(|_| {
        copy_dir_all(&dir_c, &tree).and_then(|_| fs::remove_dir_all(&dir_c))
    }).map_err(|e| e.to_string())?;
    let item = TrashItem {
        id: id.clone(),
        kind: "category".into(),
        title: name.clone(),
        original_path: name,
        deleted_at: now_rfc3339(),
        expires_at: expires_rfc3339(),
        note_count: notes,
    };
    write_meta(&trash_dir, &item)?;
    crate::space::drop_shares(vault, &item.original_path)?;
    Ok(item)
}

fn copy_dir_all(src: &Path, dst: &Path) -> std::io::Result<()> {
    fs::create_dir_all(dst)?;
    for entry in fs::read_dir(src)? {
        let entry = entry?;
        let to = dst.join(entry.file_name());
        if entry.path().is_dir() {
            copy_dir_all(&entry.path(), &to)?;
        } else {
            fs::copy(entry.path(), to)?;
        }
    }
    Ok(())
}

pub fn restore(vault: &Path, id: &str) -> Result<String, String> {
    let dir = existing_item(vault, id)?;
    let item = read_meta(&dir)?;
    match item.kind.as_str() {
        "note" => {
            let src = dir.join("item.md");
            let mut dest = abs_note_path(vault, &item.original_path);
            if dest.exists() {
                dest = unique_file(&dest);
            }
            if let Some(parent) = dest.parent() {
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            fs::rename(&src, &dest).or_else(|_| {
                fs::copy(&src, &dest).map(|_| ())
            }).map_err(|e| e.to_string())?;
        }
        "category" => {
            let src = dir.join("tree");
            let mut dest = category_dir(vault, &item.original_path);
            if dest.exists() {
                dest = unique_dir(&dest);
            }
            if let Some(parent) = dest.parent() {
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            fs::rename(&src, &dest).or_else(|_| {
                copy_dir_all(&src, &dest)
            }).map_err(|e| e.to_string())?;
        }
        _ => return Err("ประเภทรายการไม่รู้จัก".into()),
    }
    let _ = fs::remove_dir_all(&dir);
    Ok(item.original_path)
}

fn unique_file(path: &Path) -> PathBuf {
    let parent = path.parent().unwrap_or_else(|| Path::new("."));
    let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or("note");
    let ext = path.extension().and_then(|s| s.to_str()).unwrap_or("md");
    for i in 2..1000 {
        let candidate = parent.join(format!("{stem}-restored-{i}.{ext}"));
        if !candidate.exists() {
            return candidate;
        }
    }
    parent.join(format!("{stem}-restored.{ext}"))
}

fn unique_dir(path: &Path) -> PathBuf {
    let parent = path.parent().unwrap_or_else(|| Path::new("."));
    let name = path.file_name().and_then(|s| s.to_str()).unwrap_or("folder");
    for i in 2..1000 {
        let candidate = parent.join(format!("{name}-restored-{i}"));
        if !candidate.exists() {
            return candidate;
        }
    }
    parent.join(format!("{name}-restored"))
}

pub fn empty_trash(vault: &Path) -> Result<usize, String> {
    let root = trash_root(vault);
    if !root.exists() {
        return Ok(0);
    }
    let mut n = 0usize;
    for entry in fs::read_dir(&root).map_err(|e| e.to_string())? {
        let path = entry.map_err(|e| e.to_string())?.path();
        if path.is_dir() {
            let _ = fs::remove_dir_all(&path);
            n += 1;
        }
    }
    Ok(n)
}

pub fn purge_one(vault: &Path, id: &str) -> Result<(), String> {
    let dir = existing_item(vault, id)?;
    fs::remove_dir_all(&dir).map_err(|e| e.to_string())
}
