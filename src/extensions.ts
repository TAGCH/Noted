export const EXTENSIONS = [
  {
    id: "chat-ai",
    name: "แชท AI",
    description: "แท็บคุยกับโมเดลในเครื่อง (Ollama) จากคลังคู่มือ",
  },
  {
    id: "ocr",
    name: "อ่านข้อความจากรูป",
    description: "OCR ในเครื่อง สำหรับบทความและแชท",
  },
  {
    id: "seed-examples",
    name: "ตัวอย่างคู่มือ",
    description: "ปุ่มเติมเคสตัวอย่างลงคลัง (ผู้ดูแลระบบ)",
  },
  {
    id: "split-view",
    name: "จอสอง",
    description: "เปิดบทความคู่กันและปุ่มแยกจอ",
  },
  {
    id: "autosave",
    name: "Auto Save",
    description: "บันทึกบทความอัตโนมัติขณะแก้ไข",
  },
  {
    id: "theme-dark",
    name: "โหมดมืด",
    description: "ธีมมืดทั้งแอป",
  },
] as const;

export type ExtensionId = (typeof EXTENSIONS)[number]["id"];

export const DEFAULT_EXTENSIONS: ExtensionId[] = [
  "chat-ai",
  "ocr",
  "seed-examples",
  "split-view",
  "autosave",
];
