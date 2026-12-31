//! คลังโน้ตแยกตามโปรไฟล์ และการแชร์โน้ตระหว่างโปรไฟล์
//!
//! โฟลเดอร์คลังหลักเป็นของผู้ดูแลหนึ่งคน (บันทึกใน `_owner.json`) โน้ตที่มีอยู่ก่อนจึงไม่ต้องย้ายไฟล์
//! โปรไฟล์อื่นเก็บที่ `_profiles/<ชื่อผู้ใช้>-<รหัสบัญชี>` ซึ่งดัชนีของคลังหลักข้ามเสมอ

use crate::auth::StoredUser;
use crate::db::{self, StoredEmbedding};
use crate::models::Note;
use crate::note_parse::abs_note_path;
use crate::{export_note, note_parse, vault};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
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

/// เส้นทางโน้ต -> รหัสบัญชีที่อ่านได้
pub type Shares = BTreeMap<String, Vec<String>>;

pub fn load_shares(vault: &Path) -> Shares {
    fs::read_to_string(vault.join(SHARES_FILE))
        .ok()
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_default()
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

/// แชร์โน้ตให้รายชื่อนี้ (รายชื่อว่าง = เลิกแชร์)
pub fn set_share(vault: &Path, path: &str, ids: Vec<String>) -> Result<(), String> {
    if !abs_note_path(vault, path).is_file() {
        return Err("ไม่พบโน้ตนี้".into());
    }
    update_shares(vault, |mut shares| {
        if ids.is_empty() {
            shares.remove(path);
        } else {
            shares.insert(path.to_string(), ids);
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
            .map(|(path, ids)| {
                if under(&path, from) {
                    (format!("{to}{}", &path[from.len()..]), ids)
                } else {
                    (path, ids)
                }
            })
            .collect()
    })
}

/// ทิ้งการแชร์ของไฟล์ที่ไม่อยู่แล้ว กันโน้ตใหม่ชื่อเดิมถูกแชร์โดยไม่ตั้งใจ
pub fn prune_shares(vault: &Path) -> Result<(), String> {
    update_shares(vault, |mut shares| {
        shares.retain(|path, _| abs_note_path(vault, path).is_file());
        shares
    })
}

pub struct SharedNote {
    pub owner_name: String,
    /// `note.path` เป็นแบบ shared://<เจ้าของ>/<เส้นทาง>
    pub note: Note,
}

pub fn shared_with(root: &Path, me: &str, users: &[StoredUser]) -> Vec<SharedNote> {
    let mut out = Vec::new();
    for owner in users.iter().filter(|u| u.id != me) {
        let Some(dir) = locate(root, &owner.id) else { continue };
        for (path, ids) in load_shares(&dir) {
            if !ids.iter().any(|id| id == me) || check_rel(&path).is_err() {
                continue;
            }
            let Ok(mut note) = vault::read_note_file(&dir, &path) else { continue };
            note.path = format!("{SHARED_PREFIX}{}/{path}", owner.id);
            out.push(SharedNote { owner_name: owner.display_name.clone(), note });
        }
    }
    out
}

/// เปิดโน้ตที่ถูกแชร์ คืนคลังของเจ้าของกับโน้ตที่ใช้เส้นทางจริง ถ้าไม่มีสิทธิ์จะตอบเหมือนไม่มีโน้ต
pub fn open_shared(root: &Path, me: &str, users: &[StoredUser], path: &str) -> Result<(PathBuf, Note), String> {
    let missing = || "ไม่พบโน้ตนี้ หรือเจ้าของเลิกแชร์แล้ว".to_string();
    let (owner, rel) = path
        .strip_prefix(SHARED_PREFIX)
        .and_then(|rest| rest.split_once('/'))
        .ok_or_else(missing)?;
    check_rel(rel).map_err(|_| missing())?;
    if !users.iter().any(|u| u.id == owner) {
        return Err(missing());
    }
    let dir = locate(root, owner).ok_or_else(missing)?;
    let allowed = load_shares(&dir).get(rel).is_some_and(|ids| ids.iter().any(|id| id == me));
    if !allowed {
        return Err(missing());
    }
    let note = vault::read_note_file(&dir, rel).map_err(|_| missing())?;
    Ok((dir, note))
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
        crate::models::SaveNoteInput {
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
    use crate::models::SaveNoteInput;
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
        set_share(&a, &note.path, vec!["agentBBB1".into()]).unwrap();

        let seen = shared_with(&root, "agentBBB1", &users);
        assert_eq!(seen.len(), 1);
        assert_eq!(seen[0].note.title, "Plan");
        assert!(shared_with(&root, "agentCCC1", &users).is_empty());
        assert!(open_shared(&root, "agentCCC1", &users, &seen[0].note.path).is_err());
        assert!(open_shared(&root, "agentBBB1", &users, "shared://adminAAA1/Work/Private.md").is_err());

        let (src, real) = open_shared(&root, "agentBBB1", &users, &seen[0].note.path).unwrap();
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
