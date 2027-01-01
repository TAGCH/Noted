use crate::models::Note;
use crate::note_parse::abs_note_path;
use crate::vault;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

#[derive(Debug, Deserialize)]
pub struct ExportNoteInput {
    pub path: String,
    pub format: String,
    pub title: String,
    pub category: String,
    pub tags: Vec<String>,
    pub related: Vec<String>,
    pub updated: String,
    pub body: String,
    #[serde(default)]
    pub lang: String,
}

#[derive(Debug, Serialize)]
pub struct ExportNoteResult {
    pub cancelled: bool,
    pub message: String,
}

impl ExportNoteInput {
    pub fn to_note(&self) -> Note {
        Note {
            path: self.path.clone(),
            slug: String::new(),
            title: self.title.clone(),
            category: self.category.clone(),
            tags: self.tags.clone(),
            related: self.related.clone(),
            updated: self.updated.clone(),
            body: self.body.clone(),
        }
    }
}

pub fn render_note_html(note: &Note, word: bool, mut embed: impl FnMut(&str) -> String) -> String {
    let body = render_blocks(&note.body, &mut embed);
    let mut meta = esc(&note.category);
    if !note.updated.is_empty() {
        meta.push_str(" · ");
        meta.push_str(&esc(&note.updated));
    }
    if !note.tags.is_empty() {
        meta.push_str(" · ");
        meta.push_str(&esc(&note.tags.join(", ")));
    }
    let title = esc(&note.title);
    let xmlns = if word {
        " xmlns:o=\"urn:schemas-microsoft-com:office:office\" xmlns:w=\"urn:schemas-microsoft-com:office:word\" xmlns=\"http://www.w3.org/TR/REC-html40\""
    } else {
        ""
    };
    let word_head = if word {
        "<meta http-equiv=\"Content-Type\" content=\"text/html; charset=utf-8\"><!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View></w:WordDocument></xml><![endif]-->"
    } else {
        ""
    };
    let doc = format!(
        "<!DOCTYPE html>\n<html{xmlns}><head><meta charset=\"utf-8\">{word_head}<title>{title}</title><style>{CSS}</style></head><body><h1>{title}</h1><p class=\"meta\">{meta}</p>\n{body}</body></html>\n"
    );
    if word {
        let mut with_bom = String::from("\u{feff}");
        with_bom.push_str(&doc);
        with_bom
    } else {
        doc
    }
}

pub fn to_html(vault: &Path, note: &Note, word: bool) -> String {
    let path = note.path.clone();
    render_note_html(note, word, |src| embed_image(vault, &path, src))
}

pub fn copy_local_images(vault: &Path, note_path: &str, body: &str, dest_file: &Path) -> Result<(), String> {
    let dest_dir = dest_file
        .parent()
        .ok_or_else(|| "ไม่พบโฟลเดอร์ปลายทาง".to_string())?;
    let note_dir = abs_note_path(vault, note_path)
        .parent()
        .map(|p| p.to_path_buf())
        .unwrap_or_else(|| vault.to_path_buf());
    let vault_root = vault.canonicalize().map_err(|e| e.to_string())?;
    for src in image_srcs(body) {
        if is_remote(&src) {
            continue;
        }
        let Some(rel) = safe_rel(&src) else {
            continue;
        };
        let from = note_dir.join(&rel);
        let Ok(from_c) = from.canonicalize() else {
            continue;
        };
        if !from_c.starts_with(&vault_root) || !from_c.is_file() || !vault::is_image_file(&from_c) || crate::space::in_profiles(&vault_root, &from_c) {
            continue;
        }
        let to = dest_dir.join(&rel);
        if to.canonicalize().ok().as_ref() == Some(&from_c) {
            continue;
        }
        if let Some(parent) = to.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        std::fs::copy(&from_c, &to).map_err(|e| format!("คัดลอกรูปไม่สำเร็จ: {e}"))?;
    }
    Ok(())
}

pub fn safe_download_name(title: &str, ext: &str) -> String {
    let mut name = String::new();
    for ch in title.trim().chars() {
        match ch {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' | '\0' => {
                if !name.ends_with('-') && !name.is_empty() {
                    name.push('-');
                }
            }
            c if c.is_control() => {}
            ' ' => {
                if !name.ends_with('-') && !name.ends_with(' ') && !name.is_empty() {
                    name.push(' ');
                }
            }
            c => name.push(c),
        }
    }
    let name = name.trim().trim_matches(|c: char| c == '.' || c == '-' || c == ' ');
    let stem: String = if name.is_empty() { "note".into() } else { name.chars().take(80).collect() };
    format!("{stem}.{ext}")
}

pub fn image_srcs(body: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut in_fence = false;
    for line in body.lines() {
        let trimmed = line.trim_start();
        if trimmed.starts_with("```") {
            in_fence = !in_fence;
            continue;
        }
        if in_fence {
            continue;
        }
        collect_inline_images(line, &mut out);
    }
    out
}

fn embed_image(vault: &Path, note_path: &str, src: &str) -> String {
    let src = src.trim();
    if is_remote(src) {
        return src.to_string();
    }
    vault::read_note_image(vault, note_path, src).unwrap_or_else(|_| src.to_string())
}

fn is_remote(src: &str) -> bool {
    let lower = src.trim().to_ascii_lowercase();
    lower.starts_with("http://")
        || lower.starts_with("https://")
        || lower.starts_with("data:")
        || lower.starts_with("mailto:")
}

fn safe_rel(src: &str) -> Option<PathBuf> {
    let mut path = PathBuf::new();
    for part in src.replace('\\', "/").split('/') {
        if part.is_empty() || part == "." {
            continue;
        }
        if part == ".." {
            return None;
        }
        path.push(part);
    }
    if path.as_os_str().is_empty() {
        None
    } else {
        Some(path)
    }
}

fn collect_inline_images(line: &str, out: &mut Vec<String>) {
    let chars: Vec<char> = line.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        if chars[i] == '`' {
            if let Some(end) = find_char(&chars, i + 1, '`') {
                i = end + 1;
                continue;
            }
        }
        if starts_with(&chars, i, "![") {
            if let Some((_alt, src, next)) = parse_linkish(&chars, i + 2) {
                out.push(src);
                i = next;
                continue;
            }
        }
        i += 1;
    }
}

const CSS: &str = "body{font-family:'Thonburi','Leelawadee UI','Sarabun',sans-serif;max-width:760px;margin:40px auto;padding:0 20px;line-height:1.65;color:#0f172a}h1,h2,h3{line-height:1.3}.meta{color:#64748b}pre{background:#f1f5f9;padding:12px 14px;overflow:auto;border-radius:8px}code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}img{max-width:100%;height:auto}blockquote{margin:0;padding-left:12px;border-left:3px solid #cbd5e1;color:#334155}table{border-collapse:collapse}td,th{border:1px solid #cbd5e1;padding:6px 8px}";

fn render_blocks(src: &str, embed: &mut dyn FnMut(&str) -> String) -> String {
    let lines: Vec<&str> = src.lines().collect();
    let mut i = 0;
    let mut html = String::new();
    while i < lines.len() {
        let trimmed = lines[i].trim();
        if trimmed.is_empty() {
            i += 1;
            continue;
        }
        if trimmed.starts_with("```") {
            i += 1;
            let mut code = String::new();
            while i < lines.len() && !lines[i].trim_start().starts_with("```") {
                if !code.is_empty() {
                    code.push('\n');
                }
                code.push_str(lines[i]);
                i += 1;
            }
            if i < lines.len() {
                i += 1;
            }
            html.push_str("<pre><code>");
            html.push_str(&esc(&code));
            html.push_str("</code></pre>\n");
            continue;
        }
        if is_hr(trimmed) {
            html.push_str("<hr>\n");
            i += 1;
            continue;
        }
        if let Some((level, text)) = heading(trimmed) {
            let tag = format!("h{level}");
            html.push('<');
            html.push_str(&tag);
            html.push('>');
            html.push_str(&render_inline(text, embed));
            html.push_str("</");
            html.push_str(&tag);
            html.push_str(">\n");
            i += 1;
            continue;
        }
        if trimmed.starts_with('>') {
            let mut quote = String::new();
            while i < lines.len() && lines[i].trim_start().starts_with('>') {
                if !quote.is_empty() {
                    quote.push(' ');
                }
                let rest = lines[i].trim_start().trim_start_matches('>').trim_start();
                quote.push_str(rest);
                i += 1;
            }
            html.push_str("<blockquote><p>");
            html.push_str(&render_inline(&quote, embed));
            html.push_str("</p></blockquote>\n");
            continue;
        }
        if unordered_rest(trimmed).is_some() || ordered_rest(trimmed).is_some() {
            let ordered = ordered_rest(trimmed).is_some();
            html.push_str(if ordered { "<ol>\n" } else { "<ul>\n" });
            while i < lines.len() {
                let item = lines[i].trim();
                let rest = if ordered { ordered_rest(item) } else { unordered_rest(item) };
                let Some(rest) = rest else { break };
                html.push_str("<li>");
                html.push_str(&render_inline(rest, embed));
                html.push_str("</li>\n");
                i += 1;
            }
            html.push_str(if ordered { "</ol>\n" } else { "</ul>\n" });
            continue;
        }
        if i + 1 < lines.len() && looks_like_table(trimmed) && is_sep_row(lines[i + 1].trim()) {
            html.push_str("<table>\n<thead><tr>");
            for cell in split_cells(trimmed) {
                html.push_str("<th>");
                html.push_str(&render_inline(cell, embed));
                html.push_str("</th>");
            }
            html.push_str("</tr></thead>\n<tbody>\n");
            i += 2;
            while i < lines.len() && looks_like_table(lines[i].trim()) && !lines[i].trim().is_empty() {
                html.push_str("<tr>");
                for cell in split_cells(lines[i].trim()) {
                    html.push_str("<td>");
                    html.push_str(&render_inline(cell, embed));
                    html.push_str("</td>");
                }
                html.push_str("</tr>\n");
                i += 1;
            }
            html.push_str("</tbody></table>\n");
            continue;
        }
        let mut para = String::new();
        while i < lines.len() {
            let line = lines[i].trim();
            if line.is_empty()
                || line.starts_with("```")
                || is_hr(line)
                || heading(line).is_some()
                || line.starts_with('>')
                || unordered_rest(line).is_some()
                || ordered_rest(line).is_some()
            {
                break;
            }
            if !para.is_empty() {
                para.push(' ');
            }
            para.push_str(line);
            i += 1;
        }
        html.push_str("<p>");
        html.push_str(&render_inline(&para, embed));
        html.push_str("</p>\n");
    }
    html
}

fn render_inline(text: &str, embed: &mut dyn FnMut(&str) -> String) -> String {
    let chars: Vec<char> = text.chars().collect();
    let mut i = 0;
    let mut out = String::new();
    while i < chars.len() {
        if chars[i] == '\\' && i + 1 < chars.len() {
            out.push_str(&esc_char(chars[i + 1]));
            i += 2;
            continue;
        }
        if chars[i] == '`' {
            if let Some(end) = find_char(&chars, i + 1, '`') {
                out.push_str("<code>");
                out.push_str(&esc(&chars[i + 1..end].iter().collect::<String>()));
                out.push_str("</code>");
                i = end + 1;
                continue;
            }
        }
        if starts_with(&chars, i, "***") {
            if let Some(end) = find_pat(&chars, i + 3, "***") {
                let inner: String = chars[i + 3..end].iter().collect();
                out.push_str("<strong><em>");
                out.push_str(&render_inline(&inner, embed));
                out.push_str("</em></strong>");
                i = end + 3;
                continue;
            }
        }
        if starts_with(&chars, i, "**") {
            if let Some(end) = find_pat(&chars, i + 2, "**") {
                let inner: String = chars[i + 2..end].iter().collect();
                out.push_str("<strong>");
                out.push_str(&render_inline(&inner, embed));
                out.push_str("</strong>");
                i = end + 2;
                continue;
            }
        }
        if chars[i] == '*' && chars.get(i + 1) != Some(&'*') {
            if let Some(end) = find_italic_end(&chars, i + 1) {
                let inner: String = chars[i + 1..end].iter().collect();
                if !inner.is_empty() {
                    out.push_str("<em>");
                    out.push_str(&render_inline(&inner, embed));
                    out.push_str("</em>");
                    i = end + 1;
                    continue;
                }
            }
        }
        if starts_with(&chars, i, "![") {
            if let Some((alt, src, next)) = parse_linkish(&chars, i + 2) {
                let src = embed(&src);
                out.push_str("<img alt=\"");
                out.push_str(&esc(&alt));
                out.push_str("\" src=\"");
                out.push_str(&esc(&src));
                out.push_str("\">");
                i = next;
                continue;
            }
        }
        if chars[i] == '[' {
            if let Some((label, href, next)) = parse_linkish(&chars, i + 1) {
                out.push_str("<a href=\"");
                out.push_str(&esc(&safe_href(&href)));
                out.push_str("\">");
                out.push_str(&render_inline(&label, embed));
                out.push_str("</a>");
                i = next;
                continue;
            }
        }
        out.push_str(&esc_char(chars[i]));
        i += 1;
    }
    out
}

fn parse_linkish(chars: &[char], start: usize) -> Option<(String, String, usize)> {
    let end_label = find_char(chars, start, ']')?;
    if chars.get(end_label + 1) != Some(&'(') {
        return None;
    }
    let end_src = find_char(chars, end_label + 2, ')')?;
    let label: String = chars[start..end_label].iter().collect();
    let src: String = chars[end_label + 2..end_src].iter().collect();
    Some((label, src, end_src + 1))
}

fn safe_href(url: &str) -> String {
    let trimmed = url.trim();
    let lower = trimmed.to_ascii_lowercase();
    if lower.starts_with("javascript:") || lower.starts_with("vbscript:") {
        "#".into()
    } else {
        trimmed.to_string()
    }
}

fn heading(line: &str) -> Option<(usize, &str)> {
    let hashes = line.chars().take_while(|c| *c == '#').count();
    if !(1..=6).contains(&hashes) {
        return None;
    }
    let rest = line[hashes..].strip_prefix(' ')?.trim();
    if rest.is_empty() {
        None
    } else {
        Some((hashes, rest))
    }
}

fn is_hr(line: &str) -> bool {
    let t = line.trim();
    matches!(t, "---" | "***" | "___") || (t.len() >= 3 && t.chars().all(|c| c == '-' || c == '*' || c == '_'))
}

fn unordered_rest(line: &str) -> Option<&str> {
    line.strip_prefix("- ").or_else(|| line.strip_prefix("* "))
}

fn ordered_rest(line: &str) -> Option<&str> {
    let bytes = line.as_bytes();
    let mut i = 0;
    while i < bytes.len() && bytes[i].is_ascii_digit() {
        i += 1;
    }
    if i == 0 || i > 6 || bytes.get(i) != Some(&b'.') {
        return None;
    }
    line[i + 1..].strip_prefix(' ')
}

fn looks_like_table(line: &str) -> bool {
    line.contains('|')
}

fn is_sep_row(line: &str) -> bool {
    let inner = line.trim().trim_matches('|').trim();
    if inner.is_empty() {
        return false;
    }
    inner.split('|').all(|cell| {
        let cell = cell.trim();
        !cell.is_empty() && cell.chars().all(|ch| ch == '-' || ch == ':')
    })
}

fn split_cells(line: &str) -> Vec<&str> {
    line.trim().trim_matches('|').split('|').map(str::trim).collect()
}

fn starts_with(chars: &[char], i: usize, pat: &str) -> bool {
    let pat: Vec<char> = pat.chars().collect();
    i + pat.len() <= chars.len() && chars[i..i + pat.len()] == pat[..]
}

fn find_char(chars: &[char], start: usize, needle: char) -> Option<usize> {
    (start..chars.len()).find(|&idx| chars[idx] == needle)
}

fn find_pat(chars: &[char], start: usize, pat: &str) -> Option<usize> {
    let pat: Vec<char> = pat.chars().collect();
    if pat.is_empty() {
        return None;
    }
    (start..=chars.len().saturating_sub(pat.len())).find(|&idx| chars[idx..idx + pat.len()] == pat[..])
}

fn find_italic_end(chars: &[char], start: usize) -> Option<usize> {
    let mut j = start;
    while j < chars.len() {
        if chars[j] == '*' {
            if chars.get(j + 1) == Some(&'*') {
                j += 2;
                continue;
            }
            return Some(j);
        }
        j += 1;
    }
    None
}

fn esc(text: &str) -> String {
    text.chars().map(esc_one).collect()
}

fn esc_char(ch: char) -> String {
    esc_one(ch)
}

fn esc_one(ch: char) -> String {
    match ch {
        '&' => "&amp;".into(),
        '<' => "&lt;".into(),
        '>' => "&gt;".into(),
        '"' => "&quot;".into(),
        c => c.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn html(src: &str) -> String {
        render_blocks(src, &mut |s| format!("embedded:{s}"))
    }

    #[test]
    fn renders_headings_lists_and_inline() {
        let out = html("## อาการ\n\n- Plugin\n\nใช้ `WP_DEBUG` และ **fatal**\n");
        assert!(out.contains("<h2>อาการ</h2>"));
        assert!(out.contains("<li>Plugin</li>"));
        assert!(out.contains("<code>WP_DEBUG</code>"));
        assert!(out.contains("<strong>fatal</strong>"));
    }

    #[test]
    fn embeds_images_and_escapes_html() {
        let out = html("ดู ![จอ](images/a.png)\n\n<script>");
        assert!(out.contains("alt=\"จอ\""));
        assert!(out.contains("src=\"embedded:images/a.png\""));
        assert!(out.contains("&lt;script&gt;"));
        assert!(!out.contains("<script>"));
    }

    #[test]
    fn drops_script_links() {
        let out = html("[คลิก](javascript:alert(1))");
        assert!(out.contains("href=\"#\""));
    }

    #[test]
    fn image_srcs_skip_code_fences() {
        let body = "![จริง](images/a.png)\n\n```\n![ปลอม](images/b.png)\n```\n";
        assert_eq!(image_srcs(body), vec!["images/a.png".to_string()]);
    }

    #[test]
    fn download_name_keeps_thai() {
        assert_eq!(safe_download_name("หน้าขาว: WSOD", "doc"), "หน้าขาว-WSOD.doc");
        assert_eq!(safe_download_name("   ", "md"), "note.md");
    }
}
