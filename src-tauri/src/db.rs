use crate::models::{Note, NoteSummary, SearchHit};
use rusqlite::{params, Connection};
use std::path::Path;

pub fn open_db(vault: &Path) -> Result<Connection, String> {
    let path = vault.join("_index.sqlite");
    let conn = Connection::open(path).map_err(|e| e.to_string())?;
    conn.execute_batch(
        r#"
        PRAGMA journal_mode=WAL;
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
    .map_err(|e| e.to_string())?;
    Ok(conn)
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

pub fn prune_missing(conn: &Connection, keep: &[String]) -> Result<(), String> {
    let existing = list_paths(conn)?;
    for path in existing {
        if !keep.contains(&path) {
            delete_note_index(conn, &path)?;
        }
    }
    Ok(())
}

pub fn list_paths(conn: &Connection) -> Result<Vec<String>, String> {
    let mut stmt = conn
        .prepare("SELECT path FROM notes")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| row.get(0))
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row.map_err(|e| e.to_string())?);
    }
    Ok(out)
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

    let fts_q = fts_query(q);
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

    let like = format!("%{q}%");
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
    Ok(hits)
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

fn fts_query(raw: &str) -> String {
    raw.split_whitespace()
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
