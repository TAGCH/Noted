use crate::db;
use crate::models::Note;
use crate::note_parse::{self, abs_note_path, category_dir, sanitize_category, slugify};
use chrono::Local;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use walkdir::WalkDir;

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct Stars {
    #[serde(default)]
    pub notes: Vec<String>,
    #[serde(default)]
    pub categories: Vec<String>,
}

fn stars_path(vault: &Path) -> PathBuf {
    vault.join("_stars.json")
}

pub fn load_stars(vault: &Path) -> Stars {
    fs::read_to_string(stars_path(vault))
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

pub fn save_stars(vault: &Path, stars: &Stars) -> Result<(), String> {
    fs::write(
        stars_path(vault),
        serde_json::to_string_pretty(stars).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())
}

fn remap_prefix(items: &[String], from: &str, to: &str) -> Vec<String> {
    let prefix = format!("{from}/");
    items
        .iter()
        .map(|p| {
            if p == from {
                to.to_string()
            } else if let Some(rest) = p.strip_prefix(&prefix) {
                format!("{to}/{rest}")
            } else {
                p.clone()
            }
        })
        .collect()
}

pub fn apply_path_remap(vault: &Path, from: &str, to: &str) -> Result<(), String> {
    let mut stars = load_stars(vault);
    stars.notes = remap_prefix(&stars.notes, from, to);
    stars.categories = remap_prefix(&stars.categories, from, to);
    save_stars(vault, &stars)?;
    crate::space::remap_shares(vault, from, to)?;
    remap_category_colors(vault, from, to)
}

pub type CategoryColors = BTreeMap<String, String>;

fn colors_path(vault: &Path) -> PathBuf {
    vault.join("_category_colors.json")
}

pub fn load_category_colors(vault: &Path) -> CategoryColors {
    fs::read_to_string(colors_path(vault))
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn save_category_colors(vault: &Path, colors: &CategoryColors) -> Result<(), String> {
    fs::write(
        colors_path(vault),
        serde_json::to_string_pretty(colors).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())
}

fn remap_category_colors(vault: &Path, from: &str, to: &str) -> Result<(), String> {
    let colors = load_category_colors(vault);
    if colors.is_empty() {
        return Ok(());
    }
    let prefix = format!("{from}/");
    let remapped = colors
        .into_iter()
        .map(|(path, color)| {
            if path == from {
                (to.to_string(), color)
            } else if let Some(rest) = path.strip_prefix(&prefix) {
                (format!("{to}/{rest}"), color)
            } else {
                (path, color)
            }
        })
        .collect();
    save_category_colors(vault, &remapped)
}

fn normalize_hex(raw: &str) -> Result<String, String> {
    let value = raw.trim();
    let hex = value.strip_prefix('#').unwrap_or(value);
    if hex.len() != 6 || !hex.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err("สีหมวดต้องเป็นรหัส #RRGGBB".into());
    }
    Ok(format!("#{}", hex.to_ascii_lowercase()))
}

pub fn set_category_color(vault: &Path, name: &str, color: Option<String>) -> Result<String, String> {
    let name = sanitize_category(name);
    if name.is_empty() {
        return Err("ชื่อหมวดไม่ถูกต้อง".into());
    }
    let mut colors = load_category_colors(vault);
    match color.filter(|c| !c.trim().is_empty()) {
        Some(raw) => {
            let hex = normalize_hex(&raw)?;
            colors.insert(name, hex.clone());
            save_category_colors(vault, &colors)?;
            Ok(hex)
        }
        None => {
            colors.remove(&name);
            save_category_colors(vault, &colors)?;
            Ok(String::new())
        }
    }
}

pub fn toggle_star_note(vault: &Path, path: &str) -> Result<bool, String> {
    let mut stars = load_stars(vault);
    if let Some(i) = stars.notes.iter().position(|p| p == path) {
        stars.notes.remove(i);
        save_stars(vault, &stars)?;
        Ok(false)
    } else {
        stars.notes.push(path.to_string());
        save_stars(vault, &stars)?;
        Ok(true)
    }
}

pub fn toggle_star_category(vault: &Path, name: &str) -> Result<bool, String> {
    let name = sanitize_category(name);
    let mut stars = load_stars(vault);
    if let Some(i) = stars.categories.iter().position(|p| p == &name) {
        stars.categories.remove(i);
        save_stars(vault, &stars)?;
        Ok(false)
    } else {
        stars.categories.push(name);
        save_stars(vault, &stars)?;
        Ok(true)
    }
}

fn parent_of(path: &str) -> String {
    path.rsplit_once('/')
        .map(|(p, _)| p.to_string())
        .unwrap_or_default()
}

fn last_seg(path: &str) -> &str {
    path.rsplit_once('/').map(|(_, s)| s).unwrap_or(path)
}

fn join_parent(parent: &str, name: &str) -> String {
    if parent.is_empty() {
        name.to_string()
    } else {
        format!("{parent}/{name}")
    }
}

fn is_inside(from: &str, dest: &str) -> bool {
    dest == from || dest.starts_with(&format!("{from}/"))
}

fn rewrite_notes_in_dir(vault: &Path, dir: &Path) -> Result<(), String> {
    for entry in WalkDir::new(dir).into_iter().filter_map(|e| e.ok()) {
        let path = entry.path();
        if path.extension().and_then(|s| s.to_str()) != Some("md") {
            continue;
        }
        let raw = fs::read_to_string(path).map_err(|e| e.to_string())?;
        let mut note = note_parse::parse_note(&raw, path, vault);
        note.updated = Local::now().format("%Y-%m-%d").to_string();
        fs::write(path, note_parse::serialize_note(&note)).map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn move_relocate(src: &Path, dest: &Path) -> Result<(), String> {
    if dest.exists() {
        return Err("ปลายทางมีชื่อนี้อยู่แล้ว".into());
    }
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::rename(src, dest).or_else(|_| {
        copy_dir_or_file(src, dest)?;
        if src.is_dir() {
            fs::remove_dir_all(src)
        } else {
            fs::remove_file(src)
        }
    })
    .map_err(|e| e.to_string())
}

fn copy_dir_or_file(src: &Path, dest: &Path) -> std::io::Result<()> {
    if src.is_file() {
        if let Some(parent) = dest.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::copy(src, dest)?;
        return Ok(());
    }
    fs::create_dir_all(dest)?;
    for entry in fs::read_dir(src)? {
        let entry = entry?;
        let to = dest.join(entry.file_name());
        if entry.path().is_dir() {
            copy_dir_or_file(&entry.path(), &to)?;
        } else {
            fs::copy(entry.path(), to)?;
        }
    }
    Ok(())
}

pub fn rename_category(vault: &Path, from: &str, new_name: &str) -> Result<String, String> {
    let from = sanitize_category(from);
    let new_name = sanitize_category(new_name);
    let new_seg = last_seg(&new_name);
    if from.is_empty() || new_seg.is_empty() {
        return Err("ชื่อหมวดไม่ถูกต้อง".into());
    }
    let to = join_parent(&parent_of(&from), new_seg);
    if to == from {
        return Ok(to);
    }
    relocate_category(vault, &from, &to)
}

pub fn move_category(vault: &Path, from: &str, new_parent: &str) -> Result<String, String> {
    let from = sanitize_category(from);
    let new_parent = if new_parent.trim().is_empty() {
        String::new()
    } else {
        sanitize_category(new_parent)
    };
    if from.is_empty() {
        return Err("ไม่ระบุหมวดที่จะย้าย".into());
    }
    if !new_parent.is_empty() && is_inside(&from, &new_parent) {
        return Err("ย้ายหมวดเข้าตัวเองหรือหมวดย่อยไม่ได้".into());
    }
    let to = join_parent(&new_parent, last_seg(&from));
    if to == from {
        return Ok(to);
    }
    relocate_category(vault, &from, &to)
}

fn relocate_category(vault: &Path, from: &str, to: &str) -> Result<String, String> {
    let src = category_dir(vault, from);
    let dest = category_dir(vault, to);
    if !src.exists() {
        return Err("ไม่พบหมวดนี้".into());
    }
    let vault_c = vault.canonicalize().map_err(|e| e.to_string())?;
    let src_c = src.canonicalize().map_err(|e| e.to_string())?;
    if src_c == vault_c || !src_c.starts_with(&vault_c) {
        return Err("ไม่สามารถย้ายโฟลเดอร์คลังหลัก".into());
    }
    move_relocate(&src, &dest)?;
    rewrite_notes_in_dir(vault, &dest)?;
    apply_path_remap(vault, from, to)?;
    crate::vault::rebuild_index(vault)?;
    Ok(to.to_string())
}

pub fn rename_note(vault: &Path, path: &str, new_title: &str) -> Result<Note, String> {
    let title = new_title.trim();
    if title.is_empty() {
        return Err("ชื่อโน้ตว่างไม่ได้".into());
    }
    let abs = abs_note_path(vault, path);
    if !abs.exists() {
        return Err("ไม่พบโน้ตนี้".into());
    }
    let raw = fs::read_to_string(&abs).map_err(|e| e.to_string())?;
    let mut note = note_parse::parse_note(&raw, &abs, vault);
    note.title = title.to_string();
    note.updated = Local::now().format("%Y-%m-%d").to_string();
    let new_slug = unique_slug(vault, &note.category, &slugify(title), Some(path));
    let new_rel = format!("{}/{}.md", note.category, new_slug);
    let new_abs = abs_note_path(vault, &new_rel);
    if new_rel != path {
        move_relocate(&abs, &new_abs)?;
        let mut stars = load_stars(vault);
        stars.notes = stars
            .notes
            .into_iter()
            .map(|p| if p == path { new_rel.clone() } else { p })
            .collect();
        save_stars(vault, &stars)?;
        crate::space::remap_shares(vault, path, &new_rel)?;
        let conn = db::open_db(vault)?;
        db::delete_note_index(&conn, path)?;
    }
    note.path = new_rel.clone();
    note.slug = new_slug;
    let abs = abs_note_path(vault, &new_rel);
    fs::write(&abs, note_parse::serialize_note(&note)).map_err(|e| e.to_string())?;
    let conn = db::open_db(vault)?;
    db::replace_note(&conn, &note, file_mtime(&abs))?;
    Ok(note)
}

pub fn unique_slug(vault: &Path, category: &str, base: &str, keep_path: Option<&str>) -> String {
    let mut slug = base.to_string();
    let mut n = 2;
    loop {
        let rel = format!("{category}/{slug}.md");
        if keep_path == Some(rel.as_str()) || !abs_note_path(vault, &rel).exists() {
            return slug;
        }
        slug = format!("{base}-{n}");
        n += 1;
    }
}

pub fn move_note(vault: &Path, path: &str, new_category: &str) -> Result<Note, String> {
    let category = sanitize_category(new_category);
    let abs = abs_note_path(vault, path);
    if !abs.exists() {
        return Err("ไม่พบโน้ตนี้".into());
    }
    let raw = fs::read_to_string(&abs).map_err(|e| e.to_string())?;
    let mut note = note_parse::parse_note(&raw, &abs, vault);
    if note.category == category {
        return Ok(note);
    }
    let old_dir = abs.parent().map(|p| p.to_path_buf()).unwrap_or_else(|| vault.to_path_buf());
    let dest_dir = category_dir(vault, &category);
    fs::create_dir_all(&dest_dir).map_err(|e| e.to_string())?;
    let new_rel = format!("{category}/{}.md", note.slug);
    let mut new_abs = abs_note_path(vault, &new_rel);
    if new_abs.exists() {
        let slug = unique_slug(vault, &category, &note.slug, None);
        note.slug = slug.clone();
        new_abs = abs_note_path(vault, &format!("{category}/{slug}.md"));
    }
    let final_rel = format!("{}/{}.md", category, note.slug);
    move_note_images(&note.body, &old_dir, &dest_dir)?;
    move_relocate(&abs, &new_abs)?;
    note.category = category;
    note.path = final_rel.clone();
    note.updated = Local::now().format("%Y-%m-%d").to_string();
    fs::write(&new_abs, note_parse::serialize_note(&note)).map_err(|e| e.to_string())?;
    let mut stars = load_stars(vault);
    stars.notes = stars
        .notes
        .into_iter()
        .map(|p| if p == path { final_rel.clone() } else { p })
        .collect();
    save_stars(vault, &stars)?;
    crate::space::remap_shares(vault, path, &final_rel)?;
    let conn = db::open_db(vault)?;
    db::delete_note_index(&conn, path)?;
    db::replace_note(&conn, &note, file_mtime(&new_abs))?;
    Ok(note)
}

fn move_note_images(body: &str, old_dir: &Path, new_dir: &Path) -> Result<(), String> {
    let dest_images = new_dir.join("images");
    let src_images = old_dir.join("images");
    for name in referenced_images(body) {
        let src = src_images.join(&name);
        if !src.exists() {
            continue;
        }
        fs::create_dir_all(&dest_images).map_err(|e| e.to_string())?;
        let dest = dest_images.join(&name);
        if dest.exists() {
            continue;
        }
        fs::copy(&src, &dest).map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn referenced_images(body: &str) -> Vec<String> {
    let mut names = Vec::new();
    let mut rest = body;
    while let Some(idx) = rest.find("(images/") {
        rest = &rest[idx + 8..];
        let end = rest.find(')').unwrap_or(rest.len());
        let name = rest[..end].trim().trim_matches('"').replace('\\', "/");
        if let Some(file) = name.rsplit('/').next() {
            if !file.is_empty() {
                names.push(file.to_string());
            }
        }
        rest = &rest[end.min(rest.len())..];
    }
    names
}

fn file_mtime(path: &Path) -> i64 {
    path.metadata()
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}
