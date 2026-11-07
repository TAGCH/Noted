use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Manager, State};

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
}

fn default_password_required() -> bool {
    true
}

#[derive(Serialize, Deserialize, Clone)]
pub struct TrashedUser {
    pub user: StoredUser,
    pub deleted_at: String,
    pub expires_at: String,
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

const ACCOUNT_TRASH_DAYS: i64 = 7;

#[derive(Serialize, Deserialize)]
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

fn purge_expired_accounts(file: &mut UserFile) -> bool {
    let before = file.trashed.len();
    file.trashed.retain(|item| !is_expired(&item.expires_at));
    before != file.trashed.len()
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
    let mut file: UserFile = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
    if purge_expired_accounts(&mut file) {
        save_file(app, &file)?;
    }
    Ok(file)
}

fn save_file(app: &AppHandle, file: &UserFile) -> Result<(), String> {
    let path = users_path(app)?;
    let raw = serde_json::to_string_pretty(file).map_err(|e| e.to_string())?;
    std::fs::write(path, raw).map_err(|e| e.to_string())
}

fn active_admin_count(users: &[StoredUser], skip_id: Option<&str>) -> usize {
    users
        .iter()
        .filter(|u| u.role == "admin" && !u.disabled && skip_id.map(|id| u.id != id).unwrap_or(true))
        .count()
}

fn verify_account_password(file: &UserFile, user: &StoredUser, password: &str) -> Result<(), String> {
    if !file.password_required {
        return Ok(());
    }
    if verify_password(password, &user.password_hash) {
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
        _ => Err("บทบาทต้องเป็น admin หรือ agent".into()),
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

fn require_admin(user: &StoredUser) -> Result<(), String> {
    if user.role != "admin" {
        return Err("เฉพาะผู้ดูแลระบบเท่านั้น".into());
    }
    Ok(())
}

#[tauri::command]
pub fn auth_status(app: AppHandle, state: State<AuthState>, token: Option<String>) -> Result<AuthStatus, String> {
    let file = load_file(&app)?;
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
    };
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
}

pub fn profile_export_json(app: &AppHandle) -> Result<(String, usize), String> {
    let file = load_file(app)?;
    let json = serde_json::to_string_pretty(&ProfileBundle {
        kind: "supportkb-profile",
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

/// Import profiles from the landing page. New usernames are added; matching usernames are updated.
pub fn bootstrap_import_profile(app: &AppHandle, raw: &str) -> Result<ProfileImport, String> {
    let bundle: ProfileBundleIn = serde_json::from_str(raw).map_err(|_| "ไฟล์โปรไฟล์อ่านไม่ได้".to_string())?;
    if bundle.kind != "supportkb-profile" || bundle.version != 1 {
        return Err("ไม่ใช่ไฟล์โปรไฟล์ของ SupportKB".into());
    }
    let incoming = validate_imported_users(bundle.users)?;
    let incoming_count = incoming.len();
    let mut file = load_file(app)?;
    let replacing_all = file.users.is_empty();
    for user in incoming {
        if let Some(existing) = file
            .users
            .iter_mut()
            .find(|u| u.username == user.username || u.id == user.id)
        {
            *existing = user;
        } else {
            file.users.push(user);
        }
    }
    if !file.users.iter().any(|u| u.role == "admin" && !u.disabled) {
        return Err("ต้องมีผู้ดูแลระบบที่ใช้งานได้อย่างน้อยหนึ่งคน".into());
    }
    if replacing_all {
        file.password_required = bundle.password_required;
    }
    save_file(app, &file)?;
    Ok(ProfileImport {
        still_signed_in: false,
        user: None,
        count: incoming_count,
    })
}

fn apply_imported_profiles(
    app: &AppHandle,
    state: &AuthState,
    raw: &str,
    token: Option<&str>,
) -> Result<ProfileImport, String> {
    let bundle: ProfileBundleIn = serde_json::from_str(raw).map_err(|_| "ไฟล์โปรไฟล์อ่านไม่ได้".to_string())?;
    if bundle.kind != "supportkb-profile" || bundle.version != 1 {
        return Err("ไม่ใช่ไฟล์โปรไฟล์ของ SupportKB".into());
    }
    let users = validate_imported_users(bundle.users)?;
    let count = users.len();
    let file = UserFile {
        password_required: bundle.password_required,
        users,
        trashed: Vec::new(),
    };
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

#[tauri::command]
pub fn trash_login_account(
    app: AppHandle,
    state: State<AuthState>,
    account_id: String,
    password: String,
) -> Result<(), String> {
    let mut file = load_file(&app)?;
    let idx = file
        .users
        .iter()
        .position(|u| u.id == account_id)
        .ok_or_else(|| "ไม่พบบัญชี".to_string())?;
    verify_account_password(&file, &file.users[idx], &password)?;
    if file.users[idx].role == "admin" && active_admin_count(&file.users, Some(&account_id)) == 0 {
        return Err("ต้องมีผู้ดูแลระบบที่ใช้งานได้อย่างน้อยหนึ่งคน".into());
    }
    let user = file.users.remove(idx);
    file.trashed.push(TrashedUser {
        user: user.clone(),
        deleted_at: now_rfc3339(),
        expires_at: expires_rfc3339(),
    });
    {
        let mut sessions = state.sessions.lock().map_err(|e| e.to_string())?;
        sessions.retain(|_, uid| uid != &account_id);
    }
    save_file(&app, &file)?;
    Ok(())
}

#[tauri::command]
pub fn list_trashed_accounts(app: AppHandle) -> Result<Vec<TrashedAccount>, String> {
    let file = load_file(&app)?;
    let mut items: Vec<TrashedAccount> = file.trashed.iter().map(TrashedAccount::from).collect();
    items.sort_by(|a, b| b.deleted_at.cmp(&a.deleted_at));
    Ok(items)
}

#[tauri::command]
pub fn restore_trashed_account(app: AppHandle, account_id: String) -> Result<LoginAccount, String> {
    let mut file = load_file(&app)?;
    let idx = file
        .trashed
        .iter()
        .position(|item| item.user.id == account_id)
        .ok_or_else(|| "ไม่พบรายการในถังขยะ".to_string())?;
    let item = file.trashed.remove(idx);
    if file.users.iter().any(|u| u.username == item.user.username) {
        return Err("ชื่อผู้ใช้นี้มีแล้ว".into());
    }
    if file.users.iter().any(|u| u.id == item.user.id) {
        return Err("มีรหัสบัญชีซ้ำในไฟล์".into());
    }
    let account = LoginAccount {
        id: item.user.id.clone(),
        username: item.user.username.clone(),
        display_name: item.user.display_name.clone(),
        role: item.user.role.clone(),
        disabled: item.user.disabled,
    };
    file.users.push(item.user);
    save_file(&app, &file)?;
    Ok(account)
}

#[tauri::command]
pub fn purge_trashed_account(app: AppHandle, account_id: String) -> Result<(), String> {
    let mut file = load_file(&app)?;
    let before = file.trashed.len();
    file.trashed.retain(|item| item.user.id != account_id);
    if file.trashed.len() == before {
        return Err("ไม่พบรายการในถังขยะ".into());
    }
    save_file(&app, &file)?;
    Ok(())
}

#[tauri::command]
pub fn empty_account_trash(app: AppHandle) -> Result<usize, String> {
    let mut file = load_file(&app)?;
    let count = file.trashed.len();
    file.trashed.clear();
    save_file(&app, &file)?;
    Ok(count)
}
