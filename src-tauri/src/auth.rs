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

#[derive(Serialize, Deserialize, Default)]
struct UserFile {
    users: Vec<StoredUser>,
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
    std::fs::write(path, raw).map_err(|e| e.to_string())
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
    if !verify_password(&password, &user.password_hash) {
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
    if file.users[idx].role == "admin" && disabled {
        let other_admins = file
            .users
            .iter()
            .filter(|u| u.role == "admin" && !u.disabled && u.id != user_id)
            .count();
        if other_admins == 0 {
            return Err("ต้องมีผู้ดูแลระบบที่ใช้งานได้อย่างน้อยหนึ่งคน".into());
        }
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
