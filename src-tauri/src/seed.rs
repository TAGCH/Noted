pub struct SampleNote {
    pub category: &'static str,
    pub slug: &'static str,
    pub title: &'static str,
    pub tags: &'static [&'static str],
    pub related: &'static [&'static str],
    pub body: &'static str,
}

/// เนื้อหาคู่มือเป็นไฟล์เดียวกับที่ปุ่ม ? ในแอปแสดง (src/GuideDialog.tsx)
pub fn samples() -> Vec<SampleNote> {
    vec![SampleNote {
        category: "Default",
        slug: "usage-guide",
        title: "คู่มือการใช้งาน Noted",
        tags: &["guide", "คู่มือ", "เริ่มต้น"],
        related: &["usage-guide-en"],
        body: include_str!("../../src/guide/usage-guide.th.md"),
    }, SampleNote {
        category: "Default",
        slug: "usage-guide-en",
        title: "Noted User Guide",
        tags: &["guide", "help", "getting started"],
        related: &["usage-guide"],
        body: include_str!("../../src/guide/usage-guide.en.md"),
    }]
}

#[cfg(test)]
mod tests {
    use crate::vault::seed_examples;

    #[test]
    fn seeds_both_guides_and_keeps_existing_files() {
        let vault = std::env::temp_dir().join(format!("noted-seed-{}", std::process::id()));
        let dir = vault.join("Default");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("usage-guide.md"), "mine").unwrap();
        assert_eq!(seed_examples(&vault).unwrap(), 1);
        assert_eq!(std::fs::read_to_string(dir.join("usage-guide.md")).unwrap(), "mine");
        let en = std::fs::read_to_string(dir.join("usage-guide-en.md")).unwrap();
        assert!(en.contains("Noted User Guide") && en.contains("usage-guide"));
        assert_eq!(seed_examples(&vault).unwrap(), 0);
        std::fs::remove_dir_all(&vault).unwrap();
    }
}
