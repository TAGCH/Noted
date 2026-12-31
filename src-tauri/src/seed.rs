pub struct SampleNote {
    pub category: &'static str,
    pub slug: &'static str,
    pub title: &'static str,
    pub tags: &'static [&'static str],
    pub related: &'static [&'static str],
    pub body: &'static str,
}

pub fn samples() -> Vec<SampleNote> {
    vec![SampleNote {
        category: "Default",
        slug: "usage-guide",
        title: "คู่มือการใช้งาน Noted",
        tags: &["guide", "คู่มือ", "เริ่มต้น"],
        related: &["usage-guide-en"],
        body: r#"## Noted คืออะไร
แอปจดโน้ตส่วนตัวบนเครื่องคุณ จดแล้วค้นหาได้ อ่านข้อความจากรูปได้ (OCR) และถาม AI ในเครื่องจากสิ่งที่จดไว้ได้

โน้ตเป็นไฟล์ Markdown ในโฟลเดอร์ `Documents/Noted` ไม่ถูกอัปโหลดขึ้นอินเทอร์เน็ต

## จดโน้ต
1. กด **โน้ตใหม่** หรือคลิกขวาที่หมวดแล้วเลือก **เขียนโน้ตในหมวดนี้**
2. ใส่หัวข้อ หมวด แท็ก และเนื้อหาแบบ Markdown
3. แนบรูปด้วยปุ่ม **แนบรูป** หรือวาง screenshot (Cmd+V / Ctrl+V)
4. กด **บันทึก** หรือเปิดสวิตช์ **Auto Save** ด้านบน

## จัดหมวด
- คลิกชื่อหมวดเพื่อดูโน้ตในหมวดนั้นและหมวดย่อย
- กด **⋯** หรือคลิกขวาที่หมวดเพื่อสร้างโน้ต สร้างหมวดย่อย เปลี่ยนชื่อ ย้าย หรือลบ
- ลากหมวดหรือโน้ตไปวางบนหมวดอื่นเพื่อย้าย
- เปลี่ยนสีได้จากเมนู **⋯ → สีหมวด**
- ติดดาวโน้ตหรือหมวดที่ใช้บ่อย รายการนั้นจะขึ้นบนสุด

## ค้นหา
พิมพ์ในช่องด้านบนของแท็บคลัง ค้นได้จากชื่อเรื่อง เนื้อหา แท็ก และหมวด

## ถาม AI จากโน้ต
- เปิดแท็บ **แชท AI** แล้วถามได้เลย เช่น "รหัสไวไฟบ้านคืออะไร" หรือ "ประชุมครั้งก่อนตกลงอะไรไว้"
- ต้องติดตั้งแอป Ollama ก่อน ดูขั้นตอนที่แท็บ **ติดตั้ง Ollama**
- เลือกโมเดลที่แท็บ **โมเดล AI** แอปตรวจ RAM ให้ก่อน
- AI อาจตอบผิดได้ กดเปิดโน้ตที่อ้างถึงเพื่อตรวจซ้ำ

## อ่านข้อความจากรูป (OCR)
กด **อ่านข้อความจากรูป** ตอนแก้ไข หรือ **อ่านจากรูป** ในแชท แล้ววางรูปหรือเลือกไฟล์ รูปไม่ถูกบันทึกลงคลัง ครั้งแรกต้องใช้อินเทอร์เน็ตเพื่อโหลดไฟล์ภาษา

## เปิดสองจอ
กด **⊞** ที่การ์ดโน้ต หรือคลิกขวาแล้วเลือก **เปิดอีกจอ**

## แชร์โน้ตให้โปรไฟล์อื่น
- แต่ละโปรไฟล์เห็นเฉพาะโน้ตของตัวเอง
- กด **⋯** ที่การ์ดโน้ต เลือก **แชร์…** แล้วเลือกโปรไฟล์ที่ให้อ่านได้ เลิกแชร์ได้จากที่เดียวกัน
- โน้ตที่คนอื่นแชร์มาอยู่ที่ **แชร์กับฉัน** อ่านได้อย่างเดียว ถ้าอยากแก้ให้กด **บันทึกสำเนาเป็นของฉัน**

## ส่งออกและสำรอง
- ส่งออกโน้ตเดียว: กด **⋯** ที่การ์ด แล้วเลือก **ส่งออก…** ได้ไฟล์ Markdown, HTML หรือ Word
- ส่งออกโน้ตทั้งหมดของคุณ: ไปที่ **ตั้งค่า → ส่วนขยาย** ผู้ดูแลระบบส่งออกบัญชีได้จากที่เดียวกัน
- หรือคัดลอกทั้งโฟลเดอร์คลังเก็บไว้

## ถังขยะ
โน้ตและหมวดที่ลบจะอยู่ในถังขยะ 7 วัน กู้คืนได้จากแถบซ้าย

## บัญชีและส่วนขยาย
- เปลี่ยนรหัสผ่านที่ **ตั้งค่า → บัญชี**
- เปิดหรือปิดแชท AI, OCR, จอสอง, Auto Save และโหมดมืดที่ **ตั้งค่า → ส่วนขยาย**
- ถ้าใช้เครื่องร่วมกัน ผู้ดูแลระบบเพิ่มบัญชีได้ที่ **ตั้งค่า → ผู้ใช้**
- โอนสิทธิ์ผู้ดูแลหรือลบโปรไฟล์ของคุณได้ที่ **ตั้งค่า → บัญชี** ถ้าผู้ดูแลลบตัวเองโดยไม่โอนสิทธิ์ โปรไฟล์ที่ดูแลอยู่จะถูกลบด้วย
- โปรไฟล์ที่ลบกู้คืนได้ภายใน 7 วัน
"#,
    }, SampleNote {
        category: "Default",
        slug: "usage-guide-en",
        title: "Noted User Guide",
        tags: &["guide", "help", "getting started"],
        related: &["usage-guide"],
        body: r#"## What is Noted?
A personal notes app that lives on your computer. Write notes, search them, read text from images (OCR), and ask on-device AI about what you wrote.

Notes are Markdown files in `Documents/Noted`. They are not uploaded to the internet.

To change the app language, use the language switch at the top.

## Write a note
1. Click **New note**, or right-click a category and choose **New note in this category**
2. Add a title, category, tags, and Markdown text
3. Add pictures with **Attach image**, or paste a screenshot (Cmd+V / Ctrl+V)
4. Click **Save**, or turn on the **Auto Save** switch at the top

## Organize with categories
- Click a category to see its notes and those in its subcategories
- Click **⋯** or right-click a category to add a note or subcategory, or to rename, move, or delete it
- Drag a category or note onto another category to move it
- Change a category's color from **⋯ → Category color**
- Star the notes and categories you use often to keep them at the top

## Search
Type in the box at the top of the **Library** tab. It searches titles, text, tags, and categories.

## Ask AI about your notes
- Open the **AI Chat** tab and ask a question, such as "What is the home Wi-Fi password?" or "What did we agree on in the last meeting?"
- The AI currently answers in Thai, even when you ask in English
- You need the Ollama app first. Follow the steps on the **Install Ollama** tab
- Choose a model on the **AI Model** tab. Noted checks your computer's RAM first
- AI can be wrong. Open the linked notes to check important answers

## Read text from images (OCR)
Click **Read text from an image** while editing, or **Read an image** in chat, then paste or choose a picture. It reads Thai and English, and the picture is not saved to your library. The first use needs the internet to download language files.

## Open two notes side by side
Click **⊞** on a note card, or right-click it and choose **Open in the other pane**.

## Share notes with other profiles
- Each profile sees only its own notes
- Click **⋯** on a note card, choose **Share…**, and pick who can read it. Stop sharing from the same place
- Notes others share with you are under **Shared with me**. They are read-only. To edit one, choose **Save a copy to my notes**

## Export and back up
- One note: click **⋯** on its card and choose **Export…** to save it as Markdown, HTML, or Word
- All of your notes: go to **Settings → Extensions**. Administrators can also export accounts there
- You can also back up by copying the whole library folder

## Trash
Deleted notes and categories stay in the trash for 7 days. Restore them from the left sidebar.

## Accounts and extensions
- Change your password in **Settings → Account**
- Turn AI Chat, OCR, Split view, Auto Save, and Dark mode on or off in **Settings → Extensions**
- On a shared computer, an administrator can add accounts in **Settings → Users**
- Transfer the administrator role or delete your profile in **Settings → Account**. If an administrator deletes their profile without transferring the role, the profiles they manage are deleted too
- Deleted profiles can be restored for 7 days
"#,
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
