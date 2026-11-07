import { useEffect, useState } from "react";

export type Lang = "th" | "en";

const STRINGS = {
  "lang.switch": { th: "ภาษา", en: "Language" },
  "nav.library": { th: "คลัง", en: "Library" },
  "nav.chat": { th: "แชท AI", en: "AI Chat" },
  "nav.models": { th: "โมเดล AI", en: "AI Model" },
  "nav.ollama": { th: "ติดตั้ง Ollama", en: "Install Ollama" },
  "nav.settings": { th: "ตั้งค่า", en: "Settings" },
  "search.placeholder": { th: "ค้นหาคู่มือ: keyword, โดเมน, error, แท็ก", en: "Search manuals: keyword, domain, error, tag" },
  "hint.chat": { th: "คุยกับคู่มือในเครื่อง · ไม่ส่งออกเน็ต", en: "Chat with manuals on this computer · nothing is sent online" },
  "hint.models": { th: "ตรวจสเปกเครื่องก่อนเปิดโมเดล · รันในเครื่องผ่าน Ollama", en: "Check this computer before turning a model on · runs locally through Ollama" },
  "hint.ollama": { th: "ติดตั้งครั้งเดียว แล้วเปิดแอป Ollama ทิ้งไว้ตอนใช้แชท", en: "Install once, then leave the Ollama app open when you chat" },
  "hint.settings": { th: "บัญชีและส่วนขยายบนเครื่องนี้", en: "Accounts and extensions on this computer" },
  "role.admin": { th: "ผู้ดูแลระบบ", en: "Administrator" },
  "role.agent": { th: "เจ้าหน้าที่", en: "Agent" },
  "role.adminShort": { th: "ผู้ดูแล", en: "Admin" },
  "accountSettings": { th: "ตั้งค่าบัญชี", en: "Account settings" },
  "logout": { th: "ออกจากระบบ", en: "Sign out" },
  "loadFail": { th: "โหลดไม่สำเร็จ: {error}", en: "Couldn’t load: {error}" },
  "loadingLib": { th: "กำลังเปิดคลังความรู้…", en: "Opening the library…" },
  "untitled": { th: "โพสต์ที่ยังไม่มีชื่อ", en: "Untitled post" },
  "copyFail": { th: "คัดลอกไม่สำเร็จ", en: "Couldn’t copy" },
  "allLibrary": { th: "คลังทั้งหมด", en: "Whole library" },
  "newPostHere": { th: "เขียนโพสต์ในหมวดนี้", en: "New post in this category" },
  "newPost": { th: "เขียนโพสต์ใหม่", en: "New post" },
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
  "dragHint": { th: "คลิกขวาที่หมวด · ลาก ⋮⋮ เพื่อย้าย", en: "Right-click a category · drag ⋮⋮ to move" },
  "all": { th: "ทั้งหมด", en: "All" },
  "trashOpenCount": { th: "เปิดถังขยะ ({count})", en: "Open trash ({count})" },
  "trashOpen": { th: "เปิดถังขยะ", en: "Open trash" },
  "side.create": { th: "สร้าง", en: "Create" },
  "side.this": { th: "หมวดนี้", en: "This category" },
  "side.post": { th: "โพสต์ใหม่", en: "New post" },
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
  "seed": { th: "ใส่ตัวอย่างคู่มือ", en: "Add sample manuals" },
  "chatModel": { th: "โมเดลคุย: {model}", en: "Chat model: {model}" },
  "sash.cats": { th: "ขยายแถบหมวดหมู่", en: "Resize the category pane" },
  "searchResults": { th: "ผลค้นหา ({count})", en: "Search results ({count})" },
  "posts": { th: "บทความ", en: "Posts" },
  "listHintSplit": { th: "คลิกเปิด · ⊞ หรือคลิกกลางเปิดอีกจอ · คลิกขวาเพื่อแก้ไข ส่งออก หรือลบ", en: "Click to open · ⊞ or middle-click opens the other pane · right-click to edit, export, or delete" },
  "listHint": { th: "คลิกเปิดบทความ · คลิกขวาเพื่อแก้ไข ส่งออก หรือลบ", en: "Click a post to open it · right-click to edit, export, or delete" },
  "emptyList": { th: "ยังไม่มีบทความในมุมนี้", en: "No posts in this view" },
  "dragMove": { th: "ลากไปวางที่หมวดซ้ายเพื่อย้าย", en: "Drag onto a category on the left to move" },
  "openBeside": { th: "เปิดด้านข้าง (จอสอง)", en: "Open beside this post" },
  "export": { th: "ส่งออก", en: "Export" },
  "exportNamed": { th: "ส่งออก {title}", en: "Export {title}" },
  "starTop": { th: "ติดดาวให้อยู่บนสุด", en: "Star to pin to the top" },
  "sash.list": { th: "ขยายแถบรายการบทความ", en: "Resize the post list" },
  "sash.split": { th: "ปรับขนาดจอซ้าย-ขวา", en: "Resize the two panes" },
  "trash.lead": { th: "รายการอยู่ในนี้ 7 วัน แล้วจะถูกลบถาวร — กู้คืนหรือเคลียร์ได้เอง", en: "Items stay here for 7 days, then they are deleted. Restore or empty the trash yourself." },
  "trash.empty": { th: "ถังขยะว่าง", en: "Trash is empty" },
  "restore": { th: "กู้คืน", en: "Restore" },
  "purge": { th: "ลบถาวร", en: "Delete forever" },
  "purgeMsg": { th: "ลบ “{title}” ออกจากถังขยะถาวร ย้อนกลับไม่ได้", en: "Delete “{title}” from the trash forever. This cannot be undone." },
  "kind.category": { th: "หมวด", en: "Category" },
  "kind.post": { th: "โพสต์", en: "Post" },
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
  "trash.moveNoteTitle": { th: "ย้ายโพสต์ไปถังขยะ", en: "Move post to trash" },
  "trash.moveNote": { th: "ย้าย “{title}” ไปถังขยะ กู้คืนได้ภายใน 7 วัน", en: "Move “{title}” to the trash. You can restore it within 7 days." },
  "trash.moveCatTitle": { th: "ย้ายหมวดไปถังขยะ", en: "Move category to trash" },
  "trash.moveCat": { th: "ย้ายหมวด “{name}” รวมโฟลเดอร์ย่อย บทความ {count} เรื่อง และรูปในโฟลเดอร์นี้ไปถังขยะ กู้คืนได้ภายใน 7 วัน", en: "Move “{name}”, its subfolders, {count} posts, and images in this folder to the trash. You can restore them within 7 days." },
  "rootVault": { th: "รากคลัง (ชั้นบนสุด)", en: "Library root (top level)" },
  "renameCat": { th: "เปลี่ยนชื่อหมวด", en: "Rename category" },
  "newName": { th: "ชื่อใหม่", en: "New name" },
  "saveName": { th: "บันทึกชื่อ", en: "Save name" },
  "moveCat": { th: "ย้ายหมวด", en: "Move category" },
  "moveUnder": { th: "ย้ายไปอยู่ภายใต้", en: "Move under" },
  "move": { th: "ย้าย", en: "Move" },
  "renamePost": { th: "เปลี่ยนชื่อโพสต์", en: "Rename post" },
  "movePost": { th: "ย้ายโพสต์", en: "Move post" },
  "moveToCat": { th: "ย้ายไปหมวด", en: "Move to category" },
  "export.title": { th: "ส่งออกโพสต์", en: "Export post" },
  "export.kind": { th: "ชนิดไฟล์", en: "File type" },
  "export.md": { th: "Markdown (.md)", en: "Markdown (.md)" },
  "export.mdHint": { th: "ไฟล์ต้นฉบับ พร้อมรูปที่แนบในโพสต์", en: "The source file, with images saved beside it" },
  "export.html": { th: "HTML (.html)", en: "HTML (.html)" },
  "export.htmlHint": { th: "เปิดในเบราว์เซอร์ รูปถูกฝังในไฟล์", en: "Opens in a browser, with images embedded" },
  "export.doc": { th: "Word (.doc)", en: "Word (.doc)" },
  "export.docHint": { th: "เปิดด้วย Microsoft Word หรือ LibreOffice", en: "Opens in Microsoft Word or LibreOffice" },
  "export.busy": { th: "กำลังส่งออก…", en: "Exporting…" },
  "export.pick": { th: "เลือกที่เก็บไฟล์", en: "Choose where to save" },
  "export.done": { th: "ส่งออก “{title}” เป็น .{ext} แล้ว", en: "Exported “{title}” as .{ext}" },
  "ok": { th: "ตกลง", en: "OK" },
  "caseTitle": { th: "หัวข้อเคส", en: "Case title" },
  "categoryField": { th: "หมวด (ซ้อนได้ เช่น Case/Invoice)", en: "Category (nested, for example Case/Invoice)" },
  "createTemplate": { th: "สร้างจากเทมเพลต Support", en: "Create from the support template" },
  "subcatTitle": { th: "เพิ่มหมวดย่อย", en: "New subcategory" },
  "catTitle": { th: "เพิ่มหมวดหมู่", en: "New category" },
  "subcatName": { th: "ชื่อหมวดย่อยภายใต้ {parent} เช่น Invoice หรือพิมพ์ทั้งเส้นทาง Case/Invoice", en: "Subcategory name under {parent}, such as Invoice, or a full path like Case/Invoice" },
  "catName": { th: "ชื่อหมวด เช่น Case หรือ Case/Invoice", en: "Category name, such as Case or Case/Invoice" },
  "create": { th: "สร้าง", en: "Create" },
  "pane.empty": { th: "ว่าง", en: "Empty" },
  "split": { th: "แยกจอ", en: "Split view" },
  "closePane": { th: "ปิดจอ", en: "Close pane" },
  "reader.empty": { th: "คลิกบทความทางซ้ายเพื่อเปิดที่จอนี้ หรือคลิกขวาที่นี่เพื่อสร้างโพสต์", en: "Click a post on the left to open it here, or right-click here to create one" },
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
  "insertArticle": { th: "แทรกในบทความ", en: "Insert into the post" },
  "fold": { th: "พับ", en: "Collapse" },
  "unfold": { th: "ขยาย", en: "Expand" },
  "dragCat": { th: "ลากเพื่อย้ายหมวด", en: "Drag to move the category" },
  "settings.lead": { th: "บัญชีในเครื่อง · ส่วนขยายเปิด-ปิดได้ต่อผู้ใช้", en: "Accounts stay on this computer · extensions can be turned on per user" },
  "tab.extensions": { th: "ส่วนขยาย", en: "Extensions" },
  "tab.account": { th: "บัญชี", en: "Account" },
  "tab.users": { th: "ผู้ใช้", en: "Users" },
  "ext.note": { th: "สวิตช์ด้านล่างมีผลกับบัญชีที่ล็อกอินอยู่ ชุดของเจ้าหน้าที่แต่ละคนตั้งได้ที่แท็บ ผู้ใช้", en: "The switches below apply to the signed-in account. Each agent’s set is chosen on the Users tab." },
  "transfer.title": { th: "นำเข้าและส่งออก", en: "Import and export" },
  "transfer.lead": { th: "ส่งออกคลังคู่มือหรือบัญชีบนเครื่องนี้ แล้วนำไฟล์เดิมกลับเข้ามาได้ เนื้อหาที่ชื่อซ้ำจะถูกเขียนทับ", en: "Export this computer’s manuals or accounts, then import that file later. Items with the same name are overwritten." },
  "transfer.contentBusy": { th: "กำลังส่งออก…", en: "Exporting…" },
  "transfer.content": { th: "ส่งออกเนื้อหา", en: "Export content" },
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
  "ext.chat-ai.desc": { th: "แท็บคุยกับโมเดลในเครื่อง (Ollama) จากคลังคู่มือ", en: "A tab to talk to a local model (Ollama) using the manual library" },
  "ext.ocr.name": { th: "อ่านข้อความจากรูป", en: "Read text from images" },
  "ext.ocr.desc": { th: "OCR ในเครื่อง สำหรับบทความและแชท", en: "On-device OCR for posts and chat" },
  "ext.seed-examples.name": { th: "ตัวอย่างคู่มือ", en: "Sample manuals" },
  "ext.seed-examples.desc": { th: "ปุ่มเติมเคสตัวอย่างลงคลัง (ผู้ดูแลระบบ)", en: "A button that adds sample cases to the library (administrators)" },
  "ext.split-view.name": { th: "จอสอง", en: "Split view" },
  "ext.split-view.desc": { th: "เปิดบทความคู่กันและปุ่มแยกจอ", en: "Open two posts side by side, with a split button" },
  "ext.autosave.name": { th: "Auto Save", en: "Auto Save" },
  "ext.autosave.desc": { th: "บันทึกบทความอัตโนมัติขณะแก้ไข", en: "Save a post automatically while you edit" },
  "ext.theme-dark.name": { th: "โหมดมืด", en: "Dark mode" },
  "ext.theme-dark.desc": { th: "ธีมมืดทั้งแอป", en: "A dark theme for the whole app" },
  "landing.title": { th: "คู่มือซัพพอร์ตบนเครื่องคุณ", en: "Support manuals on your computer" },
  "landing.lead": { th: "อ่าน เขียน และค้นหาวิธีแก้เคสได้ในแอปเดียว ไฟล์อยู่บนเครื่อง ไม่ถูกส่งขึ้นอินเทอร์เน็ต", en: "Read, write, and search case fixes in one app. Files stay on this computer and are not uploaded." },
  "landing.start": { th: "เริ่มจากโปรไฟล์บนเครื่องนี้", en: "Start with a profile on this computer" },
  "landing.search": { th: "ค้นหาคู่มือ", en: "Search manuals" },
  "landing.searchHint": { th: "หาโพสต์จากคำที่เจอในเคสจริง", en: "Find a post from words in a real case" },
  "landing.write": { th: "เขียนและแนบรูป", en: "Write and attach images" },
  "landing.writeHint": { th: "บันทึกวิธีแก้ไว้ใช้ครั้งถัดไป", en: "Save the fix for the next time" },
  "landing.ask": { th: "ถามในเครื่อง", en: "Ask on this computer" },
  "landing.askHint": { th: "ใช้ AI ผ่าน Ollama เมื่อเปิดส่วนขยายไว้", en: "Use AI through Ollama when that extension is on" },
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
  "profile.deleteTitle": { th: "ย้ายโปรไฟล์ไปถังขยะ", en: "Move profile to trash" },
  "profile.deleteLead": { th: "ย้าย “{name}” ไปถังขยะ กู้คืนได้ภายใน 7 วัน ต้องมีผู้ดูแลอย่างน้อยหนึ่งบัญชีที่ใช้งานได้", en: "Move “{name}” to the trash. You can restore it within 7 days. At least one active administrator must remain." },
  "profile.deleteConfirm": { th: "ย้ายไปถังขยะ", en: "Move to trash" },
  "profile.trash": { th: "ถังขยะโปรไฟล์", en: "Profile trash" },
  "profile.trashCount": { th: "ถังขยะโปรไฟล์ ({count})", en: "Profile trash ({count})" },
  "profile.trashLead": { th: "โปรไฟล์อยู่ในนี้ 7 วัน แล้วจะถูกลบถาวร — กู้คืนหรือเคลียร์ได้เอง", en: "Profiles stay here for 7 days, then they are deleted. Restore or empty the trash yourself." },
  "profile.trashEmpty": { th: "ถังขยะโปรไฟล์ว่าง", en: "Profile trash is empty" },
  "profile.clearTrash": { th: "เคลียร์ถังขยะโปรไฟล์", en: "Empty profile trash" },
  "profile.clearTrashMsg": { th: "ลบโปรไฟล์ในถังขยะทั้งหมดถาวร ย้อนกลับไม่ได้", en: "Delete every profile in the trash forever. This cannot be undone." },
  "profile.purgeMsg": { th: "ลบ “{name}” ออกจากถังขยะถาวร ย้อนกลับไม่ได้", en: "Delete “{name}” from the trash forever. This cannot be undone." },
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
  "chat.relatedCount": { th: "{count} บทความ", en: "{count} posts" },
  "chat.none": { th: "ยังไม่เจอในคลัง", en: "Nothing matched in the library" },
  "chat.emptyAnswer": { th: "(ไม่มีข้อความตอบกลับ)", en: "(No reply text)" },
  "chat.sendFail": { th: "ส่งไม่สำเร็จ: {error}", en: "Couldn’t send: {error}" },
  "chat.title": { th: "แชทกับคลังความรู้", en: "Chat with the library" },
  "chat.lead": { th: "คุยต่อเนื่องได้ แนบรูปหรือไฟล์ข้อความเพื่อถามได้ (ไม่บันทึกลงคลัง)", en: "Keep the conversation going. Attach an image or a text file to ask about it (it is not saved to the library)." },
  "chat.noModel": { th: "· ยังไม่มีโมเดลคุย", en: "· no chat model yet" },
  "chat.openGuide": { th: "ดูวิธีติดตั้ง Ollama", en: "How to install Ollama" },
  "chat.needOllama": { th: "ยังเชื่อม Ollama ไม่ได้ ติดตั้งแล้วเปิดแอปทิ้งไว้ก่อนจึงจะคุยกับโมเดลได้", en: "Ollama isn’t connected. Install it and leave the app open before chatting with a model." },
  "chat.new": { th: "เริ่มแชทใหม่", en: "New chat" },
  "chat.empty": { th: "พิมพ์เคส หรือวาง screenshot / ลากไฟล์ log มาถามได้เลย", en: "Type a case, paste a screenshot, or drop a log file to ask" },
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
  "attach.prompt": { th: "ลูกค้าส่งหลักฐานมา ช่วยดูจากไฟล์แนบแล้วเทียบกับคลังความรู้", en: "The customer sent evidence. Look at the attached files and compare them with the manual library." },
  "attach.section": { th: "ไฟล์แนบสำหรับคำถามนี้ (ไม่ได้บันทึกลงคลัง):", en: "Files attached to this question (not saved to the library):" },
  "attach.clipped": { th: "…(ตัดแล้ว เหลือ {count} ตัวอักษรแรก)", en: "…(trimmed to the first {count} characters)" },
  "ocr.onlyImage": { th: "เลือกได้เฉพาะไฟล์รูป", en: "Only image files can be used" },
  "ocr.none": { th: "อ่านข้อความจากรูปไม่เจอ ลองครอบเฉพาะส่วนที่มีตัวอักษร หรือเลือกภาษาให้ตรง", en: "No text was found. Crop to the letters, or choose the language that matches the image." },
  "ocr.done": { th: "อ่านเสร็จแล้ว · ความมั่นใจประมาณ {conf}% — รูปไม่ได้ถูกบันทึกลงคลัง", en: "Finished · confidence about {conf}% — the image was not saved to the library" },
  "ocr.low": { th: " · ถ้าเพี้ยน ให้ครอบรูปให้แคบลงหรือเปลี่ยนภาษา", en: " · If it looks wrong, crop tighter or change the language" },
  "ocr.fail": { th: "อ่านไม่สำเร็จ: {error} — ครั้งแรกต้องโหลดไฟล์ภาษา (ใช้อินเทอร์เน็ต) ไม่ต้องติดตั้งโมเดล AI เพิ่ม", en: "Couldn’t read the image: {error} — the first run downloads language files (internet required). No extra AI model is needed." },
  "ocr.lead": { th: "วาง screenshot, ลากรูปมาวาง หรือเลือกไฟล์ — อ่านในเครื่อง ไม่บันทึกรูป ครอบเฉพาะข้อความจะแม่นกว่าทั้งจอ", en: "Paste a screenshot, drop an image, or choose a file. Reading happens on this computer and the image is not saved. Cropping to the text is more accurate than a full screen." },
  "ocr.lang": { th: "ภาษาในรูป", en: "Language in the image" },
  "ocr.auto": { th: "เดาให้อัตโนมัติ", en: "Detect automatically" },
  "ocr.both": { th: "ไทย + อังกฤษ", en: "Thai + English" },
  "ocr.eng": { th: "อังกฤษอย่างเดียว (error log / คำสั่ง)", en: "English only (error logs / commands)" },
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
  "model.nomic-embed-text.desc": { th: "ช่วยค้นบทความในคลังให้แม่นขึ้น ไม่ใช่โมเดลคุย", en: "Makes library search sharper. This is not a chat model." },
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

const STORAGE_KEY = "skb-lang";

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
  ["บทบาทต้องเป็น admin หรือ agent", "Role must be admin or agent"],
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
  ["ไม่ใช่ไฟล์โปรไฟล์ของ SupportKB", "This is not a SupportKB profile file"],
  ["ไฟล์โปรไฟล์ไม่มีบัญชี", "The profile file has no accounts"],
  ["รหัสบัญชีในไฟล์ไม่ถูกต้อง", "An account id in the file is invalid"],
  ["มีรหัสบัญชีซ้ำในไฟล์", "The file contains a duplicate account id"],
  ["ปลายทางมีชื่อนี้อยู่แล้ว", "That name already exists at the destination"],
  ["ชื่อหมวดไม่ถูกต้อง", "The category name is invalid"],
  ["ไม่ระบุหมวดที่จะย้าย", "No category was chosen to move"],
  ["ย้ายหมวดเข้าตัวเองหรือหมวดย่อยไม่ได้", "A category can’t be moved into itself or into its own subcategory"],
  ["ไม่พบหมวดนี้", "That category was not found"],
  ["ไม่สามารถย้ายโฟลเดอร์คลังหลัก", "The library root folder can’t be moved"],
  ["ชื่อโพสต์ว่างไม่ได้", "A post title can’t be empty"],
  ["ไม่พบบทความนี้", "That post was not found"],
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
  ["ไม่ใช่ไฟล์เนื้อหาของ SupportKB", "This is not a SupportKB content file"],
  ["เลือกไฟล์ .zip ของเนื้อหา หรือ .json ของโปรไฟล์", "Choose a content .zip or a profile .json"],
  ["เลือกชนิดไฟล์เป็น .md .html หรือ .doc", "Choose .md, .html, or .doc"],
  ["ไม่พบโพสต์ที่จะส่งออก", "No post was found to export"],
  ["โพสต์นี้ยังไม่มีหัวข้อ", "This post has no title yet"],
  ["embedding ว่าง", "The embedding was empty"],
  ["คัดลอกไม่สำเร็จ", "Couldn’t copy"],
  ["รหัสผ่านไม่ตรงกัน", "The passwords do not match"],
  ["รหัสผ่านใหม่ไม่ตรงกัน", "The new passwords do not match"],
  ["เลือกบัญชีก่อน", "Choose an account first"],
  ["เลือกไฟล์ .json ของโปรไฟล์", "Choose a profile .json file"],
  ["สีหมวดต้องเป็นรหัส #RRGGBB", "Category color must be a #RRGGBB code"],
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
