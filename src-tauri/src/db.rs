use crate::models::{Note, NoteSummary, SearchHit};
use icu_segmenter::{options::WordBreakInvariantOptions, WordSegmenter};
use rusqlite::{params, Connection};
use std::path::Path;

pub fn open_db(vault: &Path) -> Result<Connection, String> {
    let path = vault.join("_index.sqlite");
    let conn = Connection::open(&path).map_err(|e| format!("{}: {e}", path.display()))?;
    // ดัชนีสร้างใหม่จากไฟล์ .md ได้ จึงไม่ต้องรอดิสก์ทุกครั้งที่เขียน
    conn.execute_batch("PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;").map_err(|e| e.to_string())?;
    create_tables(&conn)?;
    Ok(conn)
}

/// ดัชนีชั่วคราวในหน่วยความจำ ใช้ค้นโน้ตที่คนอื่นแชร์โดยไม่แตะดัชนีของเจ้าของ
pub fn memory_db<'a>(notes: impl Iterator<Item = &'a Note>) -> Result<Connection, String> {
    let conn = Connection::open_in_memory().map_err(|e| e.to_string())?;
    create_tables(&conn)?;
    for note in notes {
        replace_note(&conn, note, 0)?;
    }
    Ok(conn)
}

fn create_tables(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        r#"
        CREATE TABLE IF NOT EXISTS notes (
            path TEXT PRIMARY KEY,
            slug TEXT,
            title TEXT,
            category TEXT,
            tags TEXT,
            related TEXT,
            updated TEXT,
            mtime INTEGER,
            body TEXT
        );
        CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(
            path UNINDEXED,
            title,
            category,
            tags,
            body,
            tokenize = 'unicode61'
        );
        CREATE TABLE IF NOT EXISTS embeddings (
            path TEXT PRIMARY KEY,
            mtime INTEGER,
            dim INTEGER,
            vector TEXT
        );
        "#,
    )
    .map_err(|e| e.to_string())
}

pub fn replace_note(conn: &Connection, note: &Note, mtime: i64) -> Result<(), String> {
    let tags = serde_json::to_string(&note.tags).unwrap_or_else(|_| "[]".into());
    let related = serde_json::to_string(&note.related).unwrap_or_else(|_| "[]".into());
    conn.execute(
        r#"INSERT INTO notes(path, slug, title, category, tags, related, updated, mtime, body)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
           ON CONFLICT(path) DO UPDATE SET
             slug=excluded.slug, title=excluded.title, category=excluded.category,
             tags=excluded.tags, related=excluded.related, updated=excluded.updated,
             mtime=excluded.mtime, body=excluded.body"#,
        params![
            note.path,
            note.slug,
            note.title,
            note.category,
            tags,
            related,
            note.updated,
            mtime,
            note.body
        ],
    )
    .map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM notes_fts WHERE path = ?1", params![note.path])
        .map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO notes_fts(path, title, category, tags, body) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![note.path, note.title, note.category, tags, note.body],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn delete_note_index(conn: &Connection, path: &str) -> Result<(), String> {
    conn.execute("DELETE FROM notes WHERE path = ?1", params![path])
        .map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM notes_fts WHERE path = ?1", params![path])
        .map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM embeddings WHERE path = ?1", params![path])
        .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn note_mtimes(conn: &Connection) -> Result<std::collections::HashMap<String, i64>, String> {
    let mut stmt = conn
        .prepare("SELECT path, mtime FROM notes")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<_, _>>().map_err(|e| e.to_string())
}

pub fn list_summaries(conn: &Connection, category: Option<&str>) -> Result<Vec<NoteSummary>, String> {
    let sql = if category.is_some() {
        "SELECT path, slug, title, category, tags, updated FROM notes WHERE category = ?1 ORDER BY title COLLATE NOCASE"
    } else {
        "SELECT path, slug, title, category, tags, updated FROM notes ORDER BY category, title COLLATE NOCASE"
    };
    let mut stmt = conn.prepare(sql).map_err(|e| e.to_string())?;
    let mut rows = if let Some(cat) = category {
        stmt.query(params![cat]).map_err(|e| e.to_string())?
    } else {
        stmt.query([]).map_err(|e| e.to_string())?
    };
    let mut out = Vec::new();
    while let Some(row) = rows.next().map_err(|e| e.to_string())? {
        out.push(summary_from_row(row)?);
    }
    Ok(out)
}

fn summary_from_row(row: &rusqlite::Row<'_>) -> Result<NoteSummary, String> {
    let tags_raw: String = row.get(4).map_err(|e| e.to_string())?;
    let tags: Vec<String> = serde_json::from_str(&tags_raw).unwrap_or_default();
    Ok(NoteSummary {
        path: row.get(0).map_err(|e| e.to_string())?,
        slug: row.get(1).map_err(|e| e.to_string())?,
        title: row.get(2).map_err(|e| e.to_string())?,
        category: row.get(3).map_err(|e| e.to_string())?,
        tags,
        updated: row.get(5).map_err(|e| e.to_string())?,
        snippet: None,
    })
}

pub fn get_note(conn: &Connection, path: &str) -> Result<Option<Note>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT path, slug, title, category, tags, related, updated, body FROM notes WHERE path = ?1",
        )
        .map_err(|e| e.to_string())?;
    let mut rows = stmt.query(params![path]).map_err(|e| e.to_string())?;
    if let Some(row) = rows.next().map_err(|e| e.to_string())? {
        let tags_raw: String = row.get(4).map_err(|e| e.to_string())?;
        let related_raw: String = row.get(5).map_err(|e| e.to_string())?;
        Ok(Some(Note {
            path: row.get(0).map_err(|e| e.to_string())?,
            slug: row.get(1).map_err(|e| e.to_string())?,
            title: row.get(2).map_err(|e| e.to_string())?,
            category: row.get(3).map_err(|e| e.to_string())?,
            tags: serde_json::from_str(&tags_raw).unwrap_or_default(),
            related: serde_json::from_str(&related_raw).unwrap_or_default(),
            updated: row.get(6).map_err(|e| e.to_string())?,
            body: row.get(7).map_err(|e| e.to_string())?,
        }))
    } else {
        Ok(None)
    }
}

pub fn search_notes(conn: &Connection, query: &str) -> Result<Vec<SearchHit>, String> {
    let q = query.trim();
    if q.is_empty() {
        return Ok(Vec::new());
    }
    let mut hits: Vec<SearchHit> = Vec::new();
    let mut seen = std::collections::HashSet::new();

    let terms = query_terms(q);
    let search_terms = drop_weak_terms(&terms);
    let fts_q = fts_query_from_terms(&search_terms);
    if !fts_q.is_empty() {
        if let Ok(mut stmt) = conn.prepare(
            r#"SELECT notes.path, notes.slug, notes.title, notes.category, notes.tags,
                      snippet(notes_fts, 4, '', '', '…', 18)
               FROM notes_fts
               JOIN notes ON notes.path = notes_fts.path
               WHERE notes_fts MATCH ?1
               LIMIT 40"#,
        ) {
            if let Ok(mut rows) = stmt.query(params![fts_q]) {
                while let Ok(Some(row)) = rows.next() {
                    if let Ok(hit) = hit_from_row(row) {
                        if seen.insert(hit.path.clone()) {
                            hits.push(hit);
                        }
                    }
                }
            }
        }
    }

    let mut like_terms = search_terms.clone();
    if !like_terms.iter().any(|t| t.eq_ignore_ascii_case(q)) && q.chars().count() >= 2 && !is_weak_term(q)
    {
        like_terms.insert(0, q.to_string());
    }
    like_terms.sort_by_key(|t| std::cmp::Reverse(t.chars().count()));
    for term in like_terms {
        if term.chars().count() < 2 || is_weak_term(&term) {
            continue;
        }
        let like = format!("%{term}%");
        let mut stmt = conn
            .prepare(
                r#"SELECT path, slug, title, category, tags,
                          substr(body, 1, 180)
                   FROM notes
                   WHERE title LIKE ?1 OR body LIKE ?1 OR tags LIKE ?1 OR category LIKE ?1
                   LIMIT 40"#,
            )
            .map_err(|e| e.to_string())?;
        let mut rows = stmt.query(params![like]).map_err(|e| e.to_string())?;
        while let Some(row) = rows.next().map_err(|e| e.to_string())? {
            let hit = hit_from_row(row)?;
            if seen.insert(hit.path.clone()) {
                hits.push(hit);
            }
        }
    }
    // เรียงให้โน้ตที่ตรงหลายคำหรือตรงชื่อเรื่องขึ้นก่อน
    let scores: std::collections::HashMap<String, f32> = rank_notes_by_terms(conn, &terms)?
        .into_iter()
        .map(|(score, path)| (path, score))
        .collect();
    let score = |hit: &SearchHit| scores.get(&hit.path).copied().unwrap_or(0.0);
    hits.sort_by(|a, b| score(b).total_cmp(&score(a)));
    hits.truncate(40);
    Ok(hits)
}

pub fn rank_notes_by_terms(conn: &Connection, terms: &[String]) -> Result<Vec<(f32, String)>, String> {
    let strong = drop_weak_terms(terms);
    let use_terms: &[String] = if strong.is_empty() { terms } else { &strong };
    if use_terms.is_empty() {
        return Ok(Vec::new());
    }
    let mut stmt = conn
        .prepare("SELECT path, title, category, tags, body FROM notes")
        .map_err(|e| e.to_string())?;
    let mut rows = stmt.query([]).map_err(|e| e.to_string())?;
    let mut scored = Vec::new();
    while let Some(row) = rows.next().map_err(|e| e.to_string())? {
        let path: String = row.get(0).map_err(|e| e.to_string())?;
        let title: String = row.get(1).map_err(|e| e.to_string())?;
        let category: String = row.get(2).map_err(|e| e.to_string())?;
        let tags: String = row.get(3).map_err(|e| e.to_string())?;
        let body: String = row.get(4).map_err(|e| e.to_string())?;
        let hay = format!("{title}\n{category}\n{tags}\n{body}");
        let title_l = title.to_lowercase();
        let cat_l = category.to_lowercase();
        let tags_l = tags.to_lowercase();
        let hay_l = hay.to_lowercase();
        let mut score = 0.0f32;
        for term in use_terms {
            if term.chars().count() < 2 {
                continue;
            }
            let t = term.to_lowercase();
            if title_l.contains(&t) {
                score += 5.0;
            } else if cat_l.contains(&t) || tags_l.contains(&t) {
                score += 4.0;
            } else if hay_l.contains(&t) {
                score += 0.6;
            }
        }
        if score > 0.0 {
            scored.push((score, path));
        }
    }
    scored.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
    Ok(scored)
}

fn hit_from_row(row: &rusqlite::Row<'_>) -> Result<SearchHit, String> {
    let tags_raw: String = row.get(4).map_err(|e| e.to_string())?;
    Ok(SearchHit {
        path: row.get(0).map_err(|e| e.to_string())?,
        slug: row.get(1).map_err(|e| e.to_string())?,
        title: row.get(2).map_err(|e| e.to_string())?,
        category: row.get(3).map_err(|e| e.to_string())?,
        tags: serde_json::from_str(&tags_raw).unwrap_or_default(),
        snippet: row.get::<_, String>(5).unwrap_or_default(),
    })
}

fn fts_query_from_terms(terms: &[String]) -> String {
    terms
        .iter()
        .filter(|t| t.chars().count() >= 2)
        .map(|t| {
            let cleaned: String = t
                .chars()
                .filter(|c| c.is_alphanumeric() || *c == '-' || *c == '_')
                .collect();
            if cleaned.is_empty() {
                String::new()
            } else {
                format!("\"{cleaned}\"")
            }
        })
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join(" OR ")
}

fn is_thai(c: char) -> bool {
    ('\u{0E00}'..='\u{0E7F}').contains(&c)
}

pub fn is_weak_term(term: &str) -> bool {
    matches!(
        term.to_lowercase().as_str(),
        "ครับ" | "ค่ะ" | "คะ" | "นะ" | "ไหม" | "มั้ย" | "หรือ" | "เลย" | "หน่อย" | "ด้วย"
            | "อะไร" | "ยังไง" | "อย่างไร" | "ที่ไหน" | "ไหน" | "เมื่อไหร่" | "เมื่อไร" | "ใคร" | "ทำไม" | "เท่าไหร่" | "เท่าไร" | "กี่"
            | "ที่" | "ของ" | "ใน" | "กับ" | "และ" | "แล้ว" | "ว่า" | "คือ" | "เป็น" | "มี" | "ให้" | "ได้" | "ไม่" | "จะ" | "ไว้"
            | "ฉัน" | "ผม" | "เรา" | "เคย" | "จด" | "โน้ต" | "บอก" | "ช่วย"
            | "the" | "is" | "are" | "was" | "of" | "to" | "in" | "on" | "for" | "and" | "my" | "me" | "do" | "did"
            | "what" | "when" | "where" | "who" | "how" | "note" | "notes"
    )
}

fn drop_weak_terms(terms: &[String]) -> Vec<String> {
    let strong: Vec<String> = terms
        .iter()
        .filter(|t| t.chars().count() >= 2 && !is_weak_term(t))
        .cloned()
        .collect();
    if strong.is_empty() {
        terms.to_vec()
    } else {
        strong
    }
}

pub fn query_terms(raw: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut seen = std::collections::HashSet::new();
    let mut push = |s: String| {
        let t = s.trim().to_string();
        if t.chars().count() < 2 {
            return;
        }
        if seen.insert(t.to_lowercase()) {
            out.push(t);
        }
    };

    let q = raw.trim();
    push(q.to_string());

    let mut buf = String::new();
    for c in q.chars() {
        if c.is_whitespace()
            || matches!(
                c,
                ',' | '.' | '/' | '\\' | ':' | ';' | '!' | '?' | '(' | ')' | '[' | ']' | '"' | '\''
            )
        {
            if !buf.is_empty() {
                let token = std::mem::take(&mut buf);
                if token.chars().any(is_thai) {
                    for w in thai_words(&token) {
                        push(w);
                    }
                }
                push(token);
            }
        } else {
            buf.push(c);
        }
    }
    if !buf.is_empty() {
        let token = std::mem::take(&mut buf);
        if token.chars().any(is_thai) {
            for w in thai_words(&token) {
                push(w);
            }
        }
        push(token);
    }

    out
}

/// ภาษาไทยไม่เว้นวรรคระหว่างคำ จึงต้องตัดคำก่อนค้น
fn thai_words(run: &str) -> Vec<String> {
    let segmenter = WordSegmenter::new_auto(WordBreakInvariantOptions::default());
    let breaks: Vec<usize> = segmenter.segment_str(run).collect();
    breaks.windows(2).map(|w| run[w[0]..w[1]].to_string()).collect()
}

pub fn note_mtime(conn: &Connection, path: &str) -> Result<Option<i64>, String> {
    let mut stmt = conn
        .prepare("SELECT mtime FROM notes WHERE path = ?1")
        .map_err(|e| e.to_string())?;
    let mut rows = stmt.query(params![path]).map_err(|e| e.to_string())?;
    if let Some(row) = rows.next().map_err(|e| e.to_string())? {
        Ok(Some(row.get(0).map_err(|e| e.to_string())?))
    } else {
        Ok(None)
    }
}

pub fn upsert_embedding(
    conn: &Connection,
    path: &str,
    mtime: i64,
    vector: &[f32],
) -> Result<(), String> {
    let json = serde_json::to_string(vector).map_err(|e| e.to_string())?;
    conn.execute(
        r#"INSERT INTO embeddings(path, mtime, dim, vector) VALUES (?1, ?2, ?3, ?4)
           ON CONFLICT(path) DO UPDATE SET mtime=excluded.mtime, dim=excluded.dim, vector=excluded.vector"#,
        params![path, mtime, vector.len() as i64, json],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn embedding_mtime(conn: &Connection, path: &str) -> Result<Option<i64>, String> {
    let mut stmt = conn
        .prepare("SELECT mtime FROM embeddings WHERE path = ?1")
        .map_err(|e| e.to_string())?;
    let mut rows = stmt.query(params![path]).map_err(|e| e.to_string())?;
    if let Some(row) = rows.next().map_err(|e| e.to_string())? {
        Ok(Some(row.get(0).map_err(|e| e.to_string())?))
    } else {
        Ok(None)
    }
}

pub struct StoredEmbedding {
    pub path: String,
    pub vector: Vec<f32>,
}

pub fn all_embeddings(conn: &Connection) -> Result<Vec<StoredEmbedding>, String> {
    let mut stmt = conn
        .prepare("SELECT path, vector FROM embeddings")
        .map_err(|e| e.to_string())?;
    let mut rows = stmt.query([]).map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    while let Some(row) = rows.next().map_err(|e| e.to_string())? {
        let path: String = row.get(0).map_err(|e| e.to_string())?;
        let json: String = row.get(1).map_err(|e| e.to_string())?;
        let vector: Vec<f32> = serde_json::from_str(&json).unwrap_or_default();
        if !vector.is_empty() {
            out.push(StoredEmbedding { path, vector });
        }
    }
    Ok(out)
}

pub fn get_mtime_for_path(conn: &Connection, path: &str) -> Result<i64, String> {
    Ok(note_mtime(conn, path)?.unwrap_or(0))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn note(path: &str, title: &str, body: &str) -> Note {
        Note {
            path: path.into(),
            slug: path.into(),
            title: title.into(),
            category: "Default".into(),
            tags: vec![],
            related: vec![],
            updated: "2026-12-31".into(),
            body: body.into(),
        }
    }

    #[test]
    fn splits_everyday_thai_question() {
        let terms = query_terms("รหัสผ่านไวไฟบ้านคืออะไร");
        for word in ["รหัส", "บ้าน"] {
            assert!(terms.iter().skip(1).any(|t| t.contains(word) && t.chars().count() < 12), "{terms:?}");
        }
        assert!(is_weak_term("อะไร") && is_weak_term("What"));
    }

    #[test]
    fn finds_the_right_personal_note() {
        let dir = std::env::temp_dir().join(format!("noted-db-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let conn = open_db(&dir).unwrap();
        replace_note(&conn, &note("a.md", "ของใช้ในบ้าน", "รหัสผ่านไวไฟ 12345678"), 1).unwrap();
        replace_note(&conn, &note("b.md", "สูตรแกงเขียวหวาน", "กะทิ ไก่ มะเขือ"), 1).unwrap();
        replace_note(&conn, &note("c.md", "Trip", "จองโรงแรมเชียงใหม่ วันที่ 5"), 1).unwrap();
        for (query, want) in [
            ("รหัสผ่านไวไฟบ้านคืออะไร", "a.md"),
            ("แกงเขียวหวานใส่อะไรบ้าง", "b.md"),
            ("จองโรงแรมที่ไหนไว้", "c.md"),
            ("trip", "c.md"),
        ] {
            let hits = search_notes(&conn, query).unwrap();
            assert_eq!(hits.first().map(|h| h.path.as_str()), Some(want), "{query}: {:?}", query_terms(query));
        }
        drop(conn);
        std::fs::remove_dir_all(dir).unwrap();
    }
}
