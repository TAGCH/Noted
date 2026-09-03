# SupportKB

โปรแกรม Desktop สำหรับคู่มือ Technical Support (Domain, DNS, Email, SSL, Hosting, WordPress)

ใช้แทนสมุดจดเคส: อ่านได้ ค้นหาได้ เขียนโพสต์ใหม่ได้ แนบรูปได้ และถามเคสด้วย AI **ในเครื่อง** ผ่าน Ollama  
ข้อมูลเป็นไฟล์ Markdown บนเครื่องคุณ ไม่ต้องมีเว็บเซิร์ฟเวอร์ ไม่ต้องเปิดเบราว์เซอร์เอง

คลังความรู้ค่าเริ่มต้น: โฟลเดอร์ `SupportKB` ใน Documents ของผู้ใช้  
ตัวอย่างบน Mac: `~/Documents/SupportKB`  
ตัวอย่างบน Windows: `C:\Users\<ชื่อ>\Documents\SupportKB`

---

## สารบัญ

1. [ความต้องการของระบบ](#ความต้องการของระบบ)
2. [ติดตั้งเครื่องมือ (macOS)](#ติดตั้งเครื่องมือ-macos)
3. [ติดตั้งเครื่องมือ (Windows)](#ติดตั้งเครื่องมือ-windows)
4. [ติดตั้งและรัน SupportKB](#ติดตั้งและรัน-supportkb)
5. [สร้างไฟล์ติดตั้ง (.app / .exe)](#สร้างไฟล์ติดตั้ง)
6. [ติดตั้ง Ollama (ไม่บังคับ)](#ติดตั้ง-ollama-ไม่บังคับ)
7. [วิธีใช้งานแอป](#วิธีใช้งานแอป)
8. [โครงสร้างข้อมูล](#โครงสร้างข้อมูล)
9. [ความเป็นส่วนตัว](#ความเป็นส่วนตัว)
10. [แก้ปัญหาที่พบบ่อย](#แก้ปัญหาที่พบบ่อย)

---

## ความต้องการของระบบ

| รายการ | จำเป็น? | เวอร์ชันที่แนะนำ | ใช้ทำอะไร |
|---|---|---|---|
| ระบบปฏิบัติการ | ใช่ | macOS 12+ หรือ Windows 10/11 | รันแอป Desktop |
| [Node.js](https://nodejs.org/) | ใช่ (ตอนพัฒนา/build) | **20 LTS ขึ้นไป** (มี `npm`) | ติดตั้งแพ็กเกจและรัน UI |
| [Rust](https://rustup.rs/) | ใช่ (ตอนพัฒนา/build) | stable (มี `rustc` และ `cargo`) | คอมไพล์ตัวแอป Tauri |
| เครื่องมือคอมไพล์ของ OS | ใช่ | ดูตารางด้านล่าง | ให้ Rust สร้างโปรแกรมได้ |
| [Ollama](https://ollama.com/) | ไม่บังคับ | เวอร์ชันล่าสุด | AI ถามเคสในเครื่อง |

เครื่องมือคอมไพล์:

- **macOS:** Xcode Command Line Tools
- **Windows:** Visual Studio Build Tools (workload *Desktop development with C++*) และ WebView2 (Windows 11 มักมีอยู่แล้ว)

ฮาร์ดแวร์โดยประมาณ:

- ใช้แอปอ่าน/เขียน/ค้นหา: เครื่องทั่วไปพอ
- ใช้ AI ด้วย Ollama: Mac M1 RAM 8 GB แนะนำโมเดลเบา `qwen2.5:3b` ไม่แนะนำ 7B เป็นค่าเริ่มต้น

ไม่ต้องติดตั้ง: Python, Docker, MySQL, เว็บเซิร์ฟเวอร์

---

## ติดตั้งเครื่องมือ (macOS)

ทำตามลำดับนี้ครั้งเดียวต่อเครื่อง

### 1) Xcode Command Line Tools

เปิด Terminal แล้วรัน:

```bash
xcode-select --install
```

รอจนหน้าต่างติดตั้งเสร็จ

### 2) Node.js

1. เปิด [https://nodejs.org](https://nodejs.org)
2. ดาวน์โหลดตัว **LTS** สำหรับ macOS แล้วติดตั้ง
3. ปิด Terminal แล้วเปิดใหม่ แล้วเช็ค:

```bash
node -v
npm -v
```

ต้องเห็นเลขเวอร์ชัน เช่น `v20` หรือ `v22` / `v24`

ถ้าพิมพ์ `npm` แล้วยังไม่เจอ ให้ปิด Terminal (และ Cursor) แล้วเปิดใหม่

### 3) Rust

```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
```

กด Enter เพื่อติดตั้งแบบมาตรฐาน จากนั้นโหลด PATH:

```bash
source "$HOME/.cargo/env"
rustc --version
cargo --version
```

ถ้า Terminal ใน Cursor ยังหา `cargo` ไม่เจอ ให้รัน `source "$HOME/.cargo/env"` ในหน้าต่างนั้น หรือปิดแล้วเปิด Terminal ใหม่  
สคริปต์ `npm run tauri` ของโปรเจกต์นี้จะเติม `~/.cargo/bin` ให้อัตโนมัติ

---

## ติดตั้งเครื่องมือ (Windows)

ใช้ **PowerShell** หรือ **Command Prompt** ที่เปิดใหม่หลังติดตั้งแต่ละตัว

### 1) Visual Studio Build Tools

1. ดาวน์โหลด [Visual Studio Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/)
2. ติดตั้ง workload **Desktop development with C++**
3. รีสตาร์ทเครื่องถ้าตัวติดตั้งแนะนำ

### 2) Node.js

1. เปิด [https://nodejs.org](https://nodejs.org)
2. ดาวน์โหลดตัว **LTS** สำหรับ Windows (`.msi`) ติดตั้งแบบ Next จนจบ
3. เปิด Terminal ใหม่:

```powershell
node -v
npm -v
```

### 3) Rust

1. เปิด [https://rustup.rs](https://rustup.rs) ดาวน์โหลด `rustup-init.exe`
2. รันแล้วเลือกติดตั้งมาตรฐาน
3. เปิด Terminal ใหม่:

```powershell
rustc --version
cargo --version
```

### 4) WebView2

Windows 11 มักมีอยู่แล้ว  
ถ้า build/รันแล้วฟ้องเรื่อง WebView2 ให้ติดตั้ง [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)

---

## ติดตั้งและรัน SupportKB

ต้องทำบนเครื่องที่จะรันโค้ด (มี Node + Rust ครบ)

```bash
cd Document_Project
npm install
npm run tauri dev
```

บน Windows ใน PowerShell คำสั่งเดียวกัน:

```powershell
cd Document_Project
npm install
npm run tauri dev
```

ครั้งแรกจะคอมไพล์ Rust นาน (หลายนาที) จากนั้นจะขึ้นหน้าต่าง **SupportKB**

ไม่ต้อง `tauri build` ทุกวันตอนจดคู่มือ — ใช้ `npm run tauri dev` พอ  
ครั้งถัดไปมักเร็วขึ้นเพราะไม่คอมไพล์ทั้งหมดใหม่

แก้โค้ดฝั่งหน้าจอ (`src/`) ตอน dev เปิดอยู่ มักรีเฟรชเอง  
แก้โค้ด Rust (`src-tauri/`) จะคอมไพล์ใหม่ให้

---

## สร้างไฟล์ติดตั้ง

เมื่ออยากได้โปรแกรมเปิดจาก Dock / Start Menu โดยไม่ต้องเปิด Terminal:

```bash
cd Document_Project
npm run tauri build
```

ผลลัพธ์โดยประมาณ:

- **macOS:** `.app` / `.dmg` ใน `src-tauri/target/release/bundle/`
- **Windows:** `.msi` / `.exe` ใน `src-tauri/target/release/bundle/`

ต้อง build บน OS นั้น (build บน Mac ได้ตัว Mac, บน Windows ได้ตัว Windows)

---

## ติดตั้ง Ollama (ไม่บังคับ)

ไม่มี Ollama ก็อ่าน เขียน ค้นหา และแนบรูปได้  
ช่อง **ถามเคส** จะได้คำตอบจากโมเดลเมื่อ Ollama ทำงานที่ `http://127.0.0.1:11434`

### ติดตั้งโปรแกรม

1. เปิด [https://ollama.com](https://ollama.com)
2. ดาวน์โหลดตัว Mac หรือ Windows แล้วติดตั้ง
3. เปิดแอป Ollama ทิ้งไว้ (อย่าปิดตอนจะถามเคส)

### โหลดโมเดล

เครื่อง RAM 8 GB (เช่น MacBook Air M1) ใช้ชุดเบา:

```bash
ollama pull qwen2.5:3b
ollama pull nomic-embed-text
```

เครื่อง RAM 16 GB ขึ้นไปและอยากให้ตอบละเอียดขึ้น:

```bash
ollama pull qwen2.5:7b
ollama pull nomic-embed-text
```

เช็คว่ามีโมเดลแล้ว:

```bash
ollama list
```

แอปจะเลือกโมเดลคุยที่ชื่อขึ้นต้นด้วย `qwen2.5` / `llama3.2` อัตโนมัติ และใช้ `nomic-embed-text` ช่วยค้นบทความที่เกี่ยวข้อง

**Ollama ไม่คิด token เป็นเงิน** — รันในเครื่อง ใช้ RAM/CPU (และเน็ตเฉพาะตอน `pull` ครั้งแรก)

---

## วิธีใช้งานแอป

หน้าจอแบ่ง 4 ส่วน:

1. **บน:** ค้นหาปกติ + ช่องถามเคส (AI)
2. **ซ้าย:** หมวดหมู่
3. **กลาง:** รายการบทความในหมวด หรือผลค้นหา
4. **ขวา:** อ่านหรือแก้ไขบทความ

### เลือกโฟลเดอร์คลัง

ปุ่ม **เลือกโฟลเดอร์คลัง** — ชี้ไปโฟลเดอร์ที่เก็บ Markdown  
ถ้ายังไม่เลือก แอปสร้าง `Documents/SupportKB` ให้

### หมวดหมู่

- แถบซ้ายเป็นต้นไม้โฟลเดอร์ ซ้อนได้ เช่น `Case` → `Invoice` (ไฟล์อยู่ที่ `Case/Invoice/...`)
- คลิกลูกศรเพื่อพับ/ขยาย คลิกชื่อโฟลเดอร์เพื่อดูบทความในโฟลเดอร์นั้นและโฟลเดอร์ย่อย
- **เพิ่มหมวด** สร้างโฟลเดอร์ราก เช่น `Case`
- เลือกโฟลเดอร์แล้วกด **ลบหมวดนี้** จะมีหน้าต่างยืนยัน แล้วย้ายไปถังขยะ (กู้คืนได้ 7 วัน)
- เปิด **ถังขยะ** เพื่อกู้คืน ลบถาวรรายการเดียว หรือเคลียร์ทั้งถัง
- เลือกโฟลเดอร์แล้วกด **เพิ่มหมวดย่อย** เช่น พิมพ์ `Invoice` จะได้ `Case/Invoice`
- หรือพิมพ์ทั้งเส้นทางเลย เช่น `Case/Invoice`
- หมวดตัวอย่างเช่น `wordpress`, `domain`, `email`, `ssl`, `hosting`

### เขียน / แก้บทความ

- **เขียนโพสต์ใหม่** ได้เทมเพลต Support: อาการ / สาเหตุที่พบบ่อย / วิธีตรวจ / วิธีแก้ / คำสั่งหรือลิงก์
- ใส่หัวข้อ หมวด แท็ก (คั่นด้วยจุลภาค เช่น `dns, spf`) slug หน้าที่เกี่ยวข้อง
- เนื้อหาเป็น Markdown
- **บันทึก** จึงจะเขียนลงไฟล์

ปุ่ม **ใส่ตัวอย่างคู่มือ** เติมเคสตัวอย่างถ้าไฟล์นั้นยังไม่มีในคลัง

คัดลอกตัวอย่างจากโฟลเดอร์โปรเจกต์ `kb-examples/` ไปคลังได้ หรือใช้เทมเพลต `_template.md` ตอนย้ายจากสมุดกระดาษ

### รูปภาพ

ตอนแก้ไข:

- กด **แนบรูป** เพื่อเลือกไฟล์ png / jpg / gif / webp
- หรือวาง screenshot ในช่องเนื้อหา (Cmd+V / Ctrl+V)

รูปเก็บในคลัง เช่น `wordpress/images/...` จำกัดประมาณ 8MB ต่อไฟล์  
ต้องบันทึกบทความด้วย ลิงก์รูปจึงติดกับโพสต์

### ค้นหาปกติ

ช่องด้านบนซ้าย ค้นชื่อเรื่อง เนื้อหา แท็ก หมวด (ภาษาไทยและอังกฤษ)

### ถามเคส (AI)

พิมพ์อาการหรือ keyword แล้วกด **ถามเคส**

- มี Ollama: สรุปวิธีแก้จากบทความในคลังเท่านั้น พร้อมปุ่มเปิดหน้าที่เกี่ยวข้อง
- ไม่มี Ollama: ยังชี้หน้าที่ใกล้เคียงจากการค้นหาได้ แต่ไม่มีคำตอบจากโมเดล

ข้อมูลที่ส่งให้โมเดลไปที่ Ollama บนเครื่อง (`127.0.0.1`) ไม่ได้ส่งไป ChatGPT / cloud API

---

## โครงสร้างข้อมูล

```
SupportKB/
  wordpress/
    white-screen-of-death.md
    images/
      20260903-140000-screenshot.png
  domain/
    dns-not-propagating.md
  _index.sqlite          # ดัชนีค้นหา สร้างใหม่อัตโนมัติ ลบแล้วแอปสร้างใหม่ได้
```

ตัวอย่างหน้าตาไฟล์:

```markdown
---
title: "WordPress ขาวทั้งหน้า"
category: "wordpress"
tags: ["php", "plugin"]
related: ["plugin-conflict"]
updated: "2026-09-03"
---

## อาการ

เปิดเว็บแล้วหน้าขาว

![หน้าจอ error](images/20260903-140000-screenshot.png)
```

สำรองข้อมูล: คัดลอกทั้งโฟลเดอร์คลัง (ไฟล์ `.md` และ `images/`)  
ไฟล์ `_index.sqlite` สำรองด้วยก็ได้ แต่ไม่บังคับ

---

## ความเป็นส่วนตัว

- คู่มือและรูปอยู่บนดิสก์เครื่องคุณ
- AI ผ่าน Ollama local ไม่ได้ออกแบบให้ส่งบทความขึ้นอินเทอร์เน็ต
- ตอน `ollama pull` ใช้เน็ตเพื่อดาวน์โหลดโมเดล ไม่ได้ส่งคลังความรู้
- อย่าเปิด Ollama ให้เครื่องอื่นในเครือข่ายเข้าถึงถ้าไม่จำเป็น
- อย่าใส่รหัสผ่าน / API key ในคู่มือถ้าไม่จำเป็น

---

## แก้ปัญหาที่พบบ่อย

**`zsh: command not found: npm` หรือ `npm` ไม่รู้จักบน Windows**  
ยังไม่ได้ลง Node.js หรือยังไม่เปิด Terminal ใหม่หลังติดตั้ง

**`failed to run command cargo metadata ... No such file or directory`**  
ยังไม่มี Rust ใน PATH  
Mac: `source "$HOME/.cargo/env"` แล้ว `npm run tauri dev` อีกครั้ง  
Windows: เปิด PowerShell ใหม่หลังลง rustup

**`rusqlite` / feature `fts5`**  
โปรเจกต์นี้ใช้ `rusqlite` แบบ `bundled` แล้ว ไม่ต้องเปิด feature `fts5`

**แถบซ้ายบอกว่าเชื่อม Ollama ไม่ได้**  
เปิดแอป Ollama ทิ้งไว้ แล้วรีสตาร์ท SupportKB  
รัน `ollama list` ต้องมีโมเดลคุยอย่างน้อยหนึ่งตัว

**ถามเคสช้า / เครื่องหน่วง**  
เปลี่ยนเป็น `qwen2.5:3b` และปิดแท็บเบราว์เซอร์ที่กิน RAM

**รูปในโพสต์ไม่ขึ้น**  
ต้องบันทึกบทความ และให้ไฟล์อยู่ในโฟลเดอร์ `images` ของหมวดนั้น ตามลิงก์ใน Markdown

**เพิ่มหมวดแล้วไม่ขึ้น**  
อัปเดตปัจจุบันขึ้นทันทีหลังสร้างโฟลเดอร์ ถ้ายังเป็นเวอร์ชันเก่า ให้รอ `tauri dev` คอมไพล์ Rust จบแล้วลองใหม่

---

## สแต็กทางเทคนิค (สำหรับผู้ดูแลโค้ด)

- แอป: Tauri 2 + React + TypeScript + Vite
- ค้นหา: SQLite FTS5
- AI: Ollama HTTP ที่พอร์ต 11434 (RAG จากคลัง Markdown)

โฟลเดอร์สำคัญ:

- `src/` หน้าจอ
- `src-tauri/` ตัวโปรแกรม Rust (ไฟล์, ค้นหา, Ollama)
- `kb-examples/` ตัวอย่างบทความและเทมเพลต
- `scripts/run-tauri.mjs` เติม PATH ของ Cargo ก่อนเรียก Tauri CLI
