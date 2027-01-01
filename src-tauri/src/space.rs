//! คลังโน้ตแยกตามโปรไฟล์ และการแชร์โน้ตระหว่างโปรไฟล์
//!
//! โฟลเดอร์คลังหลักเป็นของผู้ดูแลหนึ่งคน (บันทึกใน `_owner.json`) โน้ตที่มีอยู่ก่อนจึงไม่ต้องย้ายไฟล์
//! โปรไฟล์อื่นเก็บที่ `_profiles/<ชื่อผู้ใช้>-<รหัสบัญชี>` ซึ่งดัชนีของคลังหลักข้ามเสมอ

use crate::auth::StoredUser;
use crate::db::{self, StoredEmbedding};
use crate::models::{Note, SaveNoteInput, SharedCategory};
use crate::note_parse::abs_note_path;
use crate::{export_note, note_parse, vault};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::{Path, PathBuf};

pub const PROFILES_DIR: &str = "_profiles";
pub const SHARED_PREFIX: &str = "shared://";
const OWNER_FILE: &str = "_owner.json";
const SHARES_FILE: &str = "_shares.json";

/// เขียนไฟล์ใหม่แล้วค่อยสลับชื่อ ไฟล์เดิมจึงไม่พังถ้าแอปปิดกลางคัน
pub fn write_atomic(path: &Path, raw: &str) -> Result<(), String> {
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, raw).map_err(|e| format!("{}: {e}", tmp.display()))?;
    fs::rename(&tmp, path).map_err(|e| format!("{}: {e}", path.display()))
}

#[derive(Serialize, Deserialize)]
struct Owner {
    user_id: String,
}

fn owner_of(root: &Path) -> Result<Option<String>, String> {
    let path = root.join(OWNER_FILE);
    if !path.exists() {
        return Ok(None);
    }
    let raw = fs::read_to_string(&path).map_err(|e| format!("{}: {e}", path.display()))?;
    let owner: Owner = serde_json::from_str(&raw).map_err(|e| format!("{}: {e}", path.display()))?;
    Ok(Some(owner.user_id))
}

fn set_owner(root: &Path, user_id: &str) -> Result<(), String> {
    let raw = serde_json::to_string_pretty(&Owner { user_id: user_id.into() }).map_err(|e| e.to_string())?;
    write_atomic(&root.join(OWNER_FILE), &raw)
}

fn profile_dir(root: &Path, user_id: &str) -> Option<PathBuf> {
    if user_id.is_empty() || !user_id.chars().all(|c| c.is_ascii_alphanumeric()) {
        return None;
    }
    let suffix = format!("-{user_id}");
    fs::read_dir(root.join(PROFILES_DIR)).ok()?.flatten().find_map(|entry| {
        let is_dir = entry.file_type().map(|t| t.is_dir()).unwrap_or(false);
        (is_dir && entry.file_name().to_string_lossy().ends_with(&suffix)).then(|| entry.path())
    })
}

/// คลังของบัญชีนี้ ถ้ามีอยู่แล้ว (ไม่สร้างใหม่)
fn locate(root: &Path, user_id: &str) -> Option<PathBuf> {
    profile_dir(root, user_id)
        .or_else(|| (owner_of(root).ok().flatten().as_deref() == Some(user_id)).then(|| root.to_path_buf()))
}

/// คลังของบัญชีนี้ สร้างให้ถ้ายังไม่มี
pub fn resolve(root: &Path, me: &StoredUser, users: &[StoredUser], trashed: &[String]) -> Result<PathBuf, String> {
    if let Some(dir) = profile_dir(root, &me.id) {
        return Ok(dir);
    }
    let mut owner = owner_of(root)?;
    let known = owner
        .as_ref()
        .is_some_and(|id| users.iter().any(|u| &u.id == id) || trashed.contains(id));
    if !known {
        let heir = users
            .iter()
            .find(|u| u.role == "admin" && !u.disabled && profile_dir(root, &u.id).is_none());
        if let Some(admin) = heir {
            set_owner(root, &admin.id)?;
            owner = Some(admin.id.clone());
        }
    }
    if owner.as_deref() == Some(me.id.as_str()) {
        return Ok(root.to_path_buf());
    }
    if me.id.is_empty() || !me.id.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Err("รหัสบัญชีในไฟล์ไม่ถูกต้อง".into());
    }
    let dir = root.join(PROFILES_DIR).join(format!("{}-{}", me.username, me.id));
    fs::create_dir_all(&dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    Ok(dir)
}

/// ผู้ดูแลที่เลือกโฟลเดอร์ใหม่เป็นเจ้าของโน้ตในโฟลเดอร์นั้น ถ้ายังไม่มีเจ้าของ
pub fn claim_picked(root: &Path, me: &str) -> Result<(), String> {
    if root.components().any(|c| c.as_os_str().eq_ignore_ascii_case(PROFILES_DIR)) {
        return Err("เลือกโฟลเดอร์คลังของโปรไฟล์อื่นไม่ได้".into());
    }
    if owner_of(root)?.is_none() && profile_dir(root, me).is_none() {
        set_owner(root, me)?;
    }
    Ok(())
}

/// เส้นทางโน้ตในคลังตัวเอง ห้ามชี้เข้าโฟลเดอร์ระบบหรือคลังของโปรไฟล์อื่น
pub fn check_rel(rel: &str) -> Result<(), String> {
    let bad = rel.trim().is_empty()
        || rel.contains(':')
        || rel
            .split(['/', '\\'])
            .any(|part| part == ".." || part.trim_start().starts_with('_'));
    if bad {
        return Err("ไม่พบโน้ตนี้".into());
    }
    Ok(())
}

pub fn in_profiles(vault_c: &Path, file_c: &Path) -> bool {
    file_c
        .strip_prefix(vault_c)
        .ok()
        .and_then(|rel| rel.components().next())
        .is_some_and(|c| c.as_os_str().eq_ignore_ascii_case(PROFILES_DIR))
}

// ---- การแชร์ ----

/// สิทธิ์ของผู้รับหนึ่งคน มีชื่ออยู่ในรายการแปลว่าอ่านได้เสมอ
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Grant {
    /// แก้เนื้อหา แนบรูป และถ้าเป็นหมวดเพิ่มโน้ตใหม่ได้ (ลบ ย้าย และแชร์ต่อเป็นของเจ้าของเท่านั้น)
    #[serde(default)]
    pub edit: bool,
    /// ส่งออกเป็นไฟล์และบันทึกสำเนาได้
    #[serde(default)]
    pub export: bool,
}

/// รหัสบัญชี -> สิทธิ์
pub type Grants = BTreeMap<String, Grant>;
/// เส้นทางโน้ตหรือชื่อหมวด -> ผู้รับ สิทธิ์ของหมวดมีผลกับทุกอย่างข้างใน
pub type Shares = BTreeMap<String, Grants>;

/// รุ่นก่อนเก็บเป็นรายชื่อเฉยๆ ซึ่งอ่าน ส่งออก และทำสำเนาได้
#[derive(Deserialize)]
#[serde(untagged)]
enum StoredGrants {
    Current(Grants),
    Legacy(Vec<String>),
}

pub fn load_shares(vault: &Path) -> Shares {
    let stored: BTreeMap<String, StoredGrants> = fs::read_to_string(vault.join(SHARES_FILE))
        .ok()
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_default();
    stored
        .into_iter()
        .map(|(path, grants)| {
            let grants = match grants {
                StoredGrants::Current(grants) => grants,
                StoredGrants::Legacy(ids) => {
                    ids.into_iter().map(|id| (id, Grant { edit: false, export: true })).collect()
                }
            };
            (path, grants)
        })
        .collect()
}

/// สิทธิ์รวมของคนนี้ต่อโน้ตหรือหมวด จากที่แชร์ตรงๆ และจากหมวดที่อยู่เหนือขึ้นไป
fn grant_for(shares: &Shares, me: &str, rel: &str) -> Option<Grant> {
    shares
        .iter()
        .filter(|(base, _)| under(rel, base))
        .filter_map(|(_, grants)| grants.get(me).copied())
        .reduce(|a, b| Grant { edit: a.edit || b.edit, export: a.export || b.export })
}

/// เส้นทางที่แชร์ได้ เข้มกว่า check_rel เพราะ Windows ตัดจุดและช่องว่างท้ายชื่อทิ้ง
/// ชื่อที่เขียนต่างกันจึงอาจชี้ไฟล์เดียวกัน
fn check_shared_rel(rel: &str) -> Result<(), String> {
    check_rel(rel)?;
    let odd = rel.contains('\\')
        || rel.split('/').any(|part| {
            part.is_empty() || part.ends_with(['.', ' ']) || part.starts_with('.') || part.eq_ignore_ascii_case("images")
        });
    if odd {
        return Err("ไม่พบโน้ตนี้".into());
    }
    Ok(())
}

fn save_shares(vault: &Path, shares: &Shares) -> Result<(), String> {
    let raw = serde_json::to_string_pretty(shares).map_err(|e| e.to_string())?;
    write_atomic(&vault.join(SHARES_FILE), &raw)
}

fn update_shares(vault: &Path, change: impl FnOnce(Shares) -> Shares) -> Result<(), String> {
    let before = load_shares(vault);
    let after = change(before.clone());
    if after == before {
        return Ok(());
    }
    save_shares(vault, &after)
}

fn under(path: &str, base: &str) -> bool {
    path == base || path.strip_prefix(base).is_some_and(|rest| rest.starts_with('/'))
}

/// แชร์โน้ตหรือทั้งหมวดให้รายชื่อนี้ (รายชื่อว่าง = เลิกแชร์)
pub fn set_share(vault: &Path, path: &str, grants: Grants) -> Result<(), String> {
    check_shared_rel(path)?;
    if !abs_note_path(vault, path).exists() {
        return Err("ไม่พบโน้ตหรือหมวดที่จะแชร์".into());
    }
    update_shares(vault, |mut shares| {
        if grants.is_empty() {
            shares.remove(path);
        } else {
            shares.insert(path.to_string(), grants);
        }
        shares
    })
}

/// เลิกแชร์โน้ตนี้ หรือทุกโน้ตในหมวดนี้
pub fn drop_shares(vault: &Path, base: &str) -> Result<(), String> {
    update_shares(vault, |mut shares| {
        shares.retain(|path, _| !under(path, base));
        shares
    })
}

/// ให้การแชร์ตามโน้ตไปเมื่อเปลี่ยนชื่อหรือย้าย
pub fn remap_shares(vault: &Path, from: &str, to: &str) -> Result<(), String> {
    if from == to {
        return Ok(());
    }
    update_shares(vault, |shares| {
        shares
            .into_iter()
            .filter(|(path, _)| under(path, from) || !under(path, to))
            .map(|(path, grants)| {
                if under(&path, from) {
                    (format!("{to}{}", &path[from.len()..]), grants)
                } else {
                    (path, grants)
                }
            })
            .collect()
    })
}

/// ทิ้งการแชร์ของไฟล์หรือหมวดที่ไม่อยู่แล้ว กันของใหม่ชื่อเดิมถูกแชร์โดยไม่ตั้งใจ
pub fn prune_shares(vault: &Path) -> Result<(), String> {
    update_shares(vault, |mut shares| {
        shares.retain(|path, _| abs_note_path(vault, path).exists());
        shares
    })
}

pub struct SharedNote {
    pub owner_name: String,
    pub grant: Grant,
    /// `note.path` เป็นแบบ shared://<เจ้าของ>/<เส้นทาง>
    pub note: Note,
}

pub fn shared_path(owner: &str, rel: &str) -> String {
    format!("{SHARED_PREFIX}{owner}/{rel}")
}

pub fn shared_with(root: &Path, me: &str, users: &[StoredUser]) -> Vec<SharedNote> {
    let mut out = Vec::new();
    for owner in users.iter().filter(|u| u.id != me) {
        let Some(dir) = locate(root, &owner.id) else { continue };
        let shares = load_shares(&dir);
        let mut rels = BTreeSet::new();
        for (base, grants) in &shares {
            if !grants.contains_key(me) || check_shared_rel(base).is_err() {
                continue;
            }
            let abs = abs_note_path(&dir, base);
            if abs.is_dir() {
                rels.extend(vault::note_files(&abs).map(|file| note_parse::relative_md_path(&file, &dir)));
            } else {
                rels.insert(base.clone());
            }
        }
        for rel in rels {
            if check_shared_rel(&rel).is_err() {
                continue;
            }
            let Some(grant) = grant_for(&shares, me, &rel) else { continue };
            let Ok(mut note) = vault::read_note_file(&dir, &rel) else { continue };
            note.path = shared_path(&owner.id, &rel);
            out.push(SharedNote { owner_name: owner.display_name.clone(), grant, note });
        }
    }
    out
}

/// หมวดที่ถูกแชร์มาทั้งหมวด รวมหมวดที่ยังไม่มีโน้ต
pub fn shared_categories(root: &Path, me: &str, users: &[StoredUser]) -> Vec<SharedCategory> {
    let mut out = Vec::new();
    for owner in users.iter().filter(|u| u.id != me) {
        let Some(dir) = locate(root, &owner.id) else { continue };
        let shares = load_shares(&dir);
        for (base, grants) in &shares {
            if !grants.contains_key(me) || check_shared_rel(base).is_err() || !abs_note_path(&dir, base).is_dir() {
                continue;
            }
            let Some(grant) = grant_for(&shares, me, base) else { continue };
            out.push(SharedCategory {
                path: shared_path(&owner.id, base),
                name: base.clone(),
                owner_name: owner.display_name.clone(),
                can_edit: grant.edit,
                can_export: grant.export,
            });
        }
    }
    out
}

/// ของที่ถูกแชร์หลังตรวจสิทธิ์แล้ว
pub struct Opened {
    /// คลังของเจ้าของ
    pub vault: PathBuf,
    pub owner: String,
    pub rel: String,
    pub grant: Grant,
}

impl Opened {
    pub fn require_edit(&self) -> Result<(), String> {
        self.grant.edit.then_some(()).ok_or_else(|| "เจ้าของให้สิทธิ์อ่านอย่างเดียว".into())
    }

    pub fn require_export(&self) -> Result<(), String> {
        self.grant.export.then_some(()).ok_or_else(|| "เจ้าของไม่อนุญาตให้ส่งออกหรือทำสำเนา".into())
    }
}

/// ตรวจสิทธิ์ของเส้นทาง shared:// ถ้าไม่มีสิทธิ์จะตอบเหมือนไม่มีโน้ต
fn open_grant(root: &Path, me: &str, users: &[StoredUser], path: &str) -> Result<Opened, String> {
    let missing = || "ไม่พบโน้ตนี้ หรือเจ้าของเลิกแชร์แล้ว".to_string();
    let (owner, rel) = path
        .strip_prefix(SHARED_PREFIX)
        .and_then(|rest| rest.split_once('/'))
        .ok_or_else(missing)?;
    check_shared_rel(rel).map_err(|_| missing())?;
    if !users.iter().any(|u| u.id == owner) {
        return Err(missing());
    }
    let vault = locate(root, owner).ok_or_else(missing)?;
    let grant = grant_for(&load_shares(&vault), me, rel).ok_or_else(missing)?;
    // ลิงก์ในโฟลเดอร์ที่แชร์ต้องไม่พาออกไปนอกคลังของเจ้าของ
    let vault_c = vault.canonicalize().map_err(|_| missing())?;
    let target = abs_note_path(&vault, rel).canonicalize().map_err(|_| missing())?;
    if !target.starts_with(&vault_c) || in_profiles(&vault_c, &target) {
        return Err(missing());
    }
    Ok(Opened { vault, owner: owner.to_string(), rel: rel.to_string(), grant })
}

/// เปิดโน้ตที่ถูกแชร์ คืนโน้ตที่ใช้เส้นทางจริงในคลังของเจ้าของ
pub fn open_shared(root: &Path, me: &str, users: &[StoredUser], path: &str) -> Result<(Opened, Note), String> {
    let missing = || "ไม่พบโน้ตนี้ หรือเจ้าของเลิกแชร์แล้ว".to_string();
    let opened = open_grant(root, me, users, path)?;
    if !opened.rel.ends_with(".md") {
        return Err(missing());
    }
    let note = vault::read_note_file(&opened.vault, &opened.rel).map_err(|_| missing())?;
    Ok((opened, note))
}

/// บันทึกโน้ตในคลังของเจ้าของ: แก้โน้ตที่แชร์มา หรือสร้างใหม่ในหมวดที่แชร์มา
pub fn save_shared(
    root: &Path,
    me: &str,
    users: &[StoredUser],
    mut input: SaveNoteInput,
) -> Result<Note, String> {
    let opened = match input.path.as_deref() {
        Some(path) => {
            let (opened, current) = open_shared(root, me, users, path)?;
            // ผู้รับย้ายหมวดไม่ได้
            input.category = current.category;
            input.path = Some(opened.rel.clone());
            opened
        }
        None => {
            let opened = open_grant(root, me, users, &input.category)?;
            if !abs_note_path(&opened.vault, &opened.rel).is_dir() {
                return Err("ไม่พบหมวดนี้".into());
            }
            input.category = opened.rel.clone();
            opened
        }
    };
    opened.require_edit()?;
    let mut saved = vault::save_note(&opened.vault, input)?;
    saved.path = shared_path(&opened.owner, &saved.path);
    Ok(saved)
}

/// เวกเตอร์ค้นหาที่เจ้าของทำไว้แล้ว เฉพาะโน้ตที่แชร์ให้
pub fn shared_embeddings(root: &Path, shared: &[SharedNote]) -> Vec<StoredEmbedding> {
    let mut by_owner: BTreeMap<&str, Vec<&str>> = BTreeMap::new();
    for item in shared {
        if let Some((owner, rel)) = item.note.path.strip_prefix(SHARED_PREFIX).and_then(|r| r.split_once('/')) {
            by_owner.entry(owner).or_default().push(rel);
        }
    }
    let mut out = Vec::new();
    for (owner, paths) in by_owner {
        let Some(dir) = locate(root, owner).filter(|d| d.join("_index.sqlite").exists()) else { continue };
        let Ok(all) = db::open_db(&dir).and_then(|conn| db::all_embeddings(&conn)) else { continue };
        out.extend(all.into_iter().filter(|e| paths.contains(&e.path.as_str())).map(|e| StoredEmbedding {
            path: format!("{SHARED_PREFIX}{owner}/{}", e.path),
            vector: e.vector,
        }));
    }
    out
}

/// บันทึกสำเนาโน้ตที่ถูกแชร์ลงคลังตัวเอง พร้อมรูป
pub fn copy_note(src_vault: &Path, note: &Note, dest_vault: &Path) -> Result<Note, String> {
    let saved = vault::save_note(
        dest_vault,
        SaveNoteInput {
            path: None,
            title: note.title.clone(),
            category: note.category.clone(),
            tags: note.tags.clone(),
            related: Vec::new(),
            body: note.body.clone(),
        },
    )?;
    let dest = abs_note_path(dest_vault, &saved.path);
    export_note::copy_local_images(src_vault, &note.path, &note.body, &dest)?;
    Ok(saved)
}

// ---- ลบถาวร ----

pub fn count_notes(root: &Path, user_id: &str) -> usize {
    let Some(dir) = locate(root, user_id) else { return 0 };
    vault::note_files(&dir).count()
}

/// ลบโน้ตทั้งหมดของบัญชีถาวร
pub fn purge(root: &Path, user_id: &str) -> Result<(), String> {
    if let Some(dir) = profile_dir(root, user_id) {
        fs::remove_dir_all(&dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    }
    if owner_of(root)?.as_deref() == Some(user_id) {
        purge_root(root)?;
    }
    Ok(())
}

/// คลังหลักอาจเป็นโฟลเดอร์ที่ผู้ใช้เลือกเองและมีไฟล์อื่นปนอยู่
/// จึงลบเฉพาะโน้ตที่ Noted เขียน รูปที่โน้ตนั้นอ้างถึง และไฟล์ระบบของแอป
fn purge_root(root: &Path) -> Result<(), String> {
    let mut dirs = Vec::new();
    let files: Vec<PathBuf> = vault::note_files(root).collect();
    let mut kept_images = Vec::new();
    let mut doomed = Vec::new();
    for file in files {
        let raw = fs::read_to_string(&file).map_err(|e| format!("{}: {e}", file.display()))?;
        let parent = file.parent().unwrap_or(root).to_path_buf();
        let images: Vec<PathBuf> = export_note::image_srcs(&raw)
            .iter()
            .filter_map(|src| src.strip_prefix("images/"))
            .filter(|name| !name.contains(['/', '\\', ':']) && *name != "..")
            .map(|name| parent.join("images").join(name))
            .collect();
        if note_parse::is_noted_file(&raw) {
            doomed.push((file, images));
            dirs.push(parent);
        } else {
            kept_images.extend(images);
        }
    }
    for (file, images) in doomed {
        for image in images {
            if image.is_file() && !kept_images.contains(&image) {
                fs::remove_file(&image).map_err(|e| format!("{}: {e}", image.display()))?;
            }
        }
        fs::remove_file(&file).map_err(|e| format!("{}: {e}", file.display()))?;
    }
    let trash = crate::trash::trash_root(root);
    if trash.is_dir() {
        fs::remove_dir_all(&trash).map_err(|e| e.to_string())?;
    }
    for name in [
        "_stars.json",
        "_category_colors.json",
        SHARES_FILE,
        "_index.sqlite",
        "_index.sqlite-wal",
        "_index.sqlite-shm",
    ] {
        let path = root.join(name);
        if path.is_file() {
            fs::remove_file(&path).map_err(|e| format!("{}: {e}", path.display()))?;
        }
    }
    // remove_dir ลบได้เฉพาะโฟลเดอร์ว่าง ไฟล์อื่นของผู้ใช้จึงอยู่ครบ
    for dir in dirs {
        let _ = fs::remove_dir(dir.join("images"));
        let mut current = dir.as_path();
        while current != root && fs::remove_dir(current).is_ok() {
            let Some(parent) = current.parent() else { break };
            current = parent;
        }
    }
    Ok(())
}

/// ไฟล์ที่ชื่อชั้นบนสุดขึ้นต้นด้วย _ เป็นของระบบ ส่งออกและนำเข้าได้แค่ดาวกับสีหมวด
pub fn portable(rel: &Path) -> bool {
    let mut parts = Vec::new();
    for part in rel.components() {
        match part {
            std::path::Component::Normal(name) => parts.push(name.to_string_lossy().to_string()),
            std::path::Component::CurDir => {}
            _ => return false,
        }
    }
    match parts.first() {
        None => false,
        Some(first) if first.starts_with('_') => {
            parts.len() == 1 && matches!(first.as_str(), "_stars.json" | "_category_colors.json")
        }
        Some(_) => true,
    }
}


#[cfg(test)]
mod tests {
    use super::*;
    use crate::{organize, trash};

    fn user(id: &str, role: &str) -> StoredUser {
        StoredUser {
            id: id.into(),
            username: id.to_lowercase(),
            display_name: id.into(),
            role: role.into(),
            password_hash: String::new(),
            enabled_extensions: vec![],
            disabled: false,
            created_at: String::new(),
            managed_by: None,
        }
    }

    fn temp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("noted-space-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn write(vault: &Path, title: &str, category: &str, body: &str) -> Note {
        vault::save_note(
            vault,
            SaveNoteInput {
                path: None,
                title: title.into(),
                category: category.into(),
                tags: vec![],
                related: vec![],
                body: body.into(),
            },
        )
        .unwrap()
    }

    #[test]
    fn existing_notes_stay_with_first_admin_and_others_start_empty() {
        let root = temp("own");
        write(&root, "Old", "Default", "secret");
        let users = [user("adminAAA1", "admin"), user("agentBBB1", "agent"), user("adminCCC1", "admin")];
        // เข้าใช้ก่อนใครก็ไม่ได้คลังของผู้ดูแลคนแรก
        let b = resolve(&root, &users[1], &users, &[]).unwrap();
        let c = resolve(&root, &users[2], &users, &[]).unwrap();
        let a = resolve(&root, &users[0], &users, &[]).unwrap();
        assert_eq!(a, root);
        assert!(b.starts_with(root.join(PROFILES_DIR)) && c.starts_with(root.join(PROFILES_DIR)) && b != c);
        write(&b, "Mine", "Default", "b only");
        let conn = vault::rebuild_index(&a).unwrap();
        assert_eq!(db::note_mtimes(&conn).unwrap().into_keys().collect::<Vec<_>>(), vec!["Default/Old.md"]);
        assert!(vault::categories(&a, &conn).unwrap().iter().all(|c| !c.name.contains("_profiles")));
        drop(conn);
        // เจ้าของเดิมอยู่ในถังขยะ ผู้ดูแลใหม่ต้องไม่ได้โน้ตของเจ้าของเดิม
        let fresh = [user("adminNEW1", "admin")];
        assert_ne!(resolve(&root, &fresh[0], &fresh, &["adminAAA1".into()]).unwrap(), root);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn paths_cannot_reach_other_profiles() {
        for bad in ["_profiles/x/a.md", "..\\_profiles/a.md", "a/../../b.md", "C:/x.md", "", "shared://a/b.md", "a/_x/b.md"] {
            assert!(check_rel(bad).is_err(), "{bad}");
        }
        assert!(check_rel("งาน/ประชุม/a_b.md").is_ok());
        for bad in ["_profiles/x/a.md", "./_profiles/x.md", "_shares.json", "_owner.json", "_index.sqlite-wal", "../x.md"] {
            assert!(!portable(Path::new(bad)), "{bad}");
        }
        assert!(portable(Path::new("_stars.json")) && portable(Path::new("งาน/images/a.png")));
    }

    #[test]
    fn sharing_follows_the_note_and_stops_when_deleted() {
        let root = temp("share");
        let users = [user("adminAAA1", "admin"), user("agentBBB1", "agent"), user("agentCCC1", "agent")];
        let a = resolve(&root, &users[0], &users, &[]).unwrap();
        let note = write(&a, "Plan", "Work", "![p](images/p.png)");
        write(&a, "Private", "Work", "hidden");
        fs::create_dir_all(a.join("Work/images")).unwrap();
        fs::write(a.join("Work/images/p.png"), b"img").unwrap();
        set_share(&a, &note.path, only("agentBBB1", false, true)).unwrap();

        let seen = shared_with(&root, "agentBBB1", &users);
        assert_eq!(seen.len(), 1);
        assert_eq!(seen[0].note.title, "Plan");
        assert!(shared_with(&root, "agentCCC1", &users).is_empty());
        assert!(open_shared(&root, "agentCCC1", &users, &seen[0].note.path).is_err());
        assert!(open_shared(&root, "agentBBB1", &users, "shared://adminAAA1/Work/Private.md").is_err());

        let (opened, real) = open_shared(&root, "agentBBB1", &users, &seen[0].note.path).unwrap();
        let src = opened.vault;
        let b = resolve(&root, &users[1], &users, &[]).unwrap();
        let copy = copy_note(&src, &real, &b).unwrap();
        assert!(b.join(&copy.path).is_file() && b.join("Work/images/p.png").is_file());

        let renamed = organize::rename_note(&a, &note.path, "Plan 2").unwrap();
        let moved = organize::move_note(&a, &renamed.path, "Home").unwrap();
        organize::rename_category(&a, "Home", "House").unwrap();
        let seen = shared_with(&root, "agentBBB1", &users);
        assert_eq!(seen[0].note.path, format!("shared://adminAAA1/{}", moved.path.replace("Home", "House")));

        // เจ้าของถูกลบ (ไม่อยู่ในรายชื่อ) โน้ตที่แชร์ต้องหายไป
        assert!(shared_with(&root, "agentBBB1", &users[1..]).is_empty());

        let path = moved.path.replace("Home", "House");
        vault::delete_note(&a, &path).unwrap();
        let item = trash::list_trash(&a).unwrap().remove(0);
        trash::restore(&a, &item.id).unwrap();
        assert!(a.join(&path).is_file());
        assert!(shared_with(&root, "agentBBB1", &users).is_empty());
        assert!(trash::purge_one(&a, "../Work").is_err() && a.join("Work").is_dir());
        fs::remove_dir_all(root).unwrap();
    }

    fn only(id: &str, edit: bool, export: bool) -> Grants {
        Grants::from([(id.to_string(), Grant { edit, export })])
    }

    fn edit(path: Option<&str>, category: &str, body: &str) -> SaveNoteInput {
        SaveNoteInput {
            path: path.map(str::to_string),
            title: "Edited".into(),
            category: category.into(),
            tags: vec![],
            related: vec![],
            body: body.into(),
        }
    }

    #[test]
    fn category_share_covers_everything_inside_and_nothing_else() {
        let root = temp("catshare");
        let users = [user("adminAAA1", "admin"), user("agentBBB1", "agent"), user("agentCCC1", "agent")];
        let a = resolve(&root, &users[0], &users, &[]).unwrap();
        write(&a, "Plan", "Work", "x");
        write(&a, "Deep", "Work/Sub", "x");
        write(&a, "Near", "Workshop", "x");
        write(&a, "Diary", "Home", "x");
        set_share(&a, "Work", only("agentBBB1", false, false)).unwrap();
        let titles = || {
            let mut t: Vec<String> =
                shared_with(&root, "agentBBB1", &users).into_iter().map(|s| s.note.title).collect();
            t.sort();
            t
        };
        assert_eq!(titles(), ["Deep", "Plan"]);
        write(&a, "Later", "Work/Sub", "x");
        assert_eq!(titles(), ["Deep", "Later", "Plan"]);
        assert!(shared_with(&root, "agentCCC1", &users).is_empty());
        assert!(shared_categories(&root, "agentCCC1", &users).is_empty());
        assert_eq!(shared_categories(&root, "agentBBB1", &users)[0].path, "shared://adminAAA1/Work");
        for bad in ["Workshop/Near.md", "Home/Diary.md", "Work/../Home/Diary.md", "Work/.. /Home/Diary.md", "Work\\..\\Home/Diary.md", "Work", "Work/Plan.md.", "/Work/Plan.md"] {
            assert!(open_shared(&root, "agentBBB1", &users, &format!("shared://adminAAA1/{bad}")).is_err(), "{bad}");
        }
        for bad in ["/", ".", "", "_trash", "Missing", "Work/"] {
            assert!(set_share(&a, bad, only("agentBBB1", true, true)).is_err(), "{bad}");
        }
        // ย้ายออกจากหมวดแล้วผู้รับต้องไม่เห็น ส่วนการแชร์ตามหมวดไปเมื่อเปลี่ยนชื่อ
        organize::move_note(&a, "Work/Plan.md", "Home").unwrap();
        organize::rename_category(&a, "Work", "Job").unwrap();
        assert_eq!(titles(), ["Deep", "Later"]);
        // ลบหมวดแล้วสร้างชื่อเดิมใหม่ ต้องไม่ถูกแชร์เอง
        vault::delete_category(&a, "Job").unwrap();
        write(&a, "Fresh", "Job", "x");
        assert!(titles().is_empty());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn grants_are_enforced_and_combined() {
        let root = temp("grants");
        let users = [user("adminAAA1", "admin"), user("agentBBB1", "agent")];
        let a = resolve(&root, &users[0], &users, &[]).unwrap();
        write(&a, "Plan", "Work", "old");
        write(&a, "Other", "Work", "old");
        let plan = "shared://adminAAA1/Work/Plan.md";
        let other = "shared://adminAAA1/Work/Other.md";
        let b = "agentBBB1";

        set_share(&a, "Work", only(b, false, false)).unwrap();
        let (opened, _) = open_shared(&root, b, &users, plan).unwrap();
        assert!(opened.require_edit().is_err() && opened.require_export().is_err());
        assert!(save_shared(&root, b, &users, edit(Some(plan), "Work", "hack")).is_err());
        assert!(save_shared(&root, b, &users, edit(None, "shared://adminAAA1/Work", "hack")).is_err());
        assert_eq!(vault::read_note_file(&a, "Work/Plan.md").unwrap().body, "old");

        // ให้แก้เฉพาะโน้ตเดียว สิทธิ์หมวดไม่กว้างขึ้นตาม
        set_share(&a, "Work/Plan.md", only(b, true, false)).unwrap();
        let saved = save_shared(&root, b, &users, edit(Some(plan), "Home", "new")).unwrap();
        assert_eq!((saved.path.as_str(), saved.category.as_str()), (plan, "Work"));
        assert_eq!(vault::read_note_file(&a, "Work/Plan.md").unwrap().body, "new");
        assert!(save_shared(&root, b, &users, edit(Some(other), "Work", "hack")).is_err());

        set_share(&a, "Work", only(b, true, true)).unwrap();
        let made = save_shared(&root, b, &users, edit(None, "shared://adminAAA1/Work", "hi")).unwrap();
        assert_eq!(made.path, "shared://adminAAA1/Work/Edited.md");
        assert!(a.join("Work/Edited.md").is_file());
        assert!(save_shared(&root, b, &users, edit(None, "shared://adminAAA1/Home", "hack")).is_err());

        set_share(&a, "Work", Grants::new()).unwrap();
        assert!(open_shared(&root, b, &users, other).is_err() && open_shared(&root, b, &users, plan).is_ok());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn old_share_list_still_reads_and_exports() {
        let root = temp("legacy");
        write(&root, "Plan", "Work", "x");
        fs::write(root.join(SHARES_FILE), r#"{"Work/Plan.md":["agentBBB1"]}"#).unwrap();
        assert_eq!(load_shares(&root)["Work/Plan.md"], only("agentBBB1", false, true));
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn notes_cannot_be_read_as_images() {
        let root = temp("img");
        write(&root, "Secret", "Work", "hidden");
        fs::create_dir_all(root.join("Work/images")).unwrap();
        fs::write(root.join("Work/images/a.PNG"), b"img").unwrap();
        assert!(vault::read_note_image(&root, "Work/Plan.md", "Secret.md").is_err());
        assert!(vault::read_note_image(&root, "Work/Plan.md", "images/a.PNG").is_ok());
        let out = temp("img-out");
        let body = "![x](Secret.md) ![y](images/a.PNG)";
        export_note::copy_local_images(&root, "Work/Plan.md", body, &out.join("n.md")).unwrap();
        assert!(!out.join("Secret.md").exists() && out.join("images/a.PNG").is_file());
        fs::remove_dir_all(root).unwrap();
        fs::remove_dir_all(out).unwrap();
    }

    #[test]
    fn purge_removes_only_that_profile_and_only_noted_files() {
        let root = temp("purge");
        let users = [user("adminAAA1", "admin"), user("agentBBB1", "agent")];
        let a = resolve(&root, &users[0], &users, &[]).unwrap();
        let b = resolve(&root, &users[1], &users, &[]).unwrap();
        write(&a, "Mine", "Work", "x");
        write(&b, "Theirs", "Work", "y");
        fs::create_dir_all(root.join("project")).unwrap();
        fs::write(root.join("project/README.md"), "# not a Noted file").unwrap();
        fs::write(root.join("photo.jpg"), b"keep").unwrap();

        purge(&root, "adminAAA1").unwrap();
        assert!(!root.join("Work").exists());
        assert!(root.join("project/README.md").is_file() && root.join("photo.jpg").is_file());
        assert!(b.join("Work/Theirs.md").is_file());

        purge(&root, "agentBBB1").unwrap();
        assert!(!b.exists() && root.is_dir());
        fs::remove_dir_all(root).unwrap();
    }
}
