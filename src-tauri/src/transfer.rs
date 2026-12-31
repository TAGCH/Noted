use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

use tauri::AppHandle;
use walkdir::WalkDir;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

use crate::auth::{self, AuthState, ProfileImport};
use crate::{space, vault};

const CONTENT_KIND: &str = "noted-content";

#[derive(serde::Serialize)]
pub struct TransferResult {
    pub cancelled: bool,
    pub message: String,
    pub kind: String,
    pub still_signed_in: bool,
    pub user: Option<auth::PublicUser>,
}

impl TransferResult {
    pub fn cancelled() -> Self {
        Self {
            cancelled: true,
            message: String::new(),
            kind: String::new(),
            still_signed_in: true,
            user: None,
        }
    }

    fn done(kind: &str, message: String) -> Self {
        Self {
            cancelled: false,
            message,
            kind: kind.into(),
            still_signed_in: true,
            user: None,
        }
    }
}

pub fn write_content_zip(vault: &Path, dest: &Path) -> Result<usize, String> {
    let file = File::create(dest).map_err(|e| e.to_string())?;
    let mut zip = ZipWriter::new(file);
    let options = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
    zip.start_file("manifest.json", options)
        .map_err(|e| e.to_string())?;
    let manifest = serde_json::json!({ "kind": CONTENT_KIND, "version": 1 });
    zip.write_all(manifest.to_string().as_bytes())
        .map_err(|e| e.to_string())?;

    let mut count = 0;
    for entry in WalkDir::new(vault)
        .into_iter()
        .filter_entry(|e| !e.file_name().eq_ignore_ascii_case(space::PROFILES_DIR))
        .filter_map(|e| e.ok()) {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let rel = path.strip_prefix(vault).map_err(|e| e.to_string())?;
        let name = rel.to_string_lossy().replace('\\', "/");
        if !space::portable(rel) {
            continue;
        }
        zip.start_file(&name, options).map_err(|e| e.to_string())?;
        let bytes = fs::read(path).map_err(|e| e.to_string())?;
        zip.write_all(&bytes).map_err(|e| e.to_string())?;
        count += 1;
    }
    zip.finish().map_err(|e| e.to_string())?;
    Ok(count)
}

pub fn import_content_zip(vault: &Path, src: &Path) -> Result<usize, String> {
    let file = File::open(src).map_err(|e| e.to_string())?;
    let mut archive = ZipArchive::new(file).map_err(|_| "ไฟล์เนื้อหาอ่านไม่ได้".to_string())?;
    let mut found_manifest = false;
    let mut files: Vec<(PathBuf, Vec<u8>)> = Vec::new();
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
        if entry.is_dir() {
            continue;
        }
        let Some(enclosed) = entry.enclosed_name().map(|p| p.to_path_buf()) else {
            return Err("ไฟล์ในแพ็กเกจมีเส้นทางที่ไม่ปลอดภัย".into());
        };
        let name = enclosed.to_string_lossy().replace('\\', "/");
        if name == "manifest.json" {
            let mut raw = String::new();
            entry.read_to_string(&mut raw).map_err(|e| e.to_string())?;
            let kind = serde_json::from_str::<serde_json::Value>(&raw)
                .ok()
                .and_then(|v| v.get("kind").and_then(|k| k.as_str()).map(str::to_string));
            if kind.as_deref() != Some(CONTENT_KIND) {
                return Err("ไม่ใช่ไฟล์เนื้อหาของ Noted".into());
            }
            found_manifest = true;
            continue;
        }
        if !space::portable(&enclosed) {
            continue;
        }
        let mut bytes = Vec::new();
        entry.read_to_end(&mut bytes).map_err(|e| e.to_string())?;
        files.push((enclosed, bytes));
    }
    if !found_manifest {
        return Err("ไม่ใช่ไฟล์เนื้อหาของ Noted".into());
    }
    for (rel, bytes) in &files {
        let dest = vault.join(rel);
        if let Some(parent) = dest.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        fs::write(&dest, bytes).map_err(|e| e.to_string())?;
    }
    vault::rebuild_index(vault)?;
    Ok(files.len())
}

pub fn import_any(app: &AppHandle, state: &AuthState, vault: &Path, src: &Path, token: &str) -> Result<TransferResult, String> {
    let ext = src
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if ext == "json" {
        let raw = fs::read_to_string(src).map_err(|e| e.to_string())?;
        let imported: ProfileImport = auth::import_profile(app, state, &raw, token)?;
        return Ok(TransferResult {
            cancelled: false,
            message: if imported.trashed > 0 {
                format!(
                    "นำเข้าโปรไฟล์ {} บัญชีแล้ว ย้าย {} บัญชีที่ไม่อยู่ในไฟล์ไปถังขยะ",
                    imported.count, imported.trashed
                )
            } else {
                format!("นำเข้าโปรไฟล์ {} บัญชีแล้ว", imported.count)
            },
            kind: "profile".into(),
            still_signed_in: imported.still_signed_in,
            user: imported.user,
        });
    }
    if ext == "zip" {
        let count = import_content_zip(vault, src)?;
        return Ok(TransferResult::done(
            "content",
            format!("นำเข้าเนื้อหา {count} ไฟล์แล้ว ไฟล์ชื่อซ้ำถูกเขียนทับ"),
        ));
    }
    Err("เลือกไฟล์ .zip ของเนื้อหา หรือ .json ของโปรไฟล์".into())
}

pub fn bootstrap_import_profile(app: &AppHandle, src: &Path) -> Result<TransferResult, String> {
    let ext = src
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if ext != "json" {
        return Err("เลือกไฟล์ .json ของโปรไฟล์".into());
    }
    let raw = fs::read_to_string(src).map_err(|e| e.to_string())?;
    let imported: ProfileImport = auth::bootstrap_import_profile(app, &raw)?;
    Ok(TransferResult {
        cancelled: false,
        message: format!("นำเข้าโปรไฟล์ {} บัญชีแล้ว", imported.count),
        kind: "profile".into(),
        still_signed_in: false,
        user: None,
    })
}
