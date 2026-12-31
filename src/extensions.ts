export const EXTENSIONS = [
  {
    id: "chat-ai",
    name: "แชท AI",
    description: "ถามโมเดลในเครื่อง (Ollama) จากโน้ตที่จดไว้",
  },
  {
    id: "ocr",
    name: "อ่านข้อความจากรูป",
    description: "OCR ในเครื่อง สำหรับโน้ตและแชท",
  },
  {
    id: "seed-examples",
    name: "คู่มือการใช้งาน",
    description: "ปุ่มใส่คู่มือการใช้งานลงคลัง (ผู้ดูแลระบบ)",
  },
  {
    id: "split-view",
    name: "จอสอง",
    description: "เปิดโน้ตคู่กันและปุ่มแยกจอ",
  },
  {
    id: "autosave",
    name: "Auto Save",
    description: "บันทึกโน้ตอัตโนมัติขณะแก้ไข",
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
