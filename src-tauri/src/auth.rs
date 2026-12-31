use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Manager, State};

use crate::{space, vault};

use argon2::{
    password_hash::{rand_core::OsRng, PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};
use rand::Rng;

pub const EXT_CHAT_AI: &str = "chat-ai";
pub const EXT_OCR: &str = "ocr";
pub const EXT_SEED: &str = "seed-examples";
pub const EXT_SPLIT: &str = "split-view";
pub const EXT_AUTOSAVE: &str = "autosave";
pub const EXT_THEME_DARK: &str = "theme-dark";

pub fn catalog_ids() -> Vec<String> {
    vec![
        EXT_CHAT_AI.into(),
        EXT_OCR.into(),
        EXT_SEED.into(),
        EXT_SPLIT.into(),
        EXT_AUTOSAVE.into(),
        EXT_THEME_DARK.into(),
    ]
}

pub fn default_extensions() -> Vec<String> {
    vec![
        EXT_CHAT_AI.into(),
        EXT_OCR.into(),
        EXT_SEED.into(),
        EXT_SPLIT.into(),
        EXT_AUTOSAVE.into(),
    ]
}

#[derive(Default)]
pub struct AuthState {
    sessions: Mutex<HashMap<String, String>>,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct StoredUser {
    pub id: String,
    pub username: String,
    pub display_name: String,
    pub role: String,
    pub password_hash: String,
    pub enabled_extensions: Vec<String>,
    pub disabled: bool,
    pub created_at: String,
    /// ผู้ดูแลที่ดูแลบัญชีนี้ ว่างหรือหาไม่เจอ = ผู้ดูแลคนแรกที่ใช้งานได้
    #[serde(default)]
    pub managed_by: Option<String>,
}

fn default_password_required() -> bool {
    true
}

#[derive(Serialize, Deserialize, Clone)]
pub struct TrashedUser {
    pub user: StoredUser,
    pub deleted_at: String,
    pub expires_at: String,
    /// บัญชีที่ถูกลบพร้อมกัน ขึ้นต้นด้วยรหัสของผู้ดูแลที่เป็นต้นเรื่อง
    #[serde(default)]
    pub batch: Option<String>,
}

#[derive(Serialize, Clone)]
pub struct TrashedAccount {
    pub id: String,
    pub username: String,
    pub display_name: String,
    pub role: String,
    pub deleted_at: String,
    pub expires_at: String,
}

impl From<&TrashedUser> for TrashedAccount {
    fn from(item: &TrashedUser) -> Self {
        Self {
            id: item.user.id.clone(),
            username: item.user.username.clone(),
            display_name: item.user.display_name.clone(),
            role: item.user.role.clone(),
            deleted_at: item.deleted_at.clone(),
            expires_at: item.expires_at.clone(),
        }
    }
}

const PROFILE_KIND: &str = "noted-profile";
const ACCOUNT_TRASH_DAYS: i64 = 7;

#[derive(Serialize, Deserialize, Clone)]
struct UserFile {
    #[serde(default = "default_password_required")]
    password_required: bool,
    #[serde(default)]
    users: Vec<StoredUser>,
    #[serde(default)]
    trashed: Vec<TrashedUser>,
}

impl Default for UserFile {
    fn default() -> Self {
        Self {
            password_required: true,
            users: Vec::new(),
            trashed: Vec::new(),
        }
    }
}

fn now_rfc3339() -> String {
    chrono::Local::now().to_rfc3339()
}

fn expires_rfc3339() -> String {
    (chrono::Local::now() + chrono::Duration::days(ACCOUNT_TRASH_DAYS)).to_rfc3339()
}

fn is_expired(expires_at: &str) -> bool {
    chrono::DateTime::parse_from_rfc3339(expires_at)
        .map(|dt| chrono::Local::now().timestamp() > dt.timestamp())
        .unwrap_or(true)
}

/// ลบบัญชีที่หมดเวลาในถังขยะพร้อมโน้ต ถ้าลบโน้ตไม่สำเร็จจะเก็บรายการไว้ลองใหม่ครั้งหน้า
fn purge_expired_accounts(app: &AppHandle, file: &mut UserFile) -> Result<(), String> {
    if !file.trashed.iter().any(|item| is_expired(&item.expires_at)) {
        return Ok(());
    }
    let root = vault::resolve_root(app)?;
    let before = file.trashed.len();
    file.trashed
        .retain(|item| !is_expired(&item.expires_at) || space::purge(&root, &item.user.id).is_err());
    if file.trashed.len() != before {
        save_file(app, file)?;
    }
    Ok(())
}

#[derive(Serialize, Clone)]
pub struct PublicUser {
    pub id: String,
    pub username: String,
    pub display_name: String,
    pub role: String,
    pub enabled_extensions: Vec<String>,
    pub disabled: bool,
    pub created_at: String,
}

impl From<&StoredUser> for PublicUser {
    fn from(u: &StoredUser) -> Self {
        Self {
            id: u.id.clone(),
            username: u.username.clone(),
            display_name: u.display_name.clone(),
            role: u.role.clone(),
            enabled_extensions: u.enabled_extensions.clone(),
            disabled: u.disabled,
            created_at: u.created_at.clone(),
        }
    }
}

#[derive(Serialize)]
pub struct AuthStatus {
    pub needs_setup: bool,
    pub user: Option<PublicUser>,
}

#[derive(Serialize)]
pub struct LoginResult {
    pub token: String,
    pub user: PublicUser,
}

fn users_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("users.json"))
}

fn load_file(app: &AppHandle) -> Result<UserFile, String> {
    let path = users_path(app)?;
    if !path.exists() {
        return Ok(UserFile::default());
    }
    let raw = std::fs::read_to_string(path).map_err(|e| e.to_string())?;
    serde_json::from_str(&raw).map_err(|e| e.to_string())
}

fn save_file(app: &AppHandle, file: &UserFile) -> Result<(), String> {
    let path = users_path(app)?;
    let raw = serde_json::to_string_pretty(file).map_err(|e| e.to_string())?;
    space::write_atomic(&path, &raw)
}

fn active_admin_count(users: &[StoredUser], skip_id: Option<&str>) -> usize {
    users
        .iter()
        .filter(|u| u.role == "admin" && !u.disabled && skip_id.map(|id| u.id != id).unwrap_or(true))
        .count()
}

/// ผู้ดูแลที่ดูแลสมาชิกคนนี้
fn manager_of<'a>(file: &'a UserFile, user: &StoredUser) -> Option<&'a str> {
    let admins = || file.users.iter().filter(|u| u.role == "admin");
    admins()
        .find(|u| Some(&u.id) == user.managed_by.as_ref())
        .or_else(|| admins().find(|u| !u.disabled))
        .or_else(|| admins().next())
        .map(|u| u.id.as_str())
}

/// บัญชีที่จะถูกลบตามผู้ดูแลคนนี้ถ้าไม่โอนสิทธิ์ก่อน
/// ถ้าไม่เหลือผู้ดูแลที่ใช้งานได้เลย หมายถึงทุกบัญชีที่เหลือ
fn dependents(file: &UserFile, id: &str) -> Vec<String> {
    let is_admin = file.users.iter().any(|u| u.id == id && u.role == "admin");
    if !is_admin {
        return Vec::new();
    }
    let last = active_admin_count(&file.users, Some(id)) == 0;
    file.users
        .iter()
        .filter(|u| u.id != id && (last || (u.role != "admin" && manager_of(file, u) == Some(id))))
        .map(|u| u.id.clone())
        .collect()
}

/// ยกสิทธิ์ผู้ดูแลและสมาชิกในความดูแลให้อีกบัญชี ผู้โอนกลายเป็นผู้ใช้ทั่วไป
fn hand_over(file: &mut UserFile, from: &str, to: &str) -> Result<(), String> {
    if !file.users.iter().any(|u| u.id == from && u.role == "admin") {
        return Err("เฉพาะผู้ดูแลระบบเท่านั้น".into());
    }
    if from == to || !file.users.iter().any(|u| u.id == to && !u.disabled) {
        return Err("เลือกบัญชีที่ใช้งานได้เพื่อรับสิทธิ์ผู้ดูแล".into());
    }
    let members: Vec<String> = file
        .users
        .iter()
        .filter(|u| u.role != "admin" && manager_of(file, u) == Some(from))
        .map(|u| u.id.clone())
        .collect();
    for user in &mut file.users {
        if user.id == to {
            user.role = "admin".into();
            user.managed_by = None;
        } else if user.id == from {
            user.role = "agent".into();
            user.managed_by = Some(to.into());
        } else if members.contains(&user.id) {
            user.managed_by = Some(to.into());
        }
    }
    Ok(())
}

/// ย้ายบัญชีไปถังขยะ คืนรหัสบัญชีทั้งหมดที่ถูกลบ
/// `expected` คือรายชื่อที่ผู้ใช้เห็นตอนยืนยัน ถ้าไม่ตรงกับตอนนี้จะไม่ลบ
fn remove_account(
    file: &mut UserFile,
    id: &str,
    successor: Option<&str>,
    expected: &[String],
) -> Result<Vec<String>, String> {
    let mut next = file.clone();
    let mut doomed = Vec::new();
    if let Some(to) = successor {
        hand_over(&mut next, id, to)?;
        if let Some(user) = next.users.iter_mut().find(|u| u.id == id) {
            // เก็บบทบาทเดิมไว้ เผื่อกู้คืน
            user.role = "admin".into();
            user.managed_by = None;
        }
    } else {
        doomed = dependents(&next, id);
        let same = doomed.len() == expected.len() && doomed.iter().all(|d| expected.contains(d));
        if !same {
            return Err("รายชื่อบัญชีเปลี่ยนไปแล้ว ปิดหน้าต่างนี้แล้วลองใหม่".into());
        }
    }
    doomed.push(id.to_string());
    let batch = (doomed.len() > 1).then(|| format!("{id}:{}", now_rfc3339()));
    trash_users(&mut next, &doomed, batch);
    *file = next;
    Ok(doomed)
}

fn trash_users(file: &mut UserFile, ids: &[String], batch: Option<String>) {
    let (gone, kept): (Vec<_>, Vec<_>) = std::mem::take(&mut file.users)
        .into_iter()
        .partition(|u| ids.contains(&u.id));
    file.users = kept;
    file.trashed.extend(gone.into_iter().map(|user| TrashedUser {
        user,
        deleted_at: now_rfc3339(),
        expires_at: expires_rfc3339(),
        batch: batch.clone(),
    }));
}

/// กู้คืนบัญชี ถ้าเป็นผู้ดูแลที่ถูกลบพร้อมสมาชิก สมาชิกชุดนั้นกลับมาด้วย
fn restore_account(file: &mut UserFile, id: &str) -> Result<usize, String> {
    let item = file
        .trashed
        .iter()
        .find(|item| item.user.id == id && !is_expired(&item.expires_at))
        .ok_or_else(|| "ไม่พบรายการในถังขยะ".to_string())?;
    let taken = |file: &UserFile, user: &StoredUser| {
        file.users.iter().any(|u| u.username == user.username || u.id == user.id)
    };
    if taken(file, &item.user) {
        return Err("ชื่อผู้ใช้นี้มีแล้ว".into());
    }
    let head = item.batch.as_ref().filter(|b| b.starts_with(&format!("{id}:"))).cloned();
    let mut next = file.clone();
    let mut count = 0;
    // ผู้ดูแลต้นเรื่องกลับมาก่อน แล้วค่อยเป็นสมาชิก
    for pass_head in [true, false] {
        for item in std::mem::take(&mut next.trashed) {
            let wanted = if pass_head {
                item.user.id == id
            } else {
                head.is_some() && item.batch == head
            };
            if wanted && !is_expired(&item.expires_at) && !taken(&next, &item.user) {
                next.users.push(item.user);
                count += 1;
            } else {
                next.trashed.push(item);
            }
        }
    }
    if active_admin_count(&next.users, None) == 0 {
        return Err("ต้องกู้คืนผู้ดูแลระบบก่อน".into());
    }
    *file = next;
    Ok(count)
}

/// รหัสของบัญชีนั้นเอง หรือของผู้ดูแลที่ใช้งานได้
/// ถ้าไม่เหลือผู้ดูแลแล้ว ใช้รหัสของผู้ดูแลที่อยู่ในถังขยะได้
fn verify_trash_password(file: &UserFile, target: Option<&str>, password: &str) -> Result<(), String> {
    let own = file.trashed.iter().map(|item| &item.user).filter(|u| Some(u.id.as_str()) == target);
    let active = file.users.iter().filter(|u| u.role == "admin" && !u.disabled);
    let wiped = active_admin_count(&file.users, None) == 0;
    let former = file.trashed.iter().map(|item| &item.user).filter(|u| wiped && u.role == "admin");
    if own.chain(active).chain(former).any(|u| verify_password(password, &u.password_hash)) {
        Ok(())
    } else {
        Err("รหัสผ่านไม่ถูกต้อง".into())
    }
}

fn verify_account_password(file: &UserFile, user: &StoredUser, password: &str) -> Result<(), String> {
    if !file.password_required {
        return Ok(());
    }
    let admin_ok = || {
        file.users
            .iter()
            .any(|u| u.role == "admin" && !u.disabled && verify_password(password, &u.password_hash))
    };
    if verify_password(password, &user.password_hash) || admin_ok() {
        Ok(())
    } else {
        Err("ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง".into())
    }
}

fn hash_password(password: &str) -> Result<String, String> {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map(|h| h.to_string())
        .map_err(|e| e.to_string())
}

fn verify_password(password: &str, hash: &str) -> bool {
    let Ok(parsed) = PasswordHash::new(hash) else {
        return false;
    };
    Argon2::default()
        .verify_password(password.as_bytes(), &parsed)
        .is_ok()
}

fn random_id() -> String {
    rand::thread_rng()
        .sample_iter(&rand::distributions::Alphanumeric)
        .take(16)
        .map(char::from)
        .collect()
}

fn normalize_username(raw: &str) -> Result<String, String> {
    let name = raw.trim().to_lowercase();
    if name.len() < 3 || name.len() > 32 {
        return Err("ชื่อผู้ใช้ต้องยาว 3–32 ตัวอักษร".into());
    }
    if !name
        .chars()
        .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_' || c == '-')
    {
        return Err("ชื่อผู้ใช้ใช้ได้เฉพาะ a-z, 0-9, _ และ -".into());
    }
    Ok(name)
}

fn check_password(password: &str) -> Result<(), String> {
    if password.len() < 6 {
        return Err("รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร".into());
    }
    Ok(())
}

fn check_role(role: &str) -> Result<String, String> {
    match role {
        "admin" | "agent" => Ok(role.to_string()),
        _ => Err("บทบาทไม่ถูกต้อง".into()),
    }
}

fn sanitize_extensions(ids: &[String]) -> Vec<String> {
    let catalog = catalog_ids();
    let mut out = Vec::new();
    for id in ids {
        if catalog.iter().any(|c| c == id) && !out.contains(id) {
            out.push(id.clone());
        }
    }
    out
}

fn session_user(app: &AppHandle, state: &AuthState, token: &str) -> Result<StoredUser, String> {
    let user_id = {
        let map = state.sessions.lock().map_err(|e| e.to_string())?;
        map.get(token).cloned().ok_or_else(|| "ยังไม่ได้เข้าสู่ระบบ".to_string())?
    };
    let file = load_file(app)?;
    let user = file
        .users
        .into_iter()
        .find(|u| u.id == user_id)
        .ok_or_else(|| "ไม่พบบัญชี".to_string())?;
    if user.disabled {
        return Err("บัญชีนี้ถูกปิดใช้งาน".into());
    }
    Ok(user)
}

/// บัญชีที่ใช้งานอยู่พร้อมคลังของตัวเอง ทุกคำสั่งที่แตะโน้ตต้องผ่านตรงนี้
pub struct Space {
    pub root: PathBuf,
    pub vault: PathBuf,
    pub me: StoredUser,
    pub users: Vec<StoredUser>,
}

pub fn open_space(app: &AppHandle, state: &AuthState, token: &str) -> Result<Space, String> {
    let me = session_user(app, state, token)?;
    let file = load_file(app)?;
    let root = vault::resolve_root(app)?;
    let trashed: Vec<String> = file.trashed.iter().map(|item| item.user.id.clone()).collect();
    let vault = space::resolve(&root, &me, &file.users, &trashed)?;
    Ok(Space { root, vault, me, users: file.users })
}

fn require_admin(user: &StoredUser) -> Result<(), String> {
    if user.role != "admin" {
        return Err("เฉพาะผู้ดูแลระบบเท่านั้น".into());
    }
    Ok(())
}

#[tauri::command]
pub fn auth_status(app: AppHandle, state: State<AuthState>, token: Option<String>) -> Result<AuthStatus, String> {
    let mut file = load_file(&app)?;
    // คลังอาจอยู่ในไดรฟ์ที่ยังไม่ได้ต่อ ลบไม่ได้ตอนนี้ก็ไม่ควรกันไม่ให้เปิดแอป
    let _ = purge_expired_accounts(&app, &mut file);
    if file.users.is_empty() {
        return Ok(AuthStatus {
            needs_setup: true,
            user: None,
        });
    }
    let Some(token) = token.filter(|t| !t.is_empty()) else {
        return Ok(AuthStatus {
            needs_setup: false,
            user: None,
        });
    };
    match session_user(&app, &state, &token) {
        Ok(user) => Ok(AuthStatus {
            needs_setup: false,
            user: Some(PublicUser::from(&user)),
        }),
        Err(_) => Ok(AuthStatus {
            needs_setup: false,
            user: None,
        }),
    }
}

#[tauri::command]
pub fn setup_admin(
    app: AppHandle,
    state: State<AuthState>,
    username: String,
    display_name: String,
    password: String,
) -> Result<LoginResult, String> {
    let mut file = load_file(&app)?;
    if !file.users.is_empty() {
        return Err("มีผู้ดูแลระบบแล้ว".into());
    }
    let username = normalize_username(&username)?;
    check_password(&password)?;
    let display = display_name.trim();
    if display.is_empty() {
        return Err("กรอกชื่อที่แสดง".into());
    }
    let user = StoredUser {
        id: random_id(),
        username,
        display_name: display.to_string(),
        role: "admin".into(),
        password_hash: hash_password(&password)?,
        enabled_extensions: default_extensions(),
        disabled: false,
        created_at: chrono::Local::now().format("%Y-%m-%d").to_string(),
        managed_by: None,
    };
    // เริ่มใหม่หลังลบทุกบัญชี ต้องไม่ค้างค่าที่ปิดรหัสผ่านไว้
    file.password_required = true;
    file.users.push(user.clone());
    save_file(&app, &file)?;
    let token = random_id() + &random_id();
    state
        .sessions
        .lock()
        .map_err(|e| e.to_string())?
        .insert(token.clone(), user.id.clone());
    Ok(LoginResult {
        token,
        user: PublicUser::from(&user),
    })
}

#[tauri::command]
pub fn login(
    app: AppHandle,
    state: State<AuthState>,
    username: String,
    password: String,
) -> Result<LoginResult, String> {
    let file = load_file(&app)?;
    if file.users.is_empty() {
        return Err("ยังไม่มีบัญชี ตั้งค่าผู้ดูแลระบบก่อน".into());
    }
    let username = username.trim().to_lowercase();
    let user = file
        .users
        .iter()
        .find(|u| u.username == username)
        .ok_or_else(|| "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง".to_string())?;
    if user.disabled {
        return Err("บัญชีนี้ถูกปิดใช้งาน".into());
    }
    if file.password_required && !verify_password(&password, &user.password_hash) {
        return Err("ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง".into());
    }
    let token = random_id() + &random_id();
    state
        .sessions
        .lock()
        .map_err(|e| e.to_string())?
        .insert(token.clone(), user.id.clone());
    Ok(LoginResult {
        token,
        user: PublicUser::from(user),
    })
}

#[derive(Serialize, Clone)]
pub struct LoginAccount {
    pub id: String,
    pub username: String,
    pub display_name: String,
    pub role: String,
    pub disabled: bool,
}

#[derive(Serialize)]
pub struct LoginDirectory {
    pub password_required: bool,
    pub accounts: Vec<LoginAccount>,
}

/// Public profiles for the local sign-in picker. No password hashes.
#[tauri::command]
pub fn list_login_accounts(app: AppHandle) -> Result<LoginDirectory, String> {
    let file = load_file(&app)?;
    let mut accounts: Vec<LoginAccount> = file
        .users
        .iter()
        .map(|u| LoginAccount {
            id: u.id.clone(),
            username: u.username.clone(),
            display_name: u.display_name.clone(),
            role: u.role.clone(),
            disabled: u.disabled,
        })
        .collect();
    accounts.sort_by(|a, b| {
        let rank = |role: &str| if role == "admin" { 0 } else { 1 };
        rank(&a.role)
            .cmp(&rank(&b.role))
            .then(a.display_name.to_lowercase().cmp(&b.display_name.to_lowercase()))
    });
    Ok(LoginDirectory {
        password_required: file.password_required,
        accounts,
    })
}

#[tauri::command]
pub fn set_password_required(
    app: AppHandle,
    state: State<AuthState>,
    token: String,
    required: bool,
) -> Result<bool, String> {
    let actor = session_user(&app, &state, &token)?;
    require_admin(&actor)?;
    let mut file = load_file(&app)?;
    file.password_required = required;
    save_file(&app, &file)?;
    Ok(file.password_required)
}

#[tauri::command]
pub fn logout(state: State<AuthState>, token: String) -> Result<(), String> {
    state
        .sessions
        .lock()
        .map_err(|e| e.to_string())?
        .remove(&token);
    Ok(())
}

#[tauri::command]
pub fn list_users(app: AppHandle, state: State<AuthState>, token: String) -> Result<Vec<PublicUser>, String> {
    let actor = session_user(&app, &state, &token)?;
    require_admin(&actor)?;
    let file = load_file(&app)?;
    Ok(file.users.iter().map(PublicUser::from).collect())
}

#[tauri::command]
pub fn create_user(
    app: AppHandle,
    state: State<AuthState>,
    token: String,
    username: String,
    display_name: String,
    password: String,
    role: String,
) -> Result<PublicUser, String> {
    let actor = session_user(&app, &state, &token)?;
    require_admin(&actor)?;
    let username = normalize_username(&username)?;
    check_password(&password)?;
    let role = check_role(&role)?;
    let display = display_name.trim();
    if display.is_empty() {
        return Err("กรอกชื่อที่แสดง".into());
    }
    let mut file = load_file(&app)?;
    if file.users.iter().any(|u| u.username == username) {
        return Err("ชื่อผู้ใช้นี้มีแล้ว".into());
    }
    let user = StoredUser {
        id: random_id(),
        username,
        display_name: display.to_string(),
        role,
        password_hash: hash_password(&password)?,
        enabled_extensions: default_extensions(),
        disabled: false,
        created_at: chrono::Local::now().format("%Y-%m-%d").to_string(),
        managed_by: Some(actor.id.clone()),
    };
    let public = PublicUser::from(&user);
    file.users.push(user);
    save_file(&app, &file)?;
    Ok(public)
}

#[tauri::command]
pub fn set_user_disabled(
    app: AppHandle,
    state: State<AuthState>,
    token: String,
    user_id: String,
    disabled: bool,
) -> Result<PublicUser, String> {
    let actor = session_user(&app, &state, &token)?;
    require_admin(&actor)?;
    if actor.id == user_id && disabled {
        return Err("ปิดบัญชีตัวเองไม่ได้".into());
    }
    let mut file = load_file(&app)?;
    let idx = file
        .users
        .iter()
        .position(|u| u.id == user_id)
        .ok_or_else(|| "ไม่พบบัญชี".to_string())?;
    if file.users[idx].role == "admin" && disabled && active_admin_count(&file.users, Some(&user_id)) == 0 {
        return Err("ต้องมีผู้ดูแลระบบที่ใช้งานได้อย่างน้อยหนึ่งคน".into());
    }
    file.users[idx].disabled = disabled;
    let public = PublicUser::from(&file.users[idx]);
    if disabled {
        let mut sessions = state.sessions.lock().map_err(|e| e.to_string())?;
        sessions.retain(|_, uid| uid != &user_id);
    }
    save_file(&app, &file)?;
    Ok(public)
}

#[tauri::command]
pub fn change_password(
    app: AppHandle,
    state: State<AuthState>,
    token: String,
    user_id: Option<String>,
    current_password: Option<String>,
    new_password: String,
) -> Result<(), String> {
    let actor = session_user(&app, &state, &token)?;
    check_password(&new_password)?;
    let target_id = user_id.unwrap_or_else(|| actor.id.clone());
    let mut file = load_file(&app)?;
    let idx = file
        .users
        .iter()
        .position(|u| u.id == target_id)
        .ok_or_else(|| "ไม่พบบัญชี".to_string())?;
    if actor.id != target_id {
        require_admin(&actor)?;
    } else {
        let current = current_password.unwrap_or_default();
        if !verify_password(&current, &file.users[idx].password_hash) {
            return Err("รหัสผ่านปัจจุบันไม่ถูกต้อง".into());
        }
    }
    file.users[idx].password_hash = hash_password(&new_password)?;
    save_file(&app, &file)?;
    Ok(())
}

#[tauri::command]
pub fn set_user_extensions(
    app: AppHandle,
    state: State<AuthState>,
    token: String,
    user_id: Option<String>,
    enabled_extensions: Vec<String>,
) -> Result<PublicUser, String> {
    let actor = session_user(&app, &state, &token)?;
    let target_id = user_id.unwrap_or_else(|| actor.id.clone());
    if actor.id != target_id {
        require_admin(&actor)?;
    }
    let mut file = load_file(&app)?;
    let idx = file
        .users
        .iter()
        .position(|u| u.id == target_id)
        .ok_or_else(|| "ไม่พบบัญชี".to_string())?;
    file.users[idx].enabled_extensions = sanitize_extensions(&enabled_extensions);
    let public = PublicUser::from(&file.users[idx]);
    save_file(&app, &file)?;
    Ok(public)
}

pub fn require_admin_token(app: &AppHandle, state: &AuthState, token: &str) -> Result<(), String> {
    let actor = session_user(app, state, token)?;
    require_admin(&actor)
}

#[derive(Serialize)]
struct ProfileBundle<'a> {
    kind: &'a str,
    version: u32,
    password_required: bool,
    users: &'a [StoredUser],
}

#[derive(Deserialize)]
struct ProfileBundleIn {
    kind: String,
    version: u32,
    #[serde(default = "default_password_required")]
    password_required: bool,
    users: Vec<StoredUser>,
}

#[derive(Serialize)]
pub struct ProfileImport {
    pub still_signed_in: bool,
    pub user: Option<PublicUser>,
    pub count: usize,
    pub trashed: usize,
}

pub fn profile_export_json(app: &AppHandle) -> Result<(String, usize), String> {
    let file = load_file(app)?;
    let json = serde_json::to_string_pretty(&ProfileBundle {
        kind: PROFILE_KIND,
        version: 1,
        password_required: file.password_required,
        users: &file.users,
    })
    .map_err(|e| e.to_string())?;
    Ok((json, file.users.len()))
}

pub fn import_profile(app: &AppHandle, state: &AuthState, raw: &str, token: &str) -> Result<ProfileImport, String> {
    require_admin_token(app, state, token)?;
    apply_imported_profiles(app, state, raw, Some(token))
}

/// นำเข้าจากหน้าแรก ทำได้เฉพาะตอนยังไม่มีบัญชี
/// ไม่อย่างนั้นใครก็ใช้ไฟล์ที่แต่งเองเปลี่ยนรหัสของคนอื่นแล้วเข้าอ่านโน้ตได้
pub fn bootstrap_import_profile(app: &AppHandle, raw: &str) -> Result<ProfileImport, String> {
    let bundle = read_bundle(raw)?;
    let mut file = load_file(app)?;
    if !file.users.is_empty() {
        return Err("มีบัญชีบนเครื่องนี้แล้ว ให้ผู้ดูแลเข้าสู่ระบบแล้วนำเข้าที่หน้าตั้งค่า".into());
    }
    let users = validate_imported_users(bundle.users)?;
    let (count, trashed) = replace_users(&mut file, users)?;
    file.password_required = bundle.password_required;
    save_file(app, &file)?;
    Ok(ProfileImport { still_signed_in: false, user: None, count, trashed })
}

fn read_bundle(raw: &str) -> Result<ProfileBundleIn, String> {
    let bundle: ProfileBundleIn = serde_json::from_str(raw).map_err(|_| "ไฟล์โปรไฟล์อ่านไม่ได้".to_string())?;
    if bundle.kind != PROFILE_KIND || bundle.version != 1 {
        return Err("ไม่ใช่ไฟล์โปรไฟล์ของ Noted".into());
    }
    Ok(bundle)
}

/// แทนที่รายชื่อด้วยชุดจากไฟล์ บัญชีที่ไม่อยู่ในไฟล์ไปถังขยะ ไม่หายไปพร้อมโน้ต
fn replace_users(file: &mut UserFile, mut incoming: Vec<StoredUser>) -> Result<(usize, usize), String> {
    for user in &mut incoming {
        // ชื่อผู้ใช้เดิมต้องใช้รหัสบัญชีเดิม เพราะโน้ตผูกกับรหัสบัญชี
        if let Some(existing) = file.users.iter().find(|u| u.username == user.username) {
            user.id = existing.id.clone();
        }
    }
    let ids: Vec<String> = incoming.iter().map(|u| u.id.clone()).collect();
    if ids.iter().enumerate().any(|(i, id)| ids[..i].contains(id)) {
        return Err("มีรหัสบัญชีซ้ำในไฟล์".into());
    }
    let dropped: Vec<String> = file.users.iter().map(|u| u.id.clone()).filter(|id| !ids.contains(id)).collect();
    trash_users(file, &dropped, None);
    file.trashed.retain(|item| !ids.contains(&item.user.id));
    file.users = incoming;
    Ok((ids.len(), dropped.len()))
}

fn apply_imported_profiles(
    app: &AppHandle,
    state: &AuthState,
    raw: &str,
    token: Option<&str>,
) -> Result<ProfileImport, String> {
    let bundle = read_bundle(raw)?;
    let users = validate_imported_users(bundle.users)?;
    let mut file = load_file(app)?;
    let (count, trashed) = replace_users(&mut file, users)?;
    file.password_required = bundle.password_required;
    save_file(app, &file)?;
    let mut sessions = state.sessions.lock().map_err(|e| e.to_string())?;
    sessions.retain(|_, id| file.users.iter().any(|u| &u.id == id && !u.disabled));
    let user = token
        .and_then(|tok| sessions.get(tok).cloned())
        .and_then(|id| file.users.iter().find(|u| u.id == id))
        .map(PublicUser::from);
    Ok(ProfileImport {
        still_signed_in: user.is_some(),
        user,
        count,
        trashed,
    })
}

fn validate_imported_users(users: Vec<StoredUser>) -> Result<Vec<StoredUser>, String> {
    if users.is_empty() {
        return Err("ไฟล์โปรไฟล์ไม่มีบัญชี".into());
    }
    let mut seen_ids = Vec::new();
    let mut seen_names = Vec::new();
    let mut out = Vec::new();
    for user in users {
        let id = user.id.trim().to_string();
        if id.len() < 8 || id.len() > 64 || !id.chars().all(|c| c.is_ascii_alphanumeric()) {
            return Err("รหัสบัญชีในไฟล์ไม่ถูกต้อง".into());
        }
        if seen_ids.contains(&id) {
            return Err("มีรหัสบัญชีซ้ำในไฟล์".into());
        }
        seen_ids.push(id.clone());
        let username = normalize_username(&user.username)?;
        if seen_names.contains(&username) {
            return Err(format!("ชื่อผู้ใช้ {username} ซ้ำในไฟล์"));
        }
        seen_names.push(username.clone());
        let role = check_role(&user.role)?;
        if !user.password_hash.contains("argon2") {
            return Err(format!("รหัสผ่านของ {username} ไม่ใช่รูปแบบที่บันทึกไว้"));
        }
        let display = user.display_name.trim();
        if display.is_empty() {
            return Err(format!("บัญชี {username} ไม่มีชื่อที่แสดง"));
        }
        out.push(StoredUser {
            id,
            username,
            display_name: display.to_string(),
            role,
            password_hash: user.password_hash,
            enabled_extensions: sanitize_extensions(&user.enabled_extensions),
            disabled: user.disabled,
            created_at: if user.created_at.trim().is_empty() {
                chrono::Local::now().format("%Y-%m-%d").to_string()
            } else {
                user.created_at
            },
            managed_by: user.managed_by,
        });
    }
    if !out.iter().any(|u| u.role == "admin" && !u.disabled) {
        return Err("ต้องมีผู้ดูแลระบบที่ใช้งานได้อย่างน้อยหนึ่งคน".into());
    }
    Ok(out)
}

#[tauri::command]
pub fn update_login_account(
    app: AppHandle,
    account_id: String,
    display_name: String,
    password: String,
) -> Result<LoginAccount, String> {
    let mut file = load_file(&app)?;
    let idx = file
        .users
        .iter()
        .position(|u| u.id == account_id)
        .ok_or_else(|| "ไม่พบบัญชี".to_string())?;
    if file.users[idx].disabled {
        return Err("บัญชีนี้ถูกปิดใช้งาน".into());
    }
    verify_account_password(&file, &file.users[idx], &password)?;
    let display = display_name.trim();
    if display.is_empty() {
        return Err("กรอกชื่อที่แสดง".into());
    }
    file.users[idx].display_name = display.to_string();
    let account = LoginAccount {
        id: file.users[idx].id.clone(),
        username: file.users[idx].username.clone(),
        display_name: file.users[idx].display_name.clone(),
        role: file.users[idx].role.clone(),
        disabled: file.users[idx].disabled,
    };
    save_file(&app, &file)?;
    Ok(account)
}

#[derive(Serialize)]
pub struct DeletionPlan {
    pub is_admin: bool,
    /// ลบแล้วไม่เหลือผู้ดูแลที่ใช้งานได้
    pub last_admin: bool,
    /// บัญชีที่จะถูกลบไปด้วยถ้าไม่โอนสิทธิ์
    pub members: Vec<LoginAccount>,
    /// บัญชีที่รับสิทธิ์ผู้ดูแลต่อได้
    pub successors: Vec<LoginAccount>,
    /// จำนวนโน้ตของบัญชีนี้ และของบัญชีที่จะถูกลบตาม
    pub own_notes: usize,
    pub member_notes: usize,
    pub confirm_text: String,
}

fn login_account(user: &StoredUser) -> LoginAccount {
    LoginAccount {
        id: user.id.clone(),
        username: user.username.clone(),
        display_name: user.display_name.clone(),
        role: user.role.clone(),
        disabled: user.disabled,
    }
}

fn confirm_text(user: &StoredUser) -> String {
    format!("DELETE {}", user.username)
}

#[tauri::command]
pub fn deletion_plan(app: AppHandle, account_id: String) -> Result<DeletionPlan, String> {
    let file = load_file(&app)?;
    let user = file
        .users
        .iter()
        .find(|u| u.id == account_id)
        .ok_or_else(|| "ไม่พบบัญชี".to_string())?;
    let root = vault::resolve_root(&app)?;
    let members = dependents(&file, &account_id);
    let is_admin = user.role == "admin";
    Ok(DeletionPlan {
        is_admin,
        last_admin: is_admin && active_admin_count(&file.users, Some(&account_id)) == 0,
        own_notes: space::count_notes(&root, &account_id),
        member_notes: members.iter().map(|id| space::count_notes(&root, id)).sum(),
        members: file.users.iter().filter(|u| members.contains(&u.id)).map(login_account).collect(),
        successors: file
            .users
            .iter()
            .filter(|u| is_admin && u.id != account_id && !u.disabled)
            .map(login_account)
            .collect(),
        confirm_text: confirm_text(user),
    })
}

/// ลบบัญชีไปถังขยะ ผู้ดูแลต้องใส่รหัสของตัวเองและพิมพ์ข้อความยืนยันเสมอ แม้ปิดการใช้รหัสผ่านไว้
#[tauri::command]
pub fn delete_account(
    app: AppHandle,
    state: State<AuthState>,
    account_id: String,
    password: String,
    confirm: String,
    successor_id: Option<String>,
    expected_members: Vec<String>,
) -> Result<usize, String> {
    let mut file = load_file(&app)?;
    let user = file
        .users
        .iter()
        .find(|u| u.id == account_id)
        .cloned()
        .ok_or_else(|| "ไม่พบบัญชี".to_string())?;
    if user.role == "admin" {
        if !verify_password(&password, &user.password_hash) {
            return Err("รหัสผ่านไม่ถูกต้อง".into());
        }
        if confirm.trim() != confirm_text(&user) {
            return Err("ข้อความยืนยันไม่ตรง".into());
        }
    } else {
        verify_account_password(&file, &user, &password)?;
    }
    let successor = successor_id.as_deref().filter(|id| !id.is_empty());
    let gone = remove_account(&mut file, &account_id, successor, &expected_members)?;
    save_file(&app, &file)?;
    state
        .sessions
        .lock()
        .map_err(|e| e.to_string())?
        .retain(|_, uid| !gone.contains(uid));
    Ok(gone.len())
}

/// โอนสิทธิ์ผู้ดูแลโดยไม่ลบบัญชี
#[tauri::command]
pub fn transfer_admin(
    app: AppHandle,
    state: State<AuthState>,
    token: String,
    successor_id: String,
    password: String,
) -> Result<PublicUser, String> {
    let actor = session_user(&app, &state, &token)?;
    require_admin(&actor)?;
    if !verify_password(&password, &actor.password_hash) {
        return Err("รหัสผ่านไม่ถูกต้อง".into());
    }
    let mut file = load_file(&app)?;
    hand_over(&mut file, &actor.id, &successor_id)?;
    save_file(&app, &file)?;
    file.users
        .iter()
        .find(|u| u.id == actor.id)
        .map(PublicUser::from)
        .ok_or_else(|| "ไม่พบบัญชี".to_string())
}

#[tauri::command]
pub fn list_trashed_accounts(app: AppHandle) -> Result<Vec<TrashedAccount>, String> {
    let file = load_file(&app)?;
    let mut items: Vec<TrashedAccount> = file
        .trashed
        .iter()
        .filter(|item| !is_expired(&item.expires_at))
        .map(TrashedAccount::from)
        .collect();
    items.sort_by(|a, b| b.deleted_at.cmp(&a.deleted_at));
    Ok(items)
}

#[tauri::command]
pub fn restore_trashed_account(app: AppHandle, account_id: String, password: String) -> Result<usize, String> {
    let mut file = load_file(&app)?;
    verify_trash_password(&file, Some(&account_id), &password)?;
    let count = restore_account(&mut file, &account_id)?;
    save_file(&app, &file)?;
    Ok(count)
}

#[tauri::command]
pub fn purge_trashed_account(app: AppHandle, account_id: String, password: String) -> Result<(), String> {
    let mut file = load_file(&app)?;
    if !file.trashed.iter().any(|item| item.user.id == account_id) {
        return Err("ไม่พบรายการในถังขยะ".into());
    }
    verify_trash_password(&file, Some(&account_id), &password)?;
    space::purge(&vault::resolve_root(&app)?, &account_id)?;
    file.trashed.retain(|item| item.user.id != account_id);
    save_file(&app, &file)
}

#[tauri::command]
pub fn empty_account_trash(app: AppHandle, password: String) -> Result<usize, String> {
    let mut file = load_file(&app)?;
    verify_trash_password(&file, None, &password)?;
    let root = vault::resolve_root(&app)?;
    let mut count = 0;
    // บันทึกทีละบัญชี ถ้าติดกลางทางรายการที่เหลือยังอยู่ในถังขยะ
    while let Some(id) = file.trashed.first().map(|item| item.user.id.clone()) {
        space::purge(&root, &id)?;
        file.trashed.retain(|item| item.user.id != id);
        save_file(&app, &file)?;
        count += 1;
    }
    Ok(count)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn user(id: &str, role: &str, managed_by: Option<&str>) -> StoredUser {
        StoredUser {
            id: id.into(),
            username: id.into(),
            display_name: id.into(),
            role: role.into(),
            password_hash: String::new(),
            enabled_extensions: vec![],
            disabled: false,
            created_at: String::new(),
            managed_by: managed_by.map(Into::into),
        }
    }

    fn file(users: Vec<StoredUser>) -> UserFile {
        UserFile { users, ..Default::default() }
    }

    fn ids(users: &[StoredUser]) -> Vec<&str> {
        users.iter().map(|u| u.id.as_str()).collect()
    }

    fn s(list: &[&str]) -> Vec<String> {
        list.iter().map(|v| v.to_string()).collect()
    }

    #[test]
    fn last_admin_takes_everyone_and_restore_brings_them_back() {
        let mut off = user("oldadmin", "admin", None);
        off.disabled = true;
        let mut f = file(vec![user("boss", "admin", None), user("m1", "agent", None), user("m2", "agent", Some("boss")), off]);
        // รายชื่อที่เห็นตอนยืนยันไม่ครบ ต้องไม่ลบอะไรเลย
        assert!(remove_account(&mut f, "boss", None, &s(&["m1"])).is_err());
        assert_eq!(f.users.len(), 4);
        remove_account(&mut f, "boss", None, &s(&["m1", "m2", "oldadmin"])).unwrap();
        assert!(f.users.is_empty() && f.trashed.len() == 4);

        // กู้สมาชิกก่อนผู้ดูแลไม่ได้ เพราะจะไม่มีใครดูแลระบบ
        assert!(restore_account(&mut f, "m1").is_err());
        assert!(restore_account(&mut f, "oldadmin").is_err());
        assert_eq!(f.trashed.len(), 4);
        assert_eq!(restore_account(&mut f, "boss").unwrap(), 4);
        assert!(f.trashed.is_empty());
    }

    #[test]
    fn deleting_one_of_many_admins_only_takes_their_members() {
        let mut f = file(vec![
            user("a", "admin", None),
            user("b", "admin", Some("a")),
            user("legacy", "agent", None),
            user("ofb", "agent", Some("b")),
        ]);
        assert_eq!(dependents(&f, "b"), s(&["ofb"]));
        assert_eq!(dependents(&f, "a"), s(&["legacy"]));
        assert!(dependents(&f, "legacy").is_empty());
        remove_account(&mut f, "a", None, &s(&["legacy"])).unwrap();
        assert_eq!(ids(&f.users), ["b", "ofb"]);
    }

    #[test]
    fn handing_over_before_delete_keeps_everyone() {
        let mut f = file(vec![user("a", "admin", None), user("m1", "agent", None), user("m2", "agent", Some("a"))]);
        assert!(remove_account(&mut f, "a", Some("a"), &[]).is_err());
        assert!(remove_account(&mut f, "a", Some("ghost"), &[]).is_err());
        f.users[1].disabled = true;
        assert!(remove_account(&mut f, "a", Some("m1"), &[]).is_err());
        f.users[1].disabled = false;
        remove_account(&mut f, "a", Some("m1"), &[]).unwrap();
        assert_eq!(ids(&f.users), ["m1", "m2"]);
        assert_eq!(f.users[0].role, "admin");
        assert_eq!(manager_of(&f, &f.users[1]), Some("m1"));
        // กู้ผู้ดูแลเดิมกลับมา ผู้รับช่วงยังดูแลสมาชิกต่อ
        assert_eq!(restore_account(&mut f, "a").unwrap(), 1);
        assert_eq!(dependents(&f, "m1"), s(&["m2"]));
    }

    #[test]
    fn stepping_down_and_member_delete() {
        let mut f = file(vec![user("a", "admin", None), user("m1", "agent", None)]);
        assert!(hand_over(&mut f, "m1", "a").is_err());
        hand_over(&mut f, "a", "m1").unwrap();
        assert_eq!((f.users[0].role.as_str(), f.users[1].role.as_str()), ("agent", "admin"));
        assert_eq!(remove_account(&mut f, "a", None, &[]).unwrap(), s(&["a"]));
        assert_eq!(ids(&f.users), ["m1"]);
    }

    #[test]
    fn restore_skips_members_whose_name_was_taken() {
        let mut f = file(vec![user("boss", "admin", None), user("m1", "agent", None)]);
        remove_account(&mut f, "boss", None, &s(&["m1"])).unwrap();
        let mut other = user("newid", "admin", None);
        other.username = "m1".into();
        f.users.push(other);
        assert_eq!(restore_account(&mut f, "boss").unwrap(), 1);
        assert_eq!(f.trashed.len(), 1);
    }

    #[test]
    fn trash_needs_the_right_password() {
        let mut boss = user("boss", "admin", None);
        boss.password_hash = hash_password("boss-pass").unwrap();
        let mut member = user("m1", "agent", None);
        member.password_hash = hash_password("member-pass").unwrap();
        let mut f = file(vec![boss, member]);
        remove_account(&mut f, "m1", None, &[]).unwrap();
        for (target, pw, ok) in [
            (Some("m1"), "member-pass", true),
            (Some("m1"), "boss-pass", true),
            (Some("m1"), "nope", false),
            (None, "member-pass", false),
            (None, "boss-pass", true),
        ] {
            assert_eq!(verify_trash_password(&f, target, pw).is_ok(), ok, "{target:?} {pw}");
        }
        remove_account(&mut f, "boss", None, &[]).unwrap();
        assert!(verify_trash_password(&f, None, "boss-pass").is_ok());
        assert!(verify_trash_password(&f, None, "member-pass").is_err());
    }

    #[test]
    fn importing_keeps_note_ids_and_trashes_missing_accounts() {
        let mut f = file(vec![user("idaaaaaa", "admin", None), user("idbbbbbb", "agent", None)]);
        let mut same_name = user("different", "admin", None);
        same_name.username = "idaaaaaa".into();
        assert_eq!(replace_users(&mut f, vec![same_name]).unwrap(), (1, 1));
        assert_eq!(ids(&f.users), ["idaaaaaa"]);
        assert_eq!(f.trashed[0].user.id, "idbbbbbb");
    }

    #[test]
    fn old_users_file_still_loads() {
        let raw = r#"{"users":[{"id":"x1234567","username":"abc","display_name":"A","role":"admin","password_hash":"h","enabled_extensions":[],"disabled":false,"created_at":""}],"trashed":[]}"#;
        let f: UserFile = serde_json::from_str(raw).unwrap();
        assert!(f.password_required && f.users[0].managed_by.is_none());
    }
}
