import { createWorker } from "tesseract.js";

export type OcrLang = "auto" | "tha+eng" | "eng" | "tha";

type ProgressFn = (label: string, progress: number) => void;

const STATUS: Record<string, string> = {
  "loading tesseract core": "กำลังโหลดตัวอ่านอักษร…",
  "initializing tesseract": "กำลังเตรียม OCR…",
  "loading language traineddata": "กำลังโหลดโมเดลภาษาชุดแม่นยำ (ครั้งแรกใช้เน็ต)…",
  "loaded language traineddata": "โหลดภาษาแล้ว",
  "initializing api": "กำลังเริ่มอ่าน…",
  "recognizing text": "กำลังอ่านข้อความจากรูป…",
};

const workers = new Map<string, ReturnType<typeof createWorker>>();
let lastLogger: ProgressFn | null = null;

function getWorker(langs: string) {
  let pending = workers.get(langs);
  if (!pending) {
    pending = createWorker(langs, 1, {
      langPath: "https://tessdata.projectnaptha.com/4.0.0_best",
      gzip: true,
      cacheMethod: localStorage.getItem("supportkb-ocr-best") === "1" ? "write" : "refresh",
      logger: (m) => {
        const label = STATUS[m.status] ?? m.status;
        lastLogger?.(label, m.progress ?? 0);
      },
    })
      .then((worker) => {
        localStorage.setItem("supportkb-ocr-best", "1");
        return worker;
      })
      .catch((err) => {
        workers.delete(langs);
        throw err;
      });
    workers.set(langs, pending);
  }
  return pending;
}

export async function recognizeImageText(
  image: Blob,
  onProgress?: ProgressFn,
  langs: OcrLang = "auto",
): Promise<{ text: string; confidence: number }> {
  lastLogger = onProgress ?? null;
  onProgress?.("กำลังปรับความคมของรูป…", 0.05);
  try {
    const prepared = await preprocessForOcr(image);
    const chosen = langs === "auto" ? await pickLangs(prepared, onProgress) : langs;
    onProgress?.("กำลังอ่านข้อความจากรูป…", 0.35);
    const result = await readBest(prepared, chosen, onProgress);
    return { text: tidy(result.text), confidence: result.confidence };
  } finally {
    lastLogger = null;
  }
}

async function pickLangs(image: HTMLCanvasElement, onProgress?: ProgressFn): Promise<string> {
  onProgress?.("กำลังเดาภาษาในรูป…", 0.2);
  const mixed = await readOnce(image, "tha+eng", "6");
  const thai = countThai(mixed.text);
  const latin = countLatin(mixed.text);
  if (latin >= 12 && thai <= 2) {
    const eng = await readOnce(image, "eng", "6");
    if (eng.confidence + 4 >= mixed.confidence || countLatin(eng.text) > latin) {
      return "eng";
    }
  }
  if (thai >= 8 && latin <= 4) return "tha";
  return "tha+eng";
}

async function readBest(image: HTMLCanvasElement, langs: string, onProgress?: ProgressFn) {
  const first = await readOnce(image, langs, "6");
  if (first.confidence >= 86 && first.text.trim().length > 0) return first;
  onProgress?.("กำลังอ่านอีกรอบเพื่อความแม่น…", 0.7);
  const second = await readOnce(image, langs, "4");
  return better(first, second);
}

async function readOnce(image: HTMLCanvasElement, langs: string, psm: "4" | "6") {
  const worker = await getWorker(langs);
  await worker.setParameters({
    tessedit_pageseg_mode: psm,
    user_defined_dpi: "300",
    preserve_interword_spaces: "1",
  } as Parameters<typeof worker.setParameters>[0]);
  const { data } = await worker.recognize(image, { rotateAuto: true });
  return {
    text: data.text ?? "",
    confidence: data.confidence ?? 0,
  };
}

function better(
  a: { text: string; confidence: number },
  b: { text: string; confidence: number },
) {
  const as = a.confidence + Math.min(8, a.text.trim().length / 80);
  const bs = b.confidence + Math.min(8, b.text.trim().length / 80);
  return bs > as ? b : a;
}

async function preprocessForOcr(blob: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(blob);
  const maxSide = Math.max(bitmap.width, bitmap.height);
  const minSide = Math.min(bitmap.width, bitmap.height);
  let scale = 1;
  if (minSide < 720) scale = 3;
  else if (minSide < 1100) scale = 2.4;
  else if (minSide < 1600) scale = 1.8;
  else if (maxSide < 2200) scale = 1.35;
  const width = Math.min(4200, Math.round(bitmap.width * scale));
  const height = Math.min(4200, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("ไม่สามารถเตรียมรูปสำหรับ OCR ได้");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.filter = "grayscale(1) contrast(1.35) saturate(0)";
  ctx.drawImage(bitmap, 0, 0, width, height);
  ctx.filter = "none";
  bitmap.close();

  const img = ctx.getImageData(0, 0, width, height);
  const px = img.data;
  const n = width * height;
  const gray = new Uint8ClampedArray(n);
  let sum = 0;
  for (let i = 0, p = 0; i < px.length; i += 4, p++) {
    const g = px[i];
    gray[p] = g;
    sum += g;
  }
  if (sum / n < 118) {
    for (let p = 0; p < n; p++) gray[p] = 255 - gray[p];
  }

  const hist = new Uint32Array(256);
  for (let p = 0; p < n; p++) hist[gray[p]]++;
  const low = percentile(hist, n, 0.02);
  const high = Math.max(low + 16, percentile(hist, n, 0.98));
  const scaleTone = 255 / (high - low);
  for (let p = 0; p < n; p++) {
    gray[p] = Math.max(0, Math.min(255, Math.round((gray[p] - low) * scaleTone)));
  }

  const sharp = sharpen(gray, width, height);
  for (let i = 0, p = 0; i < px.length; i += 4, p++) {
    const v = sharp[p];
    px[i] = v;
    px[i + 1] = v;
    px[i + 2] = v;
    px[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function percentile(hist: Uint32Array, total: number, p: number) {
  const target = total * p;
  let acc = 0;
  for (let i = 0; i < 256; i++) {
    acc += hist[i];
    if (acc >= target) return i;
  }
  return 255;
}

function sharpen(src: Uint8ClampedArray, width: number, height: number) {
  const out = new Uint8ClampedArray(src.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
        out[i] = src[i];
        continue;
      }
      const center = src[i] * 5;
      const neigh =
        src[i - 1] + src[i + 1] + src[i - width] + src[i + width];
      out[i] = Math.max(0, Math.min(255, center - neigh));
    }
  }
  return out;
}

function countThai(text: string) {
  return (text.match(/[\u0E00-\u0E7F]/g) ?? []).length;
}

function countLatin(text: string) {
  return (text.match(/[A-Za-z]/g) ?? []).length;
}

function tidy(text: string) {
  return text
    .replace(/\f/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
