use crate::models::{FrontMatter, Note};
use chrono::Local;
use std::path::{Path, PathBuf};

pub fn parse_note(raw: &str, file_path: &Path, vault: &Path) -> Note {
    let raw = raw.trim_start_matches('\u{feff}');
    let (fm, body) = split_frontmatter(raw);
    let rel = relative_md_path(file_path, vault);
    let slug = file_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("note")
        .to_string();
    let category = file_path
        .parent()
        .and_then(|p| p.strip_prefix(vault).ok())
        .and_then(|p| p.to_str())
        .map(|s| s.replace('\\', "/"))
        .filter(|s| !s.is_empty() && s != ".")
        .unwrap_or_else(|| {
            if fm.category.is_empty() {
                "general".into()
            } else {
                fm.category.clone()
            }
        });
    let title = if fm.title.is_empty() {
        slug.replace('-', " ")
    } else {
        fm.title
    };
    Note {
        path: rel,
        slug,
        title,
        category,
        tags: fm.tags,
        related: fm.related,
        updated: fm.updated,
        body,
    }
}

pub fn serialize_note(note: &Note) -> String {
    let tags = format_list(&note.tags);
    let related = format_list(&note.related);
    let updated = if note.updated.is_empty() {
        Local::now().format("%Y-%m-%d").to_string()
    } else {
        note.updated.clone()
    };
    format!(
        "---\ntitle: \"{}\"\ncategory: \"{}\"\ntags: [{}]\nrelated: [{}]\nupdated: \"{}\"\n---\n\n{}",
        escape_yaml(&note.title),
        escape_yaml(&note.category),
        tags,
        related,
        escape_yaml(&updated),
        note.body.trim_start()
    )
}

/// ไฟล์ที่ Noted เป็นคนเขียน ดูจากหัวไฟล์ที่ serialize_note ใส่ให้
pub fn is_noted_file(raw: &str) -> bool {
    let raw = raw.trim_start_matches('\u{feff}').replace("\r\n", "\n");
    let Some(head) = raw.strip_prefix("---\n").and_then(|rest| rest.split("\n---").next()) else {
        return false;
    };
    ["title:", "category:", "tags:", "related:", "updated:"]
        .iter()
        .all(|key| head.lines().any(|line| line.starts_with(key)))
}

pub fn split_frontmatter(raw: &str) -> (FrontMatter, String) {
    let trimmed = raw.trim_start();
    if !trimmed.starts_with("---") {
        return (FrontMatter::default(), raw.to_string());
    }
    let after = &trimmed[3..];
    let after = after.strip_prefix('\n').unwrap_or(after);
    if let Some(end) = after.find("\n---") {
        let yaml = &after[..end];
        let body = after[end + 4..].trim_start_matches('\n').to_string();
        return (parse_yaml_simple(yaml), body);
    }
    (FrontMatter::default(), raw.to_string())
}

fn parse_yaml_simple(yaml: &str) -> FrontMatter {
    let mut fm = FrontMatter::default();
    for line in yaml.lines() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let Some((key, value)) = line.split_once(':') else {
            continue;
        };
        let key = key.trim();
        let value = strip_quotes(value.trim());
        match key {
            "title" => fm.title = value,
            "category" => fm.category = value,
            "updated" => fm.updated = value,
            "tags" => fm.tags = parse_list(&value),
            "related" => fm.related = parse_list(&value),
            _ => {}
        }
    }
    fm
}

fn parse_list(value: &str) -> Vec<String> {
    value
        .trim()
        .trim_start_matches('[')
        .trim_end_matches(']')
        .split(',')
        .map(|s| strip_quotes(s.trim()))
        .filter(|s| !s.is_empty())
        .collect()
}

fn format_list(items: &[String]) -> String {
    items
        .iter()
        .map(|s| format!("\"{}\"", escape_yaml(s)))
        .collect::<Vec<_>>()
        .join(", ")
}

fn strip_quotes(value: &str) -> String {
    value
        .trim()
        .trim_matches('"')
        .trim_matches('\'')
        .to_string()
}

fn escape_yaml(value: &str) -> String {
    value.replace('\\', "\\\\").replace('"', "\\\"")
}

pub fn relative_md_path(file_path: &Path, vault: &Path) -> String {
    file_path
        .strip_prefix(vault)
        .unwrap_or(file_path)
        .to_string_lossy()
        .replace('\\', "/")
}

pub fn abs_note_path(vault: &Path, rel: &str) -> PathBuf {
    let mut p = vault.to_path_buf();
    for part in rel.split(['/', '\\']) {
        if part.is_empty() || part == "." || part == ".." {
            continue;
        }
        p.push(part);
    }
    p
}

pub fn slugify(title: &str) -> String {
    let mut out = String::new();
    for ch in title.trim().chars() {
        if ch.is_alphanumeric() {
            out.push(ch);
        } else if ch == ' ' || ch == '_' || ch == '-' {
            if !out.ends_with('-') {
                out.push('-');
            }
        }
    }
    let out = out.trim_matches('-').to_string();
    if out.is_empty() {
        format!("note-{}", Local::now().format("%Y%m%d%H%M%S"))
    } else {
        out
    }
}

pub fn sanitize_category(name: &str) -> String {
    let parts: Vec<String> = name
        .split(['/', '\\'])
        .map(|seg| {
            seg.trim()
                .replace([':', '*', '?', '"', '<', '>', '|'], "-")
                .trim_matches('.')
                .trim_start_matches('_')
                .to_string()
        })
        .filter(|seg| {
            !seg.is_empty()
                && seg != "."
                && seg != ".."
                && !seg.starts_with('.')
                && !seg.eq_ignore_ascii_case("images")
        })
        .collect();
    if parts.is_empty() {
        "general".into()
    } else {
        parts.join("/")
    }
}

pub fn category_dir(vault: &Path, category: &str) -> PathBuf {
    let mut p = vault.to_path_buf();
    for part in sanitize_category(category).split('/') {
        if !part.is_empty() {
            p.push(part);
        }
    }
    p
}
