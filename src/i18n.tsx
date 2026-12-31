import { useEffect, useState } from "react";

export type Lang = "th" | "en";

const STRINGS = {
  "lang.switch": { th: "ภาษา", en: "Language" },
  "nav.library": { th: "คลัง", en: "Library" },
  "nav.chat": { th: "แชท AI", en: "AI Chat" },
  "nav.models": { th: "โมเดล AI", en: "AI Model" },
  "nav.ollama": { th: "ติดตั้ง Ollama", en: "Install Ollama" },
  "nav.settings": { th: "ตั้งค่า", en: "Settings" },
  "search.placeholder": { th: "ค้นหาโน้ต: ชื่อเรื่อง เนื้อหา แท็ก", en: "Search notes: title, text, tag" },
  "hint.chat": { th: "ถามจากโน้ตของคุณ · ไม่ส่งออกเน็ต", en: "Ask about your notes · nothing is sent online" },
  "hint.models": { th: "ตรวจสเปกเครื่องก่อนเปิดโมเดล · รันในเครื่องผ่าน Ollama", en: "Check this computer before turning a model on · runs locally through Ollama" },
  "hint.ollama": { th: "ติดตั้งครั้งเดียว แล้วเปิดแอป Ollama ทิ้งไว้ตอนใช้แชท", en: "Install once, then leave the Ollama app open when you chat" },
  "hint.settings": { th: "บัญชีและส่วนขยายบนเครื่องนี้", en: "Accounts and extensions on this computer" },
  "role.admin": { th: "ผู้ดูแลระบบ", en: "Administrator" },
  "role.agent": { th: "ผู้ใช้ทั่วไป", en: "Member" },
  "role.adminShort": { th: "ผู้ดูแล", en: "Admin" },
  "accountSettings": { th: "ตั้งค่าบัญชี", en: "Account settings" },
  "logout": { th: "ออกจากระบบ", en: "Sign out" },
  "loadFail": { th: "โหลดไม่สำเร็จ: {error}", en: "Couldn’t load: {error}" },
  "loadingLib": { th: "กำลังเปิดคลังโน้ต…", en: "Opening your notes…" },
  "untitled": { th: "โน้ตที่ยังไม่มีชื่อ", en: "Untitled note" },
  "copyFail": { th: "คัดลอกไม่สำเร็จ", en: "Couldn’t copy" },
  "allLibrary": { th: "คลังทั้งหมด", en: "Whole library" },
  "newPostHere": { th: "เขียนโน้ตในหมวดนี้", en: "New note in this category" },
  "newPost": { th: "เขียนโน้ตใหม่", en: "New note" },
  "newSubcat": { th: "เพิ่มหมวดย่อย", en: "New subcategory" },
  "newCat": { th: "เพิ่มหมวด", en: "New category" },
  "clearSearch": { th: "ล้างการค้นหา", en: "Clear search" },
  "rename": { th: "เปลี่ยนชื่อ", en: "Rename" },
  "unstar": { th: "เอาดาวออก", en: "Unstar" },
  "star": { th: "ติดดาว", en: "Star" },
  "collapseCat": { th: "พับหมวด", en: "Collapse" },
  "expandCat": { th: "ขยายหมวด", en: "Expand" },
  "copyPath": { th: "คัดลอกเส้นทาง", en: "Copy path" },
  "deleteCat": { th: "ลบหมวด", en: "Delete category" },
  "open": { th: "เปิด", en: "Open" },
  "openSide": { th: "เปิดอีกจอ", en: "Open in the other pane" },
  "edit": { th: "แก้ไข", en: "Edit" },
  "moveOther": { th: "ย้ายไปหมวดอื่น", en: "Move to another category" },
  "copyTitle": { th: "คัดลอกชื่อ", en: "Copy title" },
  "exportMenu": { th: "ส่งออก…", en: "Export…" },
  "delete": { th: "ลบ", en: "Delete" },
  "categories": { th: "หมวดหมู่", en: "Categories" },
  "all": { th: "ทั้งหมด", en: "All" },
  "trashOpenCount": { th: "เปิดถังขยะ ({count})", en: "Open trash ({count})" },
  "trashOpen": { th: "เปิดถังขยะ", en: "Open trash" },
  "allNotes": { th: "โน้ตทั้งหมด", en: "All notes" },
  "more": { th: "ตัวเลือกเพิ่มเติม", en: "More options" },
  "moreNamed": { th: "ตัวเลือกของ {title}", en: "Options for {title}" },
  "starred": { th: "ติดดาวแล้ว", en: "Starred" },
  "share.menu": { th: "แชร์…", en: "Share…" },
  "share.title": { th: "แชร์ “{title}”", en: "Share “{title}”" },
  "share.lead": { th: "เลือกโปรไฟล์ที่อ่านโน้ตนี้ได้ ผู้รับแก้ไขไม่ได้ แต่บันทึกสำเนาเป็นของตัวเองได้", en: "Choose who can read this note. They can’t edit it, but they can save their own copy." },
  "share.nobody": { th: "ยังไม่มีโปรไฟล์อื่นบนเครื่องนี้", en: "There are no other profiles on this computer" },
  "share.withMe": { th: "แชร์กับฉัน", en: "Shared with me" },
  "share.from": { th: "จาก {name}", en: "from {name}" },
  "share.count": { th: "แชร์กับ {count} คน", en: "shared with {count}" },
  "share.readOnly": { th: "อ่านอย่างเดียว", en: "read-only" },
  "share.copy": { th: "บันทึกสำเนาเป็นของฉัน", en: "Save a copy to my notes" },
  "admin.transfer": { th: "โอนสิทธิ์ผู้ดูแล", en: "Transfer administrator role" },
  "admin.transferLead": { th: "ผู้รับจะเป็นผู้ดูแลและดูแลสมาชิกทั้งหมดของคุณแทน คุณจะกลายเป็นผู้ใช้ทั่วไป โน้ตของทุกคนยังอยู่เหมือนเดิม", en: "The person you choose becomes an administrator and takes over your members. You become a member. Nobody’s notes change." },
  "admin.successor": { th: "ผู้รับสิทธิ์ผู้ดูแล", en: "New administrator" },
  "admin.choose": { th: "เลือกโปรไฟล์…", en: "Choose a profile…" },
  "admin.nobody": { th: "ยังไม่มีโปรไฟล์อื่นที่ใช้งานได้ เพิ่มผู้ใช้ก่อนที่แท็บ ผู้ใช้", en: "There is no other active profile. Add one on the Users tab first." },
  "del.title": { th: "ลบโปรไฟล์ “{name}”", en: "Delete the profile “{name}”" },
  "del.lead": { th: "โปรไฟล์และโน้ต {count} เรื่องจะไปอยู่ในถังขยะ 7 วัน แล้วถูกลบถาวร โน้ตที่แชร์ให้คนอื่นไว้จะเปิดไม่ได้ทันที", en: "The profile and its {count} notes go to the trash for 7 days, then they are deleted forever. Notes shared with others stop opening right away." },
  "del.choice": { th: "วิธีลบ", en: "How to delete" },
  "del.transfer": { th: "โอนสิทธิ์ผู้ดูแลก่อน แล้วลบเฉพาะโปรไฟล์นี้", en: "Transfer the administrator role, then delete only this profile" },
  "del.transferHint": { th: "โปรไฟล์อื่นและโน้ตของทุกคนยังอยู่ครบ", en: "Everyone else and their notes stay" },
  "del.all": { th: "ลบทั้งหมด {count} โปรไฟล์", en: "Delete all {count} profiles" },
  "del.allHint": { th: "ลบโปรไฟล์นี้และทุกโปรไฟล์ที่อยู่ภายใต้การดูแล", en: "Delete this profile and every profile under it" },
  "del.members": { th: "จะถูกลบไปด้วย {count} โปรไฟล์ โน้ตรวม {notes} เรื่อง", en: "{count} more profiles will be deleted, with {notes} notes" },
  "del.last": { th: "นี่คือผู้ดูแลที่ใช้งานได้คนสุดท้าย หลังลบแอปจะกลับไปหน้าสร้างบัญชีแรก", en: "This is the last active administrator. After this, the app returns to first-time setup." },
  "del.ownPassword": { th: "รหัสผ่านของคุณ", en: "Your password" },
  "del.password": { th: "รหัสผ่านของโปรไฟล์นี้ หรือของผู้ดูแล", en: "This profile’s password, or an administrator’s" },
  "del.type": { th: "พิมพ์ข้อความนี้เพื่อยืนยัน:", en: "Type this to confirm:" },
  "del.mine": { th: "ลบโปรไฟล์ของฉัน", en: "Delete my profile" },
  "del.mineLead": { th: "ย้ายโปรไฟล์และโน้ตของคุณไปถังขยะ กู้คืนได้ภายใน 7 วัน", en: "Move your profile and notes to the trash. You can restore them within 7 days." },
  "del.mineAdmin": { th: "โปรไฟล์ภายใต้การดูแลของคุณจะถูกลบด้วย เว้นแต่โอนสิทธิ์ผู้ดูแลในขั้นตอนถัดไป", en: "Profiles under you are deleted too, unless you transfer the administrator role in the next step." },
  "setup.restore": { th: "กู้คืนโปรไฟล์ที่ลบไป ({count})", en: "Restore deleted profiles ({count})" },
  "profile.trashPassword": { th: "รหัสผ่านของโปรไฟล์ที่เลือก หรือของผู้ดูแล", en: "Password of that profile, or of an administrator" },
  "transfer.leadAdmin": { th: "ส่งออกโน้ตของคุณ หรือบัญชีทั้งหมดบนเครื่องนี้ แล้วนำกลับเข้ามาได้ โน้ตชื่อซ้ำจะถูกเขียนทับ เมื่อนำเข้าโปรไฟล์ บัญชีที่ไม่อยู่ในไฟล์จะไปถังขยะ 7 วัน", en: "Export your own notes, or every account on this computer, then import the file later. Notes with the same name are overwritten. When you import profiles, accounts missing from the file go to the trash for 7 days." },
  "side.create": { th: "สร้าง", en: "Create" },
  "side.this": { th: "หมวดนี้", en: "This category" },
  "side.post": { th: "โน้ตใหม่", en: "New note" },
  "side.cat": { th: "หมวดใหม่", en: "New category" },
  "side.subcat": { th: "หมวดย่อย", en: "Subcategory" },
  "renameCatBtn": { th: "เปลี่ยนชื่อหมวด", en: "Rename category" },
  "moveCatBtn": { th: "ย้ายหมวด", en: "Move category" },
  "unstarCat": { th: "เอาดาวหมวดออก", en: "Unstar category" },
  "starCat": { th: "ติดดาวหมวด", en: "Star category" },
  "deleteThisCat": { th: "ลบหมวดนี้", en: "Delete this category" },
  "side.system": { th: "ระบบ", en: "System" },
  "trash": { th: "ถังขยะ", en: "Trash" },
  "pickVault": { th: "เลือกโฟลเดอร์คลัง", en: "Choose library folder" },
  "seed": { th: "ใส่คู่มือการใช้งาน", en: "Add the user guide" },
  "chatModel": { th: "โมเดลคุย: {model}", en: "Chat model: {model}" },
  "sash.cats": { th: "ขยายแถบหมวดหมู่", en: "Resize the category pane" },
  "searchResults": { th: "ผลค้นหา ({count})", en: "Search results ({count})" },
  "emptyList": { th: "ยังไม่มีโน้ตในมุมนี้", en: "No notes in this view" },
  "openBeside": { th: "เปิดด้านข้าง (จอสอง)", en: "Open beside this note" },
  "export": { th: "ส่งออก", en: "Export" },
  "starTop": { th: "ติดดาวให้อยู่บนสุด", en: "Star to pin to the top" },
  "sash.list": { th: "ขยายแถบรายการโน้ต", en: "Resize the note list" },
  "sash.split": { th: "ปรับขนาดจอซ้าย-ขวา", en: "Resize the two panes" },
  "trash.lead": { th: "รายการอยู่ในนี้ 7 วัน แล้วจะถูกลบถาวร — กู้คืนหรือเคลียร์ได้เอง", en: "Items stay here for 7 days, then they are deleted. Restore or empty the trash yourself." },
  "trash.empty": { th: "ถังขยะว่าง", en: "Trash is empty" },
  "restore": { th: "กู้คืน", en: "Restore" },
  "purge": { th: "ลบถาวร", en: "Delete forever" },
  "purgeMsg": { th: "ลบ “{title}” ออกจากถังขยะถาวร ย้อนกลับไม่ได้", en: "Delete “{title}” from the trash forever. This cannot be undone." },
  "kind.category": { th: "หมวด", en: "Category" },
  "kind.post": { th: "โน้ต", en: "Note" },
  "expires": { th: "หมดอายุ {when}", en: "Expires {when}" },
  "clearTrash": { th: "เคลียร์ถังขยะ", en: "Empty trash" },
  "clearTrashMsg": { th: "ลบทุกรายการในถังขยะถาวร ย้อนกลับไม่ได้", en: "Delete everything in the trash forever. This cannot be undone." },
  "close": { th: "ปิด", en: "Close" },
  "unsaved.title": { th: "บันทึกก่อนเปลี่ยนหน้า?", en: "Save before leaving?" },
  "unsaved.lead": { th: "มีการแก้ไขที่ยังไม่ได้บันทึก", en: "You have unsaved edits" },
  "unsaved.one": { th: " ใน “{title}”", en: " in “{title}”" },
  "unsaved.many": { th: ": {titles}", en: ": {titles}" },
  "unsaved.and": { th: " และ ", en: " and " },
  "unsaved.ask": { th: " ต้องการบันทึกก่อนไปหน้าอื่นหรือไม่?", en: " Save before leaving this page?" },
  "save": { th: "บันทึก", en: "Save" },
  "dontSave": { th: "ไม่บันทึก", en: "Don’t save" },
  "cancel": { th: "ยกเลิก", en: "Cancel" },
  "confirmTrash": { th: "ยืนยัน ย้ายไปถังขยะ", en: "Move to trash" },
  "trash.moveNoteTitle": { th: "ย้ายโน้ตไปถังขยะ", en: "Move note to trash" },
  "trash.moveNote": { th: "ย้าย “{title}” ไปถังขยะ กู้คืนได้ภายใน 7 วัน", en: "Move “{title}” to the trash. You can restore it within 7 days." },
  "trash.moveCatTitle": { th: "ย้ายหมวดไปถังขยะ", en: "Move category to trash" },
  "trash.moveCat": { th: "ย้ายหมวด “{name}” รวมโฟลเดอร์ย่อย โน้ต {count} เรื่อง และรูปในโฟลเดอร์นี้ไปถังขยะ กู้คืนได้ภายใน 7 วัน", en: "Move “{name}”, its subfolders, {count} notes, and images in this folder to the trash. You can restore them within 7 days." },
  "rootVault": { th: "รากคลัง (ชั้นบนสุด)", en: "Library root (top level)" },
  "renameCat": { th: "เปลี่ยนชื่อหมวด", en: "Rename category" },
  "newName": { th: "ชื่อใหม่", en: "New name" },
  "saveName": { th: "บันทึกชื่อ", en: "Save name" },
  "moveCat": { th: "ย้ายหมวด", en: "Move category" },
  "moveUnder": { th: "ย้ายไปอยู่ภายใต้", en: "Move under" },
  "move": { th: "ย้าย", en: "Move" },
  "renamePost": { th: "เปลี่ยนชื่อโน้ต", en: "Rename note" },
  "movePost": { th: "ย้ายโน้ต", en: "Move note" },
  "moveToCat": { th: "ย้ายไปหมวด", en: "Move to category" },
  "export.title": { th: "ส่งออกโน้ต", en: "Export note" },
  "export.kind": { th: "ชนิดไฟล์", en: "File type" },
  "export.md": { th: "Markdown (.md)", en: "Markdown (.md)" },
  "export.mdHint": { th: "ไฟล์ต้นฉบับ พร้อมรูปที่แนบในโน้ต", en: "The source file, with images saved beside it" },
  "export.html": { th: "HTML (.html)", en: "HTML (.html)" },
  "export.htmlHint": { th: "เปิดในเบราว์เซอร์ รูปถูกฝังในไฟล์", en: "Opens in a browser, with images embedded" },
  "export.doc": { th: "Word (.doc)", en: "Word (.doc)" },
  "export.docHint": { th: "เปิดด้วย Microsoft Word หรือ LibreOffice", en: "Opens in Microsoft Word or LibreOffice" },
  "export.busy": { th: "กำลังส่งออก…", en: "Exporting…" },
  "export.pick": { th: "เลือกที่เก็บไฟล์", en: "Choose where to save" },
  "export.done": { th: "ส่งออก “{title}” เป็น .{ext} แล้ว", en: "Exported “{title}” as .{ext}" },
  "ok": { th: "ตกลง", en: "OK" },
  "noteTitle": { th: "หัวข้อโน้ต", en: "Note title" },
  "categoryField": { th: "หมวด (ซ้อนได้ เช่น งาน/ประชุม)", en: "Category (nested, for example Work/Meetings)" },
  "createNote": { th: "สร้างโน้ต", en: "Create note" },
  "subcatTitle": { th: "เพิ่มหมวดย่อย", en: "New subcategory" },
  "catTitle": { th: "เพิ่มหมวดหมู่", en: "New category" },
  "subcatName": { th: "ชื่อหมวดย่อยภายใต้ {parent} เช่น ประชุม หรือพิมพ์ทั้งเส้นทาง งาน/ประชุม", en: "Subcategory name under {parent}, such as Meetings, or a full path like Work/Meetings" },
  "catName": { th: "ชื่อหมวด เช่น งาน หรือ งาน/ประชุม", en: "Category name, such as Work or Work/Meetings" },
  "create": { th: "สร้าง", en: "Create" },
  "pane.empty": { th: "ว่าง", en: "Empty" },
  "split": { th: "แยกจอ", en: "Split view" },
  "closePane": { th: "ปิดจอ", en: "Close pane" },
  "reader.empty": { th: "คลิกโน้ตทางซ้ายเพื่อเปิดที่จอนี้ หรือคลิกขวาที่นี่เพื่อสร้างโน้ต", en: "Click a note on the left to open it here, or right-click here to create one" },
  "reader.orChat": { th: " · หรือเปิดแท็บ แชท AI", en: " · or open the AI Chat tab" },
  "backChat": { th: "กลับไปแชท", en: "Back to chat" },
  "ocr": { th: "อ่านข้อความจากรูป", en: "Read text from an image" },
  "updated": { th: "{category} · อัปเดต {date}", en: "{category} · Updated {date}" },
  "related": { th: "หน้าที่เกี่ยวข้อง", en: "Related pages" },
  "openRelated": { th: "เปิด: {title}", en: "Open: {title}" },
  "saving": { th: "กำลังบันทึก…", en: "Saving…" },
  "autosaveBusy": { th: "กำลัง Auto Save…", en: "Auto-saving…" },
  "autosaveOn": { th: "Auto Save เปิดอยู่", en: "Auto Save is on" },
  "attach": { th: "แนบรูป", en: "Attach image" },
  "title": { th: "หัวข้อ", en: "Title" },
  "tags": { th: "แท็ก (คั่นด้วยจุลภาค)", en: "Tags (comma-separated)" },
  "relatedSlugs": { th: "slug หน้าที่เกี่ยวข้อง", en: "Related page slugs" },
  "body": { th: "เนื้อหา Markdown (วาง screenshot จากคลิปบอร์ดได้)", en: "Markdown (you can paste a screenshot from the clipboard)" },
  "preview": { th: "พรีวิว", en: "Preview" },
  "insertArticle": { th: "แทรกในโน้ต", en: "Insert into the note" },
  "fold": { th: "พับ", en: "Collapse" },
  "unfold": { th: "ขยาย", en: "Expand" },
  "settings.lead": { th: "บัญชีในเครื่อง · ส่วนขยายเปิด-ปิดได้ต่อผู้ใช้", en: "Accounts stay on this computer · extensions can be turned on per user" },
  "tab.extensions": { th: "ส่วนขยาย", en: "Extensions" },
  "tab.account": { th: "บัญชี", en: "Account" },
  "tab.users": { th: "ผู้ใช้", en: "Users" },
  "ext.note": { th: "สวิตช์ด้านล่างมีผลกับบัญชีที่ล็อกอินอยู่ ชุดของผู้ใช้แต่ละคนตั้งได้ที่แท็บ ผู้ใช้", en: "The switches below apply to the signed-in account. Each member’s set is chosen on the Users tab." },
  "transfer.title": { th: "นำเข้าและส่งออก", en: "Import and export" },
  "transfer.lead": { th: "ส่งออกโน้ตของคุณเป็นไฟล์ .zip แล้วนำกลับเข้ามาได้ โน้ตชื่อซ้ำจะถูกเขียนทับ", en: "Export your own notes as a .zip, then import it later. Notes with the same name are overwritten." },
  "transfer.contentBusy": { th: "กำลังส่งออก…", en: "Exporting…" },
  "transfer.content": { th: "ส่งออกโน้ตของฉัน", en: "Export my notes" },
  "transfer.profileBusy": { th: "กำลังส่งออก…", en: "Exporting…" },
  "transfer.profile": { th: "ส่งออกโปรไฟล์", en: "Export profiles" },
  "transfer.importBusy": { th: "กำลังนำเข้า…", en: "Importing…" },
  "transfer.import": { th: "นำเข้า", en: "Import" },
  "passwordMismatch": { th: "รหัสผ่านใหม่ไม่ตรงกัน", en: "The new passwords do not match" },
  "passwordMismatchSetup": { th: "รหัสผ่านไม่ตรงกัน", en: "The passwords do not match" },
  "changePassword": { th: "เปลี่ยนรหัสผ่าน", en: "Change password" },
  "currentPassword": { th: "รหัสผ่านปัจจุบัน", en: "Current password" },
  "newPassword": { th: "รหัสผ่านใหม่", en: "New password" },
  "confirmPassword": { th: "ยืนยันรหัสผ่านใหม่", en: "Confirm the new password" },
  "passwordChanged": { th: "เปลี่ยนรหัสผ่านแล้ว", en: "Password changed" },
  "savingPassword": { th: "กำลังบันทึก…", en: "Saving…" },
  "savePassword": { th: "บันทึกรหัสผ่าน", en: "Save password" },
  "policy.on": { th: "เปิดใช้รหัสผ่านแล้ว", en: "Password is now required" },
  "policy.off": { th: "ปิดรหัสผ่านแล้ว กดโปรไฟล์แล้วเข้าได้เลย", en: "Password is off. Click a profile to sign in." },
  "policy.title": { th: "รหัสผ่านตอนเข้าใช้งาน", en: "Password at sign-in" },
  "policy.lead": { th: "เปิดอยู่ต้องใส่รหัสหลังเลือกโปรไฟล์ ปิดแล้วกดโปรไฟล์เพื่อเข้าได้ทันที รหัสที่ตั้งไว้ยังอยู่ พอเปิดกลับมาใช้รหัสเดิมได้", en: "When this is on, a password is required after choosing a profile. When it is off, clicking a profile signs you in. The saved password stays, and turning this back on uses that same password." },
  "policy.required": { th: "ต้องใช้รหัส", en: "Require a password" },
  "policy.optional": { th: "ไม่ต้องใช้รหัส", en: "No password" },
  "addUser": { th: "เพิ่มผู้ใช้", en: "Add a user" },
  "displayName": { th: "ชื่อที่แสดง", en: "Display name" },
  "username": { th: "ชื่อผู้ใช้", en: "Username" },
  "password": { th: "รหัสผ่าน", en: "Password" },
  "role": { th: "บทบาท", en: "Role" },
  "createAccount": { th: "สร้างบัญชี", en: "Create account" },
  "you": { th: " (คุณ)", en: " (you)" },
  "disabledMark": { th: " · ปิดใช้งาน", en: " · Disabled" },
  "enable": { th: "เปิดใช้", en: "Enable" },
  "disable": { th: "ปิดใช้", en: "Disable" },
  "ext.chat-ai.name": { th: "แชท AI", en: "AI Chat" },
  "ext.chat-ai.desc": { th: "ถามโมเดลในเครื่อง (Ollama) จากโน้ตที่จดไว้", en: "Ask a local model (Ollama) about your notes" },
  "ext.ocr.name": { th: "อ่านข้อความจากรูป", en: "Read text from images" },
  "ext.ocr.desc": { th: "OCR ในเครื่อง สำหรับโน้ตและแชท", en: "On-device OCR for notes and chat" },
  "ext.seed-examples.name": { th: "คู่มือการใช้งาน", en: "User guide" },
  "ext.seed-examples.desc": { th: "ปุ่มใส่คู่มือการใช้งานลงคลัง (ผู้ดูแลระบบ)", en: "A button that adds the user guide to the library (administrators)" },
  "ext.split-view.name": { th: "จอสอง", en: "Split view" },
  "ext.split-view.desc": { th: "เปิดโน้ตคู่กันและปุ่มแยกจอ", en: "Open two notes side by side, with a split button" },
  "ext.autosave.name": { th: "Auto Save", en: "Auto Save" },
  "ext.autosave.desc": { th: "บันทึกโน้ตอัตโนมัติขณะแก้ไข", en: "Save a note automatically while you edit" },
  "ext.theme-dark.name": { th: "โหมดมืด", en: "Dark mode" },
  "ext.theme-dark.desc": { th: "ธีมมืดทั้งแอป", en: "A dark theme for the whole app" },
  "landing.kicker": { th: "จด · ค้นหา · ถาม", en: "Write · Search · Ask" },
  "landing.title": { th: "โน้ตส่วนตัวที่ถามได้", en: "Personal notes you can ask" },
  "landing.lead": { th: "จด ค้นหา และถาม AI จากสิ่งที่คุณจดไว้ ไฟล์อยู่บนเครื่อง ไม่ถูกส่งขึ้นอินเทอร์เน็ต", en: "Write, search, and ask AI about what you wrote. Files stay on this computer and are not uploaded." },
  "landing.start": { th: "เริ่มจากโปรไฟล์บนเครื่องนี้", en: "Start with a profile on this computer" },
  "landing.search": { th: "ค้นหาโน้ต", en: "Search notes" },
  "landing.searchHint": { th: "หาจากชื่อเรื่อง เนื้อหา หรือแท็ก", en: "Find by title, text, or tag" },
  "landing.write": { th: "จดและแนบรูป", en: "Write and attach images" },
  "landing.writeHint": { th: "เขียนด้วย Markdown จัดหมวดได้ตามใจ", en: "Write in Markdown and organize by category" },
  "landing.ask": { th: "ถาม AI จากโน้ต", en: "Ask AI about your notes" },
  "landing.askHint": { th: "ตอบจากสิ่งที่คุณจด ผ่าน Ollama ในเครื่อง", en: "Answers from what you wrote, through Ollama on this computer" },
  "landing.ocr": { th: "อ่านข้อความจากรูป", en: "Read text from images" },
  "landing.ocrHint": { th: "OCR ไทยและอังกฤษในตัว", en: "Built-in OCR for Thai and English" },
  "landing.opening": { th: "กำลังเปิดแอป…", en: "Opening the app…" },
  "landing.first": { th: "สร้างบัญชีแรก", en: "Create the first account" },
  "landing.choose": { th: "เลือกโปรไฟล์", en: "Choose a profile" },
  "landing.importProfile": { th: "นำเข้าโปรไฟล์", en: "Import profiles" },
  "landing.importBusy": { th: "กำลังนำเข้า…", en: "Importing…" },
  "landing.importHint": { th: "ใช้ไฟล์โปรไฟล์ .json ที่ส่งออกจากเครื่องอื่น", en: "Use a profile .json file exported from another computer" },
  "home": { th: "หน้าแรก", en: "Home" },
  "setup.title": { th: "สร้างผู้ดูแลระบบ", en: "Create an administrator" },
  "setup.lead": { th: "ครั้งแรกบนเครื่องนี้ — บัญชีอยู่บนเครื่องคุณ ไม่ขึ้นอินเทอร์เน็ต", en: "First time on this computer — the account stays here and is not uploaded" },
  "usernameRule": { th: "ชื่อผู้ใช้ (a-z, 0-9)", en: "Username (a-z, 0-9)" },
  "passwordRule": { th: "รหัสผ่าน (อย่างน้อย 6 ตัว)", en: "Password (at least 6 characters)" },
  "confirmPasswordShort": { th: "ยืนยันรหัสผ่าน", en: "Confirm password" },
  "creating": { th: "กำลังสร้าง…", en: "Creating…" },
  "createAndEnter": { th: "สร้างบัญชีแล้วเข้าใช้งาน", en: "Create the account and continue" },
  "pickAccountFirst": { th: "เลือกบัญชีก่อน", en: "Choose an account first" },
  "chooseProfile": { th: "เลือกโปรไฟล์", en: "Choose a profile" },
  "profilePassword": { th: "กดช่องโปรไฟล์ แล้วใส่รหัสผ่าน", en: "Click a profile, then enter the password" },
  "signingIn": { th: "กำลังเข้าใช้งาน…", en: "Signing in…" },
  "profileClick": { th: "กดช่องโปรไฟล์เพื่อเข้าใช้งานได้เลย", en: "Click a profile to sign in" },
  "loadingProfiles": { th: "กำลังโหลดโปรไฟล์…", en: "Loading profiles…" },
  "enter": { th: "เข้าสู่ระบบ", en: "Sign in" },
  "entering": { th: "กำลังเข้า…", en: "Signing in…" },
  "noAccounts": { th: "ยังไม่มีบัญชีบนเครื่องนี้", en: "There are no accounts on this computer yet" },
  "otherProfiles": { th: "โปรไฟล์อื่น", en: "Other profiles" },
  "switchProfile": { th: "เปลี่ยนโปรไฟล์", en: "Switch profile" },
  "disabled": { th: "ปิดใช้งาน", en: "Disabled" },
  "hidePassword": { th: "ซ่อนรหัสผ่าน", en: "Hide password" },
  "showPassword": { th: "แสดงรหัสผ่าน", en: "Show password" },
  "profile.menu": { th: "จัดการโปรไฟล์", en: "Manage profile" },
  "profile.edit": { th: "แก้ไขชื่อที่แสดง", en: "Edit display name" },
  "profile.editTitle": { th: "แก้ไขโปรไฟล์", en: "Edit profile" },
  "profile.editLead": { th: "เปลี่ยนชื่อที่แสดงของ “{name}”", en: "Change the display name for “{name}”" },
  "profile.saveEdit": { th: "บันทึก", en: "Save" },
  "profile.confirmPassword": { th: "ใส่รหัสผ่านของบัญชีนี้เพื่อยืนยัน", en: "Enter this account’s password to confirm" },
  "profile.delete": { th: "ลบโปรไฟล์", en: "Delete profile" },
  "profile.trash": { th: "ถังขยะโปรไฟล์", en: "Profile trash" },
  "profile.trashCount": { th: "ถังขยะโปรไฟล์ ({count})", en: "Profile trash ({count})" },
  "profile.trashLead": { th: "โปรไฟล์และโน้ตอยู่ในนี้ 7 วัน แล้วจะถูกลบถาวร กู้คืนผู้ดูแลแล้วสมาชิกที่ถูกลบพร้อมกันจะกลับมาด้วย", en: "Profiles and their notes stay here for 7 days, then they are deleted. Restoring an administrator also restores the members deleted with them." },
  "profile.trashEmpty": { th: "ถังขยะโปรไฟล์ว่าง", en: "Profile trash is empty" },
  "profile.clearTrash": { th: "เคลียร์ถังขยะโปรไฟล์", en: "Empty profile trash" },
  "profile.clearTrashMsg": { th: "ลบทุกโปรไฟล์ในถังขยะพร้อมโน้ตทั้งหมดถาวร ย้อนกลับไม่ได้", en: "Delete every profile in the trash and all of their notes forever. This cannot be undone." },
  "profile.purgeMsg": { th: "ลบ “{name}” พร้อมโน้ตทั้งหมดถาวร ย้อนกลับไม่ได้", en: "Delete “{name}” and all of its notes forever. This cannot be undone." },
  "cat.color": { th: "สีหมวด", en: "Category color" },
  "cat.colorReset": { th: "ล้างสี", en: "Clear color" },
  "cat.colorPick": { th: "เลือกสีหมวด", en: "Choose category color" },
  "backToProfiles": { th: "กลับไปเลือกโปรไฟล์", en: "Back to profiles" },
  "savingProfile": { th: "กำลังบันทึก…", en: "Saving…" },
  "deletingProfile": { th: "กำลังลบ…", en: "Deleting…" },
  "chat.askAttach": { th: "ถามจากไฟล์แนบ", en: "Ask about the attached files" },
  "chat.attached": { th: "แนบ {count} ไฟล์ (ไม่บันทึกลงคลัง)", en: "{count} files attached (not saved to the library)" },
  "chat.embed": { th: "ค้นด้วย embedding", en: "Searched with embeddings" },
  "chat.text": { th: "ค้นด้วยข้อความ", en: "Searched by text" },
  "chat.ollamaDown": { th: "Ollama ยังไม่พร้อม", en: "Ollama is not ready" },
  "chat.relatedCount": { th: "{count} โน้ต", en: "{count} notes" },
  "chat.none": { th: "ยังไม่เจอในคลัง", en: "Nothing matched in the library" },
  "chat.emptyAnswer": { th: "(ไม่มีข้อความตอบกลับ)", en: "(No reply text)" },
  "chat.sendFail": { th: "ส่งไม่สำเร็จ: {error}", en: "Couldn’t send: {error}" },
  "chat.title": { th: "แชทกับโน้ตของคุณ", en: "Chat with your notes" },
  "chat.lead": { th: "คุยต่อเนื่องได้ แนบรูปหรือไฟล์ข้อความเพื่อถามได้ (ไม่บันทึกลงคลัง)", en: "Keep the conversation going. Attach an image or a text file to ask about it (it is not saved to the library)." },
  "chat.noModel": { th: "· ยังไม่มีโมเดลคุย", en: "· no chat model yet" },
  "chat.openGuide": { th: "ดูวิธีติดตั้ง Ollama", en: "How to install Ollama" },
  "chat.needOllama": { th: "ยังเชื่อม Ollama ไม่ได้ ติดตั้งแล้วเปิดแอปทิ้งไว้ก่อนจึงจะคุยกับโมเดลได้", en: "Ollama isn’t connected. Install it and leave the app open before chatting with a model." },
  "chat.new": { th: "เริ่มแชทใหม่", en: "New chat" },
  "chat.empty": { th: "ถามเรื่องที่เคยจดไว้ หรือวาง screenshot / ลากไฟล์มาถามได้เลย", en: "Ask about something you wrote, paste a screenshot, or drop a file" },
  "chat.emptyMeta": { th: "รูปจะถูกอ่านเป็นข้อความในเครื่อง ไม่เซฟลงคลัง และไม่ต้องใช้โมเดล vision", en: "Images are read as text on this computer. They are not saved, and a vision model is not required." },
  "chat.you": { th: "คุณ", en: "You" },
  "chat.ai": { th: "AI", en: "AI" },
  "chat.open": { th: "เปิด: {title} ({category})", en: "Open: {title} ({category})" },
  "chat.pending": { th: "กำลังค้นคลังแล้วให้โมเดลตอบ…", en: "Searching the library, then asking the model…" },
  "chat.remove": { th: "เอาออก", en: "Remove" },
  "chat.placeholder": { th: "พิมพ์คำถาม หรือวางรูป/ไฟล์แล้ว Enter เพื่อส่ง · Shift+Enter ขึ้นบรรทัดใหม่", en: "Type a question, or paste an image or file, then press Enter · Shift+Enter for a new line" },
  "chat.attach": { th: "แนบไฟล์", en: "Attach files" },
  "chat.ocr": { th: "อ่านจากรูป", en: "Read an image" },
  "chat.sending": { th: "กำลังตอบ…", en: "Replying…" },
  "chat.send": { th: "ส่ง", en: "Send" },
  "chat.insert": { th: "แทรกในช่องพิมพ์", en: "Insert into the message" },
  "attach.limit": { th: "แนบได้ไม่เกิน {count} ไฟล์ต่อข้อความ", en: "You can attach up to {count} files per message" },
  "attach.big": { th: "“{name}” ใหญ่เกิน 8MB", en: "“{name}” is larger than 8MB" },
  "attach.unsupported": { th: "ยังไม่รองรับ “{name}” — ใช้รูป, screenshot, หรือไฟล์ข้อความ (.txt .md .log .json …) หรือแคปหน้าจอแทน PDF/Word", en: "“{name}” is not supported. Use an image, a screenshot, or a text file (.txt .md .log .json …). Capture the screen instead of attaching PDF or Word." },
  "attach.readingImage": { th: "กำลังอ่านข้อความจากรูป {name}…", en: "Reading text from {name}…" },
  "attach.imageEmpty": { th: "(อ่านข้อความจากรูป {name} ไม่เจอ — อาจเป็นไอคอนหรือตัวอักษรไม่ชัด)", en: "(No text found in {name} — it may be an icon or the letters are unclear)" },
  "attach.imageFail": { th: "(อ่านรูป {name} ไม่สำเร็จ: {error})", en: "(Couldn’t read {name}: {error})" },
  "attach.readingFile": { th: "กำลังอ่านไฟล์ {name}…", en: "Reading {name}…" },
  "attach.notText": { th: "(ไฟล์ {name} ไม่ใช่ข้อความที่อ่านได้)", en: "({name} is not readable text)" },
  "attach.imageLabel": { th: "ข้อความจากรูป", en: "Text from image" },
  "attach.fileLabel": { th: "เนื้อไฟล์", en: "File contents" },
  "attach.prompt": { th: "ช่วยอ่านไฟล์แนบ สรุปสาระสำคัญ แล้วเทียบกับโน้ตที่เกี่ยวข้อง", en: "Read the attached files, summarize the key points, and compare them with related notes." },
  "attach.section": { th: "ไฟล์แนบสำหรับคำถามนี้ (ไม่ได้บันทึกลงคลัง):", en: "Files attached to this question (not saved to the library):" },
  "attach.clipped": { th: "…(ตัดแล้ว เหลือ {count} ตัวอักษรแรก)", en: "…(trimmed to the first {count} characters)" },
  "ocr.onlyImage": { th: "เลือกได้เฉพาะไฟล์รูป", en: "Only image files can be used" },
  "ocr.none": { th: "อ่านข้อความจากรูปไม่เจอ ลองครอบเฉพาะส่วนที่มีตัวอักษร หรือเลือกภาษาให้ตรง", en: "No text was found. Crop to the letters, or choose the language that matches the image." },
  "ocr.done": { th: "อ่านเสร็จแล้ว · ความมั่นใจประมาณ {conf}% — รูปไม่ได้ถูกบันทึกลงคลัง", en: "Finished · confidence about {conf}% — the image was not saved to the library" },
  "ocr.low": { th: " · ถ้าเพี้ยน ให้ครอบรูปให้แคบลงหรือเปลี่ยนภาษา", en: " · If it looks wrong, crop tighter or change the language" },
  "ocr.fail": { th: "อ่านไม่สำเร็จ: {error}", en: "Couldn’t read the image: {error}" },
  "ocr.lead": { th: "วาง screenshot, ลากรูปมาวาง หรือเลือกไฟล์ — อ่านในเครื่อง ไม่บันทึกรูป ครอบเฉพาะข้อความจะแม่นกว่าทั้งจอ", en: "Paste a screenshot, drop an image, or choose a file. Reading happens on this computer and the image is not saved. Cropping to the text is more accurate than a full screen." },
  "ocr.lang": { th: "ภาษาในรูป", en: "Language in the image" },
  "ocr.auto": { th: "เดาให้อัตโนมัติ", en: "Detect automatically" },
  "ocr.both": { th: "ไทย + อังกฤษ", en: "Thai + English" },
  "ocr.eng": { th: "อังกฤษอย่างเดียว", en: "English only" },
  "ocr.tha": { th: "ไทยอย่างเดียว", en: "Thai only" },
  "ocr.previewAlt": { th: "รูปที่จะอ่าน", en: "Image to read" },
  "ocr.drop": { th: "ลากรูปมาวางที่นี่ หรือ Cmd+V / Ctrl+V", en: "Drop an image here, or press Cmd+V / Ctrl+V" },
  "ocr.choose": { th: "เลือกไฟล์", en: "Choose a file" },
  "ocr.read": { th: "อ่านข้อความ", en: "Read text" },
  "ocr.reading": { th: "กำลังอ่าน…", en: "Reading…" },
  "ocr.result": { th: "ข้อความที่ได้", en: "Text found" },
  "ocr.prepare": { th: "กำลังปรับความคมของรูป…", en: "Sharpening the image…" },
  "ocr.guess": { th: "กำลังเดาภาษาในรูป…", en: "Detecting the language in the image…" },
  "ocr.readingText": { th: "กำลังอ่านข้อความจากรูป…", en: "Reading text from the image…" },
  "ocr.again": { th: "กำลังอ่านอีกรอบเพื่อความแม่น…", en: "Reading again for accuracy…" },
  "ocr.canvas": { th: "ไม่สามารถเตรียมรูปสำหรับ OCR ได้", en: "Couldn’t prepare the image for OCR" },
  "ocr.core": { th: "กำลังโหลดตัวอ่านอักษร…", en: "Loading the text reader…" },
  "ocr.init": { th: "กำลังเตรียม OCR…", en: "Preparing OCR…" },
  "ocr.model": { th: "กำลังโหลดโมเดลภาษาชุดแม่นยำ (ครั้งแรกใช้เน็ต)…", en: "Loading the accurate language model (the first time uses the internet)…" },
  "ocr.modelReady": { th: "โหลดภาษาแล้ว", en: "Language loaded" },
  "ocr.api": { th: "กำลังเริ่มอ่าน…", en: "Starting to read…" },
  "imageMissing": { th: "รูป", en: "image" },
  "models.title": { th: "โมเดล AI", en: "AI models" },
  "models.lead": { th: "ตรวจสเปกเครื่องนี้ก่อนเปิดโมเดล โมเดลที่เครื่องไม่ไหวจะเปิดไม่ได้", en: "This computer is checked before a model can be turned on. Models that are too heavy stay off." },
  "models.recheck": { th: "ตรวจสเปกอีกครั้ง", en: "Check specs again" },
  "models.checking": { th: "กำลังตรวจสเปก…", en: "Checking specs…" },
  "models.specRam": { th: "RAM {ram} GB", en: "RAM {ram} GB" },
  "models.specFree": { th: "ว่าง {ram} GB", en: "{ram} GB free" },
  "models.specCpu": { th: "CPU {cores} แกน", en: "{cores} CPU cores" },
  "models.specFail": { th: "อ่านสเปกเครื่องไม่สำเร็จ", en: "Couldn’t read this computer’s specs" },
  "models.needOllama": { th: "ต้องเปิดแอป Ollama ก่อนจึงติดตั้งหรือใช้งานโมเดลได้", en: "Open the Ollama app before installing or using a model" },
  "models.openGuide": { th: "ดูวิธีติดตั้ง Ollama", en: "How to install Ollama" },
  "models.chat": { th: "โมเดลคุย", en: "Chat models" },
  "models.embed": { th: "โมเดลค้นหา", en: "Search models" },
  "models.needRam": { th: "ต้องการ RAM {ram} GB+", en: "Needs {ram} GB+ RAM" },
  "models.size": { th: "ขนาดประมาณ {size} GB", en: "About {size} GB" },
  "models.installed": { th: "มีในเครื่องแล้ว", en: "Installed" },
  "models.missing": { th: "ยังไม่ได้ติดตั้ง", en: "Not installed" },
  "models.active": { th: "กำลังใช้", en: "In use" },
  "models.verdict.ok": { th: "ไหว", en: "OK" },
  "models.verdict.tight": { th: "ตึง", en: "Tight" },
  "models.verdict.no": { th: "ไม่ไหว", en: "Too heavy" },
  "models.verdict.unknown": { th: "ไม่ทราบ", en: "Unknown" },
  "models.use": { th: "ใช้งาน", en: "Use" },
  "models.installUse": { th: "ติดตั้งแล้วใช้งาน", en: "Install and use" },
  "models.installing": { th: "กำลังติดตั้ง… อาจใช้เวลาหลายนาที", en: "Installing… this can take several minutes" },
  "models.using": { th: "กำลังตั้งค่า…", en: "Switching…" },
  "models.blocked": { th: "เปิดไม่ได้จนกว่าเครื่องจะไหว", en: "Can’t turn on until this computer can run it" },
  "models.reason.ok": { th: "เครื่องนี้ไหว (RAM {ram} GB / ต้องการ {need} GB)", en: "This computer can run it (RAM {ram} GB / needs {need} GB)" },
  "models.reason.tight": { th: "RAM {ram} GB อยู่ในเกณฑ์ต่ำสุด ({need} GB) ใช้งานได้แต่อาจตึง", en: "RAM {ram} GB is at the minimum ({need} GB). It can run, but it may be tight." },
  "models.reason.no": { th: "RAM เครื่อง {ram} GB ไม่พอ โมเดลนี้ควรมีอย่างน้อย {need} GB", en: "This computer’s RAM ({ram} GB) is not enough. This model needs at least {need} GB." },
  "models.reason.unknown": { th: "ตรวจสเปกเครื่องไม่สำเร็จ เปิดใช้งานได้แต่ควรดู RAM เอง", en: "Specs could not be read. You can turn it on, but check RAM yourself." },
  "models.tightConfirm": { th: "เครื่องนี้อยู่ในเกณฑ์ตึง อาจหน่วงหรือสลับ RAM ต้องการใช้งานโมเดลนี้หรือไม่?", en: "This computer is close to the limit. The model may run slowly. Use it anyway?" },
  "models.empty": { th: "ยังไม่มีรายการโมเดล", en: "No models to show yet" },
  "model.llama3.2:1b.desc": { th: "เบาที่สุด เครื่อง RAM น้อยใช้เริ่มต้นได้", en: "Lightest option. Fine for computers with little RAM." },
  "model.llama3.2:3b.desc": { th: "สมดุลความเร็วกับคุณภาพ สำหรับ RAM 8 GB", en: "A balance of speed and quality for 8 GB RAM." },
  "model.qwen2.5:3b.desc": { th: "ชุดที่แนะนำ ตอบไทยได้ดี ใช้ RAM ประมาณ 6–8 GB", en: "Recommended. Handles Thai well. About 6–8 GB RAM." },
  "model.phi3:mini.desc": { th: "โมเดลเล็กของ Microsoft ตอบกระชับ", en: "A small Microsoft model with concise replies." },
  "model.gemma2:2b.desc": { th: "โมเดลเล็กของ Google ใช้ RAM น้อย", en: "A small Google model that uses little RAM." },
  "model.qwen2.5:7b.desc": { th: "ละเอียดขึ้น ควรมี RAM 16 GB", en: "More detailed. 16 GB RAM is recommended." },
  "model.llama3.1:8b.desc": { th: "คุณภาพสูง เครื่อง RAM 16 GB ขึ้นไป", en: "Higher quality. 16 GB RAM or more." },
  "model.mistral:7b.desc": { th: "เก่งภาษาอังกฤษและงานทั่วไป", en: "Strong at English and general work." },
  "model.nomic-embed-text.desc": { th: "ช่วยค้นโน้ตในคลังให้แม่นขึ้น ไม่ใช่โมเดลคุย", en: "Makes library search sharper. This is not a chat model." },
  "ollama.title": { th: "ติดตั้ง Ollama", en: "Install Ollama" },
  "ollama.lead": { th: "Ollama คือโปรแกรมที่รันโมเดล AI บนเครื่องนี้ ไม่บังคับถ้ายังไม่ใช้แชท", en: "Ollama is the program that runs AI models on this computer. Skip it if you are not using chat." },
  "ollama.recheck": { th: "ตรวจการเชื่อมต่ออีกครั้ง", en: "Check connection again" },
  "ollama.checking": { th: "กำลังตรวจ…", en: "Checking…" },
  "ollama.openSite": { th: "เปิดเว็บ Ollama", en: "Open ollama.com" },
  "ollama.goModels": { th: "ไปเลือกโมเดล", en: "Choose a model" },
  "ollama.readyHint": { th: "เชื่อมได้แล้ว ต่อไปเลือกโมเดลที่แท็บโมเดล AI", en: "Connected. Next, pick a model on the AI Model tab." },
  "ollama.needHint": { th: "ยังเชื่อมไม่ได้ — ติดตั้งแล้วเปิดแอป Ollama ทิ้งไว้ แล้วกดตรวจอีกครั้ง", en: "Not connected yet — install Ollama, leave the app open, then check again." },
  "ollama.steps": { th: "ขั้นตอน", en: "Steps" },
  "ollama.step1Title": { th: "ดาวน์โหลดตัวติดตั้ง", en: "Download the installer" },
  "ollama.step1Body": { th: "เปิดเว็บ ollama.com แล้วเลือกตัวติดตั้งของ Windows หรือ Mac", en: "Open ollama.com and download the installer for Windows or Mac." },
  "ollama.step2Title": { th: "ติดตั้งโปรแกรม", en: "Install the program" },
  "ollama.step2Body": { th: "รันตัวติดตั้งจนเสร็จ ไม่ต้องสมัครบัญชี และไม่ต้องใส่บัตรเครดิต", en: "Run the installer until it finishes. No account or credit card is needed." },
  "ollama.step3Title": { th: "เปิดแอป Ollama ทิ้งไว้", en: "Leave the Ollama app open" },
  "ollama.step3Body": { th: "อย่าปิดตอนจะใช้แชท AI ไอคอนจะอยู่ที่ถาดระบบมุมล่างขวา (Windows) หรือแถบเมนูด้านบน (Mac)", en: "Keep it open while you use AI Chat. The icon sits in the system tray (Windows) or the menu bar (Mac)." },
  "ollama.step4Title": { th: "กลับมาตรวจการเชื่อมต่อ", en: "Come back and check the connection" },
  "ollama.step4Body": { th: "กดตรวจอีกครั้ง แอปจะลองคุยกับ Ollama ที่พอร์ต 11434 บนเครื่องนี้", en: "Check again. The app talks to Ollama at port 11434 on this computer." },
  "ollama.step5Title": { th: "เลือกโมเดลที่เครื่องไหว", en: "Pick a model this computer can run" },
  "ollama.step5Body": { th: "ไปที่แท็บโมเดล AI แอปจะตรวจ RAM ก่อน โมเดลที่เครื่องไม่ไหวจะเปิดไม่ได้", en: "Open the AI Model tab. The app checks RAM first. Models that are too heavy stay off." },
  "ollama.os": { th: "ตามระบบปฏิบัติการ", en: "By operating system" },
  "ollama.windows": { th: "Windows", en: "Windows" },
  "ollama.windowsBody": { th: "ดาวน์โหลดไฟล์ .exe จากเว็บ ติดตั้งแล้วเปิดแอป Ollama จากเมนู Start", en: "Download the .exe from the website, install it, then open Ollama from the Start menu." },
  "ollama.mac": { th: "macOS", en: "macOS" },
  "ollama.macBody": { th: "ดาวน์โหลดแอป ลากลง Applications แล้วเปิด Ollama ค้างไว้", en: "Download the app, drag it to Applications, then leave Ollama running." },
  "ollama.linux": { th: "Linux", en: "Linux" },
  "ollama.linuxBody": { th: "ทำตามคำสั่งติดตั้งบนเว็บ Ollama แล้วตรวจว่าบริการทำงานที่พอร์ต 11434", en: "Follow the install command on the Ollama website, then confirm the service is on port 11434." },
  "ollama.noteFree": { th: "Ollama ไม่คิดค่า token — รันในเครื่อง ใช้ RAM และ CPU ของเครื่องนี้", en: "Ollama does not charge per token. It runs on this computer and uses this computer’s RAM and CPU." },
  "ollama.noteLocal": { th: "ข้อความที่ส่งให้โมเดลไม่ได้ออกไป ChatGPT หรือคลาวด์ ครั้งแรกที่ติดตั้งโมเดลต้องใช้อินเทอร์เน็ต", en: "Text sent to the model does not go to ChatGPT or a cloud API. The first model download needs the internet." },
  "ollama.noteOptional": { th: "ไม่มี Ollama ก็อ่าน เขียน ค้นหา และแนบรูปในคลังได้ตามปกติ", en: "Without Ollama you can still read, write, search, and attach images in the library." },
} as const;

export type MsgKey = keyof typeof STRINGS;

const STORAGE_KEY = "noted-lang";

function readLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "en" || saved === "th") return saved;
  } catch {
    /* keep the default */
  }
  return "th";
}

let currentLang: Lang = readLang();
const listeners = new Set<(lang: Lang) => void>();

if (typeof document !== "undefined") {
  document.documentElement.lang = currentLang;
}

export function getLang(): Lang {
  return currentLang;
}

export function setLang(lang: Lang) {
  if (lang === currentLang) return;
  currentLang = lang;
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    /* the choice still applies for this session */
  }
  document.documentElement.lang = lang;
  listeners.forEach((listener) => listener(lang));
}

export function subscribeLang(listener: (lang: Lang) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function fill(template: string, vars?: Record<string, string | number>) {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    vars[key] === undefined ? `{${key}}` : String(vars[key]),
  );
}

export function translate(key: MsgKey, vars?: Record<string, string | number>) {
  return fill(STRINGS[key][currentLang], vars);
}

export function tryTranslate(key: string, vars?: Record<string, string | number>) {
  if (!(key in STRINGS)) return null;
  return translate(key as MsgKey, vars);
}

export function useI18n() {
  const [lang, setLangState] = useState(getLang);
  useEffect(() => subscribeLang(setLangState), []);
  return { lang, setLang, t: translate };
}

export function LanguageSwitch({ className = "" }: { className?: string }) {
  const { lang, t } = useI18n();
  return (
    <div className={`lang-switch${className ? ` ${className}` : ""}`} role="group" aria-label={t("lang.switch")}>
      <button type="button" className={lang === "th" ? "on" : ""} aria-pressed={lang === "th"} onClick={() => setLang("th")}>
        ไทย
      </button>
      <button type="button" className={lang === "en" ? "on" : ""} aria-pressed={lang === "en"} onClick={() => setLang("en")}>
        EN
      </button>
    </div>
  );
}

export function roleName(role: string, kind: "short" | "long" = "long") {
  if (role === "admin") return translate(kind === "short" ? "role.adminShort" : "role.admin");
  if (role === "agent") return translate("role.agent");
  return role;
}

const BACKEND: { th: string; en: string }[] = [
  ["ยังเชื่อม Ollama ไม่ได้ — ติดตั้งแล้วเปิดแอป Ollama ทิ้งไว้ (พอร์ต 11434)", "Can’t reach Ollama — install it and leave the Ollama app open (port 11434)"],
  ["Ollama ตอบกลับมาแต่ อ่านรายการโมเดลไม่สำเร็จ", "Ollama replied, but the model list could not be read"],
  ["เจอ Ollama แล้ว แต่ยังไม่มีโมเดลคุย — ไปที่แท็บ โมเดล AI เพื่อติดตั้ง", "Ollama is running, but there is no chat model yet — open the AI Model tab to install one"],
  ["ติดตั้งโมเดลไม่สำเร็จ", "Couldn’t install the model"],
  ["ตั้งโมเดลแล้ว", "The model is now selected"],
  ["ติดตั้งโมเดลแล้ว", "The model is installed"],
  ["เครื่องนี้ RAM ไม่พอสำหรับโมเดลนี้", "This computer does not have enough RAM for that model"],
  ["มีโมเดลคุยแล้ว ค้นแบบ AI จะแม่นขึ้นถ้า `ollama pull nomic-embed-text`", "A chat model is ready. AI search is sharper after `ollama pull nomic-embed-text`"],
  ["Ollama พร้อมใช้งาน", "Ollama is ready"],
  ["พิมพ์คำถามก่อน", "Type a question first"],
  ["ชื่อผู้ใช้ต้องยาว 3–32 ตัวอักษร", "Username must be 3–32 characters"],
  ["ชื่อผู้ใช้ใช้ได้เฉพาะ a-z, 0-9, _ และ -", "Username can use only a-z, 0-9, _ and -"],
  ["รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร", "Password must be at least 6 characters"],
  ["บทบาทไม่ถูกต้อง", "The role is invalid"],
  ["บัญชีนี้ถูกปิดใช้งาน", "This account is disabled"],
  ["เฉพาะผู้ดูแลระบบเท่านั้น", "Administrators only"],
  ["มีผู้ดูแลระบบแล้ว", "An administrator already exists"],
  ["กรอกชื่อที่แสดง", "Enter a display name"],
  ["ยังไม่มีบัญชี ตั้งค่าผู้ดูแลระบบก่อน", "There is no account yet. Create an administrator first."],
  ["ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง", "The username or password is incorrect"],
  ["ชื่อผู้ใช้นี้มีแล้ว", "That username already exists"],
  ["ปิดบัญชีตัวเองไม่ได้", "You can’t disable your own account"],
  ["ต้องมีผู้ดูแลระบบที่ใช้งานได้อย่างน้อยหนึ่งคน", "At least one active administrator is required"],
  ["รหัสผ่านปัจจุบันไม่ถูกต้อง", "The current password is incorrect"],
  ["ไม่ใช่ไฟล์โปรไฟล์ของ Noted", "This is not a Noted profile file"],
  ["ไฟล์โปรไฟล์ไม่มีบัญชี", "The profile file has no accounts"],
  ["รหัสบัญชีในไฟล์ไม่ถูกต้อง", "An account id in the file is invalid"],
  ["มีรหัสบัญชีซ้ำในไฟล์", "The file contains a duplicate account id"],
  ["ปลายทางมีชื่อนี้อยู่แล้ว", "That name already exists at the destination"],
  ["ชื่อหมวดไม่ถูกต้อง", "The category name is invalid"],
  ["ไม่ระบุหมวดที่จะย้าย", "No category was chosen to move"],
  ["ย้ายหมวดเข้าตัวเองหรือหมวดย่อยไม่ได้", "A category can’t be moved into itself or into its own subcategory"],
  ["ไม่พบหมวดนี้", "That category was not found"],
  ["ไม่สามารถย้ายโฟลเดอร์คลังหลัก", "The library root folder can’t be moved"],
  ["ชื่อโน้ตว่างไม่ได้", "A note title can’t be empty"],
  ["ไม่พบโน้ตนี้", "That note was not found"],
  ["ไม่ระบุหมวดที่จะลบ", "No category was chosen to delete"],
  ["ไม่สามารถลบโฟลเดอร์คลังหลัก", "The library root folder can’t be deleted"],
  ["ไม่พบรายการในถังขยะ", "That trash item was not found"],
  ["ประเภทรายการไม่รู้จัก", "Unknown item type"],
  ["ไฟล์รูปว่าง", "The image file is empty"],
  ["รูปใหญ่เกิน 8MB", "The image is larger than 8MB"],
  ["พาธรูปไม่ถูกต้อง", "The image path is invalid"],
  ["พาธรูปอยู่นอกคลัง", "The image path is outside the library"],
  ["รูปใหญ่เกินกว่าจะแสดง", "The image is too large to display"],
  ["ไฟล์ในแพ็กเกจมีเส้นทางที่ไม่ปลอดภัย", "A file in the package has an unsafe path"],
  ["ไม่ใช่ไฟล์เนื้อหาของ Noted", "This is not a Noted content file"],
  ["เลือกไฟล์ .zip ของเนื้อหา หรือ .json ของโปรไฟล์", "Choose a content .zip or a profile .json"],
  ["เลือกชนิดไฟล์เป็น .md .html หรือ .doc", "Choose .md, .html, or .doc"],
  ["ไม่พบโน้ตที่จะส่งออก", "No note was found to export"],
  ["โน้ตนี้ยังไม่มีหัวข้อ", "This note has no title yet"],
  ["embedding ว่าง", "The embedding was empty"],
  ["คัดลอกไม่สำเร็จ", "Couldn’t copy"],
  ["รหัสผ่านไม่ตรงกัน", "The passwords do not match"],
  ["รหัสผ่านใหม่ไม่ตรงกัน", "The new passwords do not match"],
  ["เลือกบัญชีก่อน", "Choose an account first"],
  ["เลือกไฟล์ .json ของโปรไฟล์", "Choose a profile .json file"],
  ["สีหมวดต้องเป็นรหัส #RRGGBB", "Category color must be a #RRGGBB code"],
  ["ยังไม่ได้เข้าสู่ระบบ", "You are not signed in"],
  ["ไม่พบบัญชี", "That account was not found"],
  ["รหัสผ่านไม่ถูกต้อง", "The password is incorrect"],
  ["ข้อความยืนยันไม่ตรง", "The confirmation text does not match"],
  ["รายชื่อบัญชีเปลี่ยนไปแล้ว ปิดหน้าต่างนี้แล้วลองใหม่", "The list of accounts has changed. Close this window and try again."],
  ["เลือกบัญชีที่ใช้งานได้เพื่อรับสิทธิ์ผู้ดูแล", "Choose an active account to become the administrator"],
  ["ต้องกู้คืนผู้ดูแลระบบก่อน", "Restore an administrator first"],
  ["ไม่พบโน้ตนี้ หรือเจ้าของเลิกแชร์แล้ว", "That note was not found, or its owner stopped sharing it"],
  ["ไม่พบไฟล์รูป", "The image file was not found"],
  ["เลือกโฟลเดอร์คลังของโปรไฟล์อื่นไม่ได้", "You can’t choose another profile’s library folder"],
  ["มีบัญชีบนเครื่องนี้แล้ว ให้ผู้ดูแลเข้าสู่ระบบแล้วนำเข้าที่หน้าตั้งค่า", "This computer already has accounts. Ask an administrator to sign in and import from Settings."],
].map(([th, en]) => ({ th, en }));

const PATTERNS: { th: RegExp; en: RegExp; fill: (m: RegExpMatchArray, lang: Lang) => string }[] = [
  {
    th: /^ส่งออก “(.+)” เป็น \.(md|html|doc) แล้ว$/,
    en: /^Exported “(.+)” as \.(md|html|doc)$/,
    fill: (m, lang) => (lang === "th" ? `ส่งออก “${m[1]}” เป็น .${m[2]} แล้ว` : `Exported “${m[1]}” as .${m[2]}`),
  },
  {
    th: /^ส่งออกเนื้อหา (\d+) ไฟล์แล้ว$/,
    en: /^Exported (\d+) content files$/,
    fill: (m, lang) => (lang === "th" ? `ส่งออกเนื้อหา ${m[1]} ไฟล์แล้ว` : `Exported ${m[1]} content files`),
  },
  {
    th: /^ส่งออกโปรไฟล์ (\d+) บัญชีแล้ว$/,
    en: /^Exported (\d+) profiles$/,
    fill: (m, lang) => (lang === "th" ? `ส่งออกโปรไฟล์ ${m[1]} บัญชีแล้ว` : `Exported ${m[1]} profiles`),
  },
  {
    th: /^นำเข้าโปรไฟล์ (\d+) บัญชีแล้ว$/,
    en: /^Imported (\d+) profiles$/,
    fill: (m, lang) => (lang === "th" ? `นำเข้าโปรไฟล์ ${m[1]} บัญชีแล้ว` : `Imported ${m[1]} profiles`),
  },
  {
    th: /^นำเข้าโปรไฟล์ (\d+) บัญชีแล้ว ย้าย (\d+) บัญชีที่ไม่อยู่ในไฟล์ไปถังขยะ$/,
    en: /^Imported (\d+) profiles. Moved (\d+) accounts missing from the file to the trash.$/,
    fill: (m, lang) =>
      lang === "th"
        ? `นำเข้าโปรไฟล์ ${m[1]} บัญชีแล้ว ย้าย ${m[2]} บัญชีที่ไม่อยู่ในไฟล์ไปถังขยะ`
        : `Imported ${m[1]} profiles. Moved ${m[2]} accounts missing from the file to the trash.`,
  },
  {
    th: /^นำเข้าเนื้อหา (\d+) ไฟล์แล้ว ไฟล์ชื่อซ้ำถูกเขียนทับ$/,
    en: /^Imported (\d+) content files. Files with the same name were overwritten.$/,
    fill: (m, lang) =>
      lang === "th"
        ? `นำเข้าเนื้อหา ${m[1]} ไฟล์แล้ว ไฟล์ชื่อซ้ำถูกเขียนทับ`
        : `Imported ${m[1]} content files. Files with the same name were overwritten.`,
  },
  {
    th: /^ชื่อผู้ใช้ (.+) ซ้ำในไฟล์$/,
    en: /^Username (.+) is duplicated in the file$/,
    fill: (m, lang) => (lang === "th" ? `ชื่อผู้ใช้ ${m[1]} ซ้ำในไฟล์` : `Username ${m[1]} is duplicated in the file`),
  },
  {
    th: /^รหัสผ่านของ (.+) ไม่ใช่รูปแบบที่บันทึกไว้$/,
    en: /^The password for (.+) is not in the stored format$/,
    fill: (m, lang) =>
      lang === "th" ? `รหัสผ่านของ ${m[1]} ไม่ใช่รูปแบบที่บันทึกไว้` : `The password for ${m[1]} is not in the stored format`,
  },
  {
    th: /^บัญชี (.+) ไม่มีชื่อที่แสดง$/,
    en: /^Account (.+) has no display name$/,
    fill: (m, lang) => (lang === "th" ? `บัญชี ${m[1]} ไม่มีชื่อที่แสดง` : `Account ${m[1]} has no display name`),
  },
  {
    th: /^ติดตั้งโมเดล (.+) แล้ว$/,
    en: /^The model (.+) is installed$/,
    fill: (m, lang) => (lang === "th" ? `ติดตั้งโมเดล ${m[1]} แล้ว` : `Installed ${m[1]}`),
  },
  {
    th: /^ตั้งโมเดล (.+) แล้ว$/,
    en: /^The model (.+) is now selected$/,
    fill: (m, lang) => (lang === "th" ? `ตั้งโมเดล ${m[1]} แล้ว` : `Now using ${m[1]}`),
  },
  {
    th: /^ติดตั้งโมเดลไม่สำเร็จ: (.*)$/,
    en: /^Couldn’t install the model: (.*)$/,
    fill: (m, lang) => (lang === "th" ? `ติดตั้งโมเดลไม่สำเร็จ: ${m[1]}` : `Couldn’t install the model: ${m[1]}`),
  },
  {
    th: /^RAM เครื่อง (.+) GB ไม่พอ โมเดลนี้ควรมีอย่างน้อย (.+) GB$/,
    en: /^This computer’s RAM \((.+) GB\) is not enough. This model needs at least (.+) GB.$/,
    fill: (m, lang) =>
      lang === "th"
        ? `RAM เครื่อง ${m[1]} GB ไม่พอ โมเดลนี้ควรมีอย่างน้อย ${m[2]} GB`
        : `This computer’s RAM (${m[1]} GB) is not enough. This model needs at least ${m[2]} GB.`,
  },
  {
    th: /^คัดลอกรูปไม่สำเร็จ: (.*)$/,
    en: /^Couldn’t copy an image: (.*)$/,
    fill: (m, lang) => (lang === "th" ? `คัดลอกรูปไม่สำเร็จ: ${m[1]}` : `Couldn’t copy an image: ${m[1]}`),
  },
  {
    th: /^อ่านรูปไม่สำเร็จ: (.*)$/,
    en: /^Couldn’t read the image: (.*)$/,
    fill: (m, lang) => (lang === "th" ? `อ่านรูปไม่สำเร็จ: ${m[1]}` : `Couldn’t read the image: ${m[1]}`),
  },
];

export function localizeBackend(message: string) {
  const raw = message.replace(/^Error:\s*/i, "").trim();
  const exact = BACKEND.find((row) => row.th === raw || row.en === raw);
  if (exact) return exact[currentLang];
  for (const rule of PATTERNS) {
    const matched = raw.match(rule.th) ?? raw.match(rule.en);
    if (matched) return rule.fill(matched, currentLang);
  }
  return message;
}

const OCR_STATUS: Record<string, MsgKey> = {
  "loading tesseract core": "ocr.core",
  "initializing tesseract": "ocr.init",
  "loading language traineddata": "ocr.model",
  "loaded language traineddata": "ocr.modelReady",
  "initializing api": "ocr.api",
  "recognizing text": "ocr.readingText",
};

export function ocrStatusLabel(status: string) {
  const key = OCR_STATUS[status];
  return key ? translate(key) : status;
}
