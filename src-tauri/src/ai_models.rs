use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::time::Duration;

use crate::ollama;
use crate::vault;
use tauri::AppHandle;

const OLLAMA: &str = "http://127.0.0.1:11434";

#[derive(Clone, Copy)]
struct CatalogDef {
    id: &'static str,
    kind: &'static str,
    params: &'static str,
    min_ram_gb: f32,
    size_gb: f32,
}

const CATALOG: &[CatalogDef] = &[
    CatalogDef { id: "llama3.2:1b", kind: "chat", params: "1B", min_ram_gb: 3.0, size_gb: 1.3 },
    CatalogDef { id: "llama3.2:3b", kind: "chat", params: "3B", min_ram_gb: 6.0, size_gb: 2.0 },
    CatalogDef { id: "qwen2.5:3b", kind: "chat", params: "3B", min_ram_gb: 6.0, size_gb: 2.0 },
    CatalogDef { id: "phi3:mini", kind: "chat", params: "3.8B", min_ram_gb: 6.0, size_gb: 2.2 },
    CatalogDef { id: "gemma2:2b", kind: "chat", params: "2B", min_ram_gb: 5.0, size_gb: 1.6 },
    CatalogDef { id: "qwen2.5:7b", kind: "chat", params: "7B", min_ram_gb: 12.0, size_gb: 4.7 },
    CatalogDef { id: "llama3.1:8b", kind: "chat", params: "8B", min_ram_gb: 12.0, size_gb: 4.9 },
    CatalogDef { id: "mistral:7b", kind: "chat", params: "7B", min_ram_gb: 12.0, size_gb: 4.1 },
    CatalogDef { id: "nomic-embed-text", kind: "embed", params: "137M", min_ram_gb: 2.0, size_gb: 0.3 },
];

#[derive(Serialize, Clone)]
pub struct MachineSpec {
    pub ram_gb: f64,
    pub available_ram_gb: f64,
    pub cpu_cores: u32,
    pub checked: bool,
}

#[derive(Serialize, Clone)]
pub struct AiModelCard {
    pub id: String,
    pub kind: String,
    pub params: String,
    pub min_ram_gb: f32,
    pub size_gb: f32,
    pub installed: bool,
    pub active: bool,
    pub verdict: String,
    pub verdict_reason: String,
}

#[derive(Serialize)]
pub struct AiModelBoard {
    pub machine: MachineSpec,
    pub ollama_ok: bool,
    pub ollama_message: String,
    pub active_chat: Option<String>,
    pub active_embed: Option<String>,
    pub models: Vec<AiModelCard>,
}

#[derive(Deserialize)]
struct TagsResponse {
    models: Option<Vec<TagModel>>,
}

#[derive(Deserialize)]
struct TagModel {
    name: String,
    #[serde(default)]
    size: u64,
}

pub fn machine_spec() -> MachineSpec {
    let cores = std::thread::available_parallelism()
        .map(|n| n.get() as u32)
        .unwrap_or(1);
    let (total, avail) = memory_bytes().unwrap_or((0, 0));
    MachineSpec {
        ram_gb: bytes_to_gb(total),
        available_ram_gb: bytes_to_gb(avail),
        cpu_cores: cores,
        checked: total > 0,
    }
}

fn bytes_to_gb(bytes: u64) -> f64 {
    (bytes as f64 / (1024.0 * 1024.0 * 1024.0) * 10.0).round() / 10.0
}

fn memory_bytes() -> Option<(u64, u64)> {
    #[cfg(windows)]
    {
        return windows_memory();
    }
    #[cfg(target_os = "macos")]
    {
        return macos_memory();
    }
    #[cfg(target_os = "linux")]
    {
        return linux_memory();
    }
    #[allow(unreachable_code)]
    None
}

#[cfg(windows)]
fn windows_memory() -> Option<(u64, u64)> {
    #[repr(C)]
    struct MemoryStatusEx {
        length: u32,
        memory_load: u32,
        total_phys: u64,
        avail_phys: u64,
        total_page_file: u64,
        avail_page_file: u64,
        total_virtual: u64,
        avail_virtual: u64,
        avail_extended_virtual: u64,
    }
    extern "system" {
        fn GlobalMemoryStatusEx(status: *mut MemoryStatusEx) -> i32;
    }
    unsafe {
        let mut status = std::mem::zeroed::<MemoryStatusEx>();
        status.length = std::mem::size_of::<MemoryStatusEx>() as u32;
        if GlobalMemoryStatusEx(&mut status) == 0 {
            return None;
        }
        Some((status.total_phys, status.avail_phys))
    }
}

#[cfg(target_os = "macos")]
fn macos_memory() -> Option<(u64, u64)> {
    let total = std::process::Command::new("sysctl")
        .args(["-n", "hw.memsize"])
        .output()
        .ok()
        .and_then(|o| String::from_utf8(o.stdout).ok())
        .and_then(|s| s.trim().parse::<u64>().ok())?;
    Some((total, total))
}

#[cfg(target_os = "linux")]
fn linux_memory() -> Option<(u64, u64)> {
    let raw = std::fs::read_to_string("/proc/meminfo").ok()?;
    let mut total = 0u64;
    let mut avail = 0u64;
    for line in raw.lines() {
        if let Some(rest) = line.strip_prefix("MemTotal:") {
            total = parse_kb(rest)?;
        } else if let Some(rest) = line.strip_prefix("MemAvailable:") {
            avail = parse_kb(rest)?;
        }
    }
    if total == 0 {
        return None;
    }
    Some((total, if avail == 0 { total } else { avail }))
}

#[cfg(target_os = "linux")]
fn parse_kb(raw: &str) -> Option<u64> {
    let kb = raw
        .split_whitespace()
        .next()?
        .parse::<u64>()
        .ok()?;
    Some(kb * 1024)
}

fn min_ram_from_name(name: &str) -> f32 {
    let lower = name.to_lowercase();
    if lower.contains("embed") || lower.contains("nomic") {
        return 2.0;
    }
    let digits: String = lower
        .chars()
        .skip_while(|c| !c.is_ascii_digit())
        .take_while(|c| c.is_ascii_digit())
        .collect();
    match digits.parse::<u32>().unwrap_or(0) {
        0 | 1 => 3.0,
        2 => 5.0,
        3 | 4 => 6.0,
        7 | 8 => 12.0,
        9 | 11 | 12 | 13 | 14 => 18.0,
        27 | 32 | 34 => 28.0,
        n if n >= 70 => 48.0,
        n if n >= 20 => 24.0,
        _ => 8.0,
    }
}

fn params_from_name(name: &str) -> String {
    let lower = name.to_lowercase();
    for token in ["70b", "34b", "32b", "27b", "14b", "13b", "12b", "9b", "8b", "7b", "3.8b", "3b", "2b", "1b"] {
        if lower.contains(token) {
            return token.to_uppercase();
        }
    }
    if lower.contains("embed") {
        return "embed".into();
    }
    "—".into()
}

fn kind_from_name(name: &str) -> &'static str {
    let lower = name.to_lowercase();
    if lower.contains("embed") || lower.contains("nomic") || lower.contains("bge") {
        "embed"
    } else {
        "chat"
    }
}

fn verdict(machine: &MachineSpec, min_ram_gb: f32) -> (String, String) {
    if !machine.checked || machine.ram_gb <= 0.0 {
        return (
            "unknown".into(),
            "ตรวจสเปกเครื่องไม่สำเร็จ เปิดใช้งานได้แต่ควรดู RAM เอง".into(),
        );
    }
    let min = f64::from(min_ram_gb);
    if machine.ram_gb + 0.15 < min {
        return (
            "no".into(),
            format!(
                "RAM เครื่อง {:.1} GB ไม่พอ โมเดลนี้ควรมีอย่างน้อย {:.0} GB",
                machine.ram_gb, min
            ),
        );
    }
    if machine.ram_gb < min + 2.0 {
        return (
            "tight".into(),
            format!(
                "RAM {:.1} GB อยู่ในเกณฑ์ต่ำสุดของโมเดลนี้ ({:.0} GB) ใช้งานได้แต่อาจตึง",
                machine.ram_gb, min
            ),
        );
    }
    if machine.available_ram_gb > 0.0 && machine.available_ram_gb + 0.5 < min {
        return (
            "ok".into(),
            format!(
                "เครื่องนี้ไหว (RAM {:.1} GB / ต้องการ {:.0} GB) แต่ตอนนี้ว่าง {:.1} GB ปิดโปรแกรมอื่นจะลื่นขึ้น",
                machine.ram_gb, min, machine.available_ram_gb
            ),
        );
    }
    (
        "ok".into(),
        format!("เครื่องนี้ไหว (RAM {:.1} GB / ต้องการ {:.0} GB)", machine.ram_gb, min),
    )
}

async fn installed_models() -> Result<(bool, String, BTreeMap<String, u64>), String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(8))
        .build()
        .map_err(|e| e.to_string())?;
    let Ok(res) = client.get(format!("{OLLAMA}/api/tags")).send().await else {
        return Ok((
            false,
            "ยังเชื่อม Ollama ไม่ได้ — ติดตั้งแล้วเปิดแอป Ollama ทิ้งไว้ (พอร์ต 11434)".into(),
            BTreeMap::new(),
        ));
    };
    let Ok(body) = res.json::<TagsResponse>().await else {
        return Ok((
            false,
            "Ollama ตอบกลับมาแต่ อ่านรายการโมเดลไม่สำเร็จ".into(),
            BTreeMap::new(),
        ));
    };
    let mut map = BTreeMap::new();
    for model in body.models.unwrap_or_default() {
        map.insert(model.name, model.size);
    }
    Ok((true, "Ollama พร้อมใช้งาน".into(), map))
}

fn card_from_def(def: &CatalogDef, installed: &BTreeMap<String, u64>, active: Option<&str>, machine: &MachineSpec) -> AiModelCard {
    let installed_name = installed
        .keys()
        .find(|name| *name == def.id || name.starts_with(&format!("{}:", def.id)) || name.starts_with(def.id))
        .cloned();
    let is_installed = installed_name.is_some() || installed.contains_key(def.id);
    let id = installed_name.unwrap_or_else(|| def.id.to_string());
    let size = installed
        .get(&id)
        .copied()
        .filter(|n| *n > 0)
        .map(bytes_to_gb)
        .unwrap_or(f64::from(def.size_gb));
    let (verdict, reason) = verdict(machine, def.min_ram_gb);
    AiModelCard {
        id,
        kind: def.kind.into(),
        params: def.params.into(),
        min_ram_gb: def.min_ram_gb,
        size_gb: size as f32,
        installed: is_installed,
        active: active.is_some_and(|a| a == def.id || a.starts_with(&format!("{}:", def.id))),
        verdict,
        verdict_reason: reason,
    }
}

pub async fn board(app: &AppHandle) -> Result<AiModelBoard, String> {
    let machine = machine_spec();
    let cfg = vault::load_config(app);
    let status = ollama::status(cfg.chat_model.as_deref(), cfg.embed_model.as_deref()).await;
    let (ollama_ok, message, installed) = installed_models().await?;
    let active_chat = status.chat_model.clone();
    let active_embed = status.embed_model.clone();
    let mut models: Vec<AiModelCard> = CATALOG
        .iter()
        .map(|def| {
            let active = if def.kind == "embed" {
                active_embed.as_deref()
            } else {
                active_chat.as_deref()
            };
            card_from_def(def, &installed, active, &machine)
        })
        .collect();
    for (name, size) in &installed {
        let known = models.iter().any(|m| &m.id == name || name.starts_with(&format!("{}:", m.id)));
        if known {
            continue;
        }
        let kind = kind_from_name(name);
        let min_ram = min_ram_from_name(name);
        let (verdict, reason) = verdict(&machine, min_ram);
        let active = if kind == "embed" {
            active_embed.as_deref() == Some(name.as_str())
        } else {
            active_chat.as_deref() == Some(name.as_str())
        };
        models.push(AiModelCard {
            id: name.clone(),
            kind: kind.into(),
            params: params_from_name(name),
            min_ram_gb: min_ram,
            size_gb: bytes_to_gb(*size) as f32,
            installed: true,
            active,
            verdict,
            verdict_reason: reason,
        });
    }
    Ok(AiModelBoard {
        machine,
        ollama_ok,
        ollama_message: if ollama_ok { message } else { status.message },
        active_chat,
        active_embed,
        models,
    })
}

fn require_can_run(machine: &MachineSpec, min_ram_gb: f32) -> Result<String, String> {
    let (verdict, reason) = verdict(machine, min_ram_gb);
    if verdict == "no" {
        return Err(reason);
    }
    Ok(verdict)
}

fn min_ram_for(id: &str) -> f32 {
    CATALOG
        .iter()
        .find(|d| d.id == id || id.starts_with(&format!("{}:", d.id)))
        .map(|d| d.min_ram_gb)
        .unwrap_or_else(|| min_ram_from_name(id))
}

pub async fn pull_model(id: &str) -> Result<String, String> {
    let machine = machine_spec();
    require_can_run(&machine, min_ram_for(id))?;
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(1800))
        .build()
        .map_err(|e| e.to_string())?;
    let res = client
        .post(format!("{OLLAMA}/api/pull"))
        .json(&serde_json::json!({ "model": id, "stream": false }))
        .send()
        .await
        .map_err(|_| "ยังเชื่อม Ollama ไม่ได้ — ติดตั้งแล้วเปิดแอป Ollama ทิ้งไว้ (พอร์ต 11434)".to_string())?;
    if !res.status().is_success() {
        let body = res.text().await.unwrap_or_default();
        return Err(if body.trim().is_empty() {
            "ติดตั้งโมเดลไม่สำเร็จ".into()
        } else {
            format!("ติดตั้งโมเดลไม่สำเร็จ: {body}")
        });
    }
    Ok(format!("ติดตั้งโมเดล {id} แล้ว"))
}

pub fn set_model(app: &AppHandle, id: &str) -> Result<String, String> {
    let machine = machine_spec();
    require_can_run(&machine, min_ram_for(id))?;
    let mut cfg = vault::load_config(app);
    if kind_from_name(id) == "embed" {
        cfg.embed_model = Some(id.to_string());
    } else {
        cfg.chat_model = Some(id.to_string());
    }
    vault::save_config(app, &cfg)?;
    Ok(format!("ตั้งโมเดล {id} แล้ว"))
}
