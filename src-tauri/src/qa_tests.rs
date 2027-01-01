//! ชุดทดสอบตามเอกสาร test case ชื่อเทสต์ขึ้นต้นด้วยรหัสของเคส
//! เคสที่ติด `#[ignore]` คือข้อบกพร่องที่รู้แล้วและยังไม่ได้แก้ รันดูได้ด้วย `cargo test --lib -- --ignored`

use crate::models::{AttachImageBytes, Note, SaveNoteInput};
use crate::{db, export_note, note_parse, organize, transfer, trash, vault};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

/// คลังชั่วคราว ลบตัวเองเมื่อจบเทสต์ แม้เทสต์จะไม่ผ่าน
struct Vault(PathBuf);

impl Vault {
    fn new(name: &str) -> Self {
        let dir = std::env::temp_dir().join(format!("noted-qa-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        Self(dir)
    }
}

impl std::ops::Deref for Vault {
    type Target = Path;
    fn deref(&self) -> &Path {
        &self.0
    }
}

impl Drop for Vault {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn input(path: Option<&str>, title: &str, category: &str, body: &str) -> SaveNoteInput {
    SaveNoteInput {
        path: path.map(Into::into),
        title: title.into(),
        category: category.into(),
        tags: vec!["แท็ก".into(), "two words".into()],
        related: vec![],
        body: body.into(),
    }
}

fn add(vault: &Path, title: &str, category: &str, body: &str) -> Note {
    vault::save_note(vault, input(None, title, category, body)).unwrap()
}

fn attach(vault: &Path, category: &str, name: &str, bytes: &[u8]) -> Result<crate::models::AttachedImage, String> {
    vault::attach_image_payload(
        vault,
        AttachImageBytes {
            category: category.into(),
            note_path: None,
            filename: name.into(),
            mime: "image/png".into(),
            data_base64: base64::Engine::encode(&base64::engine::general_purpose::STANDARD, bytes),
        },
    )
}

fn search(vault: &Path, query: &str) -> Vec<String> {
    let conn = vault::rebuild_index(vault).unwrap();
    db::search_notes(&conn, query).unwrap().into_iter().map(|h| h.path).collect()
}

// ---- โน้ต ----

#[test]
fn note_01_create_and_read_back() {
    let v = Vault::new("note01");
    let body = "# หัวข้อ\n\nบรรทัดไทย English 123\n\n---\n\n- a\n- b\n";
    let saved = add(&v, "ประชุมทีม", "งาน/ประชุม", body);
    let read = vault::read_note_file(&v, &saved.path).unwrap();
    assert_eq!((read.title.as_str(), read.category.as_str(), read.body.as_str()), ("ประชุมทีม", "งาน/ประชุม", body));
    assert_eq!(read.tags, ["แท็ก", "two words"]);
}

#[test]
fn note_02_same_title_never_overwrites() {
    let v = Vault::new("note02");
    let a = add(&v, "Plan", "Work", "one");
    let b = add(&v, "Plan", "Work", "two");
    assert_ne!(a.path, b.path);
    assert_eq!(vault::read_note_file(&v, &a.path).unwrap().body, "one");
    assert_eq!(vault::read_note_file(&v, &b.path).unwrap().body, "two");
}

#[test]
fn note_03_edit_keeps_one_file() {
    let v = Vault::new("note03");
    let a = add(&v, "Plan", "Work", "one");
    vault::save_note(&v, input(Some(&a.path), "Plan B", "Work", "edited")).unwrap();
    assert_eq!(vault::note_files(&v).count(), 1);
    let read = vault::read_note_file(&v, &a.path).unwrap();
    assert_eq!((read.title.as_str(), read.body.as_str()), ("Plan B", "edited"));
}

#[test]
fn note_04_move_into_taken_name_keeps_both() {
    let v = Vault::new("note04");
    let a = add(&v, "Plan", "A", "from a");
    let b = add(&v, "Plan", "B", "from b");
    let moved = organize::move_note(&v, &a.path, "B").unwrap();
    assert_ne!(moved.path, b.path);
    assert_eq!(vault::read_note_file(&v, &moved.path).unwrap().body, "from a");
    assert_eq!(vault::read_note_file(&v, &b.path).unwrap().body, "from b");
}

#[test]
fn note_05_move_takes_images_along() {
    let v = Vault::new("note05");
    let img = attach(&v, "A", "p.png", b"img").unwrap();
    let a = add(&v, "Pic", "A", &img.markdown);
    let moved = organize::move_note(&v, &a.path, "B").unwrap();
    assert!(vault::read_note_image(&v, &moved.path, &img.rel_src).is_ok());
}

#[test]
fn note_06_empty_title_is_refused_on_rename() {
    let v = Vault::new("note06");
    let a = add(&v, "Plan", "Work", "");
    assert!(organize::rename_note(&v, &a.path, "   ").is_err());
    assert!(organize::rename_note(&v, "Work/none.md", "x").is_err());
}

#[test]
fn note_07_reads_files_written_by_other_editors() {
    let v = Vault::new("note07");
    fs::create_dir_all(v.join("Ext")).unwrap();
    fs::write(v.join("Ext/plain.md"), "เขียนจากโปรแกรมอื่น").unwrap();
    fs::write(v.join("Ext/crlf.md"), "---\r\ntitle: \"CRLF\"\r\ntags: [a, b]\r\n---\r\n\r\nbody line").unwrap();
    assert_eq!(vault::read_note_file(&v, "Ext/plain.md").unwrap().title, "plain");
    let crlf = vault::read_note_file(&v, "Ext/crlf.md").unwrap();
    assert_eq!((crlf.title.as_str(), crlf.body.trim()), ("CRLF", "body line"));
    assert_eq!(crlf.tags, ["a", "b"]);
    assert_eq!(search(&v, "โปรแกรมอื่น"), ["Ext/plain.md"]);
}

#[test]
#[ignore = "BUG-01 เครื่องหมายคำพูดและ \\ ในหัวข้อหรือแท็กเพี้ยนทุกครั้งที่บันทึก"]
fn note_08_quotes_in_title_survive_saving() {
    let v = Vault::new("note08");
    for title in [r#"หนังสือ "เจ้าชายน้อย" ตอน 1"#, r#"อ่าน "เจ้าชายน้อย""#, r"C:\work"] {
        let note = add(&v, title, "Work", "x");
        let first = vault::read_note_file(&v, &note.path).unwrap();
        let again = vault::save_note(&v, input(Some(&note.path), &first.title, "Work", "x")).unwrap();
        let second = vault::read_note_file(&v, &again.path).unwrap();
        assert_eq!((first.title.as_str(), second.title.as_str()), (title, title));
    }
}

#[test]
#[ignore = "BUG-02 เปลี่ยนหมวดจากหน้าแก้ไขแล้วรูปไม่ตามไป"]
fn note_09_changing_category_while_editing_keeps_images() {
    let v = Vault::new("note09");
    let img = attach(&v, "A", "p.png", b"img").unwrap();
    let a = add(&v, "Pic", "A", &img.markdown);
    let saved = vault::save_note(&v, input(Some(&a.path), "Pic", "B", &img.markdown)).unwrap();
    assert!(vault::read_note_image(&v, &saved.path, &img.rel_src).is_ok());
}

#[test]
#[ignore = "BUG-05 หัวข้อยาวมากบันทึกไม่ได้"]
fn note_10_very_long_title_can_be_saved() {
    let v = Vault::new("note10");
    assert!(vault::save_note(&v, input(None, &"ก".repeat(300), "Work", "x")).is_ok());
}

// ---- หมวด ----

#[test]
fn cat_01_rename_moves_notes_colour_and_star() {
    let v = Vault::new("cat01");
    let a = add(&v, "Plan", "Work/Q1", "x");
    organize::set_category_color(&v, "Work", Some("#FF8800".into())).unwrap();
    organize::toggle_star_category(&v, "Work").unwrap();
    organize::toggle_star_note(&v, &a.path).unwrap();
    organize::rename_category(&v, "Work", "Job").unwrap();
    assert_eq!(vault::read_note_file(&v, "Job/Q1/Plan.md").unwrap().category, "Job/Q1");
    assert_eq!(organize::load_category_colors(&v).get("Job").map(String::as_str), Some("#ff8800"));
    let stars = organize::load_stars(&v);
    assert_eq!((stars.categories, stars.notes), (vec!["Job".to_string()], vec!["Job/Q1/Plan.md".to_string()]));
}

#[test]
fn cat_02_cannot_move_into_itself_or_onto_existing() {
    let v = Vault::new("cat02");
    for name in ["A/B", "C", "D/C"] {
        vault::create_category(&v, name).unwrap();
    }
    assert!(organize::move_category(&v, "A", "A/B").is_err());
    assert!(organize::move_category(&v, "A", "A").is_err());
    assert!(organize::move_category(&v, "C", "D").is_err());
    assert_eq!(organize::move_category(&v, "A/B", "").unwrap(), "B");
}

#[test]
fn cat_03_bad_names_stay_inside_the_vault() {
    let v = Vault::new("cat03");
    for name in ["../../evil", "_profiles/x", "C:\\evil", "a/../../b", "images", ".hidden", "..."] {
        let made = vault::create_category(&v, name).unwrap();
        let dir = v.join(&made).canonicalize().unwrap();
        assert!(dir.starts_with(v.canonicalize().unwrap()), "{name} -> {made}");
        assert!(!made.starts_with('_') && !made.contains(".."), "{name} -> {made}");
    }
    assert!(!v.join("_profiles").exists());
}

#[test]
fn cat_04_colour_must_be_hex() {
    let v = Vault::new("cat04");
    for bad in ["red", "#12345", "#gggggg", "url(x)"] {
        assert!(organize::set_category_color(&v, "A", Some(bad.into())).is_err(), "{bad}");
    }
    organize::set_category_color(&v, "A", Some("abcdef".into())).unwrap();
    organize::set_category_color(&v, "A", None).unwrap();
    assert!(organize::load_category_colors(&v).is_empty());
}

#[test]
#[ignore = "BUG-03 เปลี่ยนแค่ตัวพิมพ์เล็กใหญ่ของชื่อหมวดไม่ได้บน Windows"]
fn cat_05_rename_can_change_only_letter_case() {
    let v = Vault::new("cat05");
    add(&v, "Plan", "work", "x");
    assert_eq!(organize::rename_category(&v, "work", "Work").unwrap(), "Work");
}

// ---- ค้นหา ----

#[test]
fn srch_01_finds_by_title_body_tag_and_category() {
    let v = Vault::new("srch01");
    let a = add(&v, "ตารางเวร", "โรงพยาบาล", "พรุ่งนี้เข้าเวรดึก");
    add(&v, "Other", "Misc", "nothing here");
    for query in ["ตารางเวร", "เวรดึก", "โรงพยาบาล"] {
        assert_eq!(search(&v, query).first(), Some(&a.path), "{query}");
    }
    assert!(search(&v, "แท็ก").contains(&a.path));
}

#[test]
fn srch_02_odd_queries_do_not_fail() {
    let v = Vault::new("srch02");
    add(&v, "Plan", "Work", "ลด 50% \"พิเศษ\" C++ a_b");
    for query in ["", " ", "\"", "'", "*", "%", "AND OR NOT", "NEAR(", "a\" OR \"b", "'; DROP TABLE notes;--", "50%", "C++", "😀😀"] {
        search(&v, query);
    }
    assert!(search(&v, "").is_empty() && search(&v, "ไม่มีคำนี้แน่นอน").is_empty());
    assert_eq!(search(&v, "50%").len(), 1);
}

#[test]
fn srch_03_index_follows_files_changed_outside() {
    let v = Vault::new("srch03");
    let a = add(&v, "Plan", "Work", "alpha");
    add(&v, "Keep", "Work", "bravo");
    fs::remove_file(v.join(&a.path)).unwrap();
    fs::write(v.join("Work/new.md"), "charlie").unwrap();
    assert!(search(&v, "alpha").is_empty());
    assert_eq!(search(&v, "charlie"), ["Work/new.md"]);
}

#[test]
fn srch_04_thousand_notes_stay_fast() {
    let v = Vault::new("srch04");
    fs::create_dir_all(v.join("Bulk")).unwrap();
    for i in 0..1000 {
        fs::write(v.join(format!("Bulk/n{i}.md")), format!("บันทึกเลขที่ {i} {}", "ข้อความทั่วไป ".repeat(60))).unwrap();
    }
    fs::write(v.join("Bulk/target.md"), "ทะเบียนรถ กข1234").unwrap();
    let start = std::time::Instant::now();
    let conn = vault::rebuild_index(&v).unwrap();
    let first = start.elapsed();
    let start = std::time::Instant::now();
    let conn2 = vault::rebuild_index(&v).unwrap();
    let again = start.elapsed();
    let start = std::time::Instant::now();
    let hits = db::search_notes(&conn, "ทะเบียนรถ").unwrap();
    let query = start.elapsed();
    drop((conn, conn2));
    println!("1001 notes: first index {first:?}, reopen {again:?}, search {query:?}");
    assert_eq!(hits[0].path, "Bulk/target.md");
    // เผื่อเครื่องช้าไว้มาก จับแค่ความช้าผิดปกติ
    assert!(first.as_secs() < 30 && again.as_secs() < 5 && query.as_secs() < 3);
}

// ---- รูป ----

#[test]
fn img_01_limits_and_bad_data() {
    let v = Vault::new("img01");
    assert!(attach(&v, "A", "p.png", b"").is_err());
    assert!(attach(&v, "A", "big.png", &vec![0; 8 * 1024 * 1024 + 1]).is_err());
    assert!(attach(&v, "A", "max.png", &vec![0; 8 * 1024 * 1024]).is_ok());
    let odd = attach(&v, "A", "..\\..\\รูป ของฉัน.png", b"x").unwrap();
    assert!(v.join("A").join(&odd.rel_src).is_file(), "{}", odd.rel_src);
}

#[test]
fn img_02_cannot_leave_the_vault() {
    let v = Vault::new("img02");
    let a = add(&v, "Plan", "Work", "");
    for src in ["../../secret.png", "images/../../x.png", "C:/Windows/win.ini", "images/none.png"] {
        assert!(vault::read_note_image(&v, &a.path, src).is_err(), "{src}");
    }
}

#[test]
#[ignore = "BUG-04 แนบรูปชื่อเดียวกันสองรูปในวินาทีเดียว รูปหลังทับรูปแรก"]
fn img_03_two_pastes_in_one_second_keep_both() {
    let v = Vault::new("img03");
    let names: Vec<String> = (0..5u8).map(|i| attach(&v, "A", "image.png", &[i]).unwrap().rel_src).collect();
    for (i, name) in names.iter().enumerate() {
        assert_eq!(fs::read(v.join("A").join(name)).unwrap(), [i as u8], "{names:?}");
    }
}

// ---- ถังขยะ ----

#[test]
fn trash_01_note_round_trip_and_name_clash() {
    let v = Vault::new("trash01");
    let a = add(&v, "Plan", "Work", "old");
    vault::delete_note(&v, &a.path).unwrap();
    assert!(!v.join(&a.path).exists() && search(&v, "old").is_empty());
    add(&v, "Plan", "Work", "new");
    let item = trash::list_trash(&v).unwrap().remove(0);
    trash::restore(&v, &item.id).unwrap();
    assert_eq!(vault::read_note_file(&v, &a.path).unwrap().body, "new");
    assert_eq!(vault::note_files(&v).count(), 2);
    assert_eq!(trash::trash_count(&v), 0);
}

#[test]
fn trash_02_category_round_trip_keeps_images() {
    let v = Vault::new("trash02");
    let img = attach(&v, "Work/Q1", "p.png", b"img").unwrap();
    let a = add(&v, "Pic", "Work/Q1", &img.markdown);
    vault::delete_category(&v, "Work").unwrap();
    let item = trash::list_trash(&v).unwrap().remove(0);
    assert_eq!((item.kind.as_str(), item.note_count), ("category", 1));
    trash::restore(&v, &item.id).unwrap();
    assert!(vault::read_note_image(&v, &a.path, &img.rel_src).is_ok());
}

#[test]
fn trash_03_expired_items_go_and_fresh_ones_stay() {
    let v = Vault::new("trash03");
    let old = add(&v, "Old", "Work", "");
    let fresh = add(&v, "Fresh", "Work", "");
    vault::delete_note(&v, &old.path).unwrap();
    let id = trash::list_trash(&v).unwrap()[0].id.clone();
    let meta = v.join("_trash").join(&id).join("meta.json");
    let mut json: serde_json::Value = serde_json::from_str(&fs::read_to_string(&meta).unwrap()).unwrap();
    json["expires_at"] = "2020-01-01T00:00:00+07:00".into();
    fs::write(&meta, json.to_string()).unwrap();
    vault::delete_note(&v, &fresh.path).unwrap();
    let left = trash::list_trash(&v).unwrap();
    assert_eq!(left.iter().map(|i| i.title.as_str()).collect::<Vec<_>>(), ["Fresh"]);
    assert!(!v.join("_trash").join(id).exists());
}

#[test]
#[ignore = "BUG-06 ดาวค้างหลังลบโน้ต โน้ตใหม่ชื่อเดิมจึงติดดาวเอง"]
fn trash_04_new_note_does_not_inherit_the_old_star() {
    let v = Vault::new("trash04");
    let a = add(&v, "Plan", "Work", "");
    organize::toggle_star_note(&v, &a.path).unwrap();
    vault::delete_note(&v, &a.path).unwrap();
    let b = add(&v, "Plan", "Work", "");
    assert!(!organize::load_stars(&v).notes.contains(&b.path));
}

// ---- ส่งออกและนำเข้า ----

#[test]
fn exp_01_zip_round_trip_to_another_vault() {
    let (a, b) = (Vault::new("exp01a"), Vault::new("exp01b"));
    let img = attach(&a, "งาน", "p.png", b"img").unwrap();
    let note = add(&a, "รายงาน", "งาน", &img.markdown);
    organize::toggle_star_note(&a, &note.path).unwrap();
    fs::create_dir_all(a.join("_profiles/other-x")).unwrap();
    fs::write(a.join("_profiles/other-x/secret.md"), "secret").unwrap();
    fs::write(a.join("_shares.json"), "{}").unwrap();
    let zip = a.join("_out.zip");
    assert_eq!(transfer::write_content_zip(&a, &zip).unwrap(), 3);
    assert_eq!(transfer::import_content_zip(&b, &zip).unwrap(), 3);
    assert!(vault::read_note_image(&b, &note.path, &img.rel_src).is_ok());
    assert_eq!(organize::load_stars(&b).notes, [note.path]);
    assert!(!b.join("_profiles").exists() && !b.join("_shares.json").exists());
}

#[test]
fn exp_02_hostile_or_foreign_files_change_nothing() {
    let v = Vault::new("exp02");
    let zip = |name: &str, entries: &[(&str, &str)]| {
        let path = v.join(name);
        let mut w = zip::ZipWriter::new(fs::File::create(&path).unwrap());
        for (entry, text) in entries {
            w.start_file(*entry, zip::write::SimpleFileOptions::default()).unwrap();
            w.write_all(text.as_bytes()).unwrap();
        }
        w.finish().unwrap();
        path
    };
    let manifest = ("manifest.json", r#"{"kind":"noted-content","version":1}"#);
    let slip = zip("_slip.zip", &[manifest, ("../noted-qa-escaped.md", "x")]);
    let none = zip("_none.zip", &[("a.md", "x")]);
    let kind = zip("_kind.zip", &[("manifest.json", r#"{"kind":"other"}"#), ("a.md", "x")]);
    let system = zip("_sys.zip", &[manifest, ("_shares.json", "{}"), ("_profiles/x/a.md", "x")]);
    let junk = v.join("_junk.zip");
    fs::write(&junk, "not a zip").unwrap();
    for bad in [&slip, &none, &kind, &junk] {
        assert!(transfer::import_content_zip(&v, bad).is_err(), "{}", bad.display());
    }
    assert_eq!(transfer::import_content_zip(&v, &system).unwrap(), 0);
    assert!(!v.join("_shares.json").exists() && !v.join("_profiles").exists() && !v.join("a.md").exists());
    assert!(!v.parent().unwrap().join("noted-qa-escaped.md").exists());
}

#[test]
fn exp_03_html_escapes_scripts_and_embeds_images() {
    let v = Vault::new("exp03");
    let img = attach(&v, "A", "p.png", b"img").unwrap();
    let note = add(&v, "<script>t</script>", "A", &format!("<script>alert(1)</script>\n\n{}\n\n[x](javascript:alert(1))", img.markdown));
    let html = export_note::to_html(&v, &note, false);
    assert!(!html.contains("<script>") && !html.contains("javascript:"));
    assert!(html.contains("data:image/png;base64,"));
    assert!(export_note::to_html(&v, &note, true).starts_with('\u{feff}'));
}

#[test]
fn exp_04_markdown_export_brings_images() {
    let (v, out) = (Vault::new("exp04a"), Vault::new("exp04b"));
    let img = attach(&v, "A", "p.png", b"img").unwrap();
    let note = add(&v, "Pic", "A", &img.markdown);
    export_note::copy_local_images(&v, &note.path, &note.body, &out.join("Pic.md")).unwrap();
    assert!(out.join(&img.rel_src).is_file());
    assert!(note_parse::is_noted_file(&note_parse::serialize_note(&note)));
}
